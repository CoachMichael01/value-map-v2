/* VALUE MAP — Main UI Controller
 * Connects Landing, 10-Question Value Session, Teaser, Auth Gate, Full Result, My VALUE MAPS, and Admin.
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
      q9Price: "",
      q9Note: "",
      q10Hours: "",
      q10Note: "",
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

  function currentChecklist(result) {
    if (!result) return {};
    try { return JSON.parse(localStorage.getItem(checklistKey(result)) || "{}"); } catch (e) { return {}; }
  }
  // Stash everything needed to restore the exact result after an auth redirect.
  // Called before EVERY Google/magic-link sign-in entry point.
  function stashPendingAuth(intent) {
    var result = state.currentResult || null;
    var answers = (result && result.answers) ? result.answers : state.answers;
    // If answers are complete but no result yet, generate so return lands on result.
    if (!result && answers && answers.q1 && answers.q8Goal && answers.q10Hours) {
      try { result = E.generateMap(answers); state.currentResult = result; } catch (e) {}
    }
    persistDraft();
    return S.savePendingAuth({
      intent: intent || (result ? "save-result" : "sign-in"),
      answers: answers,
      result: result,
      checklist: result ? currentChecklist(result) : {},
      checklistKey: result ? checklistKey(result) : null,
      editingMapId: state.editingMapId || null,
      stepIndex: state.stepIndex,
      view: state.view,
    });
  }
  async function restorePendingAuth(pending) {
    if (!pending || !pending.answers) return false;
    state.answers = Object.assign(emptyAnswers(), pending.answers);
    state.editingMapId = pending.editingMapId || null;
    var result = pending.result && pending.result.total !== undefined
      ? pending.result
      : E.generateMap(state.answers);
    state.currentResult = result;
    // Restore checklist ticks exactly as left.
    if (pending.checklist && Object.keys(pending.checklist).length) {
      try {
        localStorage.setItem(pending.checklistKey || checklistKey(result), JSON.stringify(pending.checklist));
      } catch (e) {}
    }
    persistDraft();
    var savedOk = false;
    try {
      var saved = await S.saveMap(result, state.user, state.editingMapId);
      if (saved && saved.id) state.editingMapId = saved.id;
      savedOk = true;
    } catch (err) {
      console.warn("Save after sign-in failed; keeping pending map on device:", err);
    }
    // Clear pending only after cloud/My Maps save succeeds; otherwise keep for retry.
    if (savedOk) S.clearPendingAuth();
    renderFullResult(result, false);
    showView("result");
    toast(savedOk ? "Welcome back — your VALUE MAP is saved!" : "Welcome back — your map is here; saving will retry.");
    if (savedOk) S.logEvent("map_saved", 10, { total: result.total, post_auth: true }, state.user);
    S.logEvent("result_viewed", 10, { total: result.total, post_auth: true, saved: savedOk }, state.user);
    return true;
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
        a.q8Goal ||
        a.q9Price ||
        a.q10Hours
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
      var choiceKey = q.id === "q7" ? "q7Choice" : q.id === "q9" ? "q9Price" : q.id === "q10" ? "q10Hours" : "q8Goal";
      var noteKey = q.id === "q7" ? "q7Note" : q.id === "q9" ? "q9Note" : q.id === "q10" ? "q10Note" : "q8Note";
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
      var cKey2 = q.id === "q7" ? "q7Choice" : q.id === "q9" ? "q9Price" : q.id === "q10" ? "q10Hours" : "q8Goal";
      var nKey2 = q.id === "q7" ? "q7Note" : q.id === "q9" ? "q9Note" : q.id === "q10" ? "q10Note" : "q8Note";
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
      if (!a.q8Goal) return "Please choose what you want most in the next 90 days.";
    } else if (q.id === "q9") {
      if (!a.q9Price) return "Please pick what you have charged, or would charge.";
    } else if (q.id === "q10") {
      if (!a.q10Hours) return "Please pick your real capacity this week.";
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
        S.logEvent("map_saved", 10, { total: result.total }, state.user);
        toast("VALUE MAP saved to your account.");
      } catch (err) {
        toast(err.message || "Could not save right now; showing your result.");
      }
      renderFullResult(result, false);
      showView("result");
      S.logEvent("result_viewed", 10, { total: result.total }, state.user);
      return;
    }

    // Not signed in => show teaser + sign-in to unlock
    $("teaserTotal").textContent = String(result.total);
    $("teaserHeadline").textContent = result.headline;
    $("teaserProofGap").textContent = result.proofGapShort;
    var notice = $("teaserAuthNotice");
    notice.hidden = true;
    showView("teaser");
    S.logEvent("teaser_viewed", 10, { total: result.total }, state.user);
    S.logEvent("map_completed", 10, { total: result.total, gap: result.priority && result.priority.stage, archetype: result.archetype || result.headline }, state.user);
  }

  // --- FULL RESULT ---
  function checklistKey(r){return "vm5-check-"+(r.total)+"-"+String(r.skillLabel||"").toLowerCase().replace(/[^a-z0-9]+/g,"-");}
  function loadChecks(r){try{return JSON.parse(localStorage.getItem(checklistKey(r))||"{}");}catch(e){return{};}}
  function waLink(text){var num=String(CFG.WHATSAPP_NUMBER||"2347032918904").replace(/\D/g,"");return "https://wa.me/"+num+"?text="+encodeURIComponent(text);}
  var VM_LOGO='<svg class="vm-logo vm-logo-dial" viewBox="0 0 64 64" role="img" aria-label="VALUE MAP logo" xmlns="http://www.w3.org/2000/svg"><rect width="64" height="64" rx="15" fill="#590817"/><rect x="1.5" y="1.5" width="61" height="61" rx="14" fill="none" stroke="#C9A24B" stroke-opacity=".55" stroke-width="2"/><path d="M30 49V15l10 17 10-17v34" fill="none" stroke="#FFF8EB" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 15l12 34L33 15" fill="none" stroke="#590817" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 15l12 34L33 15" fill="none" stroke="#C9A24B" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="M40 32l10-17v34" fill="none" stroke="#590817" stroke-width="9.5" stroke-linecap="round"/><path d="M40 32l10-17v34" fill="none" stroke="#FFF8EB" stroke-width="6" stroke-linecap="round"/></svg>';
  function renderResultMarkup(r) {
    var d=r.diagnosis||{};
    var pct=Math.round(r.total/50*100);
    var circ=2*Math.PI*52, dash=(pct/100*circ).toFixed(1);
    var stageRows=r.stages.map(function(s){
      var cls=s.score>=7?"strong":s.score>=4?"mid":"low";
      return '<div class="v5-stage"><div class="v5-stage-top"><strong>'+escapeHtml(s.name)+'</strong><span class="v5-band '+cls+'">'+escapeHtml(s.band||"")+' · '+s.score+'/10</span></div>'
      +'<div class="score-bar"><div class="score-bar-fill '+cls+'" style="width:'+(s.score*10)+'%"></div></div>'
      +'<p><em>'+escapeHtml(s.meaning||"")+'</em><br>'+escapeHtml(s.reason)+'<br><strong>Fix:</strong> '+escapeHtml(s.fix||"")+'</p></div>';
    }).join("");
    function diagCard(label,title,body){return '<article class="v5-diag"><span>'+escapeHtml(label)+'</span><h3>'+escapeHtml(title)+'</h3><p>'+escapeHtml(body||"")+'</p></article>';}
    var inclusions=(r.firstOffer.inclusions||[]).map(function(i){return "<li>"+escapeHtml(i)+"</li>";}).join("");
    var checks=loadChecks(r),doneCount=0,totalTasks=0;
    var plan=(r.sevenDayPlan||[]).map(function(day){
      var tasks=day.tasks.map(function(t,ti){var id="d"+day.day+"-"+ti;totalTasks++;var on=checks[id]?" checked":"";if(checks[id])doneCount++;
        return '<label class="day-task"><input type="checkbox" data-check="'+id+'"'+on+'><span>'+escapeHtml(t)+'</span></label>';}).join("");
      return '<article class="v5-day"><div class="v5-day-num"><span>Day</span><strong>'+day.day+'</strong><small>'+escapeHtml(day.minutes)+'</small></div><div class="v5-day-body">'
      +'<h3>'+escapeHtml(day.mission)+'</h3><p class="v5-objective">'+escapeHtml(day.objective||"")+'</p>'+tasks
      +'<div class="v5-script"><span>Say / send this</span><p>'+escapeHtml(day.script||"")+'</p></div>'
      +'<p class="day-meta"><strong>Output:</strong> '+escapeHtml(day.output)+'<br><strong>Success metric:</strong> '+escapeHtml(day.metric||day.doneWhen)+'<br><strong>Done when:</strong> '+escapeHtml(day.doneWhen)+'</p>'
      +'<p class="v5-stuck"><strong>If stuck:</strong> '+escapeHtml(day.stuck||"")+'</p></div></article>';
    }).join("");
    var thirty=(r.thirtyDayPlan||[]).map(function(w,i){
      return '<div class="v5-week'+(i>0?' locked':'')+'"><span>'+escapeHtml(w.week)+(i>0?' · guided':' · free')+'</span><p>'+escapeHtml(w.focus)+'</p>'+(i>0?'<small>Unlocked in clinic / audit / mentorship</small>':'')+'</div>';
    }).join("");
    var ladder=(r.revenueLadder||[]).map(function(x,i){
      var href=x.url||waLink("Hello Coach Michael, I completed my VALUE MAP ("+r.total+"/50). I want to enquire about "+x.title+" ("+x.price+"). My #1 gap: "+r.priority.stage+".");
      return '<article class="v5-rung'+(x.recommended?' recommended':'')+'"><div class="v5-rung-step">'+(i+1)+' · '+escapeHtml(x.step)+(x.recommended?' <b>Recommended for you</b>':'')+'</div>'
      +'<h3>'+escapeHtml(x.title)+'</h3><div class="v5-price">'+escapeHtml(x.price)+'</div><p>'+escapeHtml(x.detail)+'</p>'
      +'<a class="btn '+(x.recommended?'btn-primary':'btn-outline')+' btn-block" data-ladder="'+escapeHtml(x.kind)+'" target="_blank" rel="noopener noreferrer" href="'+escapeHtml(href)+'">'+escapeHtml(x.cta)+'</a></article>';
    }).join("");
    var snapshot='<section class="v5-hero"><div class="v5-hero-top"><span class="result-badge">Your Value Session · VALUE MAP</span></div>'
      +'<div class="v5-hero-grid"><div class="v5-dial" role="img" aria-label="Score '+r.total+' out of 50"><span class="dial-logo">'+VM_LOGO+'</span><svg class="dial-ring" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" class="v5-dial-bg"/><circle cx="60" cy="60" r="52" class="v5-dial-fill" stroke-dasharray="'+dash+' '+circ.toFixed(1)+'"/></svg><div><strong>'+r.total+'</strong><span>/ 50</span><small>'+pct+'% packaged value</small></div></div>'
      +'<div><h1>'+escapeHtml(r.archetype||r.headline)+'</h1><p class="v5-statement">“'+escapeHtml(r.valueStatement)+'”</p>'
      +'<div class="v5-hero-chips"><span>#1 gap: <b>'+escapeHtml(r.priority.stage)+' '+r.priority.score+'/10</b></span><span>Pricing <b>'+(r.pricingScore||"—")+'/10</b></span><span>Capacity <b>'+(r.capacityScore||"—")+'/10</b></span><span>AI risk <b>'+escapeHtml(r.aiRisk.level)+'</b></span></div>'
      +'<p class="v5-verdict"><strong>Consultant verdict — Coach Michael:</strong> '+escapeHtml(r.priority.title)+' — '+escapeHtml(d.moneyLeak||r.priority.reason)+'</p></div></div></section>';
    var tabs='<div class="vm-tabs" role="tablist"><button type="button" class="vm-tab active" data-tab="map">1 · My Map</button><button type="button" class="vm-tab" data-tab="offer">2 · First Offer</button><button type="button" class="vm-tab" data-tab="plan">3 · 7-Day Plan</button><button type="button" class="vm-tab" data-tab="next">4 · Next Step</button></div>';
    var tabMap='<div class="vm-panel" data-panel="map"><div class="v5-section-head"><span>Diagnosis</span><h2>Why you are not paid yet — and what is already valuable</h2></div>'
      +'<div class="v5-diag-grid">'
      +diagCard("What you have","Your asset",d.whatYouHave)
      +diagCard("Evidence strength",d.evidenceStrength||"Evidence",d.evidenceDetail)
      +diagCard("Buyer urgency","Who should pay first",d.buyerUrgency+" "+r.firstBuyer)
      +diagCard("Packaging diagnosis","Can they buy it?",d.packagingDiagnosis)
      +diagCard("Pricing diagnosis","Can you charge?",d.pricingDiagnosis)
      +diagCard("Money leak","Where income escapes",d.moneyLeak)
      +'</div><div class="card v5-opportunity"><p class="section-label">Opportunity value logic</p><p>'+escapeHtml(d.opportunityLogic||"")+'</p><p class="v5-capacity">'+escapeHtml(d.capacityDiagnosis||"")+'</p></div>'
      +'<div class="card"><p class="section-label">5-stage diagnosis</p>'+stageRows+'</div>'
      +'<div class="card v5-ai"><p class="section-label">AI Half-Life</p><span class="pill-risk '+escapeHtml(r.aiRisk.cssClass)+'">'+escapeHtml(r.aiRisk.level)+' risk</span><p><strong>AI can copy:</strong> '+escapeHtml(r.aiRisk.copyable)+'<br><strong>Your human edge:</strong> '+escapeHtml(r.aiRisk.humanEdge)+'</p><p>'+escapeHtml(r.aiRisk.reason)+'</p></div></div>';
    var tabOffer='<div class="vm-panel" data-panel="offer" hidden><div class="v5-section-head"><span>Your first paid door</span><h2>One offer. One buyer. One pilot price.</h2></div>'
      +'<article class="v5-offer"><div class="v5-offer-top"><span>7-day pilot offer</span><span>2 pilot places</span></div><h2>'+escapeHtml(r.firstOffer.title)+'</h2>'
      +'<p class="v5-promise">'+escapeHtml(r.firstOffer.promise||r.firstOffer.summary)+'</p>'
      +'<div class="v5-offer-grid"><div><span>For whom</span><p>'+escapeHtml(r.firstOffer.buyer||"")+'</p></div><div><span>Painful problem</span><p>'+escapeHtml(r.firstOffer.problem||"")+'</p></div><div><span>Format</span><p>'+escapeHtml(r.firstOffer.format||"7-day pilot")+'</p></div><div><span>Proof box</span><p>'+escapeHtml(r.firstOffer.proofBox||"")+'</p></div></div>'
      +'<div class="v5-price-box"><div><span>Pilot price</span><strong>'+escapeHtml(r.firstOffer.pilotPrice||"")+'</strong></div><div><span>Anchor after proof</span><strong>'+escapeHtml(r.firstOffer.anchorPrice||"")+'</strong></div><p>'+escapeHtml(r.firstOffer.priceLogic||r.firstOffer.pilotReason||"")+'</p></div>'
      +'<div class="v5-incl"><div><h3>Included</h3><ul class="detail-list">'+inclusions+'</ul></div><div><h3>Not included</h3><p>'+escapeHtml(r.firstOffer.notIncluded||"")+'</p></div></div>'
      +'<div class="v5-script big"><span>Exact buyer invitation — copy, personalise name, send</span><p>'+escapeHtml(r.firstOffer.invitation||"")+'</p></div>'
      +'<div class="v5-script"><span>If they say “too expensive / let me think”</span><p>'+escapeHtml(r.firstOffer.objection||"")+'</p></div>'
      +'<p class="v5-payment"><strong>Payment / booking path:</strong> '+escapeHtml(r.firstOffer.paymentPath||"")+'</p></article></div>';
    var tabPlan='<div class="vm-panel" data-panel="plan" hidden><div class="v5-section-head"><span>Execution</span><h2>7 days to a real yes/no from real buyers</h2></div>'
      +'<div class="card"><div class="progress-track"><div class="progress-fill" id="planProgressFill" style="width:'+(totalTasks?Math.round(doneCount/totalTasks*100):0)+'%"></div></div><p id="planProgressText" class="v5-progress-text">'+doneCount+' of '+totalTasks+' tasks done · saved on this device</p>'+plan+'</div>'
      +'<div class="card v5-thirty"><p class="section-label">After Day 7 — your 30-Day Plan</p><div class="v5-weeks">'+thirty+'</div><p>Week 1 is free in this map. Weeks 2–4 are where judgement matters: delivery review, price raise, buyer objections. That is clinic, audit and mentorship territory — see Next Step.</p></div></div>';
    var tabNext='<div class="vm-panel" data-panel="next" hidden><div class="v5-section-head"><span>Revenue ladder</span><h2>Every door is visible. One is recommended for your gap.</h2></div>'
      +'<p class="v5-ladder-intro">Your free map is complete — nothing essential is hidden. Paid steps buy judgement a template cannot give: your price, proof box and buyer messages reviewed live, one to one.</p>'
      +'<div class="v5-ladder">'+ladder+'</div>'
      +'<div class="v5-sponsor"><span>Sponsor view</span><strong>Free map → Book ₦5,000 → Clinic ₦10,000 → Audit ₦25,000 → Mentorship</strong><p>A revenue-generating funnel, not a free quiz: each rung solves the next gap. Cohort insight for partners — score bands, top gaps, pricing confidence and Day-7 completion, reported in anonymised aggregate only.</p></div></div>';
    var shareCard='<section class="v6-share-card" aria-label="VALUE MAP share card"><div class="v6-share-brand">'+VM_LOGO+'<div><span>VALUE MAP</span><small>Your Value Session</small></div></div><div class="v6-share-score"><strong>'+r.total+'</strong><span>/50 · '+pct+'% packaged value</span></div><h3>'+escapeHtml(r.archetype||r.headline)+'</h3><p><strong>#1 gap:</strong> '+escapeHtml(r.priority.stage)+' '+r.priority.score+'/10 · <strong>First offer:</strong> '+escapeHtml(r.firstOffer.title)+'</p><p class="v6-share-next"><strong>Next step:</strong> '+escapeHtml((r.nextStep||{}).title||"")+'</p><small>Discover what you know. See what it could become. · myvaluemap.pages.dev</small></section>';
    return snapshot+tabs+tabMap+tabOffer+tabPlan+tabNext+shareCard;
  }
  function bindResultTabs(r){
    var root=$("resultContent"); if(!root) return;
    root.querySelectorAll(".vm-tab").forEach(function(btn){btn.addEventListener("click",function(){
      root.querySelectorAll(".vm-tab").forEach(function(b){b.classList.remove("active");}); btn.classList.add("active");
      root.querySelectorAll(".vm-panel").forEach(function(pn){pn.hidden=pn.getAttribute("data-panel")!==btn.getAttribute("data-tab");});
    });});
    root.querySelectorAll("[data-check]").forEach(function(box){box.addEventListener("change",function(){
      var checks=loadChecks(r); checks[box.getAttribute("data-check")]=box.checked;
      try{localStorage.setItem(checklistKey(r),JSON.stringify(checks));}catch(e){}
      var all=root.querySelectorAll("[data-check]");var done=0;all.forEach(function(b){if(b.checked)done++;});
      var fill=$("planProgressFill"),txt=$("planProgressText");
      if(fill)fill.style.width=(all.length?Math.round(done/all.length*100):0)+"%";
      if(txt)txt.textContent=done+" of "+all.length+" tasks done · saved on this device";
    });});
    var cta=$("btnNextStepCta");
    if(cta && r.nextStep && r.nextStep.kind==="audit"){cta.href=E.buildAuditWhatsAppUrl(r,CFG.WHATSAPP_NUMBER);}
    root.querySelectorAll("[data-ladder]").forEach(function(a){
      a.addEventListener("click",function(){
        var kind=a.getAttribute("data-ladder");
        S.logEvent("ladder_click",null,{kind:kind,total:r.total,gap:r.priority&&r.priority.stage},state.user);
        if(kind==="clinic")S.logEvent("clinic_click",null,{total:r.total},state.user);
        if(kind==="audit")S.logEvent("audit_whatsapp_click",null,{source:"ladder"},state.user);
        if(kind==="mentorship")S.logEvent("mentorship_click",null,{total:r.total},state.user);
        if(kind==="book1"||kind==="book2")S.logEvent("book_click",null,{book:kind,source:"ladder"},state.user);
        if(S.recordLead)S.recordLead(kind,state.user);
      });
    });
  }

  function renderFullResult(result, isAnonymous) {
    state.currentResult = result;
    state.unlockedAnonymously = Boolean(isAnonymous && !state.user);
    $("resultContent").innerHTML = renderResultMarkup(result);
    bindResultTabs(result);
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
      '<button type="submit" class="btn btn-maroon btn-block" style="margin-top:14px">Send free sign-in link</button>' +
      "</form>" +
      '<div id="modalAuthNotice" class="status-notice" hidden></div>';

    openModal(state.currentResult ? "Save my map" : "Sign in free", html);

    $("modalGoogleBtn").addEventListener("click", async function () {
      stashPendingAuth(state.currentResult ? "save-result" : "sign-in");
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
      stashPendingAuth(state.currentResult ? "save-result" : "sign-in");
      S.logEvent("signin_started", null, { provider: "magic_link" }, state.user);
      try {
        var res = await S.signInWithMagicLink(email, consent);
        if (res.user) {
          state.user = res.user;
          updateHeader();
          S.logEvent("signin_completed", null, { mode: S.getMode() }, state.user);
          if (state.currentResult) {
            await S.saveMap(state.currentResult, state.user, state.editingMapId);
            S.clearPendingAuth();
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
          meaning: regenerated.stages[idx].meaning,
          fix: regenerated.stages[idx].fix,
          band: regenerated.stages[idx].band,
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
        '<h2 style="margin:0 0 6px;font-size:1.15rem;color:var(--maroon)">Sign in to view your saved maps</h2>' +
        '<p style="margin:0 0 14px;font-size:14.5px;color:var(--text-muted)">' +
        "Your saved VALUE MAPS stay linked to your account so you can return anytime from any device.</p>" +
        '<button type="button" class="btn btn-maroon btn-sm" id="myMapsSignInBtn">Sign in free</button>' +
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
          '<h2 style="margin:0 0 6px;font-size:1.15rem;color:var(--maroon)">No saved maps yet</h2>' +
          '<p style="margin:0 0 14px;font-size:14.5px;color:var(--text-muted)">' +
          "Complete the 10 short questions to generate and save your first VALUE MAP.</p>" +
          '<button type="button" class="btn btn-primary btn-sm" id="emptyStartBtn">Start my map — free, 4 minutes</button>' +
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
            '<h2 style="margin:2px 0 4px;font-size:1.08rem;color:var(--maroon)">' +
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
            '<button type="button" class="btn btn-maroon btn-sm" data-view-map="' +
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
        '<h2 style="margin:0 0 6px;color:var(--maroon);font-size:1.2rem">Admin sign-in required</h2>' +
        '<p style="margin:0 0 14px;color:var(--text-muted);font-size:14.5px">' +
        "This page is restricted to the VALUE MAP admin account.</p>" +
        '<button type="button" class="btn btn-maroon btn-sm" id="adminSignInBtn">Sign in</button>' +
        "</div>";
      $("adminSignInBtn").addEventListener("click", function () {
        showAuthModal("Sign in with the admin email to access Admin.");
      });
      return;
    }

    if (!state.user.isAdmin) {
      box.innerHTML =
        '<div class="status-notice err">' +
        "<strong>Access denied.</strong> Your account (" +
        escapeHtml(state.user.email) +
        ") does not have admin permissions. Normal users cannot view admin metrics or other people's maps." +
        "</div>";
      return;
    }

    box.innerHTML = '<div class="card">Loading analytics…</div>';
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

  function maskEmail(email) {
    var e = String(email || "");
    var at = e.indexOf("@");
    if (at < 1) return "—";
    return e.slice(0, 1) + "***" + e.slice(at);
  }
  function topCounts(items, keyFn, limit) {
    var counts = {};
    items.forEach(function (it) {
      var k = keyFn(it);
      if (k) counts[k] = (counts[k] || 0) + 1;
    });
    return Object.keys(counts)
      .sort(function (a, b) { return counts[b] - counts[a]; })
      .slice(0, limit || 5)
      .map(function (k) { return { label: k, count: counts[k] }; });
  }
  function barList(title, rows) {
    var max = rows.length ? rows[0].count : 1;
    return '<div class="card"><h3 style="margin:0 0 10px">' + escapeHtml(title) + "</h3>" +
      (rows.length ? rows.map(function (r) {
        return '<div style="display:flex;align-items:center;gap:8px;margin:6px 0;font-size:13.5px">' +
          '<span style="flex:0 0 42%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + escapeHtml(r.label) + "</span>" +
          '<span style="flex:1;background:var(--cream,#FFF8EB);border-radius:6px;overflow:hidden"><span style="display:block;height:12px;background:var(--gold,#C9A24B);width:' + Math.round((r.count / max) * 100) + '%"></span></span>' +
          "<strong>" + r.count + "</strong></div>";
      }).join("") : '<p style="color:var(--text-muted);margin:0">No data yet.</p>') + "</div>";
  }

  function drawAdminUI() {
    var box = $("adminContent");
    var data = state.adminData;
    if (!data) return;
    var profiles = data.profiles || [], maps = data.maps || [],
        events = data.events || [], leads = data.leads || [];
    if (state.adminExcludeTest && data.mode === "supabase") {
      profiles = profiles.filter(function (x) { return !x.is_test; });
      maps = maps.filter(function (x) { return !x.is_test; });
      events = events.filter(function (x) { return !x.is_test; });
    }
    var now = Date.now(), DAY = 86400000;
    var since = function (rows, ms) {
      return rows.filter(function (r) { return now - new Date(r.created_at).getTime() <= ms; }).length;
    };
    var evSince = function (name, ms) {
      return events.filter(function (e) {
        return e.event_name === name && now - new Date(e.created_at).getTime() <= ms;
      }).length;
    };
    var countEvent = function (name) {
      return events.filter(function (e) { return e.event_name === name; }).length;
    };
    var ladderKind = function (kind) {
      return events.filter(function (e) {
        return e.event_name === "ladder_click" && e.meta && e.meta.kind === kind;
      }).length;
    };
    var started = countEvent("start_map");
    var completed = countEvent("map_completed") || countEvent("teaser_viewed");
    var signIns = countEvent("signin_completed");
    var savedMaps = maps.length;
    var pct = function (a, b) { return b ? Math.round((a / b) * 100) + "%" : "—"; };
    var avgScore = maps.length
      ? (maps.reduce(function (a, m) { return a + (m.total_score || 0); }, 0) / maps.length).toFixed(1)
      : "—";
    var bands = topCounts(maps, function (m) {
      var t = m.total_score || 0;
      return t <= 15 ? "0–15 Starting" : t <= 25 ? "16–25 Promising" : t <= 35 ? "26–35 Packaging" : "36–50 Buyable";
    }, 4);
    var gaps = topCounts(maps, function (m) {
      return (m.priority && m.priority.stage) || null;
    }, 5);
    var archetypes = topCounts(maps, function (m) { return m.headline || null; }, 5);
    var funnel = [
      { label: "Page views", count: countEvent("page_view") },
      { label: "Started map", count: started },
      { label: "Completed map", count: completed },
      { label: "Signed in", count: signIns },
      { label: "Saved map", count: savedMaps },
      { label: "Shared", count: countEvent("share_click") },
      { label: "Ladder click", count: countEvent("ladder_click") },
    ];
    var profileById = {};
    profiles.forEach(function (pr) { profileById[pr.id] = pr; });

    var q = state.adminSearch.trim().toLowerCase();
    var filteredMaps = maps.filter(function (m) {
      if (!q) return true;
      var pr = profileById[m.user_id] || {};
      return [pr.name || "", pr.email || "", m.headline || "", m.proof_gap || ""]
        .join(" ").toLowerCase().indexOf(q) !== -1;
    }).slice(0, 50);

    var rowsHtml = filteredMaps.length ? filteredMaps.map(function (m) {
      var pr = profileById[m.user_id] || {};
      return "<tr><td><strong>" + escapeHtml(pr.name || "—") + "</strong><br/><span style='color:var(--text-muted);font-size:12px'>" +
        escapeHtml(maskEmail(pr.email)) + "</span></td><td>" + formatDate(m.created_at) +
        "</td><td><strong>" + escapeHtml(m.total_score) + "/50</strong></td><td>" +
        escapeHtml(m.headline || "") + "</td><td>" +
        escapeHtml((m.priority && m.priority.stage) || "") + "</td><td>" +
        ((pr.marketing_consent) ? "Yes" : "No") + "</td></tr>";
    }).join("") : '<tr><td colspan="6" style="text-align:center;color:var(--text-muted);padding:18px">No saved maps yet.</td></tr>';

    var recentUsers = profiles.slice(0, 10).map(function (pr) {
      return "<tr><td><strong>" + escapeHtml(pr.name || "—") + "</strong><br/><span style='color:var(--text-muted);font-size:12px'>" +
        escapeHtml(maskEmail(pr.email)) + "</span></td><td>" + formatDate(pr.created_at) +
        "</td><td>" + (pr.last_sign_in_at ? formatDate(pr.last_sign_in_at) : "—") +
        "</td><td>" + (pr.marketing_consent ? "Yes" : "No") + "</td></tr>";
    }).join("") || '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:14px">No sign-ins yet.</td></tr>';

    var leadRows = leads.slice(0, 20).map(function (l) {
      var pr = profileById[l.user_id] || {};
      return "<tr><td>" + escapeHtml(l.interest_type) + "</td><td>" +
        escapeHtml(maskEmail(pr.email)) + "</td><td>" + formatDate(l.created_at) +
        "</td><td>" + escapeHtml(l.follow_up_status || "new") + "</td></tr>";
    }).join("") || '<tr><td colspan="4" style="text-align:center;color:var(--text-muted);padding:14px">No leads yet — ladder clicks by signed-in users appear here.</td></tr>';

    box.innerHTML =
      (data.mode === "local"
        ? '<div class="status-notice warn" style="margin-bottom:12px"><strong>Local preview data only</strong> — not live production numbers.</div>' : "") +
      (data.leadsWarning
        ? '<div class="status-notice warn" style="margin-bottom:12px">Leads table not readable yet — run supabase-admin-v12.sql in Supabase SQL Editor.</div>' : "") +
      '<div class="stats-grid">' +
      statCard("Users (today / 7d / total)", since(profiles, DAY) + " / " + since(profiles, 7 * DAY) + " / " + profiles.length) +
      statCard("Started (7d / total)", evSince("start_map", 7 * DAY) + " / " + started) +
      statCard("Completed (7d / total)", (evSince("map_completed", 7 * DAY) || evSince("teaser_viewed", 7 * DAY)) + " / " + completed) +
      statCard("Saved maps", savedMaps) +
      statCard("Completion %", pct(completed, started)) +
      statCard("Sign-in % of completed", pct(signIns, completed)) +
      statCard("Avg score /50", avgScore) +
      statCard("Leads", leads.length) +
      "</div>" +
      '<div class="stats-grid">' +
      statCard("Book clicks", countEvent("book_click")) +
      statCard("Clinic clicks", countEvent("clinic_click") || ladderKind("clinic")) +
      statCard("Audit clicks", countEvent("audit_whatsapp_click")) +
      statCard("Mentorship clicks", countEvent("mentorship_click") || ladderKind("mentorship")) +
      statCard("Shares", countEvent("share_click")) +
      statCard("Ladder clicks (7d)", evSince("ladder_click", 7 * DAY)) +
      "</div>" +
      barList("Funnel (all time)", funnel) +
      barList("Score bands (saved maps)", bands) +
      barList("Top #1 gaps", gaps) +
      barList("Top archetypes / headlines", archetypes) +
      '<div class="card"><div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-bottom:12px">' +
      '<input type="search" id="adminSearchInput" class="input" style="max-width:340px" placeholder="Search name, email, headline…" value="' + escapeHtml(state.adminSearch) + '" />' +
      '<label class="checkbox-row" style="margin:0"><input type="checkbox" id="adminExcludeTestChk" ' +
      (state.adminExcludeTest ? "checked" : "") + " /><span>Exclude test records</span></label></div>" +
      '<h3 style="margin:0 0 8px">Recent saved maps (privacy-minimal)</h3>' +
      '<div class="table-scroll"><table class="admin-table"><thead><tr><th>User</th><th>Date</th><th>Score</th><th>Headline</th><th>#1 gap</th><th>Consent</th></tr></thead><tbody>' +
      rowsHtml + "</tbody></table></div></div>" +
      '<div class="card"><h3 style="margin:0 0 8px">Recent sign-ins</h3>' +
      '<div class="table-scroll"><table class="admin-table"><thead><tr><th>User</th><th>Joined</th><th>Last sign-in</th><th>Consent</th></tr></thead><tbody>' +
      recentUsers + "</tbody></table></div></div>" +
      '<div class="card"><h3 style="margin:0 0 8px">Leads — ladder intent</h3>' +
      '<div class="table-scroll"><table class="admin-table"><thead><tr><th>Interest</th><th>User</th><th>Date</th><th>Status</th></tr></thead><tbody>' +
      leadRows + "</tbody></table></div>" +
      '<p style="margin:10px 0 0;font-size:12.5px;color:var(--text-muted)">Emails masked in lists. Full records stay in Supabase Table Editor, owner account only.</p></div>';

    $("adminSearchInput").addEventListener("input", function (e) {
      state.adminSearch = e.target.value; drawAdminUI();
      var inp = $("adminSearchInput"); inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    });
    $("adminExcludeTestChk").addEventListener("change", function (e) {
      state.adminExcludeTest = e.target.checked; drawAdminUI();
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
    S.logEvent("share_click", null, { channel: "copy" }, state.user);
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
        "<li>Sign in once with your admin email, then run the 1-line admin SQL at the bottom of <code>supabase-schema.sql</code>.</li>" +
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

    var _fal=$("footerAdminLink"); if(_fal) _fal.addEventListener("click", function (e) {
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
        state.stepIndex = Math.min(E.QUESTIONS.length - 1, Math.max(0, d.stepIndex || 0));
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
      stashPendingAuth("save-result");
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
      stashPendingAuth("save-result");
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
            S.clearPendingAuth();
          }
          toast(res.message);
          renderFullResult(state.currentResult, false);
          showView("result");
          S.logEvent("result_viewed", 10, { total: state.currentResult.total }, state.user);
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
      S.logEvent("result_viewed", 10, { total: state.currentResult.total, anonymous: true }, null);
    });

    // Result actions
    $("btnCopyMap").addEventListener("click", function () {
      if (state.currentResult) copyResult(state.currentResult);
    });

    $("btnShareWhatsApp").addEventListener("click", function () {
      S.logEvent("whatsapp_share", null, { source: "result" }, state.user);
      S.logEvent("share_click", null, { channel: "whatsapp" }, state.user);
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

    var _pb=$("btnPrintMap"); if(_pb) _pb.addEventListener("click",function(){window.print();});
    $("btnResultMyMaps").addEventListener("click", function () {
      showView("my-maps");
      renderMyMaps();
    });

    $("btnResultSignIn").addEventListener("click", function () {
      showAuthModal("Save my map — sign in free and return to this exact result anytime.");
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

    // Returning after Google/magic-link redirect: restore exact pending result,
    // no refill. Pending was stashed before sign-in (answers+result+checklist).
    var pendingAuth = S.loadPendingAuth();
    if (state.user && pendingAuth && pendingAuth.answers && (pendingAuth.result || pendingAuth.answers.q10Hours)) {
      if (await restorePendingAuth(pendingAuth)) return;
    }
    // Legacy draft fallback (10 questions => stepIndex 9, was wrongly 7).
    if (
      hasMeaningfulDraft(draft) &&
      state.user &&
      draft.answers &&
      draft.answers.q8Goal &&
      draft.answers.q10Hours
    ) {
      var legacy = { answers: draft.answers, editingMapId: draft.editingMapId || null, checklist: {} };
      if (await restorePendingAuth(legacy)) return;
    }

    S.logEvent("page_view", null, { path: window.location.pathname }, state.user);
  }

  boot();
})();
