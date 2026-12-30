/* VALUE MAP — Main UI Controller
 * Connects Landing, 8-Question Wizard, Teaser, Auth Gate, Full Result, My VALUE MAPS, and Owner Admin.
 */
(function () {
  "use strict";

  var CFG = window.VALUE_MAP_CONFIG;
  var E = window.ValueMapEngine;
  var S = window.ValueMapStorage;

  var state = {
    view: "landing",
    stepIndex: 0, // 0..7
    answers: emptyAnswers(),
    currentResult: null,
    editingMapId: null,
    user: null,
    myMaps: [],
    adminData: null,
    adminSearch: "",
    adminExcludeTest: true,
    unlockedAnonymously: false,
  };

  function emptyAnswers() {
    return {
      q1: "",
      q2Years: "",
      q2Setting: "",
      q3: "",
      q4Items: [],
      q4Detail: "",
      q5: "",
      q6Items: [],
      q6Detail: "",
      q7Choice: "",
      q7Note: "",
      q8Goal: "",
      q8Note: "",
    };
  }

  function $(id) {
    return document.getElementById(id);
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatDate(iso) {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } catch (e) {
      return String(iso).slice(0, 10);
    }
  }

  function toast(msg) {
    var el = $("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(toast._t);
    toast._t = setTimeout(function () {
      el.classList.remove("show");
    }, 2600);
  }

  function openModal(title, bodyHtml) {
    $("modalTitle").textContent = title;
    $("modalBody").innerHTML = bodyHtml;
    $("appModal").classList.add("open");
  }

  function closeModal() {
    $("appModal").classList.remove("open");
  }

  function showView(name) {
    state.view = name;
    document.querySelectorAll(".view").forEach(function (v) {
      v.classList.remove("active");
    });
    var target = $("view-" + name);
    if (target) target.classList.add("active");
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  function updateHeader() {
    var authBtn = $("navAuthBtn");
    var adminBtn = $("navAdminBtn");
    var signOutBtn = $("btnSignOut");
    if (state.user) {
      authBtn.textContent = state.user.name
        ? state.user.name.split(" ")[0]
        : "Account";
      if (signOutBtn) signOutBtn.hidden = false;
    } else {
      authBtn.textContent = "Sign in";
      if (signOutBtn) signOutBtn.hidden = true;
    }
    if (adminBtn) adminBtn.hidden = !(state.user && state.user.isAdmin);
  }

  function updateModeBanner() {
    var banner = $("modeBanner");
    if (!banner) return;
    banner.hidden = S.getMode() === "supabase";
  }

  function persistDraft() {
    S.saveDraft({
      stepIndex: state.stepIndex,
      answers: state.answers,
      editingMapId: state.editingMapId,
      updatedAt: new Date().toISOString(),
    });
    var label = $("draftSavedLabel");
    if (label) {
      label.textContent = "Draft saved on device";
    }
  }

  function hasMeaningfulDraft(draft) {
    if (!draft || !draft.answers) return false;
    var a = draft.answers;
    return Boolean(
      a.q1 ||
        a.q2Years ||
        a.q2Setting ||
        a.q3 ||
        (a.q4Items && a.q4Items.length) ||
        a.q5 ||
        (a.q6Items && a.q6Items.length) ||
        a.q7Choice ||
        a.q8Goal
    );
  }

  // --- WIZARD ---
  function renderQuestion() {
    var q = E.QUESTIONS[state.stepIndex];
    var total = E.QUESTIONS.length;
    $("wizardProgressText").textContent = "Question " + q.step + " of " + total;
    var pct = (q.step / total) * 100;
    $("wizardProgressFill").style.width = pct + "%";
    $("wizardProgressBar").setAttribute("aria-valuenow", String(q.step));
    $("btnWizardNext").textContent =
      q.step === total ? "See my VALUE MAP score" : "Continue";
    $("btnWizardBack").textContent = q.step === 1 ? "Home" : "Back";
    clearWizardError();

    var html =
      '<span class="q-stage">' +
      escapeHtml(q.stage) +
      "</span>" +
      '<h1 class="q-title">' +
      escapeHtml(q.title) +
      "</h1>" +
      '<p class="q-help">' +
      escapeHtml(q.help) +
      "</p>";

    if (q.type === "text") {
      var val = state.answers[q.id] || "";
      html +=
        '<label class="sr-only" for="qTextInput">' +
        escapeHtml(q.title) +
        "</label>" +
        '<textarea id="qTextInput" class="textarea" placeholder="' +
        escapeHtml(q.placeholder) +
        '">' +
        escapeHtml(val) +
        "</textarea>";
      if (q.chips && q.chips.length) {
        html +=
          '<div class="chip-row" aria-label="Quick examples">' +
          q.chips
            .map(function (c) {
              return (
                '<button type="button" class="chip" data-chip="' +
                escapeHtml(c) +
                '">' +
                escapeHtml(c) +
                "</button>"
              );
            })
            .join("") +
          "</div>";
      }
    } else if (q.type === "years_setting") {
      html += '<div class="choice-grid">';
      q.choices.forEach(function (c) {
        var sel = state.answers.q2Years === c.value ? "selected" : "";
        html +=
          '<button type="button" class="choice-btn ' +
          sel +
          '" data-years="' +
          escapeHtml(c.value) +
          '">' +
          '<span class="check-dot" aria-hidden="true">' +
          (sel ? "✓" : "") +
          "</span>" +
          "<span>" +
          escapeHtml(c.label) +
          "</span></button>";
      });
      html += "</div>";
      html +=
        '<label class="field-label" for="q2SettingInput">In what setting?</label>' +
        '<input type="text" id="q2SettingInput" class="input" value="' +
        escapeHtml(state.answers.q2Setting || "") +
        '" placeholder="' +
        escapeHtml(q.placeholder) +
        '" />';
    } else if (q.type === "multi_plus_text") {
      var arrKey = q.id === "q4" ? "q4Items" : "q6Items";
      var txtKey = q.id === "q4" ? "q4Detail" : "q6Detail";
      var selected = state.answers[arrKey] || [];
      html += '<div class="choice-list">';
      q.choices.forEach(function (c) {
        var sel = selected.indexOf(c.value) !== -1 ? "selected" : "";
        html +=
          '<button type="button" class="choice-btn square ' +
          sel +
          '" data-multi="' +
          escapeHtml(c.value) +
          '" data-key="' +
          arrKey +
          '" data-exclusive="' +
          escapeHtml(q.exclusiveValue || "") +
          '">' +
          '<span class="check-dot" aria-hidden="true">' +
          (sel ? "✓" : "") +
          "</span>" +
          "<span>" +
          escapeHtml(c.label) +
          "</span></button>";
      });
      html += "</div>";
      html +=
        '<label class="field-label" for="qDetailInput">' +
        escapeHtml(q.textLabel) +
        "</label>" +
        '<input type="text" id="qDetailInput" class="input" value="' +
        escapeHtml(state.answers[txtKey] || "") +
        '" placeholder="' +
        escapeHtml(q.placeholder) +
        '" />';
    } else if (q.type === "choice_plus_text") {
      var choiceKey = q.id === "q7" ? "q7Choice" : "q8Goal";
      var noteKey = q.id === "q7" ? "q7Note" : "q8Note";
      html += '<div class="choice-list">';
      q.choices.forEach(function (c) {
        var sel = state.answers[choiceKey] === c.value ? "selected" : "";
        html +=
          '<button type="button" class="choice-btn ' +
          sel +
          '" data-single="' +
          escapeHtml(c.value) +
          '" data-key="' +
          choiceKey +
          '">' +
          '<span class="check-dot" aria-hidden="true">' +
          (sel ? "✓" : "") +
          "</span>" +
          "<span>" +
          escapeHtml(c.label) +
          "</span></button>";
      });
      html += "</div>";
      html +=
        '<label class="field-label" for="qNoteInput">' +
        escapeHtml(q.textLabel) +
        "</label>" +
        '<input type="text" id="qNoteInput" class="input" value="' +
        escapeHtml(state.answers[noteKey] || "") +
        '" placeholder="' +
        escapeHtml(q.placeholder) +
        '" />';
    }

    var card = $("questionCard");
    card.innerHTML = html;

    // Bind dynamic inputs
    if (q.type === "text") {
      var ta = $("qTextInput");
      ta.addEventListener("input", function () {
        state.answers[q.id] = ta.value;
        persistDraft();
        clearWizardError();
      });
      card.querySelectorAll("[data-chip]").forEach(function (chip) {
        chip.addEventListener("click", function () {
          state.answers[q.id] = chip.getAttribute("data-chip");
          ta.value = state.answers[q.id];
          persistDraft();
          clearWizardError();
          ta.focus();
        });
      });
    } else if (q.type === "years_setting") {
      card.querySelectorAll("[data-years]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.answers.q2Years = btn.getAttribute("data-years");
          persistDraft();
          clearWizardError();
          renderQuestion();
        });
      });
      var sInp = $("q2SettingInput");
      sInp.addEventListener("input", function () {
        state.answers.q2Setting = sInp.value;
        persistDraft();
        clearWizardError();
      });
    } else if (q.type === "multi_plus_text") {
      var arrKey2 = q.id === "q4" ? "q4Items" : "q6Items";
      var txtKey2 = q.id === "q4" ? "q4Detail" : "q6Detail";
      card.querySelectorAll("[data-multi]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var val = btn.getAttribute("data-multi");
          var excl = btn.getAttribute("data-exclusive");
          var cur = (state.answers[arrKey2] || []).slice();
          if (val === excl) {
            cur = cur.indexOf(val) !== -1 ? [] : [val];
          } else {
            cur = cur.filter(function (x) {
              return x !== excl;
            });
            var idx = cur.indexOf(val);
            if (idx !== -1) cur.splice(idx, 1);
            else cur.push(val);
          }
          state.answers[arrKey2] = cur;
          persistDraft();
          clearWizardError();
          renderQuestion();
        });
      });
      var dInp = $("qDetailInput");
      dInp.addEventListener("input", function () {
        state.answers[txtKey2] = dInp.value;
        persistDraft();
      });
    } else if (q.type === "choice_plus_text") {
      var cKey2 = q.id === "q7" ? "q7Choice" : "q8Goal";
      var nKey2 = q.id === "q7" ? "q7Note" : "q8Note";
      card.querySelectorAll("[data-single]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          state.answers[cKey2] = btn.getAttribute("data-single");
          persistDraft();
          clearWizardError();
          renderQuestion();
        });
      });
      var nInp = $("qNoteInput");
      nInp.addEventListener("input", function () {
        state.answers[nKey2] = nInp.value;
        persistDraft();
      });
    }
  }

  function showWizardError(msg) {
    var el = $("wizardError");
    el.textContent = msg;
    el.classList.add("visible");
  }

  function clearWizardError() {
    var el = $("wizardError");
    el.textContent = "";
    el.classList.remove("visible");
  }

  function validateCurrentStep() {
    var q = E.QUESTIONS[state.stepIndex];
    var a = state.answers;
    if (q.id === "q1") {
      if (!a.q1 || a.q1.trim().length < 4) {
        return "Please tell us what knowledge, skill, experience, or idea people ask you for.";
      }
    } else if (q.id === "q2") {
      if (!a.q2Years) return "Please select how many years of experience you have.";
      if (!a.q2Setting || a.q2Setting.trim().length < 3) {
        return "Please briefly name the setting (for example, secondary school or freelance online).";
      }
    } else if (q.id === "q3") {
      if (!a.q3 || a.q3.trim().length < 4) {
        return "Please describe the result, change, or relief it creates for another person.";
      }
    } else if (q.id === "q4") {
      if (!a.q4Items || a.q4Items.length === 0) {
        return "Please tick at least one option (or choose 'None yet').";
      }
    } else if (q.id === "q5") {
      if (!a.q5 || a.q5.trim().length < 3) {
        return "Please name who has this problem urgently (or choose 'Everyone' if you are unsure).";
      }
    } else if (q.id === "q6") {
      if (!a.q6Items || a.q6Items.length === 0) {
        return "Please tick what you have packaged so far (or choose 'Nothing yet').";
      }
    } else if (q.id === "q7") {
      if (!a.q7Choice) {
        return "Please select how much of your task AI can copy.";
      }
    } else if (q.id === "q8") {
      if (!a.q8Goal) {
        return "Please choose what you want most in the next 90 days.";
      }
    }
    return null;
  }

  function startNewMap() {
    state.stepIndex = 0;
    state.answers = emptyAnswers();
    state.currentResult = null;
    state.editingMapId = null;
    state.unlockedAnonymously = false;
    persistDraft();
    S.logEvent("start_map", 1, null, state.user);
    showView("wizard");
    renderQuestion();
  }

  async function finishWizard() {
    var result = E.generateMap(state.answers);
    state.currentResult = result;
    persistDraft();

    // If already signed in, save immediately and go straight to full result
    if (state.user) {
      try {
        var saved = await S.saveMap(result, state.user, state.editingMapId);
        if (saved && saved.id) state.editingMapId = saved.id;
        toast("VALUE MAP saved to your account.");
      } catch (err) {
        toast(err.message || "Could not save right now; showing your result.");
      }
      renderFullResult(result, false);
      showView("result");
      S.logEvent("result_viewed", 8, { total: result.total }, state.user);
      return;
    }

    // Not signed in => show teaser + sign-in to unlock
    $("teaserTotal").textContent = String(result.total);
    $("teaserHeadline").textContent = result.headline;
    $("teaserProofGap").textContent = result.proofGapShort;
    var notice = $("teaserAuthNotice");
    notice.hidden = true;
    showView("teaser");
    S.logEvent("teaser_viewed", 8, { total: result.total }, state.user);
  }

  // --- FULL RESULT ---
  function renderResultMarkup(r) {
    var stageRows = r.stages
      .map(function (s) {
        var cls = s.score >= 7 ? "strong" : s.score >= 4 ? "mid" : "low";
        return (
          '<div class="score-row">' +
          '<div class="score-row-top">' +
          '<span class="score-stage-name">' +
          escapeHtml(s.name) +
          "</span>" +
          '<span class="score-val">' +
          s.score +
          " / 10</span>" +
          "</div>" +
          '<div class="score-bar" aria-hidden="true">' +
          '<div class="score-bar-fill ' +
          cls +
          '" style="width:' +
          s.score * 10 +
          '%"></div></div>' +
          '<p class="score-reason">' +
          escapeHtml(s.reason) +
          "</p>" +
          "</div>"
        );
      })
      .join("");

    var inclusions = (r.firstOffer.inclusions || [])
      .map(function (i) {
        return "<li>" + escapeHtml(i) + "</li>";
      })
      .join("");

    var moves = (r.nextMoves || [])
      .map(function (m, idx) {
        return (
          '<li class="move-item">' +
          '<span class="move-num">' +
          (idx + 1) +
          "</span>" +
          '<span class="move-body">' +
          escapeHtml(m) +
          "</span></li>"
        );
      })
      .join("");

    return (
      '<div class="result-banner">' +
      '<div class="result-meta">' +
      '<span class="result-badge">Your VALUE MAP</span>' +
      "<span>Total Score: <strong style='color:#f6e2ad'>" +
      r.total +
      " / 50</strong></span>" +
      "</div>" +
      '<h1 class="teaser-headline" style="margin-bottom:4px">' +
      escapeHtml(r.headline) +
      "</h1>" +
      '<p class="result-statement">“' +
      escapeHtml(r.valueStatement) +
      "”</p>" +
      "</div>" +
      '<div class="card card-gold" style="margin-top:16px">' +
      '<p class="section-label">Your #1 Priority (' +
      escapeHtml(r.priority.stage) +
      " · " +
      r.priority.score +
      "/10)</p>" +
      '<h2 class="section-title" style="font-size:1.32rem;margin-bottom:6px">' +
      escapeHtml(r.priority.title) +
      "</h2>" +
      '<p style="margin:0;color:var(--text);font-size:14.5px">' +
      escapeHtml(r.priority.reason) +
      "</p>" +
      "</div>" +
      '<div class="card" style="margin-top:14px">' +
      '<p class="section-label">5-Stage Scorecard</p>' +
      '<div class="stage-scores">' +
      stageRows +
      "</div>" +
      "</div>" +
      '<div class="card" style="margin-top:14px">' +
      '<p class="section-label">Proof &amp; First Buyer</p>' +
      '<h3 style="margin:0 0 4px;font-size:1rem;color:var(--navy)">Biggest Proof Gap</h3>' +
      '<p style="margin:0 0 14px;font-size:14.5px;color:var(--text-muted)">' +
      escapeHtml(r.proofGap) +
      "</p>" +
      '<h3 style="margin:0 0 4px;font-size:1rem;color:var(--navy)">Most Likely First Buyer</h3>' +
      '<p style="margin:0;font-size:14.5px;color:var(--text-muted)">' +
      escapeHtml(r.firstBuyer) +
      "</p>" +
      "</div>" +
      '<div class="card" style="margin-top:14px">' +
      '<p class="section-label">One First Offer to Package in 7 Days</p>' +
      '<h2 class="section-title" style="font-size:1.35rem;margin-bottom:6px">' +
      escapeHtml(r.firstOffer.title) +
      "</h2>" +
      '<p style="margin:0 0 10px;font-size:14.5px;color:var(--text-muted)">' +
      escapeHtml(r.firstOffer.summary) +
      "</p>" +
      '<strong style="font-size:14px;color:var(--navy)">What is included:</strong>' +
      '<ul class="detail-list">' +
      inclusions +
      "</ul>" +
      '<p style="margin:12px 0 0;font-size:14px;color:var(--navy)"><strong>Proof to attach:</strong> ' +
      escapeHtml(r.firstOffer.proofToAttach) +
      "</p>" +
      "</div>" +
      '<div class="card" style="margin-top:14px">' +
      '<p class="section-label">AI Half-Life Risk</p>' +
      '<span class="pill-risk ' +
      escapeHtml(r.aiRisk.cssClass) +
      '">' +
      escapeHtml(r.aiRisk.level) +
      " Risk</span>" +
      '<p style="margin:0 0 10px;font-size:14.5px;color:var(--text)">' +
      escapeHtml(r.aiRisk.reason) +
      "</p>" +
      '<p style="margin:0;font-size:13.5px;color:var(--text-muted)">' +
      "<strong>AI can copy:</strong> " +
      escapeHtml(r.aiRisk.copyable) +
      "<br/><strong>Human edge AI cannot replace:</strong> " +
      escapeHtml(r.aiRisk.humanEdge) +
      "</p>" +
      "</div>" +
      '<div class="card" style="margin-top:14px">' +
      '<p class="section-label">5 Next Moves — Doable This Week</p>' +
      '<ol class="moves-list">' +
      moves +
      "</ol>" +
      "</div>"
    );
  }

  function renderFullResult(result, isAnonymous) {
    state.currentResult = result;
    state.unlockedAnonymously = Boolean(isAnonymous && !state.user);
    $("resultContent").innerHTML = renderResultMarkup(result);
    $("btnShareWhatsApp").href = E.buildWhatsAppShareUrl(result);
    $("btnAuditWhatsApp").href = E.buildAuditWhatsAppUrl(
      result,
      CFG.WHATSAPP_NUMBER
    );
    $("resultSavePrompt").hidden = Boolean(state.user);
  }

  // --- AUTH ---
  function showAuthModal(reason) {
    var html =
      '<p style="margin:0 0 14px;color:var(--text-muted);font-size:14.5px">' +
      escapeHtml(
        reason || "Sign in free to save your VALUE MAP and return anytime."
      ) +
      "</p>" +
      '<button type="button" class="btn btn-outline btn-block" id="modalGoogleBtn">Continue with Google</button>' +
      '<div class="divider-or">or email magic link</div>' +
      '<form id="modalEmailForm" novalidate>' +
      '<label class="field-label" for="modalEmailInput" style="margin-top:0">Email address (no password needed)</label>' +
      '<input type="email" id="modalEmailInput" class="input" placeholder="you@example.com" required />' +
      '<label class="checkbox-row">' +
      '<input type="checkbox" id="modalMarketingConsent" />' +
      "<span>Email me occasional Value Monetization lessons and opportunities.</span>" +
      "</label>" +
      '<button type="submit" class="btn btn-navy btn-block" style="margin-top:14px">Send free sign-in link</button>' +
      "</form>" +
      '<div id="modalAuthNotice" class="status-notice" hidden></div>';

    openModal("Sign in free", html);

    $("modalGoogleBtn").addEventListener("click", async function () {
      S.logEvent("signin_started", null, { provider: "google" }, state.user);
      var consent = $("modalMarketingConsent").checked;
      var notice = $("modalAuthNotice");
      try {
        var res = await S.signInWithGoogle(consent);
        if (!res.ok) {
          notice.className = "status-notice warn";
          notice.textContent = res.message;
          notice.hidden = false;
        }
      } catch (err) {
        notice.className = "status-notice err";
        notice.textContent = err.message || "Google sign-in failed.";
        notice.hidden = false;
      }
    });

    $("modalEmailForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var email = $("modalEmailInput").value.trim();
      var consent = $("modalMarketingConsent").checked;
      var notice = $("modalAuthNotice");
      S.logEvent("signin_started", null, { provider: "magic_link" }, state.user);
      try {
        var res = await S.signInWithMagicLink(email, consent);
        if (res.user) {
          state.user = res.user;
          updateHeader();
          S.logEvent("signin_completed", null, { mode: S.getMode() }, state.user);
          if (state.currentResult) {
            await S.saveMap(state.currentResult, state.user, state.editingMapId);
          }
          closeModal();
          toast(res.message);
          if (state.view === "result") {
            $("resultSavePrompt").hidden = true;
          } else if (state.view === "my-maps") {
            renderMyMaps();
          } else if (state.view === "admin") {
            renderAdmin();
          }
          return;
        }
        notice.className = "status-notice ok";
        notice.textContent = res.message;
        notice.hidden = false;
      } catch (err) {
        notice.className = "status-notice err";
        notice.textContent = err.message || "Could not send sign-in link.";
        notice.hidden = false;
      }
    });
  }

  // --- MY VALUE MAPS ---
  function hydrateResultFromRow(row) {
    var stagesOrder = [
      { key: "discover", name: "Discover" },
      { key: "develop", name: "Develop" },
      { key: "package", name: "Package" },
      { key: "market", name: "Market" },
      { key: "multiply", name: "Multiply" },
    ];
    // Re-generate cleanly from saved answers so personalized reasons & format are always complete
    var regenerated = E.generateMap(row.answers || {});
    regenerated.generatedAt = row.updated_at || row.created_at || regenerated.generatedAt;
    if (row.value_statement) regenerated.valueStatement = row.value_statement;
    if (typeof row.total_score === "number") regenerated.total = row.total_score;
    if (row.headline) regenerated.headline = row.headline;
    if (row.scores) {
      regenerated.scores = row.scores;
      regenerated.stages = stagesOrder.map(function (st, idx) {
        return {
          key: st.key,
          name: st.name,
          score: typeof row.scores[st.key] === "number" ? row.scores[st.key] : regenerated.stages[idx].score,
          reason: regenerated.stages[idx].reason,
        };
      });
    }
    return regenerated;
  }

  async function renderMyMaps() {
    var box = $("myMapsContent");
    if (!state.user) {
      box.innerHTML =
        '<div class="card card-gold">' +
        '<h2 style="margin:0 0 6px;font-size:1.15rem;color:var(--navy)">Sign in to view your saved maps</h2>' +
        '<p style="margin:0 0 14px;font-size:14.5px;color:var(--text-muted)">' +
        "Your saved VALUE MAPS stay linked to your account so you can return anytime from any device.</p>" +
        '<button type="button" class="btn btn-navy btn-sm" id="myMapsSignInBtn">Sign in free</button>' +
        "</div>";
      $("myMapsSignInBtn").addEventListener("click", function () {
        showAuthModal("Sign in free to open My VALUE MAPS.");
      });
      return;
    }

    box.innerHTML = '<div class="card">Loading your saved maps…</div>';
    try {
      var maps = await S.listMyMaps(state.user);
      state.myMaps = maps;
      if (!maps.length) {
        box.innerHTML =
          '<div class="card">' +
          '<h2 style="margin:0 0 6px;font-size:1.15rem;color:var(--navy)">No saved maps yet</h2>' +
          '<p style="margin:0 0 14px;font-size:14.5px;color:var(--text-muted)">' +
          "Complete the 8 short questions to generate and save your first VALUE MAP.</p>" +
          '<button type="button" class="btn btn-primary btn-sm" id="emptyStartBtn">Start my map — free, 3 minutes</button>' +
          "</div>";
        $("emptyStartBtn").addEventListener("click", startNewMap);
        return;
      }

      box.innerHTML = maps
        .map(function (m, idx) {
          return (
            '<article class="map-item">' +
            '<div class="map-item-head">' +
            "<div>" +
            '<div style="font-size:12px;color:var(--text-subtle);font-weight:600">' +
            formatDate(m.updated_at || m.created_at) +
            "</div>" +
            '<h2 style="margin:2px 0 4px;font-size:1.08rem;color:var(--navy)">' +
            escapeHtml(m.headline || "VALUE MAP") +
            "</h2>" +
            "</div>" +
            '<div class="map-item-score">' +
            escapeHtml(m.total_score) +
            "/50</div>" +
            "</div>" +
            '<p style="margin:0;font-size:14px;color:var(--text-muted)">' +
            escapeHtml(m.value_statement || "") +
            "</p>" +
            '<div class="map-item-actions">' +
            '<button type="button" class="btn btn-navy btn-sm" data-view-map="' +
            idx +
            '">View</button>' +
            '<button type="button" class="btn btn-outline btn-sm" data-copy-map="' +
            idx +
            '">Copy</button>' +
            '<button type="button" class="btn btn-outline btn-sm" data-edit-map="' +
            idx +
            '">Update answers</button>' +
            '<a class="btn btn-whatsapp btn-sm" target="_blank" rel="noopener noreferrer" data-wa-map="' +
            idx +
            '" href="#">Share</a>' +
            "</div>" +
            "</article>"
          );
        })
        .join("");

      maps.forEach(function (m, idx) {
        var r = hydrateResultFromRow(m);
        var wa = box.querySelector('[data-wa-map="' + idx + '"]');
        if (wa) {
          wa.href = E.buildWhatsAppShareUrl(r);
          wa.addEventListener("click", function () {
            S.logEvent("whatsapp_share", null, { source: "my_maps" }, state.user);
          });
        }
      });

      box.querySelectorAll("[data-view-map]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var row = maps[Number(btn.getAttribute("data-view-map"))];
          state.editingMapId = row.id;
          state.answers = Object.assign(emptyAnswers(), row.answers || {});
          renderFullResult(hydrateResultFromRow(row), false);
          showView("result");
        });
      });

      box.querySelectorAll("[data-copy-map]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var row = maps[Number(btn.getAttribute("data-copy-map"))];
          copyResult(hydrateResultFromRow(row));
        });
      });

      box.querySelectorAll("[data-edit-map]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var row = maps[Number(btn.getAttribute("data-edit-map"))];
          state.editingMapId = row.id;
          state.answers = Object.assign(emptyAnswers(), row.answers || {});
          state.stepIndex = 0;
          persistDraft();
          showView("wizard");
          renderQuestion();
        });
      });
    } catch (err) {
      box.innerHTML =
        '<div class="status-notice err">' +
        escapeHtml(err.message || "Could not load saved maps.") +
        "</div>";
    }
  }

  // --- OWNER-ONLY ADMIN ---
  async function renderAdmin() {
    var box = $("adminContent");
    if (!state.user) {
      box.innerHTML =
        '<div class="card">' +
        '<h2 style="margin:0 0 6px;color:var(--navy);font-size:1.2rem">Owner sign-in required</h2>' +
        '<p style="margin:0 0 14px;color:var(--text-muted);font-size:14.5px">' +
        "This page is strictly restricted to the VALUE MAP owner account.</p>" +
        '<button type="button" class="btn btn-navy btn-sm" id="adminSignInBtn">Sign in</button>' +
        "</div>";
      $("adminSignInBtn").addEventListener("click", function () {
        showAuthModal("Sign in with the owner email to access Admin.");
      });
      return;
    }

    if (!state.user.isAdmin) {
      box.innerHTML =
        '<div class="status-notice err">' +
        "<strong>Access denied.</strong> Your account (" +
        escapeHtml(state.user.email) +
        ") does not have owner/admin permissions. Normal users cannot view admin metrics or other people's maps." +
        "</div>";
      return;
    }

    box.innerHTML = '<div class="card">Loading owner analytics…</div>';
    try {
      var data = await S.getAdminOverview(state.user);
      state.adminData = data;
      drawAdminUI();
    } catch (err) {
      box.innerHTML =
        '<div class="status-notice err">' +
        escapeHtml(err.message || "Access denied.") +
        "</div>";
    }
  }

  function drawAdminUI() {
    var box = $("adminContent");
    var data = state.adminData;
    if (!data) return;

    var profiles = data.profiles || [];
    var maps = data.maps || [];
    var events = data.events || [];

    if (state.adminExcludeTest && data.mode === "supabase") {
      profiles = profiles.filter(function (p) {
        return !p.is_test;
      });
      maps = maps.filter(function (m) {
        return !m.is_test;
      });
      events = events.filter(function (e) {
        return !e.is_test;
      });
    }

    var profileById = {};
    profiles.forEach(function (p) {
      profileById[p.id] = p;
    });

    var countEvent = function (name) {
      return events.filter(function (e) {
        return e.event_name === name;
      }).length;
    };

    var started = countEvent("start_map");
    var completed = countEvent("teaser_viewed");
    var signIns = countEvent("signin_completed");
    var auditClicks = countEvent("audit_whatsapp_click");
    var bookClicks = countEvent("book_click");
    var completionPct = started ? Math.round((completed / started) * 100) : 0;
    var signInPct = completed ? Math.round((signIns / completed) * 100) : 0;

    var q = state.adminSearch.trim().toLowerCase();
    var filteredMaps = maps.filter(function (m) {
      if (!q) return true;
      var p = profileById[m.user_id] || {};
      var hay = [
        p.name || m.user_name || "",
        p.email || m.user_email || "",
        m.headline || "",
        m.proof_gap || "",
        m.utm ? JSON.stringify(m.utm) : "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    var rowsHtml = filteredMaps.length
      ? filteredMaps
          .map(function (m, idx) {
            var p = profileById[m.user_id] || {};
            var name = p.name || m.user_name || "—";
            var email = p.email || m.user_email || "—";
            var consent = (p.marketing_consent || m.marketing_consent) ? "Yes" : "No";
            var source =
              m.utm && m.utm.utm_source ? m.utm.utm_source : "direct";
            var testTag = m.is_test ? ' <span class="badge-test">test</span>' : "";
            return (
              '<tr class="clickable" data-admin-map="' +
              idx +
              '">' +
              "<td><strong>" +
              escapeHtml(name) +
              "</strong>" +
              testTag +
              "<br/><span style='color:var(--text-muted);font-size:12px'>" +
              escapeHtml(email) +
              "</span></td>" +
              "<td>" +
              formatDate(m.created_at) +
              "</td>" +
              "<td><strong>" +
              escapeHtml(m.total_score) +
              "/50</strong></td>" +
              "<td>" +
              escapeHtml(m.headline || "") +
              "</td>" +
              "<td>" +
              escapeHtml((m.proof_gap || "").slice(0, 70)) +
              "</td>" +
              "<td>" +
              consent +
              "</td>" +
              "<td>" +
              escapeHtml(source) +
              "</td>" +
              "</tr>"
            );
          })
          .join("")
      : '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:18px">No matching records yet.</td></tr>';

    box.innerHTML =
      (data.mode === "local"
        ? '<div class="status-notice warn" style="margin-bottom:12px"><strong>Local preview data only:</strong> These numbers are stored only in this browser and are NOT live production traction.</div>'
        : "") +
      '<div class="stats-grid">' +
      statCard("Total Users", profiles.length) +
      statCard("Maps Started", started) +
      statCard("Maps Completed", completed) +
      statCard("Sign-ins", signIns) +
      statCard("Completion %", completionPct + "%") +
      statCard("Sign-in %", signInPct + "%") +
      statCard("Audit Clicks", auditClicks) +
      statCard("Book Clicks", bookClicks) +
      "</div>" +
      '<div class="card">' +
      '<div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px">' +
      '<input type="search" id="adminSearchInput" class="input" style="max-width:340px" placeholder="Search name, email, headline, source…" value="' +
      escapeHtml(state.adminSearch) +
      '" />' +
      '<label class="checkbox-row" style="margin:0">' +
      '<input type="checkbox" id="adminExcludeTestChk" ' +
      (state.adminExcludeTest ? "checked" : "") +
      " />" +
      "<span>Exclude test records</span></label>" +
      "</div>" +
      '<div class="table-scroll">' +
      '<table class="admin-table">' +
      "<thead><tr>" +
      "<th>User</th><th>Date</th><th>Score</th><th>Headline</th><th>Proof Gap</th><th>Consent</th><th>Source</th>" +
      "</tr></thead>" +
      "<tbody>" +
      rowsHtml +
      "</tbody></table></div>" +
      '<p style="margin:10px 0 0;font-size:12.5px;color:var(--text-muted)">Tap any row to inspect the full VALUE MAP. Real numbers only.</p>' +
      "</div>";

    $("adminSearchInput").addEventListener("input", function (e) {
      state.adminSearch = e.target.value;
      drawAdminUI();
    });
    $("adminExcludeTestChk").addEventListener("change", function (e) {
      state.adminExcludeTest = e.target.checked;
      drawAdminUI();
    });
    box.querySelectorAll("[data-admin-map]").forEach(function (tr) {
      tr.addEventListener("click", function () {
        var row = filteredMaps[Number(tr.getAttribute("data-admin-map"))];
        openModal("Saved VALUE MAP Detail", renderResultMarkup(hydrateResultFromRow(row)));
      });
    });
  }

  function statCard(label, val) {
    return (
      '<div class="stat-card">' +
      '<div class="stat-label">' +
      escapeHtml(label) +
      "</div>" +
      '<div class="stat-value">' +
      escapeHtml(val) +
      "</div></div>"
    );
  }

  function copyResult(result) {
    var txt = E.formatPlainText(result);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard
        .writeText(txt)
        .then(function () {
          toast("VALUE MAP copied to clipboard.");
        })
        .catch(function () {
          fallbackCopy(txt);
        });
    } else {
      fallbackCopy(txt);
    }
    S.logEvent("copy_map", null, { total: result.total }, state.user);
  }

  function fallbackCopy(txt) {
    var ta = document.createElement("textarea");
    ta.value = txt;
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      toast("VALUE MAP copied.");
    } catch (e) {
      toast("Could not copy automatically — please select and copy.");
    }
    document.body.removeChild(ta);
  }

  function showSupabaseSetupModal() {
    openModal(
      "Connect Free Supabase Backend",
      '<ol class="detail-list" style="font-size:14px;line-height:1.6">' +
        "<li>Open <strong>supabase.com</strong> (Free tier, no card needed) and create a project.</li>" +
        "<li>Go to <strong>SQL Editor → New query</strong>, paste the contents of <code>supabase-schema.sql</code>, and tap <strong>Run</strong>.</li>" +
        "<li>Go to <strong>Authentication → Providers</strong> and enable <strong>Email</strong> (Magic Link) and <strong>Google</strong>.</li>" +
        "<li>Go to <strong>Project Settings → API</strong> and copy only the <strong>Project URL</strong> and <strong>anon public key</strong> into <code>config.js</code> (never copy the service_role key or database password).</li>" +
        "<li>Sign in once with your owner email, then run the 1-line admin SQL at the bottom of <code>supabase-schema.sql</code>.</li>" +
        "</ol>"
    );
  }

  // --- EVENTS & BOOT ---
  function bindStaticEvents() {
    $("modalCloseBtn").addEventListener("click", closeModal);
    $("appModal").addEventListener("click", function (e) {
      if (e.target === $("appModal")) closeModal();
    });

    $("bannerInfoBtn").addEventListener("click", showSupabaseSetupModal);

    $("navBrand").addEventListener("click", function (e) {
      e.preventDefault();
      showView("landing");
    });

    $("navMyMaps").addEventListener("click", function () {
      showView("my-maps");
      renderMyMaps();
    });

    $("navAuthBtn").addEventListener("click", function () {
      if (state.user) {
        showView("my-maps");
        renderMyMaps();
      } else {
        showAuthModal("Sign in free to save your VALUE MAP and return anytime.");
      }
    });

    $("navAdminBtn").addEventListener("click", function () {
      showView("admin");
      renderAdmin();
    });

    $("footerAdminLink").addEventListener("click", function (e) {
      e.preventDefault();
      showView("admin");
      renderAdmin();
    });

    $("btnStartMap").addEventListener("click", startNewMap);
    $("btnStartMapBottom").addEventListener("click", startNewMap);
    $("btnMyMapsNew").addEventListener("click", startNewMap);

    $("btnResumeDraft").addEventListener("click", function () {
      var d = S.loadDraft();
      if (d && d.answers) {
        state.answers = Object.assign(emptyAnswers(), d.answers);
        state.stepIndex = Math.min(7, Math.max(0, d.stepIndex || 0));
        state.editingMapId = d.editingMapId || null;
        showView("wizard");
        renderQuestion();
      } else {
        startNewMap();
      }
    });

    $("btnWizardBack").addEventListener("click", function () {
      clearWizardError();
      if (state.stepIndex === 0) {
        showView("landing");
      } else {
        state.stepIndex -= 1;
        persistDraft();
        renderQuestion();
      }
    });

    $("btnWizardNext").addEventListener("click", function () {
      var err = validateCurrentStep();
      if (err) {
        showWizardError(err);
        return;
      }
      var stepNum = state.stepIndex + 1;
      S.logEvent("question_answered", stepNum, null, state.user);
      if (state.stepIndex < E.QUESTIONS.length - 1) {
        state.stepIndex += 1;
        persistDraft();
        renderQuestion();
      } else {
        finishWizard();
      }
    });

    // Teaser auth
    $("btnTeaserGoogle").addEventListener("click", async function () {
      S.logEvent("signin_started", 8, { provider: "google" }, state.user);
      var consent = $("teaserMarketingConsent").checked;
      var notice = $("teaserAuthNotice");
      try {
        var res = await S.signInWithGoogle(consent);
        if (!res.ok) {
          notice.className = "status-notice warn";
          notice.textContent = res.message;
          notice.hidden = false;
        }
      } catch (err) {
        notice.className = "status-notice err";
        notice.textContent = err.message || "Google sign-in failed.";
        notice.hidden = false;
      }
    });

    $("teaserEmailForm").addEventListener("submit", async function (e) {
      e.preventDefault();
      var email = $("teaserEmailInput").value.trim();
      var consent = $("teaserMarketingConsent").checked;
      var notice = $("teaserAuthNotice");
      S.logEvent("signin_started", 8, { provider: "magic_link" }, state.user);
      try {
        var res = await S.signInWithMagicLink(email, consent);
        if (res.user) {
          state.user = res.user;
          updateHeader();
          S.logEvent("signin_completed", 8, { mode: S.getMode() }, state.user);
          if (state.currentResult) {
            var saved = await S.saveMap(state.currentResult, state.user, state.editingMapId);
            if (saved && saved.id) state.editingMapId = saved.id;
          }
          toast(res.message);
          renderFullResult(state.currentResult, false);
          showView("result");
          S.logEvent("result_viewed", 8, { total: state.currentResult.total }, state.user);
          return;
        }
        notice.className = "status-notice ok";
        notice.textContent = res.message;
        notice.hidden = false;
      } catch (err) {
        notice.className = "status-notice err";
        notice.textContent = err.message || "Could not send sign-in link.";
        notice.hidden = false;
      }
    });

    $("btnContinueAnon").addEventListener("click", function () {
      S.logEvent("continue_without_saving", 8, null, null);
      renderFullResult(state.currentResult, true);
      showView("result");
      S.logEvent("result_viewed", 8, { total: state.currentResult.total, anonymous: true }, null);
    });

    // Result actions
    $("btnCopyMap").addEventListener("click", function () {
      if (state.currentResult) copyResult(state.currentResult);
    });

    $("btnShareWhatsApp").addEventListener("click", function () {
      S.logEvent("whatsapp_share", null, { source: "result" }, state.user);
    });

    $("btnAuditWhatsApp").addEventListener("click", function () {
      S.logEvent("audit_whatsapp_click", null, null, state.user);
    });

    document.querySelectorAll("[data-book-link]").forEach(function (el) {
      el.addEventListener("click", function () {
        S.logEvent(
          "book_click",
          null,
          { book: el.getAttribute("data-book-link") },
          state.user
        );
      });
    });

    $("btnResultMyMaps").addEventListener("click", function () {
      showView("my-maps");
      renderMyMaps();
    });

    $("btnResultSignIn").addEventListener("click", function () {
      showAuthModal("Sign in free to save this VALUE MAP and return anytime.");
    });

    $("btnStartAgain").addEventListener("click", function () {
      if (
        window.confirm(
          "Start a new VALUE MAP? Your current draft on this device will be cleared."
        )
      ) {
        S.clearDraft();
        startNewMap();
      }
    });

    $("btnSignOut").addEventListener("click", async function () {
      await S.signOut();
      state.user = null;
      updateHeader();
      toast("Signed out.");
      renderMyMaps();
    });

    $("btnAdminRefresh").addEventListener("click", renderAdmin);
  }

  async function boot() {
    bindStaticEvents();
    await S.init();
    updateModeBanner();

    try {
      state.user = await S.getCurrentUser();
      if (state.user) {
        var pendingConsent = S.consumePendingConsent();
        if (pendingConsent !== null) {
          await S.syncProfileAfterSignIn(state.user, pendingConsent);
          S.logEvent("signin_completed", null, { mode: S.getMode() }, state.user);
        }
      }
    } catch (e) {
      console.warn("Session check error:", e);
    }

    updateHeader();

    // Always honor direct #admin / #my-maps routes and live hash changes
    function handleHashRoute() {
      if (window.location.hash === "#admin") {
        showView("admin");
        renderAdmin();
        return true;
      }
      if (window.location.hash === "#my-maps") {
        showView("my-maps");
        renderMyMaps();
        return true;
      }
      return false;
    }

    window.addEventListener("hashchange", handleHashRoute);

    // Check if returning user has an incomplete draft
    var draft = S.loadDraft();
    if (hasMeaningfulDraft(draft)) {
      $("btnResumeDraft").hidden = false;
    }

    if (handleHashRoute()) {
      S.logEvent("page_view", null, { path: window.location.pathname + window.location.hash }, state.user);
      return;
    }

    // If returning right after Supabase OAuth/Magic Link redirect with a full draft, save & reveal!
    if (
      hasMeaningfulDraft(draft) &&
      state.user &&
      draft.stepIndex === 7 &&
      draft.answers &&
      draft.answers.q8Goal
    ) {
      state.answers = Object.assign(emptyAnswers(), draft.answers);
      var autoResult = E.generateMap(state.answers);
      try {
        var saved = await S.saveMap(autoResult, state.user, draft.editingMapId || null);
        state.editingMapId = saved && saved.id ? saved.id : null;
        renderFullResult(autoResult, false);
        showView("result");
        toast("Welcome back — your VALUE MAP is saved!");
        S.logEvent("result_viewed", 8, { total: autoResult.total, post_auth: true }, state.user);
        return;
      } catch (err) {
        console.warn("Auto-save after sign-in failed:", err);
      }
    }

    S.logEvent("page_view", null, { path: window.location.pathname }, state.user);
  }

  boot();
})();
