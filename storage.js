/* VALUE MAP — Dual-mode Lean Storage, Auth & Event Logging Adapter
 * 1. If config.js has SUPABASE_URL + SUPABASE_ANON_KEY => real Supabase Auth + Postgres + RLS.
 * 2. Otherwise => honest Local Preview Mode (localStorage only, zero fake server claims).
 *
 * Security: Never holds service_role keys, passwords, or secrets.
 */
(function (window) {
  "use strict";

  var CFG = window.VALUE_MAP_CONFIG || {};
  var KEYS = {
    DRAFT: "vm_draft_v1",
    SESSION: "vm_session_id_v1",
    LOCAL_MAPS: "vm_local_maps_v1",
    LOCAL_EVENTS: "vm_local_events_v1",
    LOCAL_USER: "vm_local_user_v1",
    PENDING_CONSENT: "vm_pending_consent_v1",
    PENDING_AUTH: "vm_pending_auth_v1",
  };

  var supabaseClient = null;
  var initialized = false;
  var isCloud = Boolean(
    CFG.SUPABASE_URL &&
      CFG.SUPABASE_ANON_KEY &&
      CFG.SUPABASE_URL.indexOf("http") === 0 &&
      CFG.SUPABASE_ANON_KEY.length > 20
  );

  function safeJsonParse(str, fallback) {
    try {
      return str ? JSON.parse(str) : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function uuid() {
    if (window.crypto && window.crypto.randomUUID) {
      return window.crypto.randomUUID();
    }
    return "id-" + Date.now() + "-" + Math.random().toString(16).slice(2, 10);
  }

  function getSessionId() {
    var sid = localStorage.getItem(KEYS.SESSION);
    if (!sid) {
      sid = "sess-" + uuid();
      localStorage.setItem(KEYS.SESSION, sid);
    }
    return sid;
  }

  function getUtm() {
    var params = new URLSearchParams(window.location.search);
    var out = {};
    ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"].forEach(
      function (k) {
        var v = params.get(k);
        if (v) out[k] = v;
      }
    );
    return Object.keys(out).length ? out : null;
  }

  function getDeviceType() {
    var w = window.innerWidth || 0;
    if (w < 600) return "mobile";
    if (w < 1024) return "tablet";
    return "desktop";
  }

  function loadSupabaseScript() {
    return new Promise(function (resolve, reject) {
      if (window.supabase && window.supabase.createClient) {
        resolve(window.supabase);
        return;
      }
      var s = document.createElement("script");
      s.src = "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js";
      s.async = true;
      s.onload = function () {
        if (window.supabase && window.supabase.createClient) resolve(window.supabase);
        else reject(new Error("Supabase SDK failed to load"));
      };
      s.onerror = function () {
        reject(new Error("Could not load Supabase SDK"));
      };
      document.head.appendChild(s);
    });
  }

  async function init() {
    if (initialized) return;
    initialized = true;
    if (isCloud) {
      try {
        var sdk = await loadSupabaseScript();
        supabaseClient = sdk.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        });
      } catch (err) {
        console.warn("Supabase unavailable, keeping draft safe locally:", err);
        isCloud = false;
      }
    }
  }

  function getMode() {
    return isCloud && supabaseClient ? "supabase" : "local";
  }

  // --- Draft persistence (device only, works offline & on reload) ---
  function saveDraft(draft) {
    try {
      localStorage.setItem(KEYS.DRAFT, JSON.stringify(draft));
    } catch (e) {
      // Storage full or blocked
    }
  }

  function loadDraft() {
    return safeJsonParse(localStorage.getItem(KEYS.DRAFT), null);
  }

  function clearDraft() {
    localStorage.removeItem(KEYS.DRAFT);
  }

  function setPendingConsent(val) {
    localStorage.setItem(KEYS.PENDING_CONSENT, val ? "1" : "0");
  }

  function consumePendingConsent() {
    var v = localStorage.getItem(KEYS.PENDING_CONSENT);
    localStorage.removeItem(KEYS.PENDING_CONSENT);
    return v === "1" ? true : v === "0" ? false : null;
  }

  // --- Pending auth return (survives Google/magic-link redirect) ---
  function savePendingAuth(payload) {
    try {
      localStorage.setItem(
        KEYS.PENDING_AUTH,
        JSON.stringify(Object.assign({}, payload || {}, { savedAt: new Date().toISOString() }))
      );
      return true;
    } catch (e) {
      return false;
    }
  }
  function loadPendingAuth() {
    return safeJsonParse(localStorage.getItem(KEYS.PENDING_AUTH), null);
  }
  function clearPendingAuth() {
    try { localStorage.removeItem(KEYS.PENDING_AUTH); } catch (e) {}
  }
  function getAuthRedirectTo() {
    var host = window.location.hostname || "";
    if (host === "localhost" || host === "127.0.0.1" || host === "") {
      return window.location.origin + window.location.pathname;
    }
    // Production always returns to the canonical Cloudflare Pages home,
    // never old Netlify/Workers deployments (Supabase Site URL fallback).
    // Supabase Auth URL Configuration must allow this redirect.
    return "https://myvaluemap.pages.dev/";
  }

  // --- Auth ---
  async function getCurrentUser() {
    if (getMode() === "supabase") {
      var res = await supabaseClient.auth.getUser();
      var u = res.data && res.data.user ? res.data.user : null;
      if (!u) return null;
      // Fetch profile to check admin flag & consent
      var prof = await supabaseClient
        .from("profiles")
        .select("id, name, email, marketing_consent, is_admin, created_at")
        .eq("id", u.id)
        .maybeSingle();
      var p = prof.data || {};
      return {
        id: u.id,
        email: u.email || p.email || "",
        name:
          p.name ||
          (u.user_metadata && (u.user_metadata.full_name || u.user_metadata.name)) ||
          (u.email ? u.email.split("@")[0] : "Member"),
        marketingConsent: Boolean(p.marketing_consent),
        // Admin requires BOTH the owner email and the DB is_admin flag.
        // RLS enforces the same rule server-side (see supabase-admin-v12.sql).
        isAdmin: Boolean(p.is_admin) &&
          String(u.email || "").toLowerCase() ===
            String(CFG.OWNER_EMAIL || "").toLowerCase(),
      };
    }
    return safeJsonParse(localStorage.getItem(KEYS.LOCAL_USER), null);
  }

  async function syncProfileAfterSignIn(user, marketingConsent) {
    if (!user) return;
    if (getMode() === "supabase") {
      var payload = {
        id: user.id,
        email: user.email,
        name: user.name,
        last_sign_in_at: new Date().toISOString(),
      };
      if (marketingConsent !== null && marketingConsent !== undefined) {
        payload.marketing_consent = Boolean(marketingConsent);
        if (marketingConsent) {
          payload.marketing_consent_at = new Date().toISOString();
        }
      }
      await supabaseClient.from("profiles").upsert(payload, { onConflict: "id" });
    }
  }

  async function signInWithGoogle(marketingConsent) {
    setPendingConsent(Boolean(marketingConsent));
    if (getMode() === "supabase") {
      var redirectTo = getAuthRedirectTo();
      var res = await supabaseClient.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: redirectTo },
      });
      if (res.error) throw res.error;
      return { ok: true, redirecting: true };
    }
    return {
      ok: false,
      localPreview: true,
      message:
        "Google sign-in requires connecting your free Supabase project (Project URL + public anon key in config.js). Use 'Continue without saving' to preview the full result now.",
    };
  }

  async function signInWithMagicLink(email, marketingConsent) {
    var cleanEmail = String(email || "").trim().toLowerCase();
    if (!cleanEmail || cleanEmail.indexOf("@") === -1) {
      throw new Error("Please enter a valid email address.");
    }
    setPendingConsent(Boolean(marketingConsent));
    if (getMode() === "supabase") {
      var redirectTo = getAuthRedirectTo();
      var res = await supabaseClient.auth.signInWithOtp({
        email: cleanEmail,
        options: { emailRedirectTo: redirectTo },
      });
      if (res.error) throw res.error;
      return {
        ok: true,
        sent: true,
        message: "Check your email inbox for your free passwordless sign-in link.",
      };
    }

    // Local preview fallback: explicitly marked as local demo session (never counted as live registered user)
    var isLocalOwner =
      CFG.OWNER_EMAIL && cleanEmail === String(CFG.OWNER_EMAIL).toLowerCase();
    var localUser = {
      id: "local-" + cleanEmail,
      email: cleanEmail,
      name: cleanEmail.split("@")[0],
      marketingConsent: Boolean(marketingConsent),
      isAdmin: Boolean(isLocalOwner),
      isLocalPreview: true,
      createdAt: new Date().toISOString(),
    };
    localStorage.setItem(KEYS.LOCAL_USER, JSON.stringify(localUser));
    return {
      ok: true,
      sent: false,
      localPreview: true,
      user: localUser,
      message:
        "Local preview session started for " +
        cleanEmail +
        ". Connect Supabase in config.js to enable real email magic links and cloud sync.",
    };
  }

  async function signOut() {
    if (getMode() === "supabase") {
      await supabaseClient.auth.signOut();
    } else {
      localStorage.removeItem(KEYS.LOCAL_USER);
    }
  }

  // --- Maps CRUD ---
  async function saveMap(result, user, existingMapId) {
    if (!user) return null;
    var row = {
      user_id: user.id,
      answers: result.answers,
      value_statement: result.valueStatement,
      scores: result.scores,
      total_score: result.total,
      headline: result.headline,
      priority: result.priority,
      proof_gap: result.proofGap,
      first_buyer: result.firstBuyer,
      first_offer: result.firstOffer,
      ai_risk: result.aiRisk,
      next_moves: result.nextMoves,
      utm: getUtm(),
      updated_at: new Date().toISOString(),
    };

    if (getMode() === "supabase") {
      var res;
      if (existingMapId) {
        res = await supabaseClient
          .from("value_maps")
          .update(row)
          .eq("id", existingMapId)
          .eq("user_id", user.id)
          .select()
          .single();
      } else {
        res = await supabaseClient
          .from("value_maps")
          .insert(row)
          .select()
          .single();
      }
      if (res.error) {
        if (/limit|quota|exceeded|429/i.test(res.error.message || "")) {
          throw new Error(
            "Free storage limit reached right now. Your answers are still safe on this device — please copy or share your VALUE MAP below."
          );
        }
        throw res.error;
      }
      return res.data;
    }

    // Local preview storage
    var all = safeJsonParse(localStorage.getItem(KEYS.LOCAL_MAPS), []);
    var id = existingMapId || "map-" + uuid();
    var now = new Date().toISOString();
    var record = Object.assign({}, row, {
      id: id,
      user_email: user.email,
      user_name: user.name,
      marketing_consent: Boolean(user.marketingConsent),
      is_test: false,
      created_at: now,
    });
    var idx = all.findIndex(function (m) {
      return m.id === id;
    });
    if (idx !== -1) {
      record.created_at = all[idx].created_at;
      all[idx] = record;
    } else {
      all.unshift(record);
    }
    localStorage.setItem(KEYS.LOCAL_MAPS, JSON.stringify(all));
    return record;
  }

  async function listMyMaps(user) {
    if (!user) return [];
    if (getMode() === "supabase") {
      var res = await supabaseClient
        .from("value_maps")
        .select("*")
        .eq("user_id", user.id)
        .order("updated_at", { ascending: false });
      if (res.error) throw res.error;
      return res.data || [];
    }
    var all = safeJsonParse(localStorage.getItem(KEYS.LOCAL_MAPS), []);
    return all.filter(function (m) {
      return m.user_id === user.id;
    });
  }

  // --- Lean Event Logging ---
  async function logEvent(eventName, step, meta, user) {
    var payload = {
      session_id: getSessionId(),
      user_id: user && getMode() === "supabase" ? user.id : null,
      event_name: eventName,
      step: typeof step === "number" ? step : null,
      meta: meta || null,
      utm: getUtm(),
      device_type: getDeviceType(),
      created_at: new Date().toISOString(),
    };

    if (getMode() === "supabase") {
      try {
        await supabaseClient.from("events").insert(payload);
      } catch (e) {
        // Never block the user flow on analytics failure
      }
      return;
    }

    try {
      var list = safeJsonParse(localStorage.getItem(KEYS.LOCAL_EVENTS), []);
      list.push(payload);
      if (list.length > 500) list = list.slice(-500);
      localStorage.setItem(KEYS.LOCAL_EVENTS, JSON.stringify(list));
    } catch (e) {
      // Ignore storage error
    }
  }

  // --- Leads (ladder intent; only for signed-in users, RLS own-row insert) ---
  async function recordLead(interestType, user) {
    if (!user || getMode() !== "supabase") return;
    try {
      await supabaseClient.from("leads").insert({
        user_id: user.id,
        interest_type: String(interestType || "general").slice(0, 60),
        consented: Boolean(user.marketingConsent),
        follow_up_status: "new",
      });
    } catch (e) { /* never block conversion click */ }
  }

  // --- Owner-only Admin Data ---
  async function getAdminOverview(user) {
    if (!user || !user.isAdmin ||
        String(user.email || "").toLowerCase() !==
          String(CFG.OWNER_EMAIL || "").toLowerCase()) {
      var err = new Error("Access denied. This page is restricted to the VALUE MAP owner.");
      err.code = "FORBIDDEN";
      throw err;
    }

    if (getMode() === "supabase") {
      // Privacy-minimal columns only: no answers/first_offer payloads in list view.
      var [profilesRes, mapsRes, eventsRes, leadsRes] = await Promise.all([
        supabaseClient.from("profiles")
          .select("id,name,email,marketing_consent,is_admin,is_test,created_at,last_sign_in_at")
          .order("created_at", { ascending: false }).limit(1000),
        supabaseClient.from("value_maps")
          .select("id,user_id,total_score,headline,priority,proof_gap,utm,is_test,created_at,updated_at")
          .order("created_at", { ascending: false }).limit(1000),
        supabaseClient.from("events")
          .select("event_name,step,meta,session_id,user_id,is_test,created_at")
          .order("created_at", { ascending: false }).limit(5000),
        supabaseClient.from("leads")
          .select("id,user_id,interest_type,follow_up_status,consented,created_at")
          .order("created_at", { ascending: false }).limit(1000),
      ]);
      if (profilesRes.error) throw profilesRes.error;
      if (mapsRes.error) throw mapsRes.error;
      if (eventsRes.error) throw eventsRes.error;
      return {
        mode: "supabase",
        profiles: profilesRes.data || [],
        maps: mapsRes.data || [],
        events: eventsRes.data || [],
        // Leads may be empty/blocked until v12 SQL policies run; never break admin.
        leads: leadsRes.error ? [] : (leadsRes.data || []),
        leadsWarning: leadsRes.error ? leadsRes.error.message : null,
      };
    }

    var localMaps = safeJsonParse(localStorage.getItem(KEYS.LOCAL_MAPS), []);
    var localEvents = safeJsonParse(localStorage.getItem(KEYS.LOCAL_EVENTS), []);
    var localUser = safeJsonParse(localStorage.getItem(KEYS.LOCAL_USER), null);
    return {
      mode: "local",
      leads: [],
      profiles: localUser
        ? [
            {
              id: localUser.id,
              name: localUser.name,
              email: localUser.email,
              marketing_consent: Boolean(localUser.marketingConsent),
              created_at: localUser.createdAt || new Date().toISOString(),
              is_test: true,
            },
          ]
        : [],
      maps: localMaps,
      events: localEvents,
    };
  }

  window.ValueMapStorage = {
    init: init,
    getMode: getMode,
    getSessionId: getSessionId,
    saveDraft: saveDraft,
    loadDraft: loadDraft,
    clearDraft: clearDraft,
    consumePendingConsent: consumePendingConsent,
    savePendingAuth: savePendingAuth,
    loadPendingAuth: loadPendingAuth,
    clearPendingAuth: clearPendingAuth,
    getAuthRedirectTo: getAuthRedirectTo,
    getCurrentUser: getCurrentUser,
    syncProfileAfterSignIn: syncProfileAfterSignIn,
    signInWithGoogle: signInWithGoogle,
    signInWithMagicLink: signInWithMagicLink,
    signOut: signOut,
    saveMap: saveMap,
    listMyMaps: listMyMaps,
    logEvent: logEvent,
    recordLead: recordLead,
    getAdminOverview: getAdminOverview,
  };
})(window);
