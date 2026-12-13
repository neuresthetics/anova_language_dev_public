/* Word Board – AAC app shell. Plain JS, no dependencies, works offline.
   Since 1.3.0 the full board (all tiers) and the non-personal stories are built in
   (words.js, stories.js). Paths (paths.js) practices short phrases from those
   words. 1.5.2 adds question, protest, and sentence frames plus path settings.
   1.5.3 adds approximate age labels on levels, a starting-level prompt, and Share / Send feedback
   in parent settings only (no accounts, no analytics, nothing sent unless the parent sends it).
   The stories tab is not on the tab bar; story code and media stay.
   Family-only content comes from an optional private overlay
   (private/overlay.js, private copy only). Photos/recordings added on the device, or an
   imported pack (fallback), are stored on this device only (IndexedDB) and merged on top. */
(function () {
  "use strict";
  var APP_VERSION = "1.7.1";
  var SHARE_URL = "https://neuresthetics.github.io/anova_language_dev_public/";
  var FEEDBACK_EMAIL = "neuresthetics@gmail.com";
  var LS = { settings: "wb.settings", hidden: "wb.hidden", log: "wb.log", custom: "wb.custom" };
  var DEFAULT_SETTINGS = {
    voiceURI: "", voiceName: "", rate: 0.9, pitch: 1.0, volume: 1.0,
    wordCase: "asis", keyCase: "upper",
    showPictures: true, prediction: true, sayLetters: true, highlight: true,
    storyMode: "smooth", returnHome: false, tapGuardMs: 400, gateTripleTap: false,
    logEnabled: false, allVoices: false,
    wordsShown: "",          // "" = the pack's default (config.wordsShown), else starter | middle | full | custom
    levelInFolders: false,   // also mask words inside folders by level (levels with gate: true always do)
    pathsSpeakEach: true,    // Paths: speak each tapped word. Off = speak the whole phrase at the end.
    pathsHideHiddenStem: true, // hide a pattern when every stem word is parent-hidden
    pathsSet: "auto",        // auto = follow Words shown; else starter | middle | expanded | sentences | all
    pathsShowTab: true,      // Paths tab on the tab bar. Off keeps the empty slot so home / abc do not move.
    pathsToWords: true,      // → words copies a finished phrase. Off leaves the button in place and inert.
    pathsMaxChoices: 6,      // open-slot fringe length (2, 3, 4, or 6). Fixed pairs are not cut down.
    pathsPreferRecent: true, // among non-preferred fringe words, float ones from the on-device usage log
    /* 1.5.3 look + access (defaults keep the board looking as before) */
    clearMode: "hold",       // tap | hold (hold ~0.8 s; a short "undo clear" follows) | hide
    showMode: "",            // "" = follow showPictures (both / text); "both" | "pic" | "text"
    holdMs: 0,               // a press must last this long before it counts (0 = off: tap on release)
    spacing: "normal",       // normal | more
    contrast: "normal",      // normal | high
    textSize: "normal",      // normal | large | larger
    boardColor: "dark",      // dark | light | blue
    bigButtons: false,       // "Starter (big buttons)": same words and order, empty rows/columns closed up
    simpleMode: false,       // 1.7: Simple mode, one page of big buttons (parent settings only)
    simpleWords: null,       // ids chosen for Simple mode (up to 9), in order; null = the usual first signed words
    simpleMove: true,        // 1.7.1: in Simple mode, holding a button ~0.5 s lets her drag it to another place
    buttonLook: "classic"    // 1.6: classic | chunky | tint | pebble (surface only; positions never change)
  };
  /* Letter NAMES as the voice should say them (a lone "A" can come out as "uh", and
     capitals as "capital A"), so every key is spoken as its name. */
  /* A is the one letter with no safe respelling: iOS Safari reads lowercase "a" as the article
     "uh" and "ay" as "eye" (Jason heard "eye" on her iPad in 1.5.4; TTS users report the same
     "Ay says I" problem, community.articulate.com/discussions/discuss/how-to-get-text-to-speech-
     to-pronounce-phonetics-and-all-the-individual-letters-/933907). A single capital letter
     followed by a period is read as a letter/initial, i.e. its name /eI/, so A uses "A.".
     Fallbacks if a voice still gets it wrong: "eigh" (reported to work in that thread), then "eh". */
  var LETTER_NAMES = { a: "A.", b: "bee", c: "see", d: "dee", e: "ee", f: "ef", g: "gee", h: "aitch",
    i: "eye", j: "jay", k: "kay", l: "el", m: "em", n: "en", o: "oh", p: "pee", q: "cue", r: "ar",
    s: "ess", t: "tee", u: "you", v: "vee", w: "double you", x: "ex", y: "why", z: "zee" };
  /* Spoken forms used when no board word supplies a "say" (iOS reads a lone "I" as "capital I"). */
  var SAY_DEFAULTS = { i: "eye" };
  /* Spoken forms for a word said ON ITS OWN (a tapped button, a tapped story word). Inside a
     sentence the voice reads these naturally, so the plain text is used there. */
  var SAY_ALONE = { a: "uh", the: "thuh" };
  function sayFor(word) {
    var k = String(word).toLowerCase(), w = wordByLabel[k];
    return (w && w.say) || SAY_DEFAULTS[k] || null;
  }
  var NOVELTY = /^(albert|bad news|bahh|bells|boing|bubbles|cellos|good news|jester|organ|pipe organ|superstar|trinoids|whisper|wobble|zarvox|deranged|hysterical)\b/i;
  /* Automatic voice: rank English voices by quality. en-US always wins over other English;
     known robotic voices sink; a local voice only wins a tie. On iPad this picks a
     Premium/Enhanced voice if one is downloaded, else Samantha (as before). */
  var ROBOTIC = /espeak|\bfred\b|\balbert\b|zarvox|trinoids|\bralph\b|kathy|junior/i;
  function voiceScore(v) {
    var n = v.name || "", s = 0;
    if (!/^en/i.test(v.lang || "")) return -1000;
    // 1.5.6: the iPad's own English (e.g. en-GB) wins; otherwise en-US over other English
    var want = String((navigator.languages && navigator.languages[0]) || navigator.language || "en-US").replace("_", "-").toLowerCase();
    var vl = String(v.lang || "").replace("_", "-").toLowerCase();
    if (/^en-/.test(want) && vl === want) s += 200;   // beats any name bonus below
    else if (/^en[-_]US/i.test(v.lang)) s += 100;
    if (NOVELTY.test(n) || ROBOTIC.test(n)) s -= 200;
    if (/premium/i.test(n)) s += 60;
    else if (/enhanced/i.test(n)) s += 55;
    if (/natural|neural/i.test(n)) s += 50;
    if (/google us english/i.test(n)) s += 40;
    if (/samantha/i.test(n)) s += 40;
    if (/\b(ava|allison|aria|jenny|zoe|evan|nathan)\b/i.test(n)) s += 35;
    if (/online/i.test(n)) s += 10;
    if (/microsoft david desktop|microsoft zira desktop|microsoft mark/i.test(n)) s -= 20;
    if (v.default) s += 2;
    if (v.localService) s += 1;
    return s;
  }
  function bestVoice(vs) {
    var best = null, bs = -999;
    (vs || []).forEach(function (v) { var sc = voiceScore(v); if (sc > bs) { bs = sc; best = v; } });
    return best;
  }
  var Store = window.WBStore, Zip = window.WBZip;

  /* ------------------------------------------------------------ helpers */
  function readJSON(k, fb) { try { var s = localStorage.getItem(k); return s ? JSON.parse(s) : fb; } catch (e) { return fb; } }
  function writeJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn("save failed", e); } }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function today() { var d = new Date(); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }

  var settings = Object.assign({}, DEFAULT_SETTINGS, readJSON(LS.settings, {}));
  // 1.6: setups saved before button looks (or with an unknown look) keep the classic buttons
  if (["classic", "chunky", "tint", "pebble"].indexOf(settings.buttonLook) < 0) settings.buttonLook = "classic";
  // 1.7: Simple mode is off unless a parent turned it on; its word list must be a short list of ids
  settings.simpleMode = settings.simpleMode === true;
  settings.simpleMove = settings.simpleMove !== false;
  if (!Array.isArray(settings.simpleWords)) settings.simpleWords = null;
  else settings.simpleWords = settings.simpleWords.filter(function (x) { return typeof x === "string"; }).slice(0, 9);
  /* 1.5.4: letters are said by name when typed. Saved settings from before this carry the old
     "off" default, so turn it on once; a parent can still switch it off afterwards. */
  if (!settings.migrated154) { settings.sayLetters = true; settings.migrated154 = true; try { localStorage.setItem(LS.settings, JSON.stringify(settings)); } catch (e) { /* private mode */ } }
  function saveSettings() { writeJSON(LS.settings, settings); }

  /* ------------------------------------------------------------ pack + media (on-device only) */
  var pack = null;          // personal pack from IndexedDB, or null = generic board
  var media = {};           // key -> {type, data: ArrayBuffer}
  var mediaUrls = {};       // key -> object URL
  function mediaURL(key) {
    if (!key) return null;
    if (media[key]) {
      if (!mediaUrls[key]) mediaUrls[key] = URL.createObjectURL(new Blob([media[key].data], { type: media[key].type }));
      return mediaUrls[key];
    }
    if (/^(https?:|data:|blob:)/.test(key)) return key;   // explicit URL
    if (isAppFile(key)) return key;                        // built-in (media/) or private overlay (private/) file
    return null;
  }
  function mediaBuffer(key) {
    if (media[key]) return Promise.resolve(media[key].data);
    if (/^(https?:|data:)/.test(key)) {
      return fetch(key).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); });
    }
    if (isAppFile(key)) return fetch(key).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.arrayBuffer(); });
    return Promise.reject(new Error("not in pack"));
  }
  function isAppFile(key) { return /^(media|private)\/[\w\-\/.]+$/.test(key) && key.indexOf("..") < 0; }
  function resetMediaUrls() { Object.keys(mediaUrls).forEach(function (k) { URL.revokeObjectURL(mediaUrls[k]); }); mediaUrls = {}; }
  function savePack() { return Store.put("kv", "pack", pack); }
  function ensurePack() {
    if (pack) return pack;
    pack = { format: "wordboard-pack", version: 2, name: "On this device", created: new Date().toISOString(),
      config: { pages: [], words: [] }, stories: [], includeSampleStories: true };
    return pack;
  }

  /* ------------------------------------------------------------ config */
  var config, problems = [], pageById = {}, cellMap = {}, wordByLabel = {}, stories = [];
  /* Layers, bottom to top: built-in board (words.js) -> private overlay (private/overlay.js, if present)
     -> things added on this device (pack in IndexedDB: photos, recordings, own words/stories).
     Built-in positions always win for words that exist in the built-in board, so app updates can add
     words and the device copy never freezes an old layout (a pack with  replace: true  still can). */
  var priv = window.AAC_PRIVATE || null;
  function mergeWords(cfg, words, opts) {
    var byId = {}, used = {};
    cfg.words.forEach(function (w) { byId[w.id] = w; used[w.page + ":" + w.row + "," + w.col] = 1; });
    (words || []).forEach(function (w) {
      if (!w || !w.id) return;
      var have = byId[w.id];
      if (have) {
        ["image", "audio", "say", "emoji"].forEach(function (k) { if (w[k] && (!opts.onlyMedia || k !== "say" && k !== "emoji") && (!opts.mediaOk || opts.mediaOk(w[k], k))) have[k] = w[k]; });
      } else if (w.label && w.page && w.row && w.col) {
        var k = w.page + ":" + w.row + "," + w.col;
        if (!used[k] && cfg.pages.some(function (p) { return p.id === w.page; })) { cfg.words.push(clone(w)); used[k] = 1; byId[w.id] = w; }
      }
    });
  }
  function mergePages(cfg, pages) {
    (pages || []).forEach(function (p) { if (p && p.id && !cfg.pages.some(function (q) { return q.id === p.id; })) cfg.pages.push(clone(p)); });
  }
  function loadConfig() {
    var builtIn = window.AAC_DEFAULT_CONFIG || { pages: [{ id: "home", title: "Home", rows: 5, cols: 8 }], words: [] };
    if (pack && pack.replace && pack.config && pack.config.pages) config = clone(pack.config);
    else {
      config = clone(builtIn);
      if (priv && priv.config) { mergePages(config, priv.config.pages); mergeWords(config, priv.config.words, {}); }
      if (priv && priv.words) mergeWords(config, priv.words, {});
      if (pack && pack.config) {
        mergePages(config, pack.config.pages);
        // device layer: keep photos/recordings that really are on this device; ignore stale positions
        mergeWords(config, pack.config.words, { onlyMedia: true, mediaOk: function (v) { return !!media[v] || /^(https?:|data:)/.test(v); } });
        var kw = {}; (config.knownWords || []).concat(pack.config.knownWords || []).forEach(function (x) { kw[x] = 1; });
        config.knownWords = Object.keys(kw);
      }
    }
    var hidden = readJSON(LS.hidden, {});
    config.words.forEach(function (w) { if (Object.prototype.hasOwnProperty.call(hidden, w.id)) w.hidden = !!hidden[w.id]; });
    setupLevels(); migrateLevels();
    validate();
    // stories: private overlay first, then built-in; a device story replaces one with the same id
    // only if a parent added photos on the device (otherwise built-in updates win).
    var list = [], idx = {};
    function put(s, replace) {
      if (!s || !s.id) return;
      if (idx[s.id] == null) { idx[s.id] = list.length; list.push(s); } else if (replace) list[idx[s.id]] = s;
    }
    ((priv && priv.stories) || []).forEach(function (s) { put(s, true); });
    (window.AAC_STORIES || []).forEach(function (s) { put(s, false); });
    ((pack && pack.stories) || []).forEach(function (s) { put(s, pack.replace || hasDevicePhotos(s)); });
    if (pack && pack.replace && pack.includeSampleStories === false) list = list.filter(function (s) { return (pack.stories || []).some(function (x) { return x.id === s.id; }); });
    stories = list;
  }
  function hasDevicePhotos(s) {
    var keys = [s.image].concat((s.pages || []).map(function (p) { return p.image || p.pic; }));
    return keys.some(function (k) { return k && media[k] && /-\d{10,}\.jpg$/.test(k); });
  }
  function validate() {
    problems = []; pageById = {}; cellMap = {}; wordByLabel = {};
    var ids = {};
    config.pages.forEach(function (p) {
      if (pageById[p.id]) problems.push("Duplicate page id: " + p.id);
      p.rows = p.rows || 5; p.cols = p.cols || 8; pageById[p.id] = p; cellMap[p.id] = {};
    });
    if (!pageById.home) problems.push('No page with id "home".');
    config.words.forEach(function (w) {
      if (!w.id) w.id = (w.page + "-" + w.label).toLowerCase().replace(/\s+/g, "-");
      if (ids[w.id]) problems.push('Duplicate word id "' + w.id + '".');
      ids[w.id] = true;
      var p = pageById[w.page];
      if (!p) { problems.push('"' + w.label + '": page "' + w.page + '" does not exist.'); return; }
      if (!(w.row >= 1 && w.row <= p.rows && w.col >= 1 && w.col <= p.cols)) {
        problems.push('"' + w.label + '" at row ' + w.row + ", col " + w.col + " is outside the " + p.rows + "x" + p.cols + " grid of " + p.id + "."); return;
      }
      var key = w.row + "," + w.col;
      if (cellMap[p.id][key]) { problems.push('"' + w.label + '" and "' + cellMap[p.id][key].label + '" both use ' + p.id + " row " + w.row + " col " + w.col + '. Kept "' + cellMap[p.id][key].label + '".'); return; }
      if (w.level != null && !(+w.level >= 1 && +w.level <= MAX_LEVEL && Math.round(+w.level) === +w.level)) problems.push('"' + w.label + '": level should be 1 to ' + MAX_LEVEL + " (got " + w.level + ").");
      if (w.type === "folder" && !pageById[w.target]) problems.push('Folder "' + w.label + '" points to missing page "' + w.target + '".');
      cellMap[p.id][key] = w;
      if (w.type !== "folder" && !w.ending) { var l = String(w.label).toLowerCase(); if (!wordByLabel[l] || (!wordByLabel[l].audio && w.audio)) wordByLabel[l] = w; }
    });
    problems.forEach(function (m) { console.warn("[words config] " + m); });
  }

  /* ------------------------------------------------------------ words shown (progressive reveal)
     AAC practice: MASK buttons, never move them. A masked word leaves an empty cell, so every
     visible button keeps its place as more words are revealed. Levels are DATA: config.levels
     (words.js) = [{ id, n, label, hint, gate }], n = 1..MAX. "full" = every level. A word's level
     is its "level" field (else the generic defaults below). Folder buttons show unless they carry
     a level above the chosen one. Levels with  gate: true  stay masked inside folders even when
     "also use this level inside folders" is off (so new tiers never appear unannounced).
     Old packs without "levels" get the classic three (starter / middle / full). */
  var CLASSIC_LEVELS = [{ id: "starter", n: 1, label: "Starter" }, { id: "middle", n: 2, label: "Middle" }];
  var LEVELS = {}, LEVEL_LIST = [], MAX_LEVEL = 3, LEVEL_BY_N = {};
  function setupLevels() {
    var list = (config && Array.isArray(config.levels) && config.levels.length) ? config.levels : CLASSIC_LEVELS;
    LEVEL_LIST = list.filter(function (l) { return l && l.id && +l.n >= 1; }).map(function (l) { return Object.assign({}, l, { n: +l.n }); })
      .sort(function (a, b) { return a.n - b.n; });
    MAX_LEVEL = Math.max(3, LEVEL_LIST.length ? LEVEL_LIST[LEVEL_LIST.length - 1].n : 3);
    LEVELS = {}; LEVEL_BY_N = {};
    LEVEL_LIST.forEach(function (l) { LEVELS[l.id] = l.n; LEVEL_BY_N[l.n] = l; });
    LEVELS.full = MAX_LEVEL;
  }
  var GENERIC_LEVEL = {};
  // Generic defaults from published toddler/preschool core-vocabulary lists (not any one child's words).
  ("i|you|want|more|help|go|stop|yes|no|all done|it|that|my|mine|up|in|on|off|what|here|eat|drink|play|look|like|not")
    .split("|").forEach(function (l) { GENERIC_LEVEL[l] = 1; });
  ("open|down|out|get|put|see|do|make|come|again|some|all|and|don't|please|thank you|your|good|big|little|" +
   "different|same|there|where|where?|hi|bye|finished|my turn|turn|me|we|is|can|the|a|to|this|now")
    .split("|").forEach(function (l) { GENERIC_LEVEL[l] = 2; });
  /* One-time settings migration (levelsVersion 2 = data-defined levels, 1.4.0). Saved "full" used
     to mean levels 1-3; it becomes "expanded" so the new levels (4-5) don't appear on a device by
     surprise. A Custom board keeps its base (3 = Expanded now), so new words start hidden there. */
  function migrateLevels() {
    if ((+settings.levelsVersion || 1) >= 2) return;
    if (!LEVELS.expanded || LEVELS.expanded >= MAX_LEVEL) return;   // board without the new levels: nothing to do yet
    if (settings.wordsShown === "full") settings.wordsShown = "expanded";
    if (customVis && !(+customVis.base >= 1)) { customVis.base = 3; writeJSON(LS.custom, customVis); }
    settings.levelsVersion = 2; saveSettings();
  }
  function wordLevel(w) {
    var n = +w.level;
    if (n >= 1 && n <= MAX_LEVEL) return Math.round(n);
    if (w.type === "folder") return 1;
    return Math.min(GENERIC_LEVEL[String(w.label).toLowerCase()] || 3, MAX_LEVEL);
  }
  function gatedLevel(n) { var l = LEVEL_BY_N[n]; return !!(l && l.gate); }
  var customVis = readJSON(LS.custom, null);          // { base: 1..MAX, shown: { wordId: true/false } }
  if (!customVis || typeof customVis !== "object" || !customVis.shown) customVis = null;
  function wordsShownMode() {
    var m = settings.wordsShown || (config && config.wordsShown) || "full";
    if (LEVELS[m] >= MAX_LEVEL) return "full";       // the top level IS "full"
    return LEVELS[m] || m === "custom" ? m : "full";
  }
  function currentLevel() {
    var mode = wordsShownMode();
    if (mode === "custom") return Math.min((customVis && +customVis.base) || MAX_LEVEL, MAX_LEVEL);
    return LEVELS[mode] || MAX_LEVEL;
  }
  function isShown(w, pageId) {
    if (!w) return false;
    var mode = wordsShownMode(), lv = currentLevel();
    if (w.type === "folder") return !w.hidden && wordLevel(w) <= lv;
    if (mode === "custom" && customVis && Object.prototype.hasOwnProperty.call(customVis.shown, w.id)) return !!customVis.shown[w.id];
    if (w.hidden) return false;
    var wl = wordLevel(w);
    if (wl <= lv) return true;
    if ((pageId || w.page) !== "home" && !settings.levelInFolders) return !gatedLevel(wl);
    return false;
  }
  function setWordsShown(mode) {
    if (mode === "custom" && !customVis) { customVis = { base: currentLevel(), shown: {} }; writeJSON(LS.custom, customVis); }
    settings.wordsShown = mode; saveSettings();
  }
  /* Level menu: built from config.levels, with counts taken from the board itself (home words
     per level, cumulative), so it never goes stale. The top level is shown as "Full". */
  function homeCountsByLevel() {
    var n = []; for (var i = 0; i <= MAX_LEVEL; i++) n.push(0);
    config.words.forEach(function (w) { if (w.page === "home" && w.type !== "folder" && cellMap.home && cellMap.home[w.row + "," + w.col] === w) n[wordLevel(w)]++; });
    return n;
  }
  function pickLevel(v) {
    settings.bigButtons = v === "starter-big"; saveSettings();
    setWordsShown(v === "starter-big" ? "starter" : v); syncSettingsUI(); renderVisibility();
  }
  function labelLevelOptions() {
    var sel = $("set-wordsshown"); if (!sel) return;
    var n = homeCountsByLevel(), cum = 0, total = 0, opts = [];
    for (var i = 1; i <= MAX_LEVEL; i++) total += n[i];
    LEVEL_LIST.forEach(function (l) {
      if (l.n >= MAX_LEVEL) return;
      cum = 0; for (var i = 1; i <= l.n; i++) cum += n[i];
      if (l.n === 1) opts.push(["starter-big", l.label + " (big buttons)" + (l.age ? " (" + l.age + ")" : "") + ": same " + cum + " words, same order, bigger"]);
      opts.splice(l.n === 1 ? opts.length - 1 : opts.length, 0, [l.id, l.label + (l.age ? " (" + l.age + ")" : "") + ": " + (l.n === 1 ? "the " + cum + " most-used home words" : cum + " home words") + (l.hint ? " (" + l.hint + ")" : "")]);
    });
    var top = LEVEL_BY_N[MAX_LEVEL];
    opts.push(["full", "Full" + (top && top.age ? " (" + top.age + ")" : "") + ": every word" + (top && top.n > 3 ? ", all levels up to " + top.label : "") + " (" + total + " on home)"]);
    opts.push(["custom", "Custom: tap words below to show / hide"]);
    sel.textContent = "";
    opts.forEach(function (o) { var e = el("option", null, o[1]); e.value = o[0]; sel.appendChild(e); });
  }
  function shownCount(pageId) {
    var n = 0, all = 0;
    config.words.forEach(function (w) { if (w.page === pageId && w.type !== "folder" && cellMap[pageId][w.row + "," + w.col] === w) { all++; if (isShown(w, pageId)) n++; } });
    return [n, all];
  }

  /* ------------------------------------------------------------ text case + fitting */
  function caseWord(t) {
    t = String(t);
    if (settings.wordCase === "upper") return t.toUpperCase();
    if (settings.wordCase === "capital") return t.replace(/(^|\s)(\S)/g, function (m, a, b) { return a + b.toUpperCase(); });
    return t;
  }
  function caseTyped(t) { t = String(t).toLowerCase(); if (t === "i") t = "I"; return caseWord(t); }
  function caseKey(L) { return settings.keyCase === "lower" ? L.toLowerCase() : L.toUpperCase(); }
  var TEXT_SCALE = { normal: 1, large: 1.18, larger: 1.36 };
  var mctx = document.createElement("canvas").getContext("2d");
  function textW(t, fam) { mctx.font = "800 100px " + fam; return mctx.measureText(t).width || t.length * 60; }
  /* Size each label so its longest word fits the button width; short words share the same max size. */
  function fitLabels(root) {
    var btns = root.querySelectorAll(".cell.btn:not(.key)");
    for (var i = 0; i < btns.length; i++) {
      var b = btns[i], l = b.querySelector(".lbl"); if (!l) continue;
      // drop the previous pass's sizes before measuring, so old sizes can't carry over
      var e0 = b.querySelector(".emo"), p0 = b.querySelector(".pic");
      l.style.fontSize = ""; if (e0) e0.style.fontSize = ""; if (p0) { p0.style.height = ""; p0.style.maxWidth = ""; }
    }
    for (i = 0; i < btns.length; i++) {
      var b = btns[i], l = b.querySelector(".lbl"); if (!l) continue;
      var cs = getComputedStyle(b);
      var W = b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
      var H = b.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom);
      if (W <= 0 || H <= 0) continue;
      var fam = getComputedStyle(l).fontFamily, text = l.textContent, words = text.split(/\s+/);
      var pic = !b.classList.contains("nopic"), usable = W * 0.9;
      var e = b.querySelector(".emo"), ph = b.querySelector(".pic");
      // 1.5.6 picture only: the picture fills the button (the word stays for screen readers only)
      if (pic && b.classList.contains("piconly")) {
        if (e) e.style.fontSize = Math.floor(Math.min(H * 0.78, W * 0.78)) + "px";
        if (ph) { var hp = Math.floor(Math.min(H * 0.9, W)); ph.style.height = hp + "px"; ph.style.maxWidth = W + "px"; }
        continue;
      }
      // 1.5.6 text size: large / larger grow the word (the picture gives up a little room)
      var ts = TEXT_SCALE[settings.textSize] || 1, es = 1 / Math.sqrt(ts);
      if (settings.buttonLook === "tint") es *= 1.3;   // 1.6 tint look: bigger pictures
      // words shorter than "more" are sized like "more", so short and 4-letter words match
      var ref = textW("more", fam);
      var eh1 = 0.37 * es, eh2 = 0.31 * es;
      if (b.closest(".grid.simple")) { eh1 *= 1.22; eh2 *= 1.18; }   // 1.7 Simple mode: bigger pictures
      var size = Math.min(100 * usable / Math.max(ref, textW(text, fam)), H * (pic ? Math.min(0.36 * ts, (0.9 - eh1) / 1.08) : Math.min(0.5 * ts, 0.85))), two = false;
      if (words.length > 1) {
        var widest = Math.max.apply(null, words.map(function (w) { return Math.max(ref, textW(w, fam)); }));
        var s2 = Math.min(100 * usable / widest, H * (pic ? Math.min(0.27 * ts, (0.9 - eh2) / 2.1) : Math.min(0.38 * ts, 0.43)));
        if (s2 > size * 1.08) { size = s2; two = true; }
      }
      size = Math.min(size, (pic ? 60 : 84) * ts);
      l.style.fontSize = Math.floor(size) + "px";
      l.style.whiteSpace = two ? "normal" : "nowrap";
      if (e) e.style.fontSize = Math.floor(Math.min(H * (two ? eh2 : eh1), W * 0.55)) + "px";
      if (ph) { var h = Math.floor(Math.min(H * (two ? 0.34 : 0.42) * es, W)); ph.style.height = h + "px"; ph.style.maxWidth = W + "px"; }
    }
  }

  /* ------------------------------------------------------------ speech */
  var Speech = {
    synth: window.speechSynthesis || null, voices: [], unlocked: false, keep: [],
    load: function () {
      if (!this.synth) return;
      var v = this.synth.getVoices() || [];
      if (v.length && v.length !== this.voices.length) { this.voices = v; fillVoiceSelect(); }
    },
    init: function () {
      if (!this.synth) return;
      var self = this;
      this.load();
      if (this.synth.addEventListener) this.synth.addEventListener("voiceschanged", function () { self.load(); });
      else this.synth.onvoiceschanged = function () { self.load(); };
      // iOS often loads voices late and may never fire voiceschanged: poll briefly.
      var tries = 0, t = setInterval(function () { self.load(); tries++; if (tries > 40 || (self.voices.length && tries > 8)) clearInterval(t); }, 250);
    },
    voice: function () {
      var vs = this.voices; if (!vs.length) return null;
      var i;
      for (i = 0; i < vs.length; i++) if (settings.voiceURI && vs[i].voiceURI === settings.voiceURI) return vs[i];
      for (i = 0; i < vs.length; i++) if (settings.voiceName && vs[i].name === settings.voiceName) return vs[i];
      return bestVoice(vs);
    },
    speak: function (text, opts) {
      opts = opts || {};
      if (!this.synth || !text) { if (opts.onend) setTimeout(opts.onend, 0); return; }
      var s = this.synth;
      if (s.speaking || s.pending) s.cancel();
      if (s.paused) s.resume();
      var u = new SpeechSynthesisUtterance(text), v = this.voice();
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = "en-US";
      u.rate = +settings.rate || 1; u.pitch = +settings.pitch || 1; u.volume = +settings.volume || 1;
      var done = false, self = this;
      function finish() { if (done) return; done = true; self.keep = self.keep.filter(function (x) { return x !== u; }); if (opts.onend) opts.onend(); }
      u.onend = finish;
      u.onerror = function (e) { if (e && e.error && e.error !== "interrupted" && e.error !== "canceled") console.info("speech:", e.error); finish(); };
      if (opts.onboundary) u.onboundary = function (e) { if (e.name === "word" || e.name === undefined) opts.onboundary(e.charIndex); };
      this.keep.push(u);            // keep a reference: engines can garbage-collect utterances mid-speech
      // 1.5.6: if the engine never reports the end, stop showing "speaking" after a generous estimate
      var guessMs = 3000 + String(text).length * 200 / Math.max(0.5, +settings.rate || 1);
      var wd = setTimeout(finish, guessMs);
      var fin0 = finish; finish = function () { clearTimeout(wd); fin0(); };
      u.onend = finish;
      s.speak(u);
      this.unlocked = true;
    },
    /* Call inside a tap before async work that may speak later (iOS: speech must start from a gesture). */
    unlock: function () {
      if (this.unlocked || !this.synth) return;
      try { var u = new SpeechSynthesisUtterance(" "); u.volume = 0; this.keep.push(u); this.synth.speak(u); } catch (e) {}
      this.unlocked = true;
    },
    stop: function () { if (this.synth && (this.synth.speaking || this.synth.pending)) this.synth.cancel(); }
  };

  /* ------------------------------------------------------------ recorded clips (Web Audio) */
  var Clips = {
    ctx: null, buffers: {}, missing: {}, src: null,
    unlock: function () {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) { try { this.ctx = new AC(); } catch (e) { return; } }
      if (this.ctx.state === "suspended") this.ctx.resume();
      if (!this._primed) { try { var b = this.ctx.createBuffer(1, 1, 22050), s = this.ctx.createBufferSource(); s.buffer = b; s.connect(this.ctx.destination); s.start(0); } catch (e) {} this._primed = true; }
    },
    play: function (key) {
      var self = this;
      if (!key || this.missing[key] || !this.ctx) return Promise.resolve(false);
      var get = this.buffers[key] ? Promise.resolve(this.buffers[key]) :
        mediaBuffer(key).then(function (ab) { return new Promise(function (res, rej) { self.ctx.decodeAudioData(ab.slice(0), res, rej); }); })
          .then(function (buf) { self.buffers[key] = buf; return buf; });
      return get.then(function (buf) {
        return new Promise(function (res) {
          self.stop();
          var s = self.ctx.createBufferSource(); s.buffer = buf;
          var g = self.ctx.createGain(); g.gain.value = +settings.volume || 1;
          s.connect(g); g.connect(self.ctx.destination);
          s.onended = function () { if (self.src === s) self.src = null; res(true); };
          self.src = s; s._res = res; s.start(0);
        });
      }).catch(function (e) { self.missing[key] = true; console.info("recording unavailable, using voice:", key, e && e.message); return false; });
    },
    stop: function () { if (this.src) { var s = this.src; this.src = null; try { s.onended = null; s.stop(); } catch (e) {} if (s._res) s._res(false); } },
    reset: function () { this.buffers = {}; this.missing = {}; }
  };
  function hasClip(key) { return !!key && !Clips.missing[key] && (!!media[key] || !!mediaURL(key)); }

  /* ------------------------------------------------------------ talker */
  var seq = 0, hlFn = null;
  function speakingOn(on) { document.body.classList.toggle("speaking", !!on); var s = $("btn-speak"); if (s) { var t = s.querySelector(".txt"); if (t) t.textContent = on ? "speaking" : "speak"; } }
  function stopAll() { seq++; Speech.stop(); Clips.stop(); if (hlFn) hlFn(-1); speakingOn(false); }
  /* tokens [{text, say, audio}], idx[i] = highlight index, opts {hl: fn, each: speak word by word} */
  function talk(tokens, idx, opts) {
    opts = opts || {};
    stopAll();
    var my = seq, hl = opts.hl || highlightMsg; hlFn = hl;
    speakingOn(true);
    Clips.unlock();
    if (tokens.some(function (t) { return hasClip(t.audio); })) Speech.unlock();
    var segs = [];
    tokens.forEach(function (t, i) {
      var ix = idx ? idx[i] : -1;
      if (hasClip(t.audio)) segs.push({ audio: t.audio, tok: t, idx: ix });
      else {
        var last = segs[segs.length - 1];
        if (opts.each || !last || last.audio) { last = { parts: [] }; segs.push(last); }
        var alone = tokens.length === 1 && !t.punct && (t.sayAlone || SAY_ALONE[String(t.text).toLowerCase()]);
        last.parts.push({ text: (alone || t.say || t.text) + (t.punct || ""), idx: ix });
      }
    });
    function next(k) {
      if (my !== seq) return;
      if (k >= segs.length) { hl(-1); speakingOn(false); return; }
      var sg = segs[k];
      if (sg.audio) {
        hl(sg.idx);
        Clips.play(sg.audio).then(function (ok) {
          if (my !== seq) return;
          if (ok) next(k + 1); else speakParts([{ text: sg.tok.say || sg.tok.text, idx: sg.idx }], function () { next(k + 1); });
        });
      } else speakParts(sg.parts, function () { next(k + 1); });
    }
    function speakParts(parts, done) {
      var text = "", starts = [];
      parts.forEach(function (p, i) { if (i) text += " "; starts.push(text.length); text += p.text; });
      if (parts.length) hl(parts[0].idx);
      Speech.speak(text, {
        onboundary: function (ci) { if (my !== seq) return; var j = 0; for (var i = 0; i < starts.length; i++) if (ci >= starts[i]) j = i; hl(parts[j].idx); },
        onend: function () { if (my === seq) done(); }
      });
    }
    next(0);
  }

  /* ------------------------------------------------------------ message bar */
  var msg = { tokens: [], buf: "" };
  function highlightMsg(i) {
    if (!settings.highlight) i = -1;
    var toks = $("msg").querySelectorAll(".tok");
    for (var k = 0; k < toks.length; k++) toks[k].classList.toggle("now", k === i);
  }
  function renderMsg() {
    var m = $("msg"); m.textContent = "";
    msg.tokens.forEach(function (t, i) { m.appendChild(el("span", "tok" + (i === msg.tokens.length - 1 && msg.fresh ? " fresh" : ""), (t.typed ? caseTyped(t.text) : caseWord(t.text)) + (t.punct || ""))); });
    if (state.view === "keyboard" || msg.buf) {
      var b = el("span", "buf", msg.buf ? caseTyped(msg.buf) : "");
      if (state.view === "keyboard") b.appendChild(el("span", "caret"));
      m.appendChild(b);
    }
    // 1.5.6: a long message starts at the top (so the first line can be scrolled back to) and
    // jumps to the newest word; a short one stays centred.
    m.classList.toggle("overflow", m.scrollHeight > m.clientHeight + 2);
    m.scrollTop = m.scrollHeight;
    // Something new went in after a clear (or after a Paths sentence was added): the old message
    // can't come back over it, and the button is a plain clear again.
    if (undoClear && msgSig() !== undoClear.sig) { clearTimeout(undoClear.t); undoClear = null; clearLabel(); }
    updateEndingButtons();
  }
  function msgSig() { return msg.tokens.map(function (t) { return t.text + (t.punct || ""); }).join(" ") + "|" + msg.buf; }
  function tokenFromWord(w) { return { text: w.label, say: w.say || (w.type !== "folder" ? SAY_DEFAULTS[String(w.label).toLowerCase()] : null), sayAlone: w.sayAlone, audio: w.audio, id: w.id, typed: false }; }
  function tokenFromTyped(text) { var w = wordByLabel[text.toLowerCase()]; return { text: text.toLowerCase(), say: sayFor(text), audio: w && w.audio, id: w ? w.id : null, typed: true }; }
  function commitBuf(speakIt) {
    if (!msg.buf) return null;
    var t = tokenFromTyped(msg.buf);
    msg.buf = ""; msg.tokens.push(t); logUse(t.text);
    if (speakIt) talk([t], [msg.tokens.length - 1]);
    return t;
  }
  function addWord(w) {
    commitBuf(false);
    var t = tokenFromWord(w);
    msg.tokens.push(t); logUse(w.label); msg.fresh = true; renderMsg();
    clearTimeout(msg.freshT); msg.freshT = setTimeout(function () { msg.fresh = false; var f = $("msg").querySelector(".tok.fresh"); if (f) f.classList.remove("fresh"); }, 1500);
    talk([t], [msg.tokens.length - 1]);
  }
  function speakMessage() {
    commitBuf(false); renderMsg();
    if (msg.tokens.length) talk(msg.tokens, msg.tokens.map(function (_, i) { return i; }));
  }
  /* ---------- word endings (-s, -ing, -ed, 's): change the LAST word in the bar ---------- */
  var IRREGULAR_PAST = { go: "went", eat: "ate", see: "saw", run: "ran", come: "came", do: "did", make: "made",
    get: "got", give: "gave", take: "took", sit: "sat", stand: "stood", find: "found", sleep: "slept", read: "read",
    drink: "drank", have: "had", say: "said", think: "thought", know: "knew", feel: "felt", fall: "fell",
    break: "broke", throw: "threw", catch: "caught", buy: "bought", bring: "brought", build: "built", draw: "drew",
    write: "wrote", ride: "rode", swim: "swam", sing: "sang", tell: "told", hold: "held", put: "put", cut: "cut",
    hurt: "hurt", hit: "hit", win: "won", lose: "lost", wake: "woke", wear: "wore", fly: "flew", forget: "forgot",
    begin: "began", leave: "left", keep: "kept", teach: "taught", hide: "hid", bite: "bit", blow: "blew",
    grow: "grew", am: "was", is: "was", are: "were", can: "could", will: "would", feed: "fed", meet: "met",
    send: "sent", spend: "spent" };
  var IRREGULAR_PLURAL = { child: "children", man: "men", woman: "women", mouse: "mice", foot: "feet",
    tooth: "teeth", person: "people", goose: "geese", sheep: "sheep", fish: "fish", deer: "deer", moose: "moose",
    leaf: "leaves", knife: "knives", wolf: "wolves", shelf: "shelves", half: "halves", wife: "wives", life: "lives",
    calf: "calves", ox: "oxen", kid: "kids", go: "goes", do: "does", have: "has", be: "is", am: "is", are: "is",
    potato: "potatoes", tomato: "tomatoes", hero: "heroes" };
  var IRREGULAR_ING = { be: "being", see: "seeing", lie: "lying", die: "dying", tie: "tying", begin: "beginning",
    forget: "forgetting", visit: "visiting", open: "opening", happen: "happening", listen: "listening" };
  var DOUBLE_LONG = { begin: 1, forget: 1, regret: 1, prefer: 1, admit: 1, permit: 1, upset: 1 };
  var ENDING_SAY = { s: "s", ing: "ing", ed: "ed", poss: "apostrophe s" };
  var SAY_INFLECTED = { "read@ed": "red" };
  function cvc(w) { return /^[^aeiou]*[aeiou][^aeiouwxy]$/.test(w) || !!DOUBLE_LONG[w]; }
  function inflect(word, kind) {
    var w = String(word).toLowerCase();
    if (!/^[a-z']+$/.test(w)) return null;
    if (kind === "poss") return /s$/.test(w) ? w + "'" : w + "'s";
    if (kind === "ing") {
      if (IRREGULAR_ING[w]) return IRREGULAR_ING[w];
      if (/ie$/.test(w)) return w.slice(0, -2) + "ying";
      if (/[^aeiouy]e$/.test(w) || /[aiu]e$/.test(w) && w.length > 3) return w.slice(0, -1) + "ing";
      if (cvc(w)) return w + w.slice(-1) + "ing";
      return w + "ing";
    }
    if (kind === "ed") {
      if (IRREGULAR_PAST[w]) return IRREGULAR_PAST[w];
      if (/e$/.test(w)) return w + "d";
      if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + "ied";
      if (cvc(w)) return w + w.slice(-1) + "ed";
      return w + "ed";
    }
    if (kind === "s") {
      if (IRREGULAR_PLURAL[w]) return IRREGULAR_PLURAL[w];
      if (/(s|x|z|sh|ch)$/.test(w)) return w + "es";
      if (/[^aeiou]y$/.test(w)) return w.slice(0, -1) + "ies";
      return w + "s";
    }
    return null;
  }
  /* Endings only go on words that can take them (endings.js knows each board word's kind):
     "door" + -ing or "again" + -s does nothing, and the ending button is dimmed. */
  function endingWordFor(t) {
    if (!t) return null;
    var w = null;
    if (t.id) for (var i = 0; i < config.words.length; i++) if (config.words[i].id === t.id && !config.words[i].ending) { w = config.words[i]; break; }
    return w || wordByLabel[String(t.text).toLowerCase()] || null;
  }
  function endingForm(t, kind) {
    if (!t || t.punct || t.inflected || t.prev || !window.AAC_ENDINGS) return null;
    var E = window.AAC_ENDINGS, w = endingWordFor(t), text = String(t.text);
    if (w) return text.toLowerCase() === String(w.label).toLowerCase() ? E.form(w, kind) : null;
    // a typed word the board doesn't know: trust the spelling rules
    if (!t.typed || !/^[a-z]+$/i.test(text)) return null;
    var k = text.toLowerCase();
    return kind === "s" ? E.plural(k) : kind === "ing" ? E.ing(k) : kind === "ed" ? E.past(k) : kind === "poss" ? k + "'s" : null;
  }
  function lastTokenForEnding() { return msg.buf ? { text: msg.buf, typed: true } : msg.tokens[msg.tokens.length - 1]; }
  function updateEndingButtons() {
    var t = lastTokenForEnding();
    [].forEach.call(document.querySelectorAll("#board .cell.ending[data-ending]"), function (b) {
      var ok = !!endingForm(t, b.getAttribute("data-ending"));
      b.classList.toggle("ending-off", !ok);
      b.setAttribute("aria-disabled", ok ? "false" : "true");
    });
  }
  function applyEnding(w) {
    var kind = w.ending;
    if (!endingForm(lastTokenForEnding(), kind)) { updateEndingButtons(); return; }   // dimmed: the tap does nothing
    commitBuf(false);
    var t = msg.tokens[msg.tokens.length - 1];
    var out = endingForm(t, kind);
    if (!out) { renderMsg(); return; }
    var keepCase = t.typed ? out : (/^[A-Z]/.test(t.text) && t.text !== "I" ? out.charAt(0).toUpperCase() + out.slice(1) : out);
    t.prev = { text: t.text, say: t.say, sayAlone: t.sayAlone, audio: t.audio, id: t.id, prev: t.prev };
    var base = t.prev.text.toLowerCase();
    t.text = keepCase; t.say = SAY_INFLECTED[base + "@" + kind] || null; t.sayAlone = null; t.audio = null; t.inflected = kind;
    logUse(t.text); renderMsg(); renderPreds();
    talk([t], [msg.tokens.length - 1]);
  }
  function undoEnding(t) { var p = t.prev; t.text = p.text; t.say = p.say; t.sayAlone = p.sayAlone; t.audio = p.audio; t.id = p.id; t.prev = p.prev; if (!t.prev) delete t.inflected; }
  function del() {
    stopAll();
    var lastTok = msg.tokens[msg.tokens.length - 1];
    if (!msg.buf && lastTok && lastTok.punct) delete lastTok.punct;   // delete takes off "." / "?" first
    else if (!msg.buf && lastTok && lastTok.prev) undoEnding(lastTok);  // then an ending (-s, -ing, -ed, 's)
    else if (state.view === "keyboard") {
      if (!msg.buf && msg.tokens.length && msg.tokens[msg.tokens.length - 1].typed) msg.buf = msg.tokens.pop().text;
      if (msg.buf) msg.buf = msg.buf.slice(0, -1); else msg.tokens.pop();
    } else { if (msg.buf) msg.buf = ""; else msg.tokens.pop(); }
    renderMsg(); renderPreds();
  }
  var undoClear = null;
  function setUndo(tokens, buf, kind) {
    if (undoClear) clearTimeout(undoClear.t);
    undoClear = { tokens: tokens, buf: buf, kind: kind || "clear", sig: msgSig(), t: setTimeout(function () { undoClear = null; clearLabel(); }, 5000) };
    clearLabel();
  }
  function clearMsg(e, pressMs) {
    stopAll();
    // Undo is a plain TAP on the (yellow, dashed) undo button. In hold mode a HOLD always means
    // "clear", even inside the undo window, so holding again never brings an old message back.
    var held = settings.clearMode === "hold" && (pressMs || 0) >= 800;
    if (undoClear && !held) {
      msg.tokens = undoClear.tokens; msg.buf = undoClear.buf; undoClear = null; clearLabel(); renderMsg(); renderPreds(); return;
    }
    if (!msg.tokens.length && !msg.buf) {   // a hold on an already-empty bar: the clear stands, the undo goes
      if (undoClear) { clearTimeout(undoClear.t); undoClear = null; clearLabel(); }
      return;
    }
    var old = { tokens: msg.tokens, buf: msg.buf };
    msg.tokens = []; msg.buf = "";
    setUndo(old.tokens, old.buf, "clear"); renderMsg(); renderPreds();
  }
  function clearLabel() {
    var b = $("btn-clear"); if (!b) return;
    b.querySelector(".txt").textContent = undoClear ? (undoClear.kind === "paths" ? "undo add" : "undo clear") : "clear";
    b.querySelector(".ico").textContent = undoClear ? "↶" : "✖";
    b.setAttribute("aria-label", undoClear ? (undoClear.kind === "paths" ? "Undo adding the sentence" : "Undo clear") : "Clear message");
    b.classList.toggle("undo", !!undoClear);
  }
  /* Clear needs a hold (unless a parent set it to tap); undo is a plain tap (clearMsg tells a tap
     from a hold by the press length). */
  function clearHoldMs() { return settings.clearMode === "hold" && !undoClear ? 800 : 0; }

  /* ------------------------------------------------------------ usage log (opt-in, local only) */
  function logUse(word) {
    if (!settings.logEnabled) return;
    var log = readJSON(LS.log, []);
    log.push({ t: new Date().toISOString(), w: String(word).toLowerCase() });
    if (log.length > 20000) log = log.slice(-20000);
    writeJSON(LS.log, log);
  }

  /* ------------------------------------------------------------ taps */
  var lastTap = { key: null, t: 0 };
  /* Button whose finger-up already counted. iPad Safari can deliver the leftover click to a
     different button if this gesture redraws the board (return home after a folder word). */
  var lifted = null;
  function guard(key, override) {
    var now = Date.now(), ms = override != null ? override : (+settings.tapGuardMs || 0);
    if (ms && lastTap.key === key && now - lastTap.t < ms) return false;
    lastTap = { key: key, t: now }; return true;
  }
  /* A press counts when the finger LIFTS, however long it was held, as long as it is still
     on the button or within PRESS_SLOP px of it. Children press slowly, hold and wiggle, so we
     don't rely on the browser's "click" (iOS drops it after a long press or a few px of movement).
     opts.scroll: the button sits in a scrolling area, so let the browser pan (a pan cancels the press). */
  var PRESS_SLOP = 28;
  function onTap(node, key, fn, opts) {
    opts = opts || {};
    var pid = null, upAt = 0, downAt = 0, readyT = null;
    function needMs() { var a = opts.holdMs ? opts.holdMs() : 0; return Math.max(a, +settings.holdMs || 0); }
    function fire(e, pressMs) { if (node.disabled || (opts.settle && !settled()) || !guard(key, opts.guardMs)) return; Clips.unlock(); fn(e, pressMs || 0); }
    function near(e) {
      var r = node.getBoundingClientRect();
      return e.clientX >= r.left - PRESS_SLOP && e.clientX <= r.right + PRESS_SLOP &&
             e.clientY >= r.top - PRESS_SLOP && e.clientY <= r.bottom + PRESS_SLOP;
    }
    function end() { pid = null; upAt = Date.now(); clearTimeout(readyT); node.classList.remove("pressed"); node.classList.remove("ready"); }
    node.style.touchAction = opts.scroll ? "pan-y" : "none";
    node.addEventListener("pointerdown", function (e) {
      if (node.disabled || pid !== null || (e.pointerType === "mouse" && e.button !== 0)) return;
      pid = e.pointerId; node.classList.add("pressed"); downAt = Date.now();
      var ms = needMs(); if (ms) readyT = setTimeout(function () { node.classList.add("ready"); }, ms);
      if (!opts.scroll && node.setPointerCapture) { try { node.setPointerCapture(pid); } catch (x) { /* ignore */ } }
    });
    node.addEventListener("pointerup", function (e) {
      if (e.pointerId !== pid) return;
      var ok = near(e) && Date.now() - downAt >= needMs(); end();
      var dur = Date.now() - downAt;
      if (ok) { e.preventDefault(); lifted = { node: node, t: Date.now() }; fire(e, dur); }
    });
    node.addEventListener("pointercancel", function (e) { if (e.pointerId === pid) end(); });
    // Stop iOS long-press callouts, text selection and the magnifier from taking over the touch.
    if (!opts.scroll) node.addEventListener("touchstart", function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
    // Keyboard, switch access and screen readers still send a plain click; ignore the click that
    // follows a pointer press we already handled (or rejected), and a click Safari retargets
    // onto a different button after the board redraws.
    node.addEventListener("click", function (e) {
      e.preventDefault();
      if (e.detail !== 0 && lifted && lifted.node !== node && Date.now() - lifted.t < 1000) return;
      if (e.detail !== 0 && (pid !== null || Date.now() - upAt < 1000)) return;   // detail 0 = keyboard / assistive tech
      fire(e);
    });
  }

  /* ------------------------------------------------------------ views */
  var state = { view: "words", page: "home", story: null, storyPage: 0, pathId: null, pathStep: 0, pathPicks: [] };
  /* 1.5.6: right after the board changes (folder opened, back to Home, tab switch) a quick second
     tap would land on a button she hasn't seen yet. Board buttons ignore taps for a moment. */
  var SETTLE_MS = 250, settleUntil = 0, lastBoardKey = null;
  function settled() { return Date.now() >= settleUntil; }
  function render() {
    var boardKey = state.view + ":" + (state.view === "words" ? state.page : state.view === "paths" ? (state.pathId || "") : "");
    if (lastBoardKey !== null && boardKey !== lastBoardKey) settleUntil = Date.now() + SETTLE_MS;
    lastBoardKey = boardKey;
    var board = $("board"); board.textContent = "";
    $("page-title").style.fontSize = "";
    var simple = settings.simpleMode === true;
    if (document.body.classList.contains("simple") !== simple) { document.body.classList.toggle("simple", simple); simpleWord = ""; }
    if (simple) {   // 1.7 Simple mode: one page, no tabs, no message bar, nothing to navigate
      state.view = "words"; state.page = "home"; state.pathId = null; state.pathPicks = []; state.pathStep = 0;
      $("page-title").textContent = "";
      renderSimple(board); showSimpleWord(simpleWord);
      fitLabels(board);
      return;
    }
    var pathsNav = $("nav-paths");
    if (pathsNav && settings.pathsShowTab === false && state.view === "paths") {
      state.pathId = null; state.pathPicks = []; state.pathStep = 0;
      state.view = "words"; state.page = "home";
    }
    $("nav-home").classList.toggle("on", state.view === "words" && state.page === "home");
    $("nav-kbd").classList.toggle("on", state.view === "keyboard");
    var storiesNav = $("nav-stories");
    if (storiesNav) storiesNav.classList.toggle("on", state.view === "stories");
    if (pathsNav) {
      var showPaths = settings.pathsShowTab !== false;
      pathsNav.classList.toggle("is-hidden", !showPaths);
      pathsNav.setAttribute("aria-hidden", showPaths ? "false" : "true");
      pathsNav.tabIndex = showPaths ? 0 : -1;
      pathsNav.classList.toggle("on", state.view === "paths");
    }
    if (state.view === "keyboard") { $("page-title").textContent = "spelling"; renderKeyboard(board); }
    else if (state.view === "stories") renderStories(board);
    else if (state.view === "paths") renderPaths(board);
    else { var p = pageById[state.page] || pageById.home; state.page = p.id; $("page-title").textContent = p.id === "home" ? "" : p.title; renderPage(board, p); }
    renderMsg();
    var pm = board.querySelector(".path-menu"); if (pm) layoutPathMenu(pm, pm.children.length);   // now it has a size
    fitLabels(board);
  }
  /* ---------- Simple mode (1.7): one page of big buttons; a tap says the word and shows it big ---------- */
  var SIMPLE_DEFAULT = ["more", "help", "all-done", "milk", "water", "yes", "no", "please", "thank-you"];
  var simpleWord = "";
  function vocabulary() {   // every real word once (home-page version first), for the parent's picker
    var seen = {}, out = [];
    config.words.slice().sort(function (x, y) { return (x.page === "home" ? 0 : 1) - (y.page === "home" ? 0 : 1); }).forEach(function (w) {
      var k = String(w.label).toLowerCase();
      if (w.type === "folder" || w.ending || seen[k]) return;
      seen[k] = true; out.push(w);
    });
    return out.sort(function (x, y) { return String(x.label).toLowerCase() < String(y.label).toLowerCase() ? -1 : 1; });
  }
  function simpleList() {
    var byId = {}; config.words.forEach(function (w) { byId[w.id] = w; });
    function pick(ids) { return ids.map(function (id) { return byId[id]; }).filter(function (w) { return w && w.type !== "folder" && !w.ending; }).slice(0, 9); }
    var l = settings.simpleWords && settings.simpleWords.length ? pick(settings.simpleWords) : [];
    if (!l.length) l = pick(SIMPLE_DEFAULT);
    if (!l.length) l = vocabulary().filter(function (w) { return w.page === "home" && wordLevel(w) === 1; }).slice(0, 9);
    return l;
  }
  function simpleGrid(n) {   // calm grid: 3x3 for nine; fewer words get fewer, bigger buttons
    var land = innerWidth > innerHeight, rows, cols;
    if (land) { rows = n <= 3 ? 1 : n <= 8 ? 2 : 3; cols = Math.ceil(n / rows); }
    else { cols = n <= 2 ? 1 : n <= 8 ? 2 : 3; rows = Math.ceil(n / cols); }
    return { rows: rows, cols: cols };
  }
  function renderSimple(board) {
    var list = simpleList(), sz = simpleGrid(list.length);
    var g = el("div", "grid simple");
    g.style.gridTemplateColumns = "repeat(" + sz.cols + ", minmax(0, 1fr))";
    g.style.gridTemplateRows = "repeat(" + sz.rows + ", minmax(0, 1fr))";
    list.forEach(function (w, i) { var sb = wordButton(w, simpleSay); sb.style.order = String(i); g.appendChild(sb); });
    board.appendChild(g);
  }
  function simpleSay(w) {
    simpleWord = caseWord(w.label); showSimpleWord(simpleWord);
    logUse(w.label);
    talk([tokenFromWord(w)], [0], { hl: function () {} });
  }
  /* a resize / rotation: redraw Simple mode only if its grid shape changed, else just refit text */

  /* ---------- 1.7.1: drag to move in Simple mode ----------
     A quick tap says and shows the word, as before. Holding a button about 0.5 s lifts it (it grows
     and floats under the finger); dragging it over another button moves it there, and the ones in
     between shift along. Letting go drops it and saves the new order. A hold that lifts but is let
     go without moving says nothing: the lift itself is the feedback, and a word spoken at the end
     of a long hold would feel late and could startle. With "Let her move the buttons" off, a hold
     behaves like a long tap (says the word on release), as in 1.7.0. */
  var DRAG_HOLD_MS = 500, DRAG_SLOP = 12;
  function simpleIds() { return simpleList().map(function (w) { return w.id; }); }
  function saveSimpleOrder(ids) { settings.simpleWords = ids.slice(0, 9); saveSettings(); }
  function onSimplePress(b, w, say) {
    var pid = null, downAt = 0, x0 = 0, y0 = 0, holdT = null, lifted = false, moved = false, upAt = 0;
    b.style.touchAction = "none";
    function cancelHold() { clearTimeout(holdT); holdT = null; }
    function finish(reorder) {
      cancelHold();
      if (lifted) simpleDrop(b, reorder);
      lifted = false; pid = null; b.classList.remove("pressed");
    }
    b.addEventListener("pointerdown", function (e) {
      if (pid !== null || simpleDrag || (e.pointerType === "mouse" && e.button !== 0)) return;
      pid = e.pointerId; downAt = Date.now(); x0 = e.clientX; y0 = e.clientY; lifted = false; moved = false;
      b.classList.add("pressed");
      if (b.setPointerCapture) { try { b.setPointerCapture(pid); } catch (x) { /* ignore */ } }
      if (settings.simpleMove !== false) holdT = setTimeout(function () {
        holdT = null;
        if (pid === null || moved) return;
        lifted = true;
        simpleLift(b, w, x0, y0);
      }, DRAG_HOLD_MS);
    });
    b.addEventListener("pointermove", function (e) {
      if (e.pointerId !== pid) return;
      if (lifted) { e.preventDefault(); simpleDragMove(e.clientX, e.clientY); return; }
      if (Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > DRAG_SLOP) { moved = true; cancelHold(); }
    });
    b.addEventListener("pointerup", function (e) {
      if (e.pointerId !== pid) return;
      var dur = Date.now() - downAt, wasLifted = lifted;
      upAt = Date.now();
      var r = b.getBoundingClientRect();
      var near = wasLifted || (e.clientX >= r.left - PRESS_SLOP && e.clientX <= r.right + PRESS_SLOP && e.clientY >= r.top - PRESS_SLOP && e.clientY <= r.bottom + PRESS_SLOP);
      finish(true);
      if (wasLifted) { e.preventDefault(); return; }          // a lift never says the word on release
      if (near && !moved) { e.preventDefault(); say(); }
      else if (near && dur < 1000) { e.preventDefault(); say(); }   // a short slide that stays on the button still counts, like the rest of the app
    });
    b.addEventListener("pointercancel", function (e) { if (e.pointerId === pid) { upAt = Date.now(); finish(true); } });
    b.addEventListener("touchstart", function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
    // keyboard / switch / screen reader: a plain click says the word (ignore the click after a pointer press)
    b.addEventListener("click", function (e) {
      e.preventDefault();
      if (e.detail !== 0 && (pid !== null || Date.now() - upAt < 1000)) return;
      say();
    });
  }
  var simpleDrag = null;
  function simpleLift(b, w, x, y) {
    var r = b.getBoundingClientRect();
    var ghost = b.cloneNode(true);
    ghost.classList.add("simple-ghost"); ghost.removeAttribute("id"); ghost.setAttribute("aria-hidden", "true"); ghost.tabIndex = -1;
    ghost.style.width = r.width + "px"; ghost.style.height = r.height + "px";
    document.getElementById("app").appendChild(ghost);
    b.classList.add("simple-slot");
    simpleDrag = { id: w.id, ghost: ghost, dx: x - (r.left + r.width / 2), dy: y - (r.top + r.height / 2), order: simpleIds() };
    simpleDragMove(x, y);
  }
  function simpleDragMove(x, y) {
    var d = simpleDrag; if (!d) return;
    var cx = x - d.dx, cy = y - d.dy;
    d.ghost.style.left = cx + "px"; d.ghost.style.top = cy + "px";
    var cells = [].slice.call(document.querySelectorAll("#board .grid.simple .cell.btn"));
    var hit = -1;
    cells.forEach(function (c, i) {
      var r = c.getBoundingClientRect();
      if (cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom) hit = i;
    });
    if (hit < 0) return;
    var from = d.order.indexOf(d.id), toId = cells[hit].getAttribute("data-sid"), to = d.order.indexOf(toId);
    if (from < 0 || to < 0 || from === to) return;
    d.order.splice(from, 1); d.order.splice(to, 0, d.id);
    // move the buttons (the lifted one's empty slot travels with it) without rebuilding them
    var g = document.querySelector("#board .grid.simple"), byId = {};
    cells.forEach(function (c) { byId[c.getAttribute("data-sid")] = c; });
    // (CSS order, not moving the nodes: moving a node in the DOM can drop its pointer capture)
    d.order.forEach(function (id, i) { byId[id].style.order = String(i); });
  }
  function simpleDrop(b, keep) {
    var d = simpleDrag; if (!d) return;
    simpleDrag = null;
    if (d.ghost.parentNode) d.ghost.parentNode.removeChild(d.ghost);
    b.classList.remove("simple-slot");
    if (keep && d.order.join("|") !== simpleIds().join("|")) {
      saveSimpleOrder(d.order);
      // the buttons were moved in the DOM; rebuild so labels, pictures and handlers match the order
      render();
      var nb = document.querySelector('#board .grid.simple [data-sid="' + d.id + '"]');
      if (nb) { nb.classList.add("simple-landed"); setTimeout(function () { nb.classList.remove("simple-landed"); }, 400); }
    } else if (!keep) render();
  }
  function refitSimple() {
    if (!document.body.classList.contains("simple")) return false;
    if (simpleDrag) return true;   // don't rebuild under a finger that is dragging
    var g = $("board").querySelector(".grid.simple"), sz = simpleGrid(simpleList().length);
    if (!g || g.style.gridTemplateColumns.indexOf("repeat(" + sz.cols + ",") !== 0 || g.style.gridTemplateRows.indexOf("repeat(" + sz.rows + ",") !== 0) { render(); return true; }
    fitLabels($("board")); fitSimpleWord(); return true;
  }
  function showSimpleWord(text) { var d = $("simple-word"); if (!d) return; d.textContent = text || ""; fitSimpleWord(); }
  function fitSimpleWord() {
    var d = $("simple-word"); if (!d || !document.body.classList.contains("simple")) return;
    var t = d.textContent; if (!t) { d.style.fontSize = ""; return; }
    var cs = getComputedStyle(d), W = d.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight) - 8,
        H = d.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - 8;
    if (W <= 0 || H <= 0) return;
    d.style.fontSize = Math.floor(Math.min(H * 0.8, 100 * W / textW(t, cs.fontFamily))) + "px";
  }
  /* Big buttons: Starter, or a Custom board made from Starter (hiding one word keeps big buttons). */
  function bigOn() { var m = wordsShownMode(); return !!settings.bigButtons && (m === "starter" || (m === "custom" && currentLevel() === 1)); }
  function renderPage(board, p) {
    var big = bigOn() && p.id === "home";
    var g = el("div", "grid" + (wordsShownMode() !== "full" ? " masking" : "") + (big ? " big" : ""));
    /* Big buttons: rows and columns with nothing shown close up, so every button grows but
       keeps its order and its place relative to the others. */
    var rowMap = {}, colMap = {}, nr = 0, nc = 0, r, c;
    for (r = 1; r <= p.rows; r++) { var anyR = !big; for (c = 1; c <= p.cols && !anyR; c++) anyR = isShown(cellMap[p.id][r + "," + c], p.id); if (anyR) rowMap[r] = ++nr; }
    for (c = 1; c <= p.cols; c++) { var anyC = !big; for (r = 1; r <= p.rows && !anyC; r++) anyC = isShown(cellMap[p.id][r + "," + c], p.id); if (anyC) colMap[c] = ++nc; }
    g.style.gridTemplateColumns = "repeat(" + nc + ", 1fr)";
    if (big) {   // a row holding only folders gets shorter, so the word buttons get the room
      var tr = [], landscape = innerWidth > innerHeight;   // (landscape: rows are short already, keep folders readable)
      for (r = 1; r <= p.rows; r++) if (rowMap[r]) {
        var words = false; for (c = 1; c <= p.cols; c++) { var x = cellMap[p.id][r + "," + c]; if (isShown(x, p.id) && x.type !== "folder") words = true; }
        tr.push(words ? "minmax(0, 1fr)" : (landscape ? "minmax(0, 0.9fr)" : "minmax(0, 0.55fr)"));
      }
      g.style.gridTemplateRows = tr.join(" ");
    } else g.style.gridTemplateRows = "repeat(" + nr + ", 1fr)";
    for (r = 1; r <= p.rows; r++) for (c = 1; c <= p.cols; c++) {
      if (!rowMap[r] || !colMap[c]) continue;
      var w = cellMap[p.id][r + "," + c], cell;
      if (!isShown(w, p.id)) { cell = el("div", "cell blank" + (w ? " masked" : "")); cell.setAttribute("aria-hidden", "true"); }
      else cell = wordButton(w);
      cell.style.gridRow = rowMap[r]; cell.style.gridColumn = colMap[c];
      g.appendChild(cell);
    }
    board.appendChild(g);
  }
  /* Visual feedback: the tapped button gets a short ring; the newest word in the bar is marked. */
  function flashTapped(b) {
    b.classList.add("just");
    setTimeout(function () { b.classList.remove("just"); }, 700);
  }
  function showMode() { return settings.showMode || (settings.showPictures ? "both" : "text"); }
  function picFor(item) {
    if (showMode() === "text") return null;
    var url = item.image && mediaURL(item.image);
    if (url) { var img = el("img", "pic"); img.src = url; img.alt = ""; img.draggable = false; return img; }
    if (item.emoji) return el("span", "emo", item.emoji);
    return null;
  }
  function wordButton(w, onPick) {
    var b = el("button", "cell btn t-" + (w.type || "noun") + (w.ending ? " ending" : "")); b.type = "button";
    if (w.ending) b.setAttribute("data-ending", w.ending);
    var pic = picFor(w);
    if (pic) b.appendChild(pic); else b.classList.add("nopic");
    b.appendChild(el("span", "lbl", caseWord(w.label)));
    if (pic && showMode() === "pic") b.classList.add("piconly");
    b.setAttribute("aria-label", w.label + (w.type === "folder" ? " folder" : ""));
    if (onPick) {
      b.setAttribute("data-sid", w.id);
      onSimplePress(b, w, function () {
        if (b.disabled || !guard("w:" + w.id)) return;
        Clips.unlock(); flashTapped(b); onPick(w);
      });
      return b;
    }
    onTap(b, "w:" + w.id, function () {
      flashTapped(b);
      if (w.type === "folder") { stopAll(); state.page = w.target; render(); return; }
      if (w.ending) { applyEnding(w); return; }
      addWord(w);
      if (settings.returnHome && state.page !== "home") { state.page = "home"; render(); }
    }, { settle: true });
    return b;
  }

  /* keyboard: A–Z in alphabetical order + space, prediction row on top */
  var LETTERS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
  function renderKeyboard(board) {
    var k = el("div", "kbd"), preds = el("div", "preds"), keys = el("div", "keys");
    preds.id = "preds";
    LETTERS.forEach(function (L) {
      var b = el("button", "cell btn t-key key nopic"); b.type = "button"; b.setAttribute("aria-label", L);
      b.appendChild(el("span", "lbl", caseKey(L)));
      onTap(b, "k:" + L, function () { typeLetter(L.toLowerCase()); }, { guardMs: 60 });   // double letters ("ball") must work
      keys.appendChild(b);
    });
    [[".", "period"], ["?", "question mark"]].forEach(function (pk) {
      var b = el("button", "cell btn t-key key punct nopic"); b.type = "button"; b.setAttribute("aria-label", pk[1]);
      b.appendChild(el("span", "lbl", pk[0]));
      onTap(b, "k:" + pk[0], function () { punct(pk[0]); }, { guardMs: 60 });
      keys.appendChild(b);
    });
    var sp = el("button", "cell btn t-key key space nopic"); sp.type = "button"; sp.setAttribute("aria-label", "space");
    sp.style.gridColumn = "1 / 6";
    sp.appendChild(el("span", "lbl", "space"));
    onTap(sp, "k:space", space, { guardMs: 60 });
    keys.appendChild(sp);
    var bs = el("button", "cell btn t-key key bksp nopic"); bs.type = "button"; bs.setAttribute("aria-label", "backspace");
    bs.appendChild(el("span", "lbl", "\u232B"));
    onTap(bs, "k:bksp", backspace, { guardMs: 60 });
    bs.style.gridColumn = "6 / -1";
    keys.appendChild(bs);
    k.appendChild(preds); k.appendChild(keys); board.appendChild(k);
    renderPreds();
  }
  function typeLetter(ch) {
    msg.buf += ch; renderMsg(); renderPreds();
    if (settings.sayLetters !== false) { stopAll(); Speech.speak(LETTER_NAMES[String(ch).toLowerCase()] || ch); }
  }
  /* keyboard backspace: removes one character at a time ("." / "?" first, then letters,
     including letters of a word tapped from the board). The top-bar delete is unchanged. */
  function backspace() {
    stopAll();
    var lastTok = msg.tokens[msg.tokens.length - 1];
    if (!msg.buf && lastTok && lastTok.punct) delete lastTok.punct;
    else if (!msg.buf && lastTok && lastTok.prev) undoEnding(lastTok);
    else {
      if (!msg.buf && lastTok) { msg.tokens.pop(); msg.buf = String(lastTok.text).toLowerCase(); }
      msg.buf = msg.buf.slice(0, -1);
    }
    renderMsg(); renderPreds();
  }
  function space() { if (!msg.buf) return; commitBuf(true); renderMsg(); renderPreds(); }
  /* "." or "?" ends the last word (typed or from the board). It shows in the message bar and is
     kept in the spoken text, so the voice uses question intonation. */
  function punct(ch) {
    var empty = !msg.buf.trim() && !msg.tokens.length;
    commitBuf(false);
    var t = msg.tokens[msg.tokens.length - 1];
    if (t) t.punct = ch;
    renderMsg(); renderPreds();
    // Text in the bar: read the whole sentence (the "?" gives question intonation).
    // Empty bar: just name the key.
    if (empty || !t) { stopAll(); Speech.speak(ch === "?" ? "question mark" : "period"); }
    else speakMessage();
  }
  function predictionList(prefix) {
    if (!prefix) return [];
    var seen = {}, out = [];
    function add(x) { x = String(x).toLowerCase(); if (!seen[x] && x.indexOf(prefix) === 0) { seen[x] = 1; out.push(x); } }
    config.words.forEach(function (w) { if (w.type !== "folder" && !w.ending && isShown(w)) add(w.label); });
    (config.knownWords || []).forEach(add);
    out.sort(function (a, b) { return (a === prefix ? -1 : b === prefix ? 1 : 0) || a.length - b.length || (a < b ? -1 : 1); });
    return out.slice(0, 6);
  }
  function renderPreds() {
    var p = $("preds"); if (!p) return;
    p.textContent = "";
    var list = settings.prediction ? predictionList(msg.buf) : [];
    for (var i = 0; i < 6; i++) {
      var word = list[i];
      if (!word) { p.appendChild(el("div", "cell pred empty")); continue; }
      var b = el("button", "cell btn t-pred pred nopic"); b.type = "button";
      b.appendChild(el("span", "lbl", caseTyped(word)));
      (function (wd) { onTap(b, "p:" + wd, function () { msg.buf = wd; commitBuf(true); renderMsg(); renderPreds(); }); })(word);
      p.appendChild(b);
    }
    fitLabels(p);
  }

  /* ------------------------------------------------------------ paths
     Speech-pattern practice. One blank at a time. Fixed chrome, same four places:
     ← undo (last pick only; never leaves the sentence), all patterns (pattern list),
     say whole, copy a finished phrase onto the Words message bar.
     On the pattern list, undo and all patterns are disabled.
     Stories stay in the app (renderStories) but are not on the tab bar. */
  function pathMaxChoices() {
    var n = Math.round(+settings.pathsMaxChoices);
    return n === 2 || n === 3 || n === 4 || n === 6 ? n : 6;
  }
  function pathRecentScores() {
    if (settings.pathsPreferRecent === false || !settings.logEnabled) return null;
    var log = readJSON(LS.log, []);
    if (!log || !log.length) return null;
    var scores = {}, start = Math.max(0, log.length - 400);
    for (var i = start; i < log.length; i++) {
      var k = String(log[i] && log[i].w || "").toLowerCase();
      if (!k) continue;
      scores[k] = (scores[k] || 0) + 1 + (i - start) / 400;
    }
    return scores;
  }
  function pathContext() {
    var mode = wordsShownMode();
    return {
      words: config.words,
      level: currentLevel(),
      set: settings.pathsSet || "auto",
      hideHiddenStem: settings.pathsHideHiddenStem !== false,
      maxChoices: pathMaxChoices(),
      recent: pathRecentScores(),
      wordLevel: wordLevel,
      hidden: function (w) {
        if (!w) return false;
        if (mode === "custom" && customVis && customVis.shown && Object.prototype.hasOwnProperty.call(customVis.shown, w.id)) return !customVis.shown[w.id];
        return !!w.hidden;
      },
      forceShown: function (w) {
        return mode === "custom" && customVis && customVis.shown && customVis.shown[w.id] === true;
      }
    };
  }
  function pathById(id) { return window.AAC_PATHS ? window.AAC_PATHS.byId(id) : null; }
  function pathHasPick() {
    for (var i = 0; i < state.pathPicks.length; i++) if (state.pathPicks[i]) return true;
    return false;
  }
  function pathRequiredDone(pat) {
    if (!pat || !pathHasPick()) return false;
    for (var i = 0; i < pat.steps.length; i++) if (!pat.steps[i].optional && !state.pathPicks[i]) return false;
    return true;
  }
  /* The sentence comes from AAC_PATHS.sentence: it adds the small joining words
     ("a", "the", "to") and endings, so every finished path is a correct sentence. */
  function pathSentence(pat) { return window.AAC_PATHS.sentence(pat, state.pathPicks); }
  function pathUtterance() {
    var pat = pathById(state.pathId);
    if (!pat) return null;
    // A Paths sentence starts with a capital in the Words bar and the voice, unless the
    // parent chose lowercase or ALL CAPS for words (then the board's own case rule wins).
    var wc = settings.wordCase;
    var u = window.AAC_PATHS.utterance(pat, state.pathPicks, { capital: wc !== "lower" && wc !== "upper" });
    var tokens = [], idx = [];
    u.tokens.forEach(function (x) {
      var t;
      if (x.pre) t = { text: x.text, say: null, audio: null, id: null, typed: false, auto: true };
      else {
        var w = x.word;
        t = tokenFromWord(w);
        t.text = x.text;
        if (x.changed) {
          if (x.inflected === "ing") { t.say = SAY_INFLECTED[String(w.label).toLowerCase() + "@ing"] || null; t.inflected = "ing"; }
          else t.say = null;
          t.sayAlone = null; t.audio = null;
        }
      }
      if (x.punct) t.punct = x.punct;
      tokens.push(t); idx.push(x.step);
    });
    return { tokens: tokens, idx: idx, text: u.text, done: u.done };
  }
  function pathFace(pat, i) {
    var part = pathSentence(pat).parts[i];
    if (!part || part.ending) return "";
    var w = state.pathPicks[i];
    var t = part.text;
    return w && /^I\b/.test(w.label) ? w.label : t;
  }
  function pathPre(pat, i) { var part = pathSentence(pat).parts[i]; return part && part.pre || ""; }
  function pathHl(i) {
    if (!settings.highlight) i = -1;
    var nodes = document.querySelectorAll("[data-path-i]");
    for (var k = 0; k < nodes.length; k++) nodes[k].classList.toggle("speak", Number(nodes[k].getAttribute("data-path-i")) === i);
  }
  function speakPath() {
    var u = pathUtterance();
    if (!u || !u.tokens.length) return;
    stopAll();   // a new tap restarts the sentence; speech never stacks
    talk(u.tokens, u.idx, { hl: pathHl });
  }
  /* Finished view: every big word (and its slot) says the whole sentence again. One key for all
     of them, so the tap guard covers quick taps across buttons, and not while a pick is settling. */
  function replayButton(node, label) {
    node.setAttribute("role", "button");
    node.tabIndex = 0;
    node.setAttribute("aria-label", label);
    node.classList.add("path-replay");
    onTap(node, "path:replay", function () { if (pathLocked()) return; flashTapped(node); speakPath(); });
    node.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (guard("path:replay")) { flashTapped(node); speakPath(); } } });
  }
  /* A quick second tap lands on the NEW button in the same spot (a different key, so the
     per-key guard misses it) and would pick a word she never saw. Hold path taps briefly. */
  var pathLockUntil = 0;
  function pathLocked() { return Date.now() < pathLockUntil; }
  function choosePath(pat, w) {
    if (pathLocked()) return;
    pathLockUntil = Date.now() + 220;
    var i = state.pathStep;
    if (!pat || i < 0 || i >= pat.steps.length || !w) return;
    stopAll();
    state.pathPicks[i] = w;
    var said = w.label;
    if (w.ending) {
      var u0 = pathUtterance();
      var last = u0 && u0.tokens.length ? u0.tokens[u0.tokens.length - 1] : null;
      if (last && last.inflected) said = last.text;
    }
    logUse(said);
    state.pathStep = i + 1;
    var speakEach = settings.pathsSpeakEach !== false;
    var finished = state.pathStep >= pat.steps.length;
    render();
    // Finished: say the whole sentence once, calmly (it includes the word just tapped).
    if (finished) { speakPath(); return; }
    if (speakEach) {
      var u1 = pathUtterance(), toks = [], ids = [];
      if (u1) u1.tokens.forEach(function (t, k) { if (u1.idx[k] === (w.ending ? i - 1 : i)) { toks.push(t); ids.push(u1.idx[k]); } });
      if (!toks.length) { toks = [tokenFromWord(w)]; ids = [i]; }
      talk(toks, ids, { hl: pathHl });
    }
  }
  function pathBack() {
    stopAll();
    if (!state.pathId || state.pathStep <= 0) return;
    var i = state.pathStep - 1;
    state.pathPicks[i] = null;
    state.pathStep = i;
    render();
  }
  /* "Make another" keeps the frame she already built ("I want") and goes straight back to
     the first step that has a real choice, so a second sentence is one or two taps. */
  function pathAgain() {
    stopAll();
    var pat = pathById(state.pathId), keep = 0;
    if (pat) {
      var c = pathContext();
      while (keep < pat.steps.length - 1 && window.AAC_PATHS.choices(pat, keep, c, state.pathPicks).length <= 1) keep++;
    }
    state.pathPicks = state.pathPicks.slice(0, keep); state.pathStep = keep; render();
  }
  /* Leaving Paths drops a half-made sentence, so Paths opens at its menu next time. */
  function leavePaths() { state.pathId = null; state.pathPicks = []; state.pathStep = 0; }
  function pathHome() {
    stopAll();
    state.pathId = null; state.pathPicks = []; state.pathStep = 0; render();
  }
  function sendPathToWords() {
    var pat = pathById(state.pathId);
    var u = pathUtterance();
    if (settings.pathsToWords === false) return;
    if (!pat || !u || !u.tokens.length || !pathRequiredDone(pat)) return;
    u.tokens.forEach(function (t) { delete t.auto; });
    stopAll();
    // 1.5.6: the sentence is ADDED after what is already in the bar (the old words end with "."),
    // and the Clear button offers "undo add" for 5 s.
    commitBuf(false);
    var before = msg.tokens.map(function (t) { return Object.assign({}, t); }), beforeBuf = msg.buf;
    var kept = msg.tokens.map(function (t) { return Object.assign({}, t); });
    var lastOld = kept[kept.length - 1];
    if (lastOld && !lastOld.punct) lastOld.punct = ".";
    msg.tokens = kept.concat(u.tokens);
    msg.buf = "";
    if (before.length) setUndo(before, beforeBuf, "paths");
    state.pathId = null; state.pathPicks = []; state.pathStep = 0;
    state.view = "words"; state.page = "home";
    render();
  }
  function layoutPathMenu(list, n) {
    var cols = n <= 1 ? 1 : n <= 4 ? 2 : 3;
    // 1.5.6: pick the column count that gives the roomiest cards for this screen shape
    // (17 cards in landscape: 5 columns instead of 6 thin rows).
    var W = list.clientWidth || 0, H = list.clientHeight || 0;
    if (W && H && n > 4) {
      var best = 0;
      for (var c = 2; c <= 6; c++) {
        var r = Math.ceil(n / c), cw = W / c, ch = H / r, score = Math.min(cw / 2.2, ch);
        if (score > best + 0.5) { best = score; cols = c; }
      }
    }
    var rows = Math.max(1, Math.ceil(n / cols));
    list.style.gridTemplateColumns = "repeat(" + cols + ", minmax(0, 1fr))";
    list.style.gridTemplateRows = "repeat(" + rows + ", minmax(0, 1fr))";
  }
  function pathChrome(pat) {
    var bar = el("div", "path-chrome");
    function btn(cls, text, label, key, fn, disabled) {
      var b = el("button", "path-btn" + (cls ? " " + cls : ""), text);
      b.type = "button";
      b.setAttribute("aria-label", label);
      b.disabled = !!disabled;
      onTap(b, key, function () { if (b.disabled) return; fn(); });
      return b;
    }
    var canUndo = !!(pat && state.pathStep > 0);
    var canSend = !!(pat && pathRequiredDone(pat) && settings.pathsToWords !== false);
    bar.appendChild(btn("back", "← undo", "undo last word", "path:back", pathBack, !canUndo));
    bar.appendChild(btn("home", "all patterns", "show all patterns", "path:home", pathHome, !pat));
    var finishedNow = !!(pat && pathRequiredDone(pat) && state.pathStep >= pat.steps.length);
    bar.appendChild(btn("say", finishedNow ? "say again" : "say whole", "say whole phrase", "path:say", speakPath, !pat || !pathHasPick()));
    bar.appendChild(btn("to-words", "→ words", "copy phrase to Words", "path:words", sendPathToWords, !canSend));
    // Once the sentence is made, "say again" and "→ Words" move up into the finished view;
    // their bar spots stay empty (not reflowed) so undo / all patterns never move.
    if (finishedNow) {
      bar.classList.add("finished");
      [].forEach.call(bar.querySelectorAll(".say, .to-words"), function (b) { b.disabled = true; b.setAttribute("aria-hidden", "true"); b.tabIndex = -1; });
    }
    return bar;
  }
  function renderPathMenu(mid, patterns, ctx) {
    var list = el("div", "path-menu");
    mid.appendChild(list);
    if (!patterns.length) {
      list.appendChild(el("p", "note-dark", "No patterns at this level."));
      return;
    }
    layoutPathMenu(list, patterns.length);
    var gIndex = {}, gLabel = {};
    (window.AAC_PATHS.groups || []).forEach(function (g, i) { gIndex[g.id] = i; gLabel[g.id] = g.label; });
    patterns = patterns.slice().sort(function (x, y) {
      var gx = gIndex[x.group] == null ? 99 : gIndex[x.group], gy = gIndex[y.group] == null ? 99 : gIndex[y.group];
      return gx - gy || window.AAC_PATHS.patterns.indexOf(x) - window.AAC_PATHS.patterns.indexOf(y);
    });
    patterns.forEach(function (p) {
      var stem = window.AAC_PATHS.lookup(p.stems[0], ctx);
      var b = el("button", "cell btn path-card" + (stem && window.AAC_PATHS.fitzClass(stem) ? " " + window.AAC_PATHS.fitzClass(stem) : ""));
      b.type = "button";
      b.setAttribute("data-pattern", p.id);
      b.style.setProperty("--ptlen", String(Math.max(8, p.title.length)));
      b.style.setProperty("--pflen", String(Math.max(8, p.frame.length)));
      var pic = p.emoji && showMode() !== "text" ? el("span", "emo", p.emoji) : stem && picFor(stem);
      b.setAttribute("aria-label", p.title.replace(/…/g, "blank").replace(/\s*\/\s*/g, " or "));
      if (pic) b.appendChild(pic); else b.classList.add("nopic");
      if (p.group && gLabel[p.group]) b.appendChild(el("span", "path-group", gLabel[p.group]));
      b.appendChild(el("span", "path-title", p.title));
      b.appendChild(el("span", "path-frame", p.frame));
      b.setAttribute("aria-label", p.title + ". " + p.frame);
      onTap(b, "path:open:" + p.id, function () {
        stopAll();
        state.pathId = p.id; state.pathPicks = []; state.pathStep = 0; render();
      });
      list.appendChild(b);
    });
  }
  function renderPathPlay(phrase, mid, pat, ctx) {
    var picOnly = showMode() === "pic";
    pat.steps.forEach(function (step, i) {
      var w = state.pathPicks[i];
      if (w && w.ending) return;   // an ending joins the word before it ("eat" → "eating")
      if (!w && step.endings && i > 0 && state.pathPicks[i - 1]) return;
      var slot = el("div", "path-slot" + (w ? " filled" + (window.AAC_PATHS.fitzClass(w) ? " " + window.AAC_PATHS.fitzClass(w) : "") : " empty"));
      slot.setAttribute("data-path-i", String(i));
      if (i === state.pathStep) { slot.classList.add("now"); slot.setAttribute("aria-current", "step"); }
      if (w && showMode() !== "text" && w.emoji) slot.appendChild(el("span", "path-emo", w.emoji));
      var pre = w ? pathPre(pat, i) : "";
      var lab = el("span", "path-lab");
      if (pre) lab.appendChild(el("span", "path-pre", caseWord(pre) + " "));
      lab.appendChild(document.createTextNode(w ? caseWord(pathFace(pat, i)) : "?"));
      slot.appendChild(lab);
      slot.setAttribute("aria-label", w ? (pre ? pre + " " : "") + pathFace(pat, i) : "next word");
      if (w && state.pathStep >= pat.steps.length && pathRequiredDone(pat)) replayButton(slot, (pathUtterance() || {}).text + " (say it again)");
      phrase.appendChild(slot);
    });
    var choices = state.pathStep >= pat.steps.length ? [] : window.AAC_PATHS.choices(pat, state.pathStep, ctx, state.pathPicks);
    var stepNow = pat.steps[state.pathStep];
    if (state.pathStep >= pat.steps.length || (stepNow && stepNow.optional && !choices.length)) {
      var u = pathUtterance();
      var done = el("div", "path-finish");
      var line = el("div", "path-sentence", u ? u.text : "");
      line.setAttribute("aria-live", "polite");
      done.appendChild(el("div", "path-made", "You made a sentence."));
      done.appendChild(line);
      var tiles = el("div", "path-done"), n = 0;
      pat.steps.forEach(function (step, i) {
        var w = state.pathPicks[i];
        if (!w || w.ending) return;
        n++;
        var tile = el("div", "cell btn" + (window.AAC_PATHS.fitzClass(w) ? " " + window.AAC_PATHS.fitzClass(w) : "") + (picOnly ? " piconly" : ""));
        tile.setAttribute("data-path-i", String(i));
        var pic = picFor(w);
        if (pic) tile.appendChild(pic); else { tile.classList.add("nopic"); tile.classList.remove("piconly"); }
        tile.appendChild(el("span", "lbl", caseWord(pathFace(pat, i))));
        replayButton(tile, (u ? u.text : "") + " (say it again)");
        tiles.appendChild(tile);
      });
      tiles.style.gridTemplateColumns = "repeat(" + Math.max(1, Math.min(n, 4)) + ", minmax(0, 1fr))";
      done.appendChild(tiles);
      // The three next steps sit right under the sentence, big and in a fixed order.
      var acts = el("div", "path-acts");
      function act(cls, text, label, key, fn) {
        var b = el("button", "path-act " + cls, text); b.type = "button";
        b.setAttribute("aria-label", label); onTap(b, key, fn); acts.appendChild(b); return b;
      }
      act("say", "🔊 say again", "say the sentence again", "path:done-say", speakPath);
      act("path-again", "↻ another", "make another sentence like this", "path:again", pathAgain);
      if (settings.pathsToWords !== false) act("to-words", "→ Words", "put the sentence in Words", "path:done-words", sendPathToWords);
      acts.style.gridTemplateColumns = "repeat(" + acts.children.length + ", minmax(0, 1fr))";
      done.appendChild(acts);
      mid.appendChild(done);
      return;
    }
    if (!choices.length) {
      mid.appendChild(el("p", "note-dark", "No words for this step at the current level. Tap ← undo or all patterns."));
      return;
    }
    var grid = el("div", "path-choices");
    grid.setAttribute("data-n", String(choices.length));
    var cols = choices.length <= 1 ? 1 : choices.length === 2 || choices.length === 4 ? 2 : 3;
    var rows = Math.ceil(choices.length / cols);
    grid.style.gridTemplateColumns = "repeat(" + cols + ", minmax(0, 1fr))";
    grid.style.gridTemplateRows = "repeat(" + rows + ", minmax(0, 1fr))";
    choices.forEach(function (w) {
      var b = el("button", "cell btn" + (window.AAC_PATHS.fitzClass(w) ? " " + window.AAC_PATHS.fitzClass(w) : ""));
      b.type = "button";
      b.setAttribute("data-choice", w.label);
      var pic = picFor(w);
      if (pic) { b.appendChild(pic); if (picOnly) b.classList.add("piconly"); } else b.classList.add("nopic");
      var shown = w.ending ? "-" + w.ending : w.label;
      b.appendChild(el("span", "lbl", caseWord(shown)));
      b.setAttribute("aria-label", w.label);
      onTap(b, "path:" + state.pathStep + ":" + (w.id || w.label), function () { if (pathLocked()) return; flashTapped(b); choosePath(pat, w); });
      grid.appendChild(b);
    });
    mid.appendChild(grid);
  }
  function renderPaths(board) {
    if (!window.AAC_PATHS) {
      $("page-title").textContent = "paths";
      board.appendChild(el("p", "note-dark", "Paths did not load."));
      return;
    }
    var ctx = pathContext();
    var patterns = window.AAC_PATHS.visible(ctx);
    var pat = state.pathId ? pathById(state.pathId) : null;
    if (pat && !patterns.some(function (p) { return p.id === pat.id; })) pat = null;
    if (!pat) { state.pathId = null; state.pathPicks = []; state.pathStep = 0; }
    var wrap = el("div", "path-play");
    var mid = el("div", "path-mid");
    // Keep the phrase row out of the menu. A display:none grid child drops out, and the
    // menu would then sit in the auto row and collapse to one thin strip.
    if (!pat) wrap.style.gridTemplateRows = "minmax(0, 1fr) auto";
    var phrase = pat ? el("div", "path-phrase") : null;
    if (phrase) { phrase.setAttribute("role", "group"); phrase.setAttribute("aria-label", "sentence so far"); }
    if (phrase) wrap.appendChild(phrase);
    wrap.appendChild(mid);
    wrap.appendChild(pathChrome(pat));
    board.appendChild(wrap);
    if (!pat) {
      $("page-title").textContent = "paths";
      renderPathMenu(mid, patterns, ctx);
      return;
    }
    $("page-title").textContent = pat.title;
    if (pat.title.length > 18) $("page-title").style.fontSize = "clamp(13px, 1.7vmin, 18px)";
    renderPathPlay(phrase, mid, pat, ctx);
  }

  /* ------------------------------------------------------------ stories
     Rule: turning a page is SILENT. Speech only when a word or the read button is tapped.
     The stories tab is hidden from the main chrome (1.5.0). This view stays so story
     photos in parent settings, and a later return of the tab, keep working. */
  var ARROW_L = '<svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="70,8 18,50 70,92" fill="currentColor"/></svg>';
  var ARROW_R = '<svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="30,8 82,50 30,92" fill="currentColor"/></svg>';
  /* Page picture, best first: a photo/picture ("pic" or "image": pack media or a URL),
     then a "scene" (array of emoji laid out together; the main subject is drawn bigger: the first,
     or the index in "sceneMain", -1 for none),
     then a single "emoji". */
  function pageScene(pg) {
    return Array.isArray(pg.scene) ? pg.scene.filter(function (x) { return typeof x === "string" && x.trim(); }).slice(0, 6) : [];
  }
  function storyArt(pg) {
    var url = mediaURL(pg.pic || pg.image);
    if (url) { var img = el("img"); img.src = url; img.alt = ""; img.draggable = false; return img; }
    var sc = pageScene(pg);
    if (sc.length > 1) {
      var box = el("div", "scene"); box.style.setProperty("--n", sc.length);
      var main = typeof pg.sceneMain === "number" ? pg.sceneMain : 0;   // -1 = all the same size
      sc.forEach(function (e, k) { box.appendChild(el("span", "semo" + (k === main ? " main" : ""), e)); });
      return box;
    }
    if (sc.length || pg.emoji) return el("span", "semo", sc[0] || pg.emoji);
    return null;
  }
  /* Choose columns/rows so every story tile is visible without scrolling when possible (max 3 rows).
     Returns true when all tiles fit. */
  function layoutStoryList(list, board) {
    var n = Math.max(1, stories.length), W = board.clientWidth || 800, H = board.clientHeight || 900, best = null;
    for (var c = 2; c <= 5; c++) {
      var r = Math.min(Math.ceil(n / c), 3), size = Math.min(W / c, (H / r) * 0.9), fit = n <= c * r;
      if (!best || (fit && !best.fit) || (fit === best.fit && size > best.size + 1)) best = { c: c, r: r, size: size, fit: fit };
    }
    list.style.gridTemplateColumns = "repeat(" + best.c + ", minmax(0, 1fr))";
    list.style.gridAutoRows = "calc((100% - " + (best.r - 1) + " * var(--gap)) / " + best.r + ")";
    return n <= best.c * best.r;
  }
  function storyById(id) { return stories.filter(function (s) { return s.id === id; })[0] || null; }
  function renderStories(board) {
    var st = state.story && storyById(state.story);
    if (!st) {
      state.story = null; $("page-title").textContent = "stories";
      var list = el("div", "story-list");
      board.appendChild(list);
      var fits = layoutStoryList(list, board);
      stories.forEach(function (s) {
        var b = el("button", "cell btn t-story"); b.type = "button";
        var p0 = s.pages[0] || {};
        var cover = picFor({ image: s.image || s.pic || p0.image || p0.pic, emoji: s.emoji });
        if (cover) b.appendChild(cover); else b.classList.add("nopic");
        b.appendChild(el("span", "lbl", s.title));
        onTap(b, "s:" + s.id, function () { stopAll(); state.story = s.id; state.storyPage = 0; render(); }, { scroll: !fits });
        list.appendChild(b);
      });
      if (!stories.length) list.appendChild(el("p", "note-dark", "No stories yet."));
      return;
    }
    var n = st.pages.length, i = Math.max(0, Math.min(state.storyPage, n - 1)); state.storyPage = i;
    var pg = st.pages[i];
    $("page-title").textContent = st.title;
    var wrap = el("div", "story");
    var back = el("button", "arrow back"); back.type = "button"; back.innerHTML = ARROW_L; back.setAttribute("aria-label", "previous page");
    var next = el("button", "arrow next"); next.type = "button"; next.innerHTML = ARROW_R; next.setAttribute("aria-label", "next page");
    back.disabled = i === 0; next.disabled = i === n - 1;
    onTap(back, "s:back", function () { if (state.storyPage > 0) { stopAll(); state.storyPage--; render(); } });
    onTap(next, "s:next", function () { if (state.storyPage < n - 1) { stopAll(); state.storyPage++; render(); } });
    var page = el("div", "spage");
    var picBox = el("div", "spic"), art = storyArt(pg);
    if (art) picBox.appendChild(art);
    page.appendChild(picBox);
    var text = el("div", "stext"), words = [];
    var re = /\S+/g, m;
    while ((m = re.exec(pg.text || ""))) words.push({ raw: m[0], start: m.index, clean: m[0].replace(/^[^\w']+|[^\w']+$/g, "") });
    words.forEach(function (w, k) {
      var b = el("button", "sword", w.raw); b.type = "button";
      onTap(b, "sw:" + i + ":" + k, function () {
        var cw = wordByLabel[w.clean.toLowerCase()];
        talk([{ text: w.clean, say: sayFor(w.clean), audio: cw && cw.audio }], [k], { hl: storyHl });
      });
      text.appendChild(b);
    });
    page.appendChild(text);
    var bar = el("div", "sbar");
    var all = el("button", "sbtn"); all.type = "button"; all.textContent = "☰ all stories";
    onTap(all, "s:all", function () { stopAll(); state.story = null; render(); });
    var count = el("div", "scount", (i + 1) + " / " + n);
    var read = el("button", "sbtn read"); read.type = "button"; read.innerHTML = '<span aria-hidden="true">▶</span> read'; read.setAttribute("aria-label", "read this page");
    onTap(read, "s:read", function () { readPage(pg.text || "", words); });
    bar.appendChild(all); bar.appendChild(count); bar.appendChild(read);
    page.appendChild(bar);
    wrap.appendChild(back); wrap.appendChild(page); wrap.appendChild(next);
    board.appendChild(wrap);
  }
  function storyHl(i) {
    if (!settings.highlight) i = -1;
    var ws = document.querySelectorAll(".stext .sword");
    for (var k = 0; k < ws.length; k++) ws[k].classList.toggle("now", k === i);
  }
  function readPage(text, words) {
    if (settings.storyMode === "word") {
      talk(words.map(function (w) { return { text: w.clean, say: sayFor(w.clean) }; }), words.map(function (_, k) { return k; }), { hl: storyHl, each: true });
      return;
    }
    stopAll();
    // Build the spoken sentence word by word so "say" forms apply and highlight offsets stay right.
    var spoken = "", starts = [];
    words.forEach(function (w, k) {
      var s = sayFor(w.clean), piece = s && w.clean ? w.raw.replace(w.clean, s) : w.raw;
      if (k) spoken += " "; starts.push(spoken.length); spoken += piece;
    });
    var my = seq; hlFn = storyHl; storyHl(0);
    Speech.speak(spoken || text, {
      onboundary: function (ci) { if (my !== seq) return; var j = 0; for (var k = 0; k < starts.length; k++) if (ci >= starts[k]) j = k; storyHl(j); },
      onend: function () { if (my === seq) storyHl(-1); }
    });
  }

  /* ------------------------------------------------------------ parent gate */
  function setupGate() {
    // Hold the gear for 2 s (a small wiggle is fine). Optional: 3 quick taps.
    var g = $("gear"), timer = null, taps = [], pid = null, x0 = 0, y0 = 0, t0 = 0;
    function open() { clearTimeout(timer); timer = null; pid = null; openSettings(); }
    function stop() { clearTimeout(timer); timer = null; pid = null; }
    g.style.touchAction = "none";
    g.addEventListener("touchstart", function (e) { if (e.cancelable) e.preventDefault(); }, { passive: false });
    g.addEventListener("pointerdown", function (e) {
      e.preventDefault(); if (pid !== null) return;
      pid = e.pointerId; x0 = e.clientX; y0 = e.clientY; t0 = Date.now();
      if (g.setPointerCapture) { try { g.setPointerCapture(pid); } catch (x) { /* ignore */ } }
      clearTimeout(timer); timer = setTimeout(open, 2000);
    });
    g.addEventListener("pointermove", function (e) {
      if (e.pointerId === pid && Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > 60) stop();
    });
    g.addEventListener("pointerup", function (e) {
      if (e.pointerId !== pid) return;
      var quick = timer && Date.now() - t0 < 700; stop();
      if (!quick || !settings.gateTripleTap) return;
      var now = Date.now(); taps = taps.filter(function (t) { return now - t < 900; }); taps.push(now);
      if (taps.length >= 3) { taps = []; open(); }
    });
    g.addEventListener("pointercancel", function (e) { if (e.pointerId === pid) stop(); });
    g.addEventListener("contextmenu", function (e) { e.preventDefault(); });
  }

  /* ------------------------------------------------------------ settings panel */
  function openSettings() {
    stopAll();
    $("settings").hidden = false;
    fillVoiceSelect(); syncSettingsUI(); renderPackInfo(); renderVisibility(); renderStoryEditor();
    $("log-out").textContent = "";
  }
  function renderSimpleSettings() {
    var box = $("simple-words"); if (!box) return;
    box.textContent = "";
    var list = simpleList();
    list.forEach(function (w, ci) {
      var chip = el("span", "simple-chip t-" + (w.type || "noun")), idx = list.indexOf(w);
      chip.setAttribute("data-sid", w.id); chip.style.order = String(ci);
      var grip = el("span", "simple-grip", "\u2630"); grip.setAttribute("aria-hidden", "true"); chip.appendChild(grip);
      chip.appendChild(el("span", null, (w.emoji ? w.emoji + " " : "") + w.label));
      [["\u2191", -1, "Move " + w.label + " earlier"], ["\u2193", 1, "Move " + w.label + " later"]].forEach(function (m) {
        var mb = el("button", "simple-mv", m[0]); mb.type = "button"; mb.setAttribute("aria-label", m[2]);
        mb.disabled = idx + m[1] < 0 || idx + m[1] >= list.length;
        mb.addEventListener("click", function () {
          var ids = list.map(function (v) { return v.id; }), j = idx + m[1];
          var t = ids[idx]; ids[idx] = ids[j]; ids[j] = t;
          saveSimpleOrder(ids); renderSimpleSettings();
          var again = $("simple-words").querySelector('[data-sid="' + w.id + '"] .simple-mv[aria-label="' + m[2] + '"]'); if (again && !again.disabled) again.focus();
        });
        chip.appendChild(mb);
      });
      var x = el("button", "simple-x", "\u2715"); x.type = "button"; x.setAttribute("aria-label", "Remove " + w.label);
      x.addEventListener("click", function () {
        if (list.length <= 1) return;
        settings.simpleWords = list.filter(function (v) { return v !== w; }).map(function (v) { return v.id; }); saveSettings(); renderSimpleSettings();
      });
      setupChipDrag(chip);
      chip.appendChild(x); box.appendChild(chip);
    });
    var sel = $("simple-add"); sel.textContent = "";
    var have = {}; list.forEach(function (w) { have[w.id] = true; });
    var o0 = el("option", null, list.length >= 9 ? "(9 words is the most)" : "choose a word…"); o0.value = ""; sel.appendChild(o0);
    vocabulary().forEach(function (w) {
      if (have[w.id]) return;
      var o = el("option", null, w.label); o.value = w.id; sel.appendChild(o);
    });
    sel.disabled = list.length >= 9; $("simple-addbtn").disabled = list.length >= 9;
  }
  /* parents: drag a chip (by its grip or the chip itself) up or down the list to reorder */
  function setupChipDrag(chip) {
    var pid = null, startY = 0, dragging = false, order = null;
    chip.addEventListener("pointerdown", function (e) {
      if (e.target.closest("button") || pid !== null || (e.pointerType === "mouse" && e.button !== 0)) return;
      pid = e.pointerId; startY = e.clientY; dragging = false;
      if (chip.setPointerCapture) { try { chip.setPointerCapture(pid); } catch (x) { /* ignore */ } }
    });
    chip.addEventListener("pointermove", function (e) {
      if (e.pointerId !== pid) return;
      if (!dragging && Math.abs(e.clientY - startY) < 6) return;
      if (!dragging) { dragging = true; order = simpleIds(); chip.classList.add("dragging"); }
      e.preventDefault();
      var box = $("simple-words"), chips = [].slice.call(box.querySelectorAll(".simple-chip"));
      var target = null;
      chips.forEach(function (c) {
        if (c === chip) return;
        var r = c.getBoundingClientRect();
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) target = c;
      });
      if (!target && chips.length) {   // between rows: pick the nearest chip on that row
        var best = 1e9;
        chips.forEach(function (c) { if (c === chip) return; var r = c.getBoundingClientRect(); if (e.clientY >= r.top && e.clientY <= r.bottom) { var dd = Math.abs(e.clientX - (r.left + r.width / 2)); if (dd < best) { best = dd; target = c; } } });
      }
      if (!target) return;
      var from = order.indexOf(chip.getAttribute("data-sid")), to = order.indexOf(target.getAttribute("data-sid"));
      if (from < 0 || to < 0 || from === to) return;
      order.splice(from, 1); order.splice(to, 0, chip.getAttribute("data-sid"));
      var byId = {}; chips.forEach(function (c) { byId[c.getAttribute("data-sid")] = c; });
      order.forEach(function (id, i) { byId[id].style.order = String(i); });
    });
    function end(e) {
      if (e.pointerId !== pid) return;
      pid = null;
      if (!dragging) return;
      dragging = false; chip.classList.remove("dragging");
      if (order && order.join("|") !== simpleIds().join("|")) saveSimpleOrder(order);
      renderSimpleSettings();
    }
    chip.addEventListener("pointerup", end);
    chip.addEventListener("pointercancel", end);
  }
  function closeSettings() { $("settings").hidden = true; render(); }
  function fillVoiceSelect() {
    var sel = $("set-voice"); if (!sel) return;
    var cur = Speech.voice(), vs = Speech.voices.slice();
    sel.textContent = "";
    if (!settings.allVoices) vs = vs.filter(function (v) { return (/^en/i.test(v.lang) && !NOVELTY.test(v.name)) || (settings.voiceURI && v.voiceURI === settings.voiceURI); });
    vs.sort(function (a, b) {
      var au = /^en[-_]US/i.test(a.lang) ? 0 : 1, bu = /^en[-_]US/i.test(b.lang) ? 0 : 1;
      return au - bu || (a.lang < b.lang ? -1 : a.lang > b.lang ? 1 : 0) || (a.name < b.name ? -1 : 1);
    });
    var auto = el("option", null, "Automatic (best voice" + (cur ? ": " + cur.name : "") + ")"); auto.value = ""; sel.appendChild(auto);
    vs.sort(function (a, b) { return voiceScore(b) - voiceScore(a); });
    vs.forEach(function (v) { var o = el("option", null, v.name + " (" + v.lang + ")" + (v.localService ? "" : " – online")); o.value = v.voiceURI; sel.appendChild(o); });
    sel.value = settings.voiceURI && vs.some(function (v) { return v.voiceURI === settings.voiceURI; }) ? settings.voiceURI : "";
    var note = $("voice-note");
    if (!Speech.synth) note.textContent = "This browser has no speech synthesis. Recorded clips still play.";
    else if (!Speech.voices.length) note.textContent = "No voices listed yet (iPad can be slow); the default voice still works. Better voices: iPad Settings → Accessibility → Spoken Content → Voices.";
    else note.textContent = Speech.voices.length + " voices. More natural ones: iPad Settings → Accessibility → Spoken Content → Voices (Enhanced).";
  }
  function syncSettingsUI() {
    $("set-rate").value = settings.rate; $("rate-val").textContent = (+settings.rate).toFixed(2);
    $("set-pitch").value = settings.pitch; $("pitch-val").textContent = (+settings.pitch).toFixed(2);
    $("set-volume").value = settings.volume; $("vol-val").textContent = Math.round(settings.volume * 100) + "%";
    $("set-wordcase").value = settings.wordCase; $("set-keycase").value = settings.keyCase; $("set-storymode").value = settings.storyMode;
    $("set-showmode").value = showMode(); $("set-clearmode").value = settings.clearMode || "hold";
    $("set-holdms").value = String(+settings.holdMs || 0); $("set-spacing").value = settings.spacing || "normal";
    $("set-contrast").value = settings.contrast || "normal"; $("set-textsize").value = settings.textSize || "normal";
    $("set-boardcolor").value = settings.boardColor || "dark"; $("set-buttonlook").value = settings.buttonLook || "classic"; $("set-prediction").checked = !!settings.prediction;
    $("set-sayletters").checked = !!settings.sayLetters; $("set-highlight").checked = !!settings.highlight;
    $("set-simple").checked = settings.simpleMode === true; $("set-simplemove").checked = settings.simpleMove !== false; renderSimpleSettings();
    $("set-returnhome").checked = !!settings.returnHome; $("set-triple").checked = !!settings.gateTripleTap;
    $("set-log").checked = !!settings.logEnabled; $("set-allvoices").checked = !!settings.allVoices;
    $("set-tapguard").value = String(settings.tapGuardMs);
    $("set-pathspeak").checked = settings.pathsSpeakEach !== false;
    $("set-pathshide").checked = settings.pathsHideHiddenStem !== false;
    $("set-pathsset").value = settings.pathsSet || "auto";
    $("set-pathsshow").checked = settings.pathsShowTab !== false;
    $("set-pathstowords").checked = settings.pathsToWords !== false;
    $("set-pathsrecent").checked = settings.pathsPreferRecent !== false;
    $("set-pathsmax").value = String(pathMaxChoices());
    labelLevelOptions(); $("set-wordsshown").value = bigOn() && wordsShownMode() === "starter" ? "starter-big" : wordsShownMode(); $("set-levelfolders").checked = !!settings.levelInFolders;
    var hc = shownCount("home"), dm = config.wordsShown && LEVELS[config.wordsShown] ? config.wordsShown : "full";
    $("level-note").textContent = "Home shows " + hc[0] + " of " + hc[1] + " words. Hidden words leave their cell empty, so no button ever moves. " +
      (settings.wordsShown ? "Saved on this device; importing a pack keeps it." : "Not chosen yet, so this pack's default (" + dm + ") is used.");
    $("level-start").hidden = !!settings.wordsShown;
    var sw = navigator.serviceWorker && navigator.serviceWorker.controller;
    $("about").textContent = "Word Board " + APP_VERSION + ". Offline copy: " + (sw ? "installed (works without Wi-Fi)" :
      location.protocol === "file:" ? "not available when opened as a file" :
      window.AAC_SINGLE_FILE ? "single-file build (no service worker)" :
      window.isSecureContext ? "not installed yet (reload once)" : "not available: needs https:// or localhost") + ".";
  }
  function bindSettings() {
    $("set-close").addEventListener("click", closeSettings);
    $("set-voice").addEventListener("change", function () {
      var uri = this.value, v = Speech.voices.filter(function (x) { return x.voiceURI === uri; })[0];
      settings.voiceURI = uri; settings.voiceName = v ? v.name : ""; saveSettings();
    });
    $("set-allvoices").addEventListener("change", function () { settings.allVoices = this.checked; saveSettings(); fillVoiceSelect(); });
    [["set-rate", "rate"], ["set-pitch", "pitch"], ["set-volume", "volume"]].forEach(function (p) {
      $(p[0]).addEventListener("input", function () { settings[p[1]] = +this.value; saveSettings(); syncSettingsUI(); });
    });
    $("set-test").addEventListener("click", function () { Speech.speak("I want more milk, please."); });
    [["set-wordcase", "wordCase"], ["set-keycase", "keyCase"], ["set-storymode", "storyMode"]].forEach(function (p) {
      $(p[0]).addEventListener("change", function () { settings[p[1]] = this.value; saveSettings(); renderVisibility(); });
    });
    $("set-tapguard").addEventListener("change", function () { settings.tapGuardMs = +this.value; saveSettings(); });
    $("set-pathspeak").addEventListener("change", function () { settings.pathsSpeakEach = this.checked; saveSettings(); });
    $("set-pathshide").addEventListener("change", function () { settings.pathsHideHiddenStem = this.checked; saveSettings(); });
    $("set-pathsset").addEventListener("change", function () { settings.pathsSet = this.value || "auto"; saveSettings(); });
    $("set-pathsshow").addEventListener("change", function () { settings.pathsShowTab = this.checked; saveSettings(); });
    $("set-pathstowords").addEventListener("change", function () { settings.pathsToWords = this.checked; saveSettings(); });
    $("set-pathsrecent").addEventListener("change", function () { settings.pathsPreferRecent = this.checked; saveSettings(); });
    $("set-pathsmax").addEventListener("change", function () {
      var n = Math.round(+this.value);
      settings.pathsMaxChoices = n === 2 || n === 3 || n === 4 || n === 6 ? n : 6;
      saveSettings();
    });
    $("set-wordsshown").addEventListener("change", function () { pickLevel(this.value); });
    [["set-showmode", "showMode"], ["set-clearmode", "clearMode"], ["set-spacing", "spacing"], ["set-contrast", "contrast"], ["set-textsize", "textSize"], ["set-boardcolor", "boardColor"], ["set-buttonlook", "buttonLook"]].forEach(function (p) {
      $(p[0]).addEventListener("change", function () { settings[p[1]] = this.value; if (p[1] === "showMode") settings.showPictures = this.value !== "text"; saveSettings(); applyLook(); renderVisibility(); });
    });
    $("set-holdms").addEventListener("change", function () { settings.holdMs = +this.value || 0; saveSettings(); });
    Array.prototype.forEach.call(document.querySelectorAll("#level-start [data-level]"), function (b) {
      b.addEventListener("click", function () { pickLevel(b.getAttribute("data-level")); });
    });
    bindShare();
    $("set-simplemove").addEventListener("change", function () { settings.simpleMove = this.checked; saveSettings(); });
    $("set-simple").addEventListener("change", function () {
      settings.simpleMode = this.checked; saveSettings(); stopAll(); simpleWord = "";
    });
    $("simple-addbtn").addEventListener("click", function () {
      var id = $("simple-add").value; if (!id) return;
      var ids = simpleList().map(function (w) { return w.id; });
      if (ids.length >= 9 || ids.indexOf(id) >= 0) return;
      ids.push(id); settings.simpleWords = ids; saveSettings(); renderSimpleSettings();
    });
    $("simple-reset").addEventListener("click", function () { settings.simpleWords = null; saveSettings(); renderSimpleSettings(); });
    $("set-levelfolders").addEventListener("change", function () { settings.levelInFolders = this.checked; saveSettings(); syncSettingsUI(); renderVisibility(); });
    [["set-prediction", "prediction"], ["set-sayletters", "sayLetters"], ["set-highlight", "highlight"],
     ["set-returnhome", "returnHome"], ["set-triple", "gateTripleTap"], ["set-log", "logEnabled"]].forEach(function (p) {
      $(p[0]).addEventListener("change", function () { settings[p[1]] = this.checked; saveSettings(); });
    });
    // pack
    $("pack-import").addEventListener("change", function () {
      var f = this.files && this.files[0], input = this; if (!f) return;
      f.arrayBuffer().then(function (ab) { return importPack(ab, f.name); })
        .catch(function (e) { packMsg("Import failed: " + (e && e.message || e)); })
        .then(function () { input.value = ""; });
    });
    $("pack-export").addEventListener("click", function () { exportPack(false); });
    $("pack-share").addEventListener("click", function () { exportPack(true); });
    $("pack-remove").addEventListener("click", removePack);
    // photos
    $("photo-input").addEventListener("change", onPhotoChosen);
    // log
    $("log-view").addEventListener("click", showLog);
    $("log-csv").addEventListener("click", function () {
      var rows = readJSON(LS.log, []).map(function (e) { return e.t + "," + JSON.stringify(e.w); });
      saveFile("word-board-usage-" + today() + ".csv", new Blob(["timestamp_utc,word\n" + rows.join("\n") + "\n"], { type: "text/csv" }), false);
    });
    $("log-json").addEventListener("click", function () {
      saveFile("word-board-usage-" + today() + ".json", new Blob([JSON.stringify(readJSON(LS.log, []), null, 1)], { type: "application/json" }), false);
    });
    $("log-clear").addEventListener("click", function () { if (confirm("Delete the whole usage log on this device?")) { localStorage.removeItem(LS.log); showLog(); } });
  }

  /* ---------- look + access (body classes; nothing moves unless big buttons is chosen) ---------- */
  function applyLook() {
    var c = document.body.classList;
    c.toggle("hc", settings.contrast === "high");
    c.toggle("ts-large", settings.textSize === "large");
    c.toggle("ts-larger", settings.textSize === "larger");
    c.toggle("space-more", settings.spacing === "more");
    c.toggle("bg-light", settings.boardColor === "light");
    c.toggle("bg-blue", settings.boardColor === "blue");
    ["chunky", "tint", "pebble"].forEach(function (k) { c.toggle("look-" + k, settings.buttonLook === k); });
    var cl = $("btn-clear"); if (cl) { cl.classList.toggle("hold-mode", settings.clearMode === "hold"); cl.style.setProperty("--hold-ms", Math.max(800, +settings.holdMs || 0) + "ms"); }
    if (cl) { cl.classList.toggle("is-hidden", settings.clearMode === "hide"); cl.tabIndex = settings.clearMode === "hide" ? -1 : 0; cl.setAttribute("aria-hidden", settings.clearMode === "hide" ? "true" : "false"); }
  }
  /* ---------- share + feedback (parent settings only; never on the child-facing board) ---------- */
  function shareMsg(t) { $("share-msg").textContent = t; }
  function copyLink() {
    function fallback() {
      var i = $("share-url"); i.focus(); i.select();
      try { document.execCommand("copy"); shareMsg("Link copied."); } catch (e) { shareMsg("Select the link above and copy it."); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(SHARE_URL).then(function () { shareMsg("Link copied."); }, fallback);
    else fallback();
  }
  function bindShare() {
    $("share-url").value = SHARE_URL;
    $("share-btn").addEventListener("click", function () {
      if (navigator.share) {
        navigator.share({ title: "Word Board", text: "Word Board: a free talking word board for iPad. Open the link, then Share > Add to Home Screen.", url: SHARE_URL })
          .then(function () { shareMsg(""); }, function () {});
      } else copyLink();
    });
    $("share-copy").addEventListener("click", copyLink);
    $("feedback-link").href = "mailto:" + FEEDBACK_EMAIL + "?subject=" + encodeURIComponent("Word Board feedback") +
      "&body=" + encodeURIComponent("\n\n(Word Board " + APP_VERSION + ")");
  }

  /* ---------- personal pack import / export ---------- */
  function packMsg(t) { $("pack-msg").textContent = t; }
  function renderPackInfo() {
    var info = $("pack-info");
    var nMedia = Object.keys(media).length;
    info.textContent = "Built-in board: " + config.words.length + " words, " + stories.length + " stories" +
      (priv ? " (private family overlay loaded)" : "") + ". " +
      (pack ? "On this device: “" + (pack.name || "pack") + "”, " + nMedia + " photos/recordings, " + ((pack.stories || []).length) + " own stories" + (pack.replace ? " (replaces the built-in board)" : "") + "." :
        "Nothing extra stored on this device. No import needed.");
    var pr = $("config-problems"); pr.textContent = "";
    problems.forEach(function (m) { pr.appendChild(el("div", null, "⚠ " + m)); });
  }
  function b64ToBuf(dataUrl) {
    var m = /^data:([^;,]*)(;base64)?,(.*)$/.exec(dataUrl); if (!m) return null;
    var bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return { type: m[1] || "application/octet-stream", data: u8.buffer };
  }
  function importPack(ab, filename) {
    var u8 = new Uint8Array(ab), isZip = u8[0] === 0x50 && u8[1] === 0x4b;
    var p = isZip ? Zip.read(ab).then(function (files) {
      var pj = files.filter(function (f) { return /(^|\/)pack\.json$/i.test(f.name); }).sort(function (a, b) { return a.name.length - b.name.length; })[0];
      if (!pj) throw new Error("pack.json not found in the zip.");
      var prefix = pj.name.slice(0, pj.name.length - "pack.json".length);
      var data = JSON.parse(new TextDecoder().decode(pj.data)), med = {};
      files.forEach(function (f) {
        if (f === pj || f.name.indexOf(prefix) !== 0) return;
        var key = f.name.slice(prefix.length);
        if (/\.(md|txt|json)$/i.test(key)) return;
        med[key] = { type: Zip.typeOf(key), data: f.data.buffer.slice(f.data.byteOffset, f.data.byteOffset + f.data.byteLength) };
      });
      return { data: data, media: med };
    }) : Promise.resolve().then(function () {
      var data = JSON.parse(new TextDecoder().decode(u8)), med = {};
      Object.keys(data.media || {}).forEach(function (k) { var v = b64ToBuf(data.media[k]); if (v) med[k] = v; });
      delete data.media;
      return { data: data, media: med };
    });
    return p.then(function (r) {
      var d = r.data;
      if (d && Array.isArray(d.pages) && Array.isArray(d.words)) d = { config: d };   // bare config also accepted
      if (!d || !d.config || !Array.isArray(d.config.pages) || !Array.isArray(d.config.words)) throw new Error("This file is not a Word Board pack (needs config.pages and config.words).");
      if (pack && !confirm("Replace the personal pack on this device with “" + (d.name || filename) + "”? (Export a backup first if you changed photos here.)")) return;
      var np = { format: "wordboard-pack", version: 1, replace: d.replace === true, name: d.name || filename.replace(/\.(zip|json)$/i, ""), created: d.created || new Date().toISOString(),
        imported: new Date().toISOString(), config: d.config, stories: d.stories || [], includeSampleStories: d.includeSampleStories !== false };
      return Store.clear("media").then(function () {
        return Promise.all(Object.keys(r.media).map(function (k) { return Store.put("media", k, r.media[k]); }));
      }).then(function () { return Store.put("kv", "pack", np); }).then(function () {
        pack = np; media = r.media; resetMediaUrls(); Clips.reset();
        localStorage.removeItem(LS.hidden);
        loadConfig(); state.page = "home"; state.story = null;
        return Store.persist();
      }).then(function (persisted) {
        renderPackInfo(); renderVisibility(); renderStoryEditor();
        packMsg("Imported “" + pack.name + "”: " + config.words.length + " words, " + stories.length + " stories, " + Object.keys(media).length + " media files." +
          (persisted ? " Storage marked as persistent." : "") + (problems.length ? " See problems listed above." : ""));
      });
    });
  }
  function currentPackForExport() {
    var p = clone(pack || ensurePackCopy());
    if (!p.replace) p.config = { pages: (p.config && p.config.pages) || [], words: (p.config && p.config.words) || [] };   // device additions only
    else p.config = clone(config);
    p.exported = new Date().toISOString(); p.app = "Word Board " + APP_VERSION;
    return p;
  }
  function ensurePackCopy() { return { format: "wordboard-pack", version: 2, name: "On this device", config: { pages: [], words: [] }, stories: [], includeSampleStories: true }; }
  function exportPack(share) {
    var p = currentPackForExport(), enc = new TextEncoder();
    var files = [{ name: "pack.json", data: enc.encode(JSON.stringify(p, null, 2)) }];
    Object.keys(media).forEach(function (k) { files.push({ name: k, data: new Uint8Array(media[k].data) }); });
    var name = "word-board-pack-" + today() + ".zip";
    saveFile(name, Zip.write(files), share);
  }
  function saveFile(name, blob, share) {
    if (share) {
      try {
        var file = new File([blob], name, { type: blob.type });
        if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: name }).catch(function () {}); return; }
      } catch (e) {}
      packMsg("Sharing isn't supported here; downloading instead.");
    }
    var url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 5000);
    packMsg("Saved " + name + ". On iPad look in Files → Downloads. If nothing happened, use “Share / Save to Files”.");
  }
  function removePack() {
    if (!confirm("Remove the photos, recordings and stories stored on this device? Export a backup first. The built-in board stays.")) return;
    Promise.all([Store.del("kv", "pack"), Store.clear("media")]).catch(function () {}).then(function () {
      pack = null; media = {}; resetMediaUrls(); Clips.reset(); localStorage.removeItem(LS.hidden);
      loadConfig(); state.page = "home"; state.story = null;
      renderPackInfo(); renderVisibility(); renderStoryEditor(); packMsg("Device additions removed. Built-in board shown.");
    });
  }

  /* ---------- word visibility + photos ---------- */
  function editMode() { var r = document.querySelector('input[name="edit-mode"]:checked'); return r ? r.value : "hide"; }
  function renderVisibility() {
    var box = $("vis-pages"); box.textContent = "";
    config.pages.forEach(function (p) {
      var wrap = el("div", "vis-page");
      wrap.appendChild(el("h3", null, p.title + "  (" + p.rows + " × " + p.cols + ", page id \"" + p.id + "\")"));
      var g = el("div", "vis-grid"); g.style.gridTemplateColumns = "repeat(" + p.cols + ", 1fr)";
      for (var r = 1; r <= p.rows; r++) for (var c = 1; c <= p.cols; c++) {
        var w = cellMap[p.id][r + "," + c], cell;
        if (!w) cell = el("div", "vis-cell empty", "r" + r + " c" + c);
        else {
          cell = el("button", "vis-cell t-" + (w.type || "noun") + (isShown(w, p.id) ? "" : " hid")); cell.type = "button";
          var u = w.image && mediaURL(w.image);
          if (u) { var im = el("img"); im.src = u; im.alt = ""; cell.appendChild(im); }
          cell.appendChild(el("span", null, caseWord(w.label)));
          if (w.type !== "folder") cell.appendChild(el("small", "lv", "L" + wordLevel(w)));
          cell.title = "row " + r + ", col " + c + (w.type !== "folder" ? ", level " + wordLevel(w) : "");
          (function (word) { cell.addEventListener("click", function () { onVisCell(word); }); })(w);
        }
        g.appendChild(cell);
      }
      wrap.appendChild(g); box.appendChild(wrap);
    });
  }
  function onVisCell(w) {
    var mode = editMode();
    if (mode === "hide" && w.type === "folder") {
      w.hidden = !w.hidden;
      var h = readJSON(LS.hidden, {}); h[w.id] = w.hidden; writeJSON(LS.hidden, h);
      renderVisibility();
    } else if (mode === "hide") {
      // Picking words one by one = Custom. Starting from a level copies what that level shows.
      var now = isShown(w, w.page);
      if (wordsShownMode() !== "custom") { customVis = { base: currentLevel(), shown: {} }; settings.wordsShown = "custom"; saveSettings(); }
      customVis.shown[w.id] = !now; writeJSON(LS.custom, customVis);
      syncSettingsUI(); renderVisibility();
    } else if (mode === "photo") { pendingPhoto = { kind: "word", id: w.id }; $("photo-input").click(); }
    else if (mode === "nophoto") {
      if (!w.image) return;
      ensurePack();
      var pw = pack.config.words.filter(function (x) { return x.id === w.id; })[0];
      var old = pw && pw.image; if (pw) delete pw.image;
      savePack().then(function () { return dropMediaIfUnused(old); }).then(afterEdit);
    }
  }
  var pendingPhoto = null;
  function onPhotoChosen() {
    var f = this.files && this.files[0], input = this, target = pendingPhoto; pendingPhoto = null;
    if (!f || !target) return;
    packMsg("Adding photo…");
    resizeImage(f, 640).then(function (buf) {
      ensurePack();
      var key = "photos/" + (target.kind === "word" ? target.id : target.story + "-p" + (target.page + 1)) + "-" + Date.now() + ".jpg", old;
      if (target.kind === "word") {
        var pw = pack.config.words.filter(function (x) { return x.id === target.id; })[0];
        if (!pw) { pw = { id: target.id }; pack.config.words.push(pw); }
        old = pw.image; pw.image = key;
      } else {
        var s = ownStory(target.story); old = s.pages[target.page].image; s.pages[target.page].image = key;
      }
      media[key] = { type: "image/jpeg", data: buf };
      return Store.put("media", key, media[key]).then(savePack).then(function () { return dropMediaIfUnused(old); });
    }).then(function () { afterEdit(); packMsg("Photo saved on this device."); })
      .catch(function (e) { packMsg("Photo failed: " + (e && e.message || e)); })
      .then(function () { input.value = ""; });
  }
  function afterEdit() { loadConfig(); renderPackInfo(); renderVisibility(); renderStoryEditor(); }
  function mediaInUse(key) {
    var used = false;
    (pack && pack.config.words || []).forEach(function (w) { if (w.image === key || w.audio === key) used = true; });
    (pack && pack.stories || []).forEach(function (s) { if (s.image === key) used = true; s.pages.forEach(function (p) { if (p.image === key || p.pic === key) used = true; }); });
    return used;
  }
  function dropMediaIfUnused(key) {
    if (!key || !media[key] || mediaInUse(key)) return Promise.resolve();
    delete media[key]; if (mediaUrls[key]) { URL.revokeObjectURL(mediaUrls[key]); delete mediaUrls[key]; }
    return Store.del("media", key).catch(function () {});
  }
  function resizeImage(file, max) {
    return new Promise(function (res, rej) {
      var url = URL.createObjectURL(file), img = new Image();
      img.onload = function () {
        var s = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        var cv = document.createElement("canvas"); cv.width = Math.round(img.naturalWidth * s); cv.height = Math.round(img.naturalHeight * s);
        var cx = cv.getContext("2d"); cx.fillStyle = "#fff"; cx.fillRect(0, 0, cv.width, cv.height); cx.drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url);
        cv.toBlob(function (b) { if (!b) return rej(new Error("could not encode image")); b.arrayBuffer().then(res, rej); }, "image/jpeg", 0.85);
      };
      img.onerror = function () { URL.revokeObjectURL(url); rej(new Error("could not read that image")); };
      img.src = url;
    });
  }

  /* ---------- story photos ---------- */
  function ownStory(id) {
    ensurePack();
    pack.stories = pack.stories || [];
    var s = pack.stories.filter(function (x) { return x.id === id; })[0];
    if (!s) { s = clone(storyById(id)); pack.stories.push(s); }   // copy a sample story into the pack so it can be edited
    return s;
  }
  function renderStoryEditor() {
    var box = $("story-edit"); box.textContent = "";
    stories.forEach(function (s) {
      var own = pack && (pack.stories || []).some(function (x) { return x.id === s.id; });
      var d = el("details"), sum = el("summary", null, s.title + (own ? "" : "  (sample story)"));
      d.appendChild(sum);
      s.pages.forEach(function (pg, i) {
        var row = el("div", "story-row");
        var u = mediaURL(pg.image || pg.pic);
        if (u) { var im = el("img"); im.src = u; im.alt = ""; row.appendChild(im); } else row.appendChild(el("span", "semo-sm", pageScene(pg).join("") || pg.emoji || "·"));
        row.appendChild(el("span", "story-txt", (i + 1) + ". " + pg.text));
        var add = el("button", "pbtn", u ? "Change photo" : "Add photo"); add.type = "button";
        add.addEventListener("click", function () { pendingPhoto = { kind: "story", story: s.id, page: i }; $("photo-input").click(); });
        row.appendChild(add);
        if (pg.image) {
          var rm = el("button", "pbtn warn", "Remove photo"); rm.type = "button";
          rm.addEventListener("click", function () { var st = ownStory(s.id), old = st.pages[i].image; delete st.pages[i].image; savePack().then(function () { return dropMediaIfUnused(old); }).then(afterEdit); });
          row.appendChild(rm);
        }
        d.appendChild(row);
      });
      box.appendChild(d);
    });
  }

  /* ---------- usage log ---------- */
  function showLog() {
    var out = $("log-out"); out.textContent = "";
    var log = readJSON(LS.log, []);
    if (!log.length) { out.appendChild(el("p", "note", settings.logEnabled ? "Log is on, nothing recorded yet." : "Log is empty (logging is off).")); return; }
    var counts = {}; log.forEach(function (e) { counts[e.w] = (counts[e.w] || 0) + 1; });
    var top = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; }).slice(0, 20);
    out.appendChild(el("p", "note", log.length + " entries since " + new Date(log[0].t).toLocaleString() + ". Most used: " + top.map(function (w) { return w + " (" + counts[w] + ")"; }).join(", ")));
    var t = el("table"), hr = el("tr"); hr.appendChild(el("th", null, "time")); hr.appendChild(el("th", null, "word")); t.appendChild(hr);
    log.slice(-200).reverse().forEach(function (e) { var tr = el("tr"); tr.appendChild(el("td", null, new Date(e.t).toLocaleString())); tr.appendChild(el("td", null, e.w)); t.appendChild(tr); });
    out.appendChild(el("p", "note", "Newest 200:")); out.appendChild(t);
  }

  /* ------------------------------------------------------------ boot */
  function start() {
    loadConfig();
    Speech.init();
    onTap($("btn-speak"), "a:speak", speakMessage);
    onTap($("btn-del"), "a:del", del);
    onTap($("btn-clear"), "a:clear", clearMsg, { holdMs: clearHoldMs });
    applyLook();
    onTap($("msg"), "a:msg", speakMessage, { scroll: true });
    $("msg").addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); speakMessage(); } });   // the message bar scrolls when long
    onTap($("nav-home"), "n:home", function () { stopAll(); commitBuf(false); leavePaths(); state.view = "words"; state.page = "home"; render(); });
    onTap($("nav-kbd"), "n:kbd", function () { stopAll(); leavePaths(); state.view = "keyboard"; render(); });
    onTap($("nav-paths"), "n:paths", function () {
      if (settings.pathsShowTab === false) return;
      stopAll(); commitBuf(false); state.view = "paths"; render();
    });
    // Going away (another app, the lock button) and coming back starts Paths at its menu again.
    document.addEventListener("visibilitychange", function () {
      if (document.visibilityState !== "hidden" || state.view !== "paths" || !state.pathId) return;
      stopAll(); leavePaths(); render();
    });
    window.addEventListener("pagehide", function () { if (state.view === "paths") leavePaths(); });
    if ($("nav-stories")) onTap($("nav-stories"), "n:stories", function () { stopAll(); commitBuf(false); leavePaths(); state.story = null; state.storyPage = 0; state.view = "stories"; render(); });
    setupGate(); bindSettings();
    document.addEventListener("gesturestart", function (e) { e.preventDefault(); });
    $("app").addEventListener("contextmenu", function (e) { e.preventDefault(); });
    $("app").addEventListener("touchmove", function (e) { if (!e.target.closest("#msg, .story-list, .path-menu")) e.preventDefault(); }, { passive: false });
    document.addEventListener("pointerdown", function () { Clips.unlock(); }, { capture: true, passive: true });
    // iPad rotation: Safari fires "resize" before the new layout settles, so a single
    // refit can measure the old (landscape) button size and keep the huge labels.
    // Refit whenever the board itself changes size, plus a few delayed passes after rotating.
    var rz = 0, rzT = [];
    function refit() { cancelAnimationFrame(rz); rz = requestAnimationFrame(function () { var sl = $("board").querySelector(".story-list"); if (sl) layoutStoryList(sl, $("board")); var pm = $("board").querySelector(".path-menu"); if (pm) layoutPathMenu(pm, pm.children.length); refitSimple() || fitLabels($("board")); }); }
    function refitSoon() { refit(); rzT.forEach(clearTimeout); rzT = [150, 400, 900].map(function (ms) { return setTimeout(refit, ms); }); }
    window.addEventListener("resize", refitSoon);
    window.addEventListener("orientationchange", refitSoon);
    if (window.visualViewport) window.visualViewport.addEventListener("resize", refitSoon);
    if (window.ResizeObserver) new ResizeObserver(refit).observe($("board"));
    render();
    if ("serviceWorker" in navigator && !window.AAC_SINGLE_FILE && window.isSecureContext && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register("sw.js").catch(function (e) { console.info("offline support not available:", e && e.message); });
    }
    tryItNotice();
    window.WB = { state: state, msg: msg, bestVoice: function () { return Speech.voice(); }, settings: settings, get config() { return config; }, get stories() { return stories; }, get pack() { return pack; },
      problems: function () { return problems; }, shownCount: shownCount, currentLevel: function () { return currentLevel(); }, levels: function () { return { list: LEVEL_LIST, max: MAX_LEVEL, mode: wordsShownMode() }; }, inflect: inflect, openSettings: openSettings, predictionList: predictionList, importPack: importPack,
      paths: function () {
        var ctx = pathContext(), pat = pathById(state.pathId);
        return {
          visible: window.AAC_PATHS ? window.AAC_PATHS.visible(ctx).map(function (p) { return p.id; }) : [],
          pathId: state.pathId, step: state.pathStep,
          picks: state.pathPicks.map(function (w) { return w ? w.label : null; }),
          choices: pat && state.pathStep < pat.steps.length && window.AAC_PATHS ? window.AAC_PATHS.choices(pat, state.pathStep, ctx, state.pathPicks).map(function (w) { return w.label; }) : [],
          requiredDone: pathRequiredDone(pat)
        };
      } };
  }
  /* Try-it notice: only on the public github.io copy, not when installed or in the private copy. */
  function tryItNotice() {
    var standalone = (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone;
    if (!/\.github\.io$/i.test(location.hostname) || standalone || window.AAC_PRIVATE || window.AAC_SINGLE_FILE) return;
    try { if (localStorage.getItem("wb.tryNoticeDismissed")) return; } catch (e) {}
    var n = el("div", "try-notice"); n.id = "try-notice"; n.setAttribute("role", "note");
    var t = el("span", null, "Free, no account, no tracking. To keep it on an iPad: tap Share, then Add to Home Screen. Parents: hold ⚙ for 2 seconds for levels, sharing and feedback. ");
    var a = el("a", null, "help"); a.href = "https://github.com/neuresthetics/anova_language_dev_public/#readme"; a.target = "_blank"; a.rel = "noopener";
    t.appendChild(a); t.appendChild(document.createTextNode("."));
    var x = el("button", "try-x", "✕"); x.type = "button"; x.setAttribute("aria-label", "dismiss notice");
    x.addEventListener("click", function () { try { localStorage.setItem("wb.tryNoticeDismissed", "1"); } catch (e) {} n.remove();
      document.body.classList.remove("has-try-notice"); document.documentElement.style.removeProperty("--try-h"); });
    n.appendChild(t); n.appendChild(x); document.body.appendChild(n);
    function fit() { if (n.parentNode) document.documentElement.style.setProperty("--try-h", n.offsetHeight + "px"); }
    document.body.classList.add("has-try-notice"); fit();
    window.addEventListener("resize", fit);
  }
  function boot() {
    // Load the on-device pack BEFORE the first paint so buttons never jump from the generic layout.
    var done = false;
    function go() { if (done) return; done = true; start(); }
    setTimeout(go, 2500);
    if (!Store) return go();
    Store.get("kv", "pack").then(function (p) { pack = p || null; return Store.all("media"); })
      .then(function (m) { media = m || {}; }, function (e) { console.info("on-device storage unavailable:", e && e.message); })
      .then(go);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
})();
