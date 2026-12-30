/* VALUE MAP — Personalized Scoring & Result Engine
 * Pure JavaScript module: runs in browser (window.ValueMapEngine) AND Node.js (module.exports).
 * Implements all live-test fixes:
 *   1. Honest scoring ("nothing packaged" => Package 0–2; "no proof" => Develop 1–3; Multiply never highest when early-stage).
 *   2. Honest AI Half-Life risk (most of whole task => High; generic part only => Moderate / Low-Moderate).
 *   3. Priority from lowest relevant stage (never tells a high-proof user "Fix Your Biggest Proof Gap").
 *   4. Short clean Offer Title derived from skill + buyer + outcome (never dumps raw Q1 text).
 *   5. Natural, personalized sentences across every field — zero generic copy-paste output.
 *   6. Readiness-adapted 5 ordered next moves doable this week.
 */
(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.ValueMapEngine = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  var QUESTIONS = [
    {
      id: "q1",
      step: 1,
      stage: "Discover",
      type: "text",
      title: "What knowledge, skill, experience, or idea do people already ask you for?",
      help: "Be specific. Name the real thing colleagues, friends, or clients turn to you for.",
      placeholder:
        "e.g. Improving secondary school exam pass rates and coaching teachers",
      chips: [
        "School administration & teacher coaching",
        "Phone video editing for social media",
        "Business bookkeeping & cashflow setup",
        "Career CV & interview preparation",
        "Operations & workflow systems",
        "Training & workshop facilitation",
      ],
    },
    {
      id: "q2",
      step: 2,
      stage: "Develop",
      type: "years_setting",
      title: "How many years, and in what setting?",
      help: "Choose your years of experience and briefly name the real environment you worked in.",
      choices: [
        { value: "<2", label: "Less than 2 years" },
        { value: "2-5", label: "2–5 years" },
        { value: "6-10", label: "6–10 years" },
        { value: "11-20", label: "11–20 years" },
        { value: "20+", label: "20+ years" },
      ],
      placeholder: "e.g. secondary school administration, freelance online, corporate HR",
    },
    {
      id: "q3",
      step: 3,
      stage: "Discover",
      type: "text",
      title: "What result, change, or relief does it create for another person?",
      help: "State the concrete before-and-after if you know it.",
      placeholder:
        "e.g. Higher WAEC pass rates, fewer missed deadlines, or faster sales",
      chips: [
        "Higher exam results & stronger staff performance",
        "Saves hours every week",
        "Brings clearer decisions & fewer costly mistakes",
        "Helps win clients or close sales",
        "Creates cleaner, ready-to-post content",
      ],
    },
    {
      id: "q4",
      step: 4,
      stage: "Develop",
      type: "multi_plus_text",
      title: "What proof do you have?",
      help: "Select everything you genuinely have right now. Honesty gives you a sharper map.",
      exclusiveValue: "none",
      choices: [
        { value: "samples", label: "Samples of my work" },
        { value: "qualifications", label: "Qualifications or certificates" },
        { value: "records", label: "Measured records or numbers" },
        { value: "testimonials", label: "Verifiable testimonials" },
        { value: "none", label: "None yet" },
      ],
      textLabel: "Add one specific proof detail (optional)",
      placeholder: "e.g. Led 42 teachers; WAEC pass rate moved from 68% to 91%",
    },
    {
      id: "q5",
      step: 5,
      stage: "Market",
      type: "text",
      title: "Who has this problem urgently and can pay, sponsor, or open a door?",
      help: "Name the closest real decision-maker — avoid saying 'everyone' if you can.",
      placeholder: "e.g. School proprietors, SME founders, HR managers",
      chips: [
        "School proprietors",
        "Small business owners",
        "HR / L&D managers",
        "Busy professionals",
        "Parents or students",
        "Everyone",
      ],
    },
    {
      id: "q6",
      step: 6,
      stage: "Package",
      type: "multi_plus_text",
      title: "What have you packaged so far?",
      help: "Tick anything that already exists in a shareable or sellable form.",
      exclusiveValue: "nothing",
      choices: [
        { value: "nothing", label: "Nothing yet" },
        { value: "service", label: "A service (1:1 or done-for-you)" },
        { value: "document", label: "Document, checklist, or template" },
        { value: "training", label: "Training or workshop" },
        { value: "book", label: "Book or guide" },
        { value: "product", label: "Digital or physical product" },
      ],
      textLabel: "Name one packaged item if you have one (optional)",
      placeholder: "e.g. Teacher supervision toolkit & 2-day proprietor workshop",
    },
    {
      id: "q7",
      step: 7,
      stage: "Multiply",
      type: "choice_plus_text",
      title: "How could AI copy the generic part of what you know?",
      help: "Be realistic about what AI can already generate vs what still needs your judgement.",
      choices: [
        {
          value: "most",
          label: "AI can do or generate most of the whole task",
        },
        {
          value: "generic_only",
          label: "AI can draft the generic part, but my judgement and context matter",
        },
        {
          value: "assist_only",
          label: "AI can assist with research, but trust and execution are human",
        },
        {
          value: "unsure",
          label: "Not sure how much AI can replace",
        },
      ],
      textLabel: "Briefly say what AI can copy vs what needs you",
      placeholder:
        "e.g. AI can draft generic checklists, but cannot coach 42 resistant teachers in person",
    },
    {
      id: "q8",
      step: 8,
      stage: "Multiply",
      type: "choice_plus_text",
      title: "What do you want in the next 90 days?",
      help: "Pick the single outcome that matters most right now.",
      choices: [
        { value: "first_buyer", label: "First paying buyer" },
        { value: "clearer_offer", label: "Clearer offer" },
        { value: "side_income", label: "Side income" },
        { value: "authority", label: "Recognised authority" },
        { value: "book_product", label: "Book or product" },
        { value: "new_role", label: "New role or opportunity" },
      ],
      textLabel: "Optional: add a concrete 90-day target",
      placeholder: "e.g. Sign 2 paying schools or earn my first ₦100,000",
    },
  ];

  var YEARS_LABELS = {
    "<2": "less than 2 years",
    "2-5": "2–5 years",
    "6-10": "6–10 years",
    "11-20": "11–20 years",
    "20+": "over 20 years",
  };

  var YEARS_BASE = {
    "<2": 1,
    "2-5": 2,
    "6-10": 3,
    "11-20": 4,
    "20+": 5,
  };

  var PROOF_LABELS = {
    samples: "samples of work",
    qualifications: "qualifications or certificates",
    records: "measured records or numbers",
    testimonials: "verifiable testimonials",
    none: "no documented proof yet",
  };

  var PACKAGE_LABELS = {
    nothing: "nothing packaged yet",
    service: "a service",
    document: "a document, checklist, or template",
    training: "a training or workshop",
    book: "a book or guide",
    product: "a digital or physical product",
  };

  var GOAL_LABELS = {
    first_buyer: "your first paying buyer",
    clearer_offer: "a clearer offer",
    side_income: "steady side income",
    authority: "recognised authority",
    book_product: "a book or product",
    new_role: "a new role or opportunity",
  };

  function cleanText(str) {
    return String(str || "")
      .replace(/\s+/g, " ")
      .replace(/^["'\s]+|["'\s]+$/g, "")
      .trim();
  }

  function stripTrailingDot(str) {
    return cleanText(str).replace(/[.!?,;:]+$/, "");
  }

  function lowerFirst(str) {
    var s = stripTrailingDot(str);
    if (!s) return "";
    // Preserve acronyms like WAEC, HR, AI, SME, CV, IT
    if (/^[A-Z]{2,}/.test(s)) return s;
    return s.charAt(0).toLowerCase() + s.slice(1);
  }

  function capFirst(str) {
    var s = cleanText(str);
    if (!s) return "";
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  function clamp(num, min, max) {
    return Math.max(min, Math.min(max, Math.round(num)));
  }

  function joinList(items) {
    if (!items || items.length === 0) return "";
    if (items.length === 1) return items[0];
    if (items.length === 2) return items[0] + " and " + items[1];
    return items.slice(0, -1).join(", ") + ", and " + items[items.length - 1];
  }

  function isVagueAudience(buyer) {
    var b = cleanText(buyer).toLowerCase();
    if (!b) return true;
    return /^(everyone|everybody|anyone|anybody|all people|people|the world|not sure|i don't know|idk|all businesses|general public)/.test(
      b
    );
  }

  function isVagueResult(result) {
    var r = cleanText(result).toLowerCase();
    if (!r || r.length < 14) return true;
    return /^(better|good|help|helps people|nice|it helps|success|make money|nothing|not sure|idk|happy|looks good|better videos|good work)$/.test(
      stripTrailingDot(r)
    );
  }

  function toProseSkill(label) {
    return cleanText(label)
      .split(/\s+/)
      .map(function (w) {
        if (/^[A-Z]{2,}/.test(w)) return w;
        return w.toLowerCase();
      })
      .join(" ");
  }

  function extractShortSkillLabel(q1) {
    var s = stripTrailingDot(q1);
    if (!s) return "Core Skill";

    // Remove common leading filler phrases
    s = s
      .replace(
        /^(people (already |always |often )?ask me (for|about|to help with|how to)|i help (people|clients|businesses|teams)?\s*(to|with)?|i am good at|i know how to|my skill is|help with|how to)\s+/i,
        ""
      )
      .replace(/\s+(etc|and more|and other things|in general)\.?$/i, "")
      .trim();

    // Trim at first clause break if still long
    var parts = s.split(/[;,.—–|]|\s+because\s+|\s+especially\s+|\s+including\s+/i);
    var head = cleanText(parts[0] || s);
    // Remove leading gerund fluff if followed by a clear noun phrase
    head = head.replace(/^(improving|managing|leading|doing)\s+/i, "");
    var words = head.split(/\s+/).filter(Boolean);

    // Strip weak trailing stop-words/pronouns
    var stopTail = /^(and|or|to|of|for|in|with|by|the|a|an|that|which|from|on|at|my|your|their|our)$/i;
    var slice = words.slice(0, 4);
    while (slice.length > 2 && stopTail.test(slice[slice.length - 1])) {
      slice.pop();
    }
    var phrase = slice.join(" ");
    // Title-case politely while keeping acronyms
    return phrase
      .split(/\s+/)
      .map(function (w) {
        if (/^[A-Z]{2,}/.test(w)) return w;
        if (/^(for|of|to|in|and|with|by|a|an|the)$/i.test(w)) {
          return w.toLowerCase();
        }
        return w.charAt(0).toUpperCase() + w.slice(1);
      })
      .join(" ")
      .replace(/^(for|of|to|in|and|with)\s+/i, "");
  }

  function extractShortBuyerLabel(buyer) {
    var b = stripTrailingDot(buyer);
    if (!b || isVagueAudience(b)) return "First-Fit Buyers";
    var first = b.split(/[,;/]|\s+and\s+|\s+or\s+/i)[0];
    var words = cleanText(first).split(/\s+/).slice(0, 2);
    return words
      .map(function (w) {
        if (/^[A-Z]{2,}/.test(w)) return w;
        return w.charAt(0).toUpperCase() + w.slice(1);
      })
      .join(" ");
  }

  function buildOfferTitle(skillLabel, buyerLabel, q6Items, isVagueBuyer, readiness) {
    // Keep offer title crisp, clean, <= 7 words, NEVER raw Q1 dump
    var cleanSkill = skillLabel
      .replace(/^(improving|managing|leading|doing|creating|making|teaching|helping|editing)\s+/i, "")
      .trim();
    if (!cleanSkill || cleanSkill.length < 3) cleanSkill = skillLabel;
    // Limit core phrase to 2 words so title stays punchy
    var coreWords = cleanSkill
      .replace(/^(secondary|primary|general|basic|my|your)\s+/i, "")
      .split(/\s+/)
      .slice(0, 2)
      .join(" ");

    var format = "Starter Pack";
    if (readiness === "ready") {
      if (q6Items.indexOf("training") !== -1) {
        format = "Audit & Workshop";
      } else if (q6Items.indexOf("service") !== -1 || q6Items.indexOf("document") !== -1) {
        format = "Turnaround Playbook";
      } else {
        format = "Diagnostic Sprint";
      }
    } else if (readiness === "developing") {
      format = "Pilot Package";
    } else {
      format = "Starter Pack";
    }

    if (isVagueBuyer) {
      return capFirst(coreWords) + " " + format;
    }
    return capFirst(coreWords) + " " + format + " for " + buyerLabel;
  }

  function computeAiRisk(aiChoice, aiNote, q1Text, skillLabel) {
    var combined = (cleanText(aiNote) + " " + cleanText(q1Text)).toLowerCase();
    var highTextSignals =
      /(whole|entire|all of it|everything|fully automate|generate whole|full reel|write the whole|complete draft|replace me|100%|from scratch automatically|entire video|whole video|generic reels)/.test(
        combined
      );
    var humanSignals =
      /(in person|physical|on-site|workshop|coach|led \d+|staff|team|negotiate|trust|school|hospital|stakeholder|accountability|judgement|judgment|context|hands-on|resistance|culture)/.test(
        combined
      );

    var level = "Moderate";
    var cssClass = "moderate";
    var reason = "";
    var copyable = "";
    var humanEdge = "";

    if (aiChoice === "most" || (aiChoice === "unsure" && highTextSignals && !humanSignals)) {
      level = "High";
      cssClass = "high";
      copyable = aiNote
        ? stripTrailingDot(aiNote)
        : "fast generic drafts, templates, and standard execution of " + lowerFirst(skillLabel);
      humanEdge =
        "taste, clear client briefing, niche understanding, and reliable turnaround for a real buyer problem";
      reason =
        "High risk: AI can already generate or automate most of the basic output behind " +
        lowerFirst(skillLabel) +
        " (" +
        copyable +
        "). Competing on raw execution alone will push prices down, so your edge must shift to " +
        humanEdge +
        ".";
    } else if (aiChoice === "assist_only" && !highTextSignals) {
      level = "Low-Moderate";
      cssClass = "low-mod";
      copyable = aiNote
        ? stripTrailingDot(aiNote)
        : "initial research, slide outlines, and standard checklists around " + lowerFirst(skillLabel);
      humanEdge =
        "real-world judgement, trust earned in the room, accountability, and adapting to live constraints";
      reason =
        "Low-Moderate risk: AI can speed up " +
        copyable +
        ", but it cannot carry the core of " +
        lowerFirst(skillLabel) +
        " where " +
        humanEdge +
        " decide the outcome.";
    } else if (aiChoice === "generic_only") {
      level = humanSignals ? "Low-Moderate" : "Moderate";
      cssClass = humanSignals ? "low-mod" : "moderate";
      copyable = aiNote
        ? stripTrailingDot(aiNote)
        : "standard templates, summaries, and first-draft advice on " + lowerFirst(skillLabel);
      humanEdge =
        "diagnosing the real situation, handling human resistance, and delivering context-specific decisions";
      reason =
        level +
        " risk: AI can copy the generic layer of " +
        lowerFirst(skillLabel) +
        " (" +
        copyable +
        "), but cannot replace " +
        humanEdge +
        ".";
    } else {
      level = "Moderate";
      cssClass = "moderate";
      copyable = aiNote
        ? stripTrailingDot(aiNote)
        : "routine steps and generic tips inside " + lowerFirst(skillLabel);
      humanEdge = "personal accountability, local context, and verifiable results";
      reason =
        "Moderate risk (worth testing): You are not fully sure how much AI can replace in " +
        lowerFirst(skillLabel) +
        ", so test your own task in a free AI tool this week and separate " +
        copyable +
        " from " +
        humanEdge +
        ".";
    }

    return {
      level: level,
      cssClass: cssClass,
      copyable: copyable,
      humanEdge: humanEdge,
      reason: reason,
    };
  }

  function generateMap(rawAnswers) {
    var a = rawAnswers || {};
    var q1 = stripTrailingDot(a.q1 || "");
    var q2Years = a.q2Years || "<2";
    var q2Setting = stripTrailingDot(a.q2Setting || "your current field");
    var q3 = stripTrailingDot(a.q3 || "");
    var q4Items = Array.isArray(a.q4Items) ? a.q4Items.slice() : ["none"];
    if (q4Items.length === 0) q4Items = ["none"];
    var hasNoProof = q4Items.length === 1 && q4Items[0] === "none";
    var q4Detail = stripTrailingDot(a.q4Detail || "");
    var q5 = stripTrailingDot(a.q5 || "");
    var q6Items = Array.isArray(a.q6Items) ? a.q6Items.slice() : ["nothing"];
    if (q6Items.length === 0) q6Items = ["nothing"];
    var hasNothingPackaged = q6Items.length === 1 && q6Items[0] === "nothing";
    var q6Detail = stripTrailingDot(a.q6Detail || "");
    var q7Choice = a.q7Choice || "unsure";
    var q7Note = stripTrailingDot(a.q7Note || "");
    var q8Goal = a.q8Goal || "clearer_offer";
    var q8Note = stripTrailingDot(a.q8Note || "");

    var skillLabel = extractShortSkillLabel(q1);
    var skillLower = toProseSkill(skillLabel);
    var yearsText = YEARS_LABELS[q2Years] || "some experience";
    var yearsBase = YEARS_BASE[q2Years] || 1;
    var vagueBuyer = isVagueAudience(q5);
    var vagueResult = isVagueResult(q3);
    var buyerLabel = extractShortBuyerLabel(q5);
    var goalText = GOAL_LABELS[q8Goal] || "a clearer next step";

    var proofTextList = q4Items.map(function (k) {
      return PROOF_LABELS[k] || k;
    });
    var proofSummary = hasNoProof
      ? "no documented proof yet"
      : joinList(proofTextList) + (q4Detail ? " (" + q4Detail + ")" : "");
    var proofCount = hasNoProof ? 0 : q4Items.length;
    var hasNumbersOrTestimonials =
      !hasNoProof &&
      (q4Items.indexOf("records") !== -1 || q4Items.indexOf("testimonials") !== -1);
    var hasStrongProof =
      !hasNoProof &&
      (proofCount >= 3 || (proofCount >= 2 && hasNumbersOrTestimonials && q4Detail.length > 10));

    var packTextList = q6Items.map(function (k) {
      return PACKAGE_LABELS[k] || k;
    });
    var packSummary = hasNothingPackaged
      ? "nothing packaged yet"
      : joinList(packTextList) + (q6Detail ? " (" + q6Detail + ")" : "");
    var packCount = hasNothingPackaged ? 0 : q6Items.length;

    // --- 1. DISCOVER (0-10) ---
    var discover = 3;
    if (q1.length >= 20) discover += 2;
    else if (q1.length >= 8) discover += 1;
    if (!vagueResult) discover += 3;
    else discover += 0;
    if (/\d+%|\d+\s*(→|->|to)\s*\d+|\d+\s*(hours|days|weeks|teachers|staff|clients|sales)/i.test(q3 + " " + q4Detail)) {
      discover += 2;
    } else if (q3.length >= 24) {
      discover += 1;
    }
    discover = clamp(discover, 1, 10);

    // --- 2. DEVELOP (0-10) ---
    // Rule: "no proof" => Develop stays LOW (strictly 1–3/10)!
    var develop = yearsBase;
    if (hasNoProof) {
      develop = yearsBase >= 4 ? 3 : yearsBase >= 2 ? 2 : 1;
    } else {
      develop += proofCount;
      if (q4Items.indexOf("records") !== -1) develop += 1;
      if (q4Detail.length >= 12) develop += 1;
      develop = clamp(develop, 2, 10);
    }

    // --- 3. PACKAGE (0-10) ---
    // Rule: "nothing packaged" => Package 0–2/10!
    var pack = 0;
    if (hasNothingPackaged) {
      pack = !hasNoProof && !vagueResult && yearsBase >= 3 ? 2 : vagueResult ? 0 : 1;
    } else {
      pack = 3 + packCount;
      if (q6Items.indexOf("training") !== -1 || q6Items.indexOf("book") !== -1 || q6Items.indexOf("product") !== -1) {
        pack += 1;
      }
      if (q6Detail.length >= 8) pack += 1;
      if (q6Items.indexOf("document") !== -1 && q6Items.indexOf("service") !== -1) {
        pack += 1;
      }
      pack = clamp(pack, 3, 10);
    }

    // --- 4. MARKET (0-10) ---
    var market = 1;
    if (!vagueBuyer) {
      market += 3;
      if (q5.length >= 12) market += 1;
      if (/(proprietor|director|manager|founder|owner|hr|l&d|head|principal|executive|buyer|sponsor|school|company|hospital|clinic|church|ngo)/i.test(q5)) {
        market += 2;
      }
    }
    if (!hasNoProof) market += 1;
    if (!hasNothingPackaged) market += 1;
    if (hasNumbersOrTestimonials && !vagueBuyer) market += 1;
    if (vagueBuyer && hasNothingPackaged) market = Math.min(market, 2);
    market = clamp(market, 1, 10);

    // --- AI RISK ---
    var aiRisk = computeAiRisk(q7Choice, q7Note, q1, skillLabel);

    // --- 5. MULTIPLY (0-10) ---
    // Rule: Multiply must NOT be highest just because early-stage!
    var multiply = 1;
    if (hasNothingPackaged || hasNoProof || yearsBase === 1) {
      multiply = hasNothingPackaged && hasNoProof ? 1 : 2;
    } else {
      multiply = 2;
      if (q6Items.indexOf("training") !== -1) multiply += 2;
      if (q6Items.indexOf("book") !== -1 || q6Items.indexOf("product") !== -1) multiply += 2;
      if (q6Items.indexOf("document") !== -1) multiply += 1;
      if (hasStrongProof) multiply += 1;
      if (aiRisk.level === "Low-Moderate") multiply += 1;
      if (aiRisk.level === "High") multiply -= 2;
      if (q8Goal === "authority" || q8Goal === "book_product") multiply += 1;
      multiply = clamp(multiply, 1, 10);
    }

    // Extra guardrail: if early-stage, Multiply cannot exceed the max of the other 4 stages
    var otherMax = Math.max(discover, develop, pack, market);
    if ((hasNothingPackaged || hasNoProof || yearsBase === 1) && multiply >= otherMax && otherMax > 1) {
      multiply = Math.max(1, otherMax - 1);
    }

    var total = discover + develop + pack + market + multiply;

    // --- READINESS BAND ---
    var readiness = "developing";
    if (total <= 22 || (hasNoProof && hasNothingPackaged)) {
      readiness = "early";
    } else if (total >= 34 && !hasNoProof && !hasNothingPackaged && !vagueBuyer) {
      readiness = "ready";
    }

    // --- VALUE STATEMENT (one personalized, natural sentence — zero awkward repetition) ---
    var valueStatement = "";
    if (vagueBuyer && vagueResult) {
      valueStatement =
        "With " +
        yearsText +
        " in " +
        lowerFirst(q2Setting) +
        ", I turn " +
        skillLower +
        " into clearer, more dependable results for a focused buyer group I choose next.";
    } else if (vagueBuyer) {
      valueStatement =
        "I use " +
        yearsText +
        " in " +
        lowerFirst(q2Setting) +
        " to deliver " +
        lowerFirst(q3) +
        " through " +
        skillLower +
        ".";
    } else if (vagueResult) {
      valueStatement =
        "I use " +
        yearsText +
        " in " +
        lowerFirst(q2Setting) +
        " to help " +
        lowerFirst(q5) +
        " get measurable results with " +
        skillLower +
        ".";
    } else {
      valueStatement =
        "I use " +
        yearsText +
        " of experience in " +
        lowerFirst(q2Setting) +
        " to help " +
        lowerFirst(q5) +
        " turn " +
        skillLower +
        " into measurable change: " +
        lowerFirst(q3) +
        ".";
    }

    // --- SCORE REASONS (personalized, never generic) ---
    var discoverReason = vagueResult
      ? "People already ask you about " +
        skillLower +
        ", which is a real signal, but your result (" +
        (q3 ? '"' + q3 + '"' : "still broad") +
        ") is too vague for a buyer to pay for yet."
      : "You have a clear demand signal around " +
        skillLower +
        " tied to a concrete outcome: " +
        lowerFirst(q3) +
        ".";

    var developReason = hasNoProof
      ? "You have " +
        yearsText +
        " in " +
        lowerFirst(q2Setting) +
        ", but with no documented proof yet, buyers have to take " +
        skillLower +
        " on faith — which keeps Develop low."
      : "Your " +
        yearsText +
        " in " +
        lowerFirst(q2Setting) +
        " are backed by " +
        proofSummary +
        ", giving real credibility to " +
        skillLower +
        ".";

    var packReason = hasNothingPackaged
      ? "With nothing packaged yet, someone interested in " +
        skillLower +
        " cannot buy a clear scope or price from you — so Package honestly sits at " +
        pack +
        "/10."
      : "You already have " +
        packSummary +
        ", which means " +
        skillLower +
        " has moved beyond informal advice into something people can buy.";

    var marketReason = vagueBuyer
      ? 'Naming "' +
        (q5 || "everyone") +
        '" blurs your message. Until you narrow ' +
        skillLower +
        " to one urgent buyer who can pay or sponsor, Market stays low."
      : "You named a specific decision-maker (" +
        q5 +
        ") who can plausibly pay for or sponsor " +
        skillLower +
        ".";

    var multiplyReason =
      hasNothingPackaged || hasNoProof
        ? "Multiplication comes after proof and a working offer. Because " +
          skillLower +
          " still lacks " +
          (hasNoProof && hasNothingPackaged
            ? "both proof and a package"
            : hasNoProof
            ? "documented proof"
            : "a packaged offer") +
          ", scaling stays low at " +
          multiply +
          "/10."
        : "With " +
          packSummary +
          " and AI Half-Life risk at " +
          aiRisk.level +
          ", your scale lever is turning " +
          skillLower +
          " into repeatable group delivery, licensing, or institutional programmes for " +
          buyerLabel +
          ".";

    var stages = [
      { key: "discover", name: "Discover", score: discover, reason: discoverReason },
      { key: "develop", name: "Develop", score: develop, reason: developReason },
      { key: "package", name: "Package", score: pack, reason: packReason },
      { key: "market", name: "Market", score: market, reason: marketReason },
      { key: "multiply", name: "Multiply", score: multiply, reason: multiplyReason },
    ];

    // --- PROOF GAP (honest, never tells high-proof user to "fix biggest proof gap") ---
    var proofGap = "";
    var proofGapShort = "";
    if (hasNoProof) {
      proofGapShort = "No documented proof yet for " + skillLower;
      proofGap =
        "You have zero samples, numbers, or testimonials showing " +
        skillLower +
        " in action. Even 2–3 small documented outcomes created inside " +
        lowerFirst(q2Setting) +
        " will lift trust fast.";
    } else if (hasStrongProof) {
      proofGapShort = "Strong proof — package it as a reusable case study";
      proofGap =
        "Proof is already a strength (" +
        proofSummary +
        "). Your only remaining proof upgrade is packaging that evidence into a crisp one-page case study that " +
        (vagueBuyer ? "decision-makers" : buyerLabel) +
        " can forward internally.";
    } else if (q4Items.indexOf("records") === -1) {
      proofGapShort = "Missing measured before-and-after numbers";
      proofGap =
        "You have " +
        proofSummary +
        ", but buyers trust measurable change most. Adding one clear number or before/after outcome for " +
        skillLower +
        " will strengthen your offer.";
    } else if (q4Items.indexOf("testimonials") === -1) {
      proofGapShort = "Missing verifiable buyer testimonials";
      proofGap =
        "You have " +
        proofSummary +
        ", yet no verifiable testimonial from someone who experienced " +
        lowerFirst(q3 || skillLower) +
        ". Collect 2 short named quotes this week.";
    } else {
      proofGapShort = "Organise proof beside your core offer";
      proofGap =
        "You have " +
        proofSummary +
        ". Place the strongest single proof line directly above the price of your " +
        skillLower +
        " offer so buyers see evidence immediately.";
    }

    // --- PRIORITY (choose lowest relevant stage, NEVER generic Proof Gap for high-proof user) ---
    var sortedStages = stages.slice().sort(function (x, y) {
      return x.score - y.score;
    });
    var lowestStage = sortedStages[0];

    var priorityTitle = "";
    var priorityReason = "";
    if (hasStrongProof && lowestStage.key === "develop") {
      // Defensive check: never tell a high-proof user their priority is a generic Proof Gap
      lowestStage = sortedStages[1] || sortedStages[0];
    }

    if (readiness === "ready" && lowestStage.score >= 7) {
      priorityTitle = "Multiply " + skillLabel + " through repeatable delivery";
      priorityReason =
        "Your foundation and proof (" +
        proofSummary +
        ") are already strong. Rather than fixing a proof gap, your highest-leverage move for " +
        goalText +
        " is turning " +
        skillLower +
        " into group training, licensing, or institutional retainers for " +
        buyerLabel +
        ".";
    } else if (lowestStage.key === "package") {
      priorityTitle = "Package one simple, buyable " + skillLabel + " offer";
      priorityReason =
        "Package is your lowest stage (" +
        pack +
        "/10). With " +
        packSummary +
        ", interested people have nothing clear to buy yet. Building one focused 7-day offer unlocks " +
        goalText +
        ".";
    } else if (lowestStage.key === "market") {
      priorityTitle = "Narrow your buyer beyond " + (vagueBuyer ? '"everyone"' : buyerLabel);
      priorityReason =
        "Market is your lowest stage (" +
        market +
        "/10). Selling " +
        skillLower +
        " to " +
        (vagueBuyer ? "a broad audience" : q5) +
        " dilutes your message. Pick one urgent buyer who feels " +
        (vagueResult ? "this pain weekly" : lowerFirst(q3)) +
        ".";
    } else if (lowestStage.key === "develop") {
      priorityTitle = "Build your first visible proof for " + skillLabel;
      priorityReason =
        "Develop is your lowest stage (" +
        develop +
        "/10) because you have " +
        proofSummary +
        ". Before pushing hard on marketing, capture 2 real before-and-after results you can show.";
    } else if (lowestStage.key === "discover") {
      priorityTitle = "Sharpen the concrete result of " + skillLabel;
      priorityReason =
        "Discover is your lowest stage (" +
        discover +
        "/10). People ask you for " +
        skillLower +
        ", so turn that vague request into one measurable outcome buyers immediately recognise.";
    } else {
      priorityTitle = "Multiply " + skillLabel + " beyond 1:1 effort";
      priorityReason =
        "Multiply is your lowest stage (" +
        multiply +
        "/10). Your core proof and offer are further ahead than your scale system — focus next on reusable templates, cohort/group sessions, or institutional partnerships with " +
        (vagueBuyer ? "target organisations" : buyerLabel) +
        ".";
    }

    // --- HEADLINE FINDING ---
    var headline = "";
    if (readiness === "ready") {
      headline =
        "Market-Ready " +
        skillLabel +
        ": strong proof — time to scale with " +
        buyerLabel;
    } else if (readiness === "early") {
      headline =
        "Early-Stage " +
        skillLabel +
        ": build proof and one simple offer before scaling";
    } else {
      headline =
        "Promising " +
        skillLabel +
        ": sharpen your " +
        lowestStage.name +
        " stage to reach " +
        goalText;
    }

    // --- FIRST BUYER ---
    var firstBuyer = vagueBuyer
      ? "Avoid targeting 'everyone'. Pick one specific group inside or near " +
        lowerFirst(q2Setting) +
        " — such as small business owners, creators, or local teams who need " +
        skillLower +
        " this month and can pay a modest starter fee."
      : "Your strongest First Buyer is " +
        q5 +
        " — they already face the cost of " +
        (vagueResult ? "inconsistent " + skillLower : "not achieving " + lowerFirst(q3)) +
        " and can pay directly or approve budget faster than general consumers.";

    // --- FIRST OFFER (7 days) ---
    var offerTitle = buildOfferTitle(skillLabel, buyerLabel, q6Items, vagueBuyer, readiness);
    var offerInclusions = [];
    if (readiness === "ready") {
      offerInclusions = [
        "60-minute diagnostic review focused on " + lowerFirst(q3 || skillLower),
        "One-page scorecard + 30-day implementation plan tailored for " + buyerLabel,
        "Group briefing or executive handover session using your " + (q6Detail || "existing toolkit"),
      ];
    } else if (readiness === "developing") {
      offerInclusions = [
        "Short intake check to spot the #1 bottleneck in " + skillLower,
        "One focused working session or done-with-you delivery producing a usable result",
        "Simple follow-up checklist so the buyer keeps the result after 7 days",
      ];
    } else {
      offerInclusions = [
        "One small, fixed-scope starter deliverable built around " + skillLower,
        "Clear 48-hour delivery promise and 1 round of revision",
        "Simple feedback form afterwards to capture a named testimonial and before/after result",
      ];
    }

    var offerProofToAttach = hasNoProof
      ? "Attach 2 fresh sample outputs created this week specifically for " +
        (vagueBuyer ? "a real target buyer" : buyerLabel) +
        " (clearly labelled as sample work)."
      : "Attach " +
        (q4Detail || proofSummary) +
        " as a crisp 3-line proof box right above the offer price.";

    var firstOffer = {
      title: offerTitle,
      summary:
        "A focused 7-day offer built around " +
        skillLower +
        " to deliver " +
        (vagueResult ? "a clear, visible starter win" : lowerFirst(q3)) +
        " for " +
        (vagueBuyer ? "one defined buyer type" : buyerLabel) +
        ".",
      inclusions: offerInclusions,
      proofToAttach: offerProofToAttach,
    };

    // --- 5 NEXT MOVES (ordered, doable this week, adapted to readiness) ---
    var nextMoves = [];
    if (readiness === "early") {
      nextMoves = [
        "Narrow your target from " +
          (vagueBuyer ? '"everyone"' : q5) +
          " to one specific buyer group who regularly needs " +
          skillLower +
          " and can pay a small fee.",
        "Create 2 realistic sample pieces of " +
          skillLower +
          " this week so people can see your standard before paying.",
        "Write a one-page outline for \"" +
          offerTitle +
          "\" listing what is included, what is excluded, and a simple starter price.",
        "Because AI risk is " +
          aiRisk.level +
          ", test what free AI produces for " +
          skillLower +
          " and add one clear human layer AI cannot fake (" +
          aiRisk.humanEdge +
          ").",
        "Message 5 people in your network who match that narrow buyer and offer 2 discounted or feedback-for-testimonial pilot slots to build proof toward " +
          goalText +
          ".",
      ];
    } else if (readiness === "ready") {
      nextMoves = [
        "Package your strongest evidence (" +
          (q4Detail || proofSummary) +
          ") into a clean one-page case study focused on " +
          lowerFirst(q3 || skillLower) +
          ".",
        "Finalise \"" +
          offerTitle +
          "\" with clear institutional/group pricing separate from 1:1 work.",
        "Run a direct buyer test: send the one-page brief to 5 warm " +
          buyerLabel +
          " contacts this week and ask for a 15-minute review call.",
        "Turn one part of your " +
          (q6Detail || "existing process") +
          " into a repeatable workshop, licensed toolkit, or group cohort to raise your Multiply score above " +
          multiply +
          "/10.",
        "Use your " +
          aiRisk.level +
          " AI Half-Life edge (" +
          aiRisk.humanEdge +
          ") as the headline hook in your outreach to advance " +
          goalText +
          (q8Note ? " (" + q8Note + ")" : "") +
          ".",
      ];
    } else {
      nextMoves = [
        "Rewrite your offer headline in one sentence showing how " +
          skillLower +
          " produces " +
          (vagueResult ? "a measurable result" : lowerFirst(q3)) +
          " for " +
          (vagueBuyer ? "one specific buyer" : buyerLabel) +
          ".",
        "Strengthen your proof: " +
          (q4Items.indexOf("records") === -1
            ? "capture one concrete before-and-after number from past " + lowerFirst(q2Setting) + " work."
            : "request 2 short verifiable quotes confirming your " + (q4Detail || skillLower) + " work."),
        "Package \"" +
          offerTitle +
          "\" on a single clean page with the 3 deliverables, timeline, and proof line.",
        "Review AI exposure (" +
          aiRisk.level +
          "): use AI only for " +
          aiRisk.copyable +
          ", while keeping your paid value anchored in " +
          aiRisk.humanEdge +
          ".",
        "Put the offer in front of 5 real " +
          (vagueBuyer ? "best-fit buyers" : buyerLabel) +
          " this week and track objections to move directly toward " +
          goalText +
          (q8Note ? " (" + q8Note + ")" : "") +
          ".",
      ];
    }

    return {
      generatedAt: new Date().toISOString(),
      readiness: readiness,
      skillLabel: skillLabel,
      buyerLabel: buyerLabel,
      valueStatement: valueStatement,
      headline: headline,
      stages: stages,
      scores: {
        discover: discover,
        develop: develop,
        package: pack,
        market: market,
        multiply: multiply,
      },
      total: total,
      priority: {
        stage: lowestStage.name,
        score: lowestStage.score,
        title: priorityTitle,
        reason: priorityReason,
      },
      proofGap: proofGap,
      proofGapShort: proofGapShort,
      firstBuyer: firstBuyer,
      firstOffer: firstOffer,
      aiRisk: aiRisk,
      nextMoves: nextMoves,
      answers: {
        q1: q1,
        q2Years: q2Years,
        q2Setting: q2Setting,
        q3: q3,
        q4Items: q4Items,
        q4Detail: q4Detail,
        q5: q5,
        q6Items: q6Items,
        q6Detail: q6Detail,
        q7Choice: q7Choice,
        q7Note: q7Note,
        q8Goal: q8Goal,
        q8Note: q8Note,
      },
    };
  }

  function formatPlainText(result) {
    var lines = [
      "MY VALUE MAP — CoachMichael Consult",
      "Total Score: " + result.total + "/50",
      "Headline: " + result.headline,
      "",
      "VALUE STATEMENT:",
      result.valueStatement,
      "",
      "STAGE SCORES:",
    ];
    result.stages.forEach(function (s) {
      lines.push("- " + s.name + ": " + s.score + "/10 — " + s.reason);
    });
    lines.push(
      "",
      "TOP PRIORITY (" + result.priority.stage + "):",
      result.priority.title + " — " + result.priority.reason,
      "",
      "BIGGEST PROOF GAP:",
      result.proofGap,
      "",
      "MOST LIKELY FIRST BUYER:",
      result.firstBuyer,
      "",
      "7-DAY FIRST OFFER: " + result.firstOffer.title,
      result.firstOffer.summary,
      "Included:"
    );
    result.firstOffer.inclusions.forEach(function (inc) {
      lines.push("  • " + inc);
    });
    lines.push(
      "Proof to attach: " + result.firstOffer.proofToAttach,
      "",
      "AI HALF-LIFE RISK: " + result.aiRisk.level,
      result.aiRisk.reason,
      "",
      "5 NEXT MOVES THIS WEEK:"
    );
    result.nextMoves.forEach(function (m, i) {
      lines.push(i + 1 + ". " + m);
    });
    lines.push("", "Create yours free — VALUE MAP by CoachMichael Consult");
    return lines.join("\n");
  }

  function buildWhatsAppShareUrl(result) {
    var text =
      "I just completed my VALUE MAP (" +
      result.total +
      "/50) by CoachMichael Consult.\n\n" +
      "My Value Statement: " +
      result.valueStatement +
      "\n\n" +
      "My #1 priority: " +
      result.priority.title +
      "\n" +
      "7-Day First Offer: " +
      result.firstOffer.title;
    return "https://wa.me/?text=" + encodeURIComponent(text);
  }

  function buildAuditWhatsAppUrl(result, phoneNumber) {
    var num = String(phoneNumber || "2347032918904").replace(/\D/g, "");
    var text =
      "Hello Coach Michael, I just completed my VALUE MAP (" +
      result.total +
      "/50) and would like to book a 1:1 Value Audit (₦25,000).\n\n" +
      "Value Statement: " +
      result.valueStatement +
      "\n\n" +
      "Biggest Proof Gap: " +
      result.proofGapShort;
    return "https://wa.me/" + num + "?text=" + encodeURIComponent(text);
  }

  return {
    QUESTIONS: QUESTIONS,
    YEARS_LABELS: YEARS_LABELS,
    PROOF_LABELS: PROOF_LABELS,
    PACKAGE_LABELS: PACKAGE_LABELS,
    GOAL_LABELS: GOAL_LABELS,
    generateMap: generateMap,
    formatPlainText: formatPlainText,
    buildWhatsAppShareUrl: buildWhatsAppShareUrl,
    buildAuditWhatsAppUrl: buildAuditWhatsAppUrl,
  };
});
