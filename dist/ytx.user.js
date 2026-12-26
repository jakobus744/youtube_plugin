// ==UserScript==
// @name         ytx
// @namespace    ytx.local
// @version      0.4.2.20261225.1446
// @description  YouTube, YouTube mobil und YouTube Music anpassen: Anzeige, Look, Filter, Abo-Gruppen, Schauzeit, lokale Musik-Empfehlungen
// @match        https://www.youtube.com/*
// @match        https://music.youtube.com/*
// @match        https://m.youtube.com/*
// @run-at       document-start
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addValueChangeListener
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @connect      musicbrainz.org
// @connect      ws.audioscrobbler.com
// @connect      returnyoutubedislikeapi.com
// @connect      localhost
// @connect      pi.tail5f332e.ts.net
// @connect      100.116.11.12
// @connect      192.168.178.56
// @connect      jakob-pi.duckdns.org
// @grant        unsafeWindow
// @sandbox      JavaScript
// @inject-into  page
// @noframes
// @homepageURL  https://github.com/jakobus744/youtube_plugin
// @supportURL   https://github.com/jakobus744/youtube_plugin/issues
// @updateURL    https://raw.githubusercontent.com/jakobus744/youtube_plugin/main/dist/ytx.user.js
// @downloadURL  https://raw.githubusercontent.com/jakobus744/youtube_plugin/main/dist/ytx.user.js
// ==/UserScript==

(() => {
  var __defProp = Object.defineProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };

  // package.json
  var package_default = {
    name: "ytx",
    version: "0.4.2",
    description: "YouTube, YouTube mobil und YouTube Music anpassen: Anzeige, Look, Filter, Abo-Gruppen, Schauzeit, lokale Musik-Empfehlungen",
    private: true,
    type: "module",
    scripts: {
      build: "node build.mjs",
      dev: "node build.mjs --watch",
      serve: "node tools/serve.mjs",
      test: 'node --test "tests/*.test.mjs"',
      apk: "node build.mjs && cd android && .\\gradlew.bat --no-daemon apk",
      "apk:chrome": "node build.mjs && cd android && .\\gradlew.bat --no-daemon apkChrome",
      "ios:sync": "node build.mjs && node tools/ios-sync.mjs",
      canary: "node tools/canary.mjs",
      audit: "node tools/selector-audit.mjs",
      "check:phone": "node tools/phone-check.mjs",
      "check:nightly": "node tools/nightly.mjs --no-notify"
    },
    devDependencies: {
      esbuild: "^0.25.0"
    }
  };

  // src/core/bridge.js
  var pageWindow = typeof unsafeWindow !== "undefined" ? unsafeWindow : globalThis;
  function dataOf(el) {
    if (!el) return null;
    try {
      return el.polymerController?.data ?? el.__data?.data ?? el.data ?? null;
    } catch {
      return null;
    }
  }
  function player() {
    const p = document.getElementById("movie_player");
    return p && typeof p.getPlayerResponse === "function" ? p : null;
  }
  function ytcfg(key2) {
    try {
      return pageWindow.ytcfg?.get?.(key2);
    } catch {
      return void 0;
    }
  }
  function pick(obj, path) {
    if (obj == null) return void 0;
    let cur = obj;
    for (const part of path.replace(/\[(\d+)\]/g, ".$1").split(".")) {
      if (part === "") continue;
      if (cur == null) return void 0;
      cur = cur[part];
    }
    return cur;
  }
  function pickAny(obj, paths) {
    for (const p of paths) {
      let v;
      if (typeof p === "function") {
        try {
          v = p(obj);
        } catch {
          v = void 0;
        }
      } else {
        v = pick(obj, p);
      }
      if (v !== void 0 && v !== null && v !== "") return v;
    }
    return void 0;
  }
  function runsText(t) {
    if (!t) return "";
    if (typeof t === "string") return t;
    if (t.simpleText) return t.simpleText;
    if (t.content) return t.content;
    if (Array.isArray(t.runs)) return t.runs.map((r) => r.text).join("");
    return "";
  }
  function capabilities() {
    const siteId = document.documentElement.getAttribute("data-ytx-site");
    const host2 = siteId === "music" ? "ytmusic-app" : siteId === "mobile" ? "ytm-app" : "ytd-app";
    const app = document.querySelector(host2);
    return {
      polymerData: !!(app && (dataOf(app) || app.polymerController?.store)),
      appFound: !!app,
      playerApi: !!player(),
      gmStorage: typeof GM_getValue === "function" && typeof GM_setValue === "function",
      gmClipboard: typeof GM_setClipboard === "function",
      trustedTypes: !!pageWindow.trustedTypes,
      unsafeWindow: typeof unsafeWindow !== "undefined"
    };
  }

  // src/core/lifecycle.js
  var disposers = [];
  function onDispose(fn) {
    disposers.push(fn);
    return fn;
  }
  function listen(target, type, fn, opts) {
    target.addEventListener(type, fn, opts);
    return onDispose(() => target.removeEventListener(type, fn, opts));
  }
  function disposeAll() {
    while (disposers.length) {
      const fn = disposers.pop();
      try {
        fn();
      } catch (e) {
        console.warn("[ytx] dispose", e);
      }
    }
  }

  // src/core/log.js
  var MAX = 100;
  var entries = [];
  var counts = /* @__PURE__ */ new Map();
  function stringify(x) {
    if (x instanceof Error) return x.message;
    if (typeof x === "string") return x;
    try {
      return JSON.stringify(x);
    } catch {
      return String(x);
    }
  }
  function push(level, args) {
    const msg = args.map(stringify).join(" ");
    const last3 = entries[entries.length - 1];
    if (last3 && last3.msg === msg && last3.level === level) {
      last3.n++;
      last3.t = Date.now();
    } else {
      entries.push({ t: Date.now(), level, msg, n: 1 });
      if (entries.length > MAX) entries.shift();
    }
    counts.set(level, (counts.get(level) || 0) + 1);
    if (level === "error") console.error("[ytx]", ...args);
    else if (level === "warn") console.warn("[ytx]", ...args);
  }
  var log = {
    info: (...a) => push("info", a),
    warn: (...a) => push("warn", a),
    error: (...a) => push("error", a),
    entries: () => entries.slice(),
    count: (level) => counts.get(level) || 0
  };

  // src/core/site.js
  var host = typeof location !== "undefined" ? location.hostname : "";
  var SITE_ID = host === "music.youtube.com" ? "music" : host === "m.youtube.com" ? "mobile" : "youtube";
  var IS_MUSIC = SITE_ID === "music";

  // src/registry/shared.js
  var SH = ["show", "hide"];
  var SDH = ["show", "dim", "hide"];
  var SDC = ["show", "dim", "collapse"];
  var SDCH = ["show", "dim", "collapse", "hide"];
  var MODE_LABELS = { show: "Normal", dim: "Dimmen", collapse: "Einklappen", hide: "Aus" };
  var attrName = (id) => `data-ytx-d-${id.replace(/\./g, "-")}`;

  // src/registry/youtube/targets.js
  var GROUPS = [
    "Seitenleiste",
    "Kopfzeile",
    "Startseite",
    "Videoseite · Bereiche",
    "Videoseite · Buttons",
    "Player",
    "Thumbnails",
    "Suche",
    "Kanal",
    "Abo-Feed",
    "Playlist"
  ];
  var targets = [
    // seitenleiste
    {
      id: "guide.shorts",
      label: "Shorts-Eintrag",
      group: "Seitenleiste",
      modes: SH,
      sel: ['[data-ytx-guide="shorts"]', 'ytd-guide-entry-renderer:has(a[title="Shorts"])', 'ytd-mini-guide-entry-renderer[aria-label="Shorts"]']
    },
    {
      id: "guide.explore",
      label: "Entdecken (Trends, Musik, Gaming …)",
      group: "Seitenleiste",
      modes: SH,
      sel: ['[data-ytx-guide-section="explore"]']
    },
    {
      id: "guide.moreYT",
      label: "Mehr von YouTube",
      group: "Seitenleiste",
      modes: SH,
      sel: ['[data-ytx-guide-section="more"]']
    },
    {
      id: "guide.subs",
      label: "Abo-Liste",
      group: "Seitenleiste",
      modes: SDCH,
      sel: ['[data-ytx-guide-section="subscriptions"]']
    },
    {
      id: "guide.you",
      label: "Mein YouTube / Playlists",
      group: "Seitenleiste",
      modes: SDCH,
      sel: ['[data-ytx-guide-section="you"]']
    },
    {
      id: "guide.footer",
      label: "Fußzeile (Impressum, Links)",
      group: "Seitenleiste",
      modes: SH,
      sel: ["ytd-guide-renderer #footer", "ytd-guide-signin-promo-renderer"]
    },
    {
      id: "guide.all",
      label: "Seitenleiste komplett",
      group: "Seitenleiste",
      radical: true,
      modes: SH,
      sel: ["tp-yt-app-drawer#guide", "ytd-mini-guide-renderer", "ytd-masthead #guide-button"],
      css: { hide: (p) => `${p} ytd-page-manager { margin-left: 0 !important; }` },
      note: "Navigation dann nur noch über Logo und Suche"
    },
    // kopfzeile
    {
      id: "top.create",
      label: "Erstellen-Button",
      group: "Kopfzeile",
      modes: SH,
      sel: ['ytd-masthead [data-ytx-top="create"]', 'ytd-masthead ytd-button-renderer:has(a[href*="upload"])', 'ytd-masthead #buttons ytd-topbar-menu-button-renderer:has(yt-icon[icon="yt-icons:video_call"])']
    },
    {
      id: "top.notifications",
      label: "Benachrichtigungen",
      group: "Kopfzeile",
      modes: SDH,
      sel: ["ytd-masthead ytd-notification-topbar-button-renderer", 'ytd-masthead [data-ytx-top="notifications"]']
    },
    {
      id: "top.voice",
      core: true,
      label: "Sprachsuche",
      group: "Kopfzeile",
      modes: SH,
      sel: ["ytd-masthead #voice-search-button"]
    },
    {
      id: "top.countryCode",
      label: "Ländercode am Logo",
      group: "Kopfzeile",
      modes: SH,
      sel: ["ytd-masthead #country-code"]
    },
    // startseite
    {
      id: "home.shortsShelf",
      label: "Shorts-Regal",
      group: "Startseite",
      pages: ["home"],
      modes: SDCH,
      sel: [
        "ytd-rich-section-renderer:has(ytd-rich-shelf-renderer[is-shorts])",
        'ytd-rich-section-renderer:has(a[href^="/shorts/"])',
        "ytd-reel-shelf-renderer",
        'grid-shelf-view-model:has(a[href^="/shorts/"])'
      ]
    },
    {
      id: "home.chips",
      label: "Filterleiste (Alle, Musik, Live …)",
      group: "Startseite",
      pages: ["home"],
      modes: SH,
      sel: ['ytd-browse[page-subtype="home"] ytd-feed-filter-chip-bar-renderer', 'ytd-browse[page-subtype="home"] #chips-wrapper'],
      css: {
        hide: (p) => `${p} ytd-browse[page-subtype="home"] ytd-rich-grid-renderer { --ytd-rich-grid-chips-bar-height: 0px !important; }
${p} ytd-app #frosted-glass { display: none !important; }
${p} ytd-browse[page-subtype="home"] ytd-rich-grid-renderer > #header { display: none !important; }`
      }
    },
    {
      id: "home.shelves",
      label: "Themen-Regale (Mixe, News, Empfehlungen)",
      group: "Startseite",
      pages: ["home"],
      modes: SDCH,
      sel: ["ytd-rich-section-renderer:has(ytd-rich-shelf-renderer:not([is-shorts]))", "ytd-rich-section-renderer:has(ytd-statement-banner-renderer)"],
      note: "Mixe und News lassen sich sprachunabhängig nicht sicher trennen"
    },
    {
      id: "home.posts",
      label: "Community-Beiträge im Feed",
      group: "Startseite",
      pages: ["home", "subscriptions"],
      modes: SDCH,
      sel: ["ytd-rich-item-renderer:has(ytd-post-renderer)", "ytd-rich-section-renderer:has(ytd-post-renderer)", "ytd-rich-item-renderer:has(ytd-backstage-post-thread-renderer)", "ytd-rich-section-renderer:has(ytd-backstage-post-thread-renderer)"]
    },
    {
      id: "home.banner",
      label: "Werbebanner & Promo-Kacheln",
      group: "Startseite",
      pages: ["home"],
      modes: SH,
      sel: ["ytd-rich-item-renderer:has(ytd-ad-slot-renderer)", "ytd-ad-slot-renderer", "#masthead-ad", "ytd-banner-promo-renderer", "ytd-brand-video-singleton-renderer", "ytd-rich-section-renderer:has(ytd-inline-survey-renderer)"],
      note: "Blendet nur Container aus, blockiert keine Anfragen"
    },
    {
      id: "home.feedAll",
      label: "Startseiten-Feed komplett",
      group: "Startseite",
      pages: ["home"],
      radical: true,
      modes: SDH,
      sel: ['ytd-browse[page-subtype="home"] ytd-rich-grid-renderer', 'ytd-browse[page-subtype="home"] ytd-two-column-browse-results-renderer'],
      note: "Sinnvoll zusammen mit Verhalten › Startseite umleiten"
    },
    // videoseite bereiche
    {
      id: "watch.sidebar",
      core: true,
      label: "Empfehlungen neben dem Video",
      group: "Videoseite · Bereiche",
      pages: ["watch"],
      modes: SDCH,
      sel: ["ytd-watch-flexy #related"],
      note: "Einklappen/Aus lässt Chat und Playlist stehen"
    },
    {
      id: "watch.comments",
      core: true,
      label: "Kommentare",
      group: "Videoseite · Bereiche",
      pages: ["watch"],
      modes: SDCH,
      sel: ["ytd-watch-flexy ytd-comments#comments"]
    },
    {
      id: "watch.description",
      core: true,
      label: "Beschreibung",
      group: "Videoseite · Bereiche",
      pages: ["watch"],
      modes: SDC,
      sel: ["ytd-watch-metadata #bottom-row"]
    },
    {
      id: "watch.shortsShelf",
      label: "Shorts-Regal in Empfehlungen",
      group: "Videoseite · Bereiche",
      pages: ["watch"],
      modes: SDCH,
      sel: ["ytd-watch-flexy #related ytd-reel-shelf-renderer", "ytd-watch-flexy #related grid-shelf-view-model", 'ytd-watch-flexy #related ytd-rich-section-renderer:has(a[href^="/shorts/"])']
    },
    {
      id: "watch.merch",
      label: "Merch, Tickets, Spenden",
      group: "Videoseite · Bereiche",
      pages: ["watch"],
      modes: SDCH,
      sel: ["ytd-watch-flexy ytd-merch-shelf-renderer", "ytd-watch-flexy #ticket-shelf", "ytd-watch-flexy ytd-ticket-shelf-renderer", "ytd-watch-flexy #donation-shelf:not(:empty)", "ytd-watch-flexy ytd-donation-shelf-renderer"]
    },
    {
      id: "watch.ads",
      label: "Werbe-Kacheln in Empfehlungen",
      group: "Videoseite · Bereiche",
      pages: ["watch"],
      modes: SH,
      sel: ["ytd-watch-flexy #related ytd-ad-slot-renderer", "ytd-watch-flexy #player-ads", 'ytd-watch-flexy ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-ads"]'],
      note: "Nur Container, keine Player-Werbung"
    },
    {
      id: "watch.ambient",
      label: "Ambient-Glow hinter dem Player",
      group: "Videoseite · Bereiche",
      pages: ["watch"],
      modes: SH,
      sel: ["ytd-watch-flexy #cinematics", "ytd-watch-flexy #cinematics-container"]
    },
    {
      id: "watch.playlistPanel",
      label: "Playlist-Panel",
      group: "Videoseite · Bereiche",
      pages: ["watch"],
      modes: SDC,
      sel: ["ytd-watch-flexy ytd-playlist-panel-renderer#playlist:not([hidden])"]
    },
    {
      id: "watch.chat",
      label: "Live-Chat",
      group: "Videoseite · Bereiche",
      pages: ["watch"],
      modes: SDCH,
      sel: ["ytd-watch-flexy #chat-container:has(ytd-live-chat-frame)", "ytd-watch-flexy ytd-live-chat-frame"]
    },
    {
      id: "watch.infoCards",
      label: "Infokarten in der Beschreibung",
      group: "Videoseite · Bereiche",
      pages: ["watch"],
      modes: SH,
      sel: ["ytd-watch-metadata ytd-video-description-infocards-section-renderer", "ytd-watch-metadata ytd-horizontal-card-list-renderer"]
    },
    {
      id: "watch.miniplayer",
      label: "Miniplayer",
      group: "Videoseite · Bereiche",
      modes: SH,
      sel: ["ytd-miniplayer", "ytd-app > ytd-miniplayer"]
    },
    // videoseite buttons
    {
      id: "watch.btn.like",
      core: true,
      label: "Like / Dislike",
      group: "Videoseite · Buttons",
      pages: ["watch"],
      modes: SDH,
      sel: ['ytd-watch-metadata [data-ytx-btn="like"]']
    },
    {
      id: "watch.btn.likeCount",
      label: "Like-Zahl",
      group: "Videoseite · Buttons",
      pages: ["watch"],
      modes: SH,
      sel: ['ytd-watch-metadata like-button-view-model [class*="ButtonTextContent"]', 'ytd-watch-metadata like-button-view-model [class*="button-text-content"]']
    },
    { id: "watch.btn.share", core: true, label: "Teilen", group: "Videoseite · Buttons", pages: ["watch"], modes: SDH, sel: ['ytd-watch-metadata [data-ytx-btn="share"]'] },
    { id: "watch.btn.save", label: "Speichern", group: "Videoseite · Buttons", pages: ["watch"], modes: SDH, sel: ['ytd-watch-metadata [data-ytx-btn="save"]'] },
    { id: "watch.btn.download", label: "Herunterladen", group: "Videoseite · Buttons", pages: ["watch"], modes: SDH, sel: ['ytd-watch-metadata [data-ytx-btn="download"]'] },
    { id: "watch.btn.clip", label: "Clip", group: "Videoseite · Buttons", pages: ["watch"], modes: SDH, sel: ['ytd-watch-metadata [data-ytx-btn="clip"]'] },
    { id: "watch.btn.thanks", label: "Super Thanks", group: "Videoseite · Buttons", pages: ["watch"], modes: SDH, sel: ['ytd-watch-metadata [data-ytx-btn="thanks"]'] },
    { id: "watch.btn.ask", label: "KI-Fragen", group: "Videoseite · Buttons", pages: ["watch"], modes: SDH, sel: ['ytd-watch-metadata [data-ytx-btn="ask"]'] },
    { id: "watch.btn.join", label: "Kanalmitglied werden", group: "Videoseite · Buttons", pages: ["watch"], modes: SH, sel: ["ytd-watch-metadata #sponsor-button"] },
    { id: "watch.btn.subscribe", core: true, label: "Abonnieren", group: "Videoseite · Buttons", pages: ["watch"], modes: SDH, sel: ["ytd-watch-metadata #subscribe-button"] },
    { id: "watch.btn.more", core: true, label: "Menü ⋯", group: "Videoseite · Buttons", pages: ["watch"], radical: true, modes: SH, sel: ["ytd-watch-metadata #actions ytd-menu-renderer > yt-button-shape#button-shape", "ytd-watch-metadata #actions ytd-menu-renderer > yt-icon-button#button"] },
    // player
    {
      id: "player.endscreen",
      label: "Endbildschirm-Kacheln",
      group: "Player",
      pages: ["watch"],
      modes: SDH,
      sel: ["#movie_player .ytp-ce-element", "#movie_player .ytp-endscreen-content", "#movie_player .html5-endscreen", "#movie_player .ytp-fullscreen-grid"]
    },
    { id: "player.cards", label: "Infokarten-Teaser", group: "Player", pages: ["watch"], modes: SH, sel: ["#movie_player .ytp-cards-teaser", "#movie_player .ytp-cards-button", "#movie_player .iv-drawer"] },
    { id: "player.pauseOverlay", label: "„Weitere Videos“ beim Pausieren", group: "Player", modes: SH, sel: ["#movie_player .ytp-pause-overlay", "#movie_player .ytp-pause-overlay-container"] },
    { id: "player.paidPromo", label: "Hinweis bezahlte Werbung", group: "Player", pages: ["watch"], modes: SH, sel: ["#movie_player .ytp-paid-content-overlay"] },
    { id: "player.watermark", label: "Kanal-Wasserzeichen", group: "Player", pages: ["watch"], modes: SDH, sel: ["#movie_player .iv-branding", "#movie_player .branding-img-container", "#movie_player .ytp-branding"] },
    { id: "player.btn.autoplay", core: true, label: "Autoplay-Schalter", group: "Player", pages: ["watch"], modes: SH, sel: ["#movie_player .ytp-autonav-toggle", "#movie_player button:has(> .ytp-autonav-toggle-button-container)", "#movie_player .ytp-autonav-toggle-button-container"] },
    { id: "player.btn.miniplayer", label: "Miniplayer-Button", group: "Player", pages: ["watch"], modes: SH, sel: ["#movie_player .ytp-miniplayer-button"] },
    { id: "player.btn.cast", core: true, label: "Cast-Button", group: "Player", pages: ["watch"], modes: SH, sel: ["#movie_player .ytp-remote-button"] },
    { id: "player.btn.next", core: true, label: "Nächstes Video", group: "Player", pages: ["watch"], modes: SH, sel: ["#movie_player .ytp-next-button"] },
    { id: "player.btn.theater", core: true, label: "Kinomodus-Button", group: "Player", pages: ["watch"], modes: SH, sel: ["#movie_player .ytp-size-button"] },
    // thumbnails
    {
      id: "thumb.image",
      label: "Thumbnails",
      group: "Thumbnails",
      radical: true,
      modes: SDH,
      dim: "grayscale",
      sel: [
        "ytd-thumbnail:not(ytd-playlist-panel-video-renderer ytd-thumbnail)",
        "yt-thumbnail-view-model",
        "ytd-playlist-thumbnail",
        "ytd-playlist-video-thumbnail-renderer"
      ],
      note: "Dimmen = Graustufen bis Hover. Aus = nur Titel"
    },
    {
      id: "thumb.hoverPreview",
      label: "Vorschau beim Hovern",
      group: "Thumbnails",
      modes: SH,
      sel: ["ytd-video-preview", "#video-preview", "ytd-moving-thumbnail-renderer", "#mouseover-overlay", "yt-thumbnail-view-model animated-thumbnail-overlay-view-model"]
    },
    {
      id: "thumb.badges",
      label: "Neu- und Qualitäts-Badges",
      group: "Thumbnails",
      modes: SH,
      sel: ["ytd-badge-supported-renderer.video-badge", "yt-content-metadata-view-model badge-shape"]
    },
    // suche
    {
      id: "search.shorts",
      label: "Shorts in Ergebnissen",
      group: "Suche",
      pages: ["search"],
      modes: SDCH,
      sel: ['ytd-search grid-shelf-view-model:has(a[href^="/shorts/"])', "ytd-search ytd-reel-shelf-renderer", 'ytd-search ytd-video-renderer:has(a[href^="/shorts/"])', 'ytd-search yt-lockup-view-model:has(a[href^="/shorts/"])']
    },
    {
      id: "search.peopleAlsoSearch",
      label: "„Leute suchen auch nach“",
      group: "Suche",
      pages: ["search"],
      modes: SDCH,
      sel: ["ytd-search ytd-horizontal-card-list-renderer", "ytd-search ytd-search-refinement-card-renderer"]
    },
    {
      id: "search.shelves",
      label: "Eingestreute Regale",
      group: "Suche",
      pages: ["search"],
      modes: SDCH,
      sel: ["ytd-search ytd-shelf-renderer", 'ytd-search grid-shelf-view-model:not(:has(a[href^="/shorts/"]))']
    },
    {
      id: "search.mixes",
      label: "Mixe / Playlists in Ergebnissen",
      group: "Suche",
      pages: ["search"],
      modes: SDH,
      sel: ['ytd-search ytd-item-section-renderer yt-lockup-view-model:has(a[href*="start_radio=1"])', "ytd-search ytd-radio-renderer", "ytd-search ytd-playlist-renderer"]
    },
    {
      id: "search.ads",
      label: "Werbung in Ergebnissen",
      group: "Suche",
      pages: ["search"],
      modes: SH,
      sel: ["ytd-search ytd-ad-slot-renderer", "ytd-search ytd-promoted-sparkles-web-renderer", "ytd-search ytd-promoted-video-renderer"]
    },
    // kanal
    {
      id: "channel.shortsTab",
      label: "Shorts-Tab",
      group: "Kanal",
      pages: ["channel"],
      modes: SH,
      sel: ['[data-ytx-tab="shorts"]']
    },
    {
      id: "channel.postsTab",
      label: "Beiträge-Tab",
      group: "Kanal",
      pages: ["channel"],
      modes: SH,
      sel: ['[data-ytx-tab="posts"]']
    },
    {
      id: "channel.shortsShelf",
      label: "Shorts-Regal auf Startseite des Kanals",
      group: "Kanal",
      pages: ["channel"],
      modes: SDCH,
      sel: ['ytd-browse[page-subtype="channels"] ytd-item-section-renderer:has(ytd-reel-shelf-renderer)', 'ytd-browse[page-subtype="channels"] ytd-item-section-renderer:has(grid-shelf-view-model a[href^="/shorts/"])', 'ytd-browse[page-subtype="channels"] ytd-rich-section-renderer:has(a[href^="/shorts/"])']
    },
    {
      id: "channel.trailer",
      label: "Kanal-Trailer",
      group: "Kanal",
      pages: ["channel"],
      modes: SDCH,
      sel: ['ytd-browse[page-subtype="channels"] ytd-channel-video-player-renderer']
    },
    // abo feed
    {
      id: "subs.shorts",
      label: "Shorts im Abo-Feed",
      group: "Abo-Feed",
      pages: ["subscriptions"],
      modes: SDCH,
      sel: ['ytd-browse[page-subtype="subscriptions"] ytd-rich-section-renderer:has(a[href^="/shorts/"])', 'ytd-browse[page-subtype="subscriptions"] ytd-rich-item-renderer:has(a[href^="/shorts/"])', 'ytd-browse[page-subtype="subscriptions"] ytd-reel-shelf-renderer']
    },
    {
      id: "subs.live",
      label: "Live und Premieren im Abo-Feed",
      group: "Abo-Feed",
      pages: ["subscriptions"],
      modes: SDH,
      sel: ['ytd-browse[page-subtype="subscriptions"] ytd-rich-item-renderer:has([data-ytx-live])']
    },
    // playlist
    {
      id: "playlist.sidebarInfo",
      label: "Playlist-Beschreibung / Kopf",
      group: "Playlist",
      pages: ["playlist"],
      modes: SDC,
      sel: ['ytd-browse[page-subtype="playlist"] ytd-playlist-header-renderer', 'ytd-browse[page-subtype="playlist"] yt-page-header-renderer']
    }
  ];
  var targetById = Object.fromEntries(targets.map((t) => [t.id, t]));

  // src/registry/youtube/anchors.js
  var anchors = {
    "top.buttons": {
      label: "Kopfzeile rechts",
      sel: ["ytd-masthead #end #buttons", "ytd-masthead #buttons", "#masthead #end"]
    },
    "watch.actions": {
      label: "Aktionsleiste unter dem Video (vor ⋯)",
      // eigene buttons vor den menue knopf, nie in youtubes button listen
      sel: [
        "ytd-watch-metadata #actions ytd-menu-renderer > yt-button-shape#button-shape",
        "ytd-watch-metadata #actions ytd-menu-renderer > yt-icon-button#button",
        "ytd-watch-metadata #actions ytd-menu-renderer > :last-child"
      ]
    },
    "watch.titleRow": {
      label: "Unter dem Videotitel",
      sel: ["ytd-watch-metadata #title", "ytd-watch-metadata #above-the-fold #title"]
    },
    "transcript.panelHeader": {
      label: "Kopf des Transkript-Panels",
      visibleOnly: true,
      sel: [
        'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"][visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"] ytd-engagement-panel-title-header-renderer #title-container',
        'ytd-engagement-panel-section-list-renderer[target-id="PAmodern_transcript_view"][visibility="ENGAGEMENT_PANEL_VISIBILITY_EXPANDED"] ytd-engagement-panel-title-header-renderer #title-container'
      ]
    },
    "player.timeDisplay": {
      label: "Zeitanzeige im Player",
      sel: ["#movie_player .ytp-time-display .ytp-time-contents", "#movie_player .ytp-time-display"]
    },
    "player.rightControls": {
      label: "Player-Buttons rechts",
      sel: ["#movie_player .ytp-right-controls-left", "#movie_player .ytp-right-controls"]
    },
    "playlist.header": {
      label: "Playlist-Kopf Statistik",
      sel: [
        'ytd-browse[page-subtype="playlist"] ytd-playlist-byline-renderer',
        'ytd-browse[page-subtype="playlist"] yt-page-header-view-model yt-content-metadata-view-model',
        'ytd-browse[page-subtype="playlist"] ytd-playlist-header-renderer .metadata-stats',
        'ytd-browse[page-subtype="playlist"] #header'
      ]
    },
    "watch.playlistHeader": {
      label: "Playlist-Panel Kopf",
      sel: ["ytd-watch-flexy ytd-playlist-panel-renderer#playlist #header-description", "ytd-watch-flexy ytd-playlist-panel-renderer#playlist #header-contents"]
    },
    // am rechner dasselbe, auf dem handy die zeile unter dem video statt des aufklappbaren panels
    "watch.playlistInfo": {
      label: "Playlist-Panel Statistik",
      sel: ["ytd-watch-flexy ytd-playlist-panel-renderer#playlist #header-description", "ytd-watch-flexy ytd-playlist-panel-renderer#playlist #header-contents"]
    },
    "subs.feedTop": {
      label: "Abo-Feed oben",
      visibleOnly: true,
      sel: ['ytd-browse[page-subtype="subscriptions"] ytd-rich-grid-renderer', 'ytd-browse[page-subtype="subscriptions"] ytd-section-list-renderer']
    },
    "channel.headerButtons": {
      label: "Kanal-Kopf Buttons",
      visibleOnly: true,
      sel: [
        'ytd-browse[page-subtype="channels"] yt-page-header-view-model yt-flexible-actions-view-model',
        'ytd-browse[page-subtype="channels"] ytd-c4-tabbed-header-renderer #buttons',
        'ytd-browse[page-subtype="channels"] #channel-header #buttons'
      ]
    }
  };

  // src/core/dom.js
  function h(tag2, props, ...children) {
    const el = document.createElement(tag2);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v === void 0 || v === null || v === false) continue;
        if (k === "class") el.className = Array.isArray(v) ? v.filter(Boolean).join(" ") : v;
        else if (k === "style" && typeof v === "object") Object.assign(el.style, v);
        else if (k === "text") el.textContent = v;
        else if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v);
        else if (k === "value" && "value" in el) el.value = v;
        else if (k === "checked" || k === "selected" || k === "disabled") el[k] = !!v;
        else el.setAttribute(k, v === true ? "" : String(v));
      }
    }
    appendChildren(el, children);
    return el;
  }
  function appendChildren(el, children) {
    for (const c of children.flat(Infinity)) {
      if (c === void 0 || c === null || c === false) continue;
      el.append(c instanceof Node ? c : document.createTextNode(String(c)));
    }
  }
  function clear(el) {
    while (el.firstChild) el.firstChild.remove();
    return el;
  }
  function qs(sel, root = document) {
    try {
      return root.querySelector(sel);
    } catch {
      return null;
    }
  }
  function qsa(sel, root = document) {
    try {
      return Array.from(root.querySelectorAll(sel));
    } catch {
      return [];
    }
  }
  function qsFirst(list, root = document) {
    for (const s2 of list) {
      const el = qs(s2, root);
      if (el) return el;
    }
    return null;
  }
  function isVisible(el) {
    return !!(el && el.isConnected && el.getClientRects().length);
  }
  function validSelector(sel) {
    try {
      document.createDocumentFragment().querySelector(sel);
      return true;
    } catch {
      return false;
    }
  }
  function whenBody(fn) {
    if (document.body) return fn();
    const mo = new MutationObserver(() => {
      if (document.body) {
        mo.disconnect();
        fn();
      }
    });
    mo.observe(document.documentElement, { childList: true });
  }

  // src/registry/youtube/tags.js
  var BUTTON_ICONS = [
    [/SHARE/, "share"],
    [/PLAYLIST_ADD|SAVE/, "save"],
    [/DOWNLOAD/, "download"],
    [/CONTENT_CUT|CLIP/, "clip"],
    [/MONEY_HEART|THANKS/, "thanks"],
    [/SPARK/, "ask"],
    [/FLAG/, "report"],
    [/LIKE/, "like"]
  ];
  function iconOf(item) {
    if (!item) return "";
    const key2 = Object.keys(item)[0] || "";
    const v = item[key2] || {};
    if (key2 === "segmentedLikeDislikeButtonViewModel" || key2 === "segmentedLikeDislikeButtonRenderer") return "LIKE";
    if (key2 === "downloadButtonRenderer") return "DOWNLOAD";
    return v.iconName || v.icon?.iconType || v.buttonViewModel?.iconName || v.defaultIcon?.iconType || key2;
  }
  function buttonName(item) {
    const icon2 = String(iconOf(item));
    for (const [re, name] of BUTTON_ICONS) if (re.test(icon2)) return name;
    return `icon-${icon2.toLowerCase()}`;
  }
  function tagButtons(menu) {
    const d = dataOf(menu);
    if (!d) return 0;
    let n = 0;
    const top2 = qsa(":scope > #top-level-buttons-computed > *", menu);
    const topData = d.topLevelButtons || [];
    if (top2.length === topData.length) {
      top2.forEach((el, i) => {
        const name = buttonName(topData[i]);
        if (el.getAttribute("data-ytx-btn") !== name) el.setAttribute("data-ytx-btn", name);
        n++;
      });
    }
    const flex = qsa(":scope > #flexible-item-buttons > *", menu);
    const flexData = (d.flexibleItems || []).map((f) => f.menuFlexibleItemRenderer?.topLevelButton);
    if (flex.length === flexData.length) {
      flex.forEach((el, i) => {
        const name = buttonName(flexData[i]);
        if (el.getAttribute("data-ytx-btn") !== name) el.setAttribute("data-ytx-btn", name);
        n++;
      });
    } else {
      for (const el of flex) if (el.tagName === "YTD-DOWNLOAD-BUTTON-RENDERER") el.setAttribute("data-ytx-btn", "download");
    }
    return n;
  }
  var SECTION_RULES = [
    ["more", /PREMIUM|STUDIO|YOUTUBE_MUSIC|YOUTUBE_KIDS|UNPLUGGED|YOUTUBE_RED/],
    ["settings", /SETTINGS|FLAG|HELP|FEEDBACK/],
    ["you", /ACCOUNT_CIRCLE|WATCH_HISTORY|PLAYLISTS|WATCH_LATER|LIKE|VIDEO_LIBRARY|MY_VIDEOS|OFFLINE_DOWNLOAD|CONTENT_CUT|PURCHASE/],
    ["explore", /TRENDING|FIRE|SHOPPING|MUSIC|GAMING|NEWS|SPORTS|LIVE|MOVIE|FASHION|PODCAST|COURSE|LEARNING|EXPLORE/],
    ["main", /TAB_HOME|TAB_SHORTS|TAB_SUBSCRIPTIONS/]
  ];
  function entryIcon(item) {
    const k = Object.keys(item || {})[0];
    const r = item?.[k] || {};
    return { key: k, icon: r.icon?.iconType || "", browseId: r.navigationEndpoint?.browseEndpoint?.browseId || "", reel: !!r.navigationEndpoint?.reelWatchEndpoint };
  }
  function classifySection(d) {
    const items = d?.items || [];
    const score = /* @__PURE__ */ new Map();
    for (const it of items) {
      const e = entryIcon(it);
      if (e.key === "guideCollapsibleSectionEntryRenderer" || /^UC/.test(e.browseId)) {
        score.set("subscriptions", (score.get("subscriptions") || 0) + 1);
        continue;
      }
      for (const [name, re] of SECTION_RULES) {
        if (re.test(e.icon)) {
          score.set(name, (score.get(name) || 0) + 1);
          break;
        }
      }
    }
    let best = null;
    let max = 0;
    for (const [k, v] of score) if (v > max) [best, max] = [k, v];
    return best;
  }
  var tagRules = [
    {
      id: "watch.buttons",
      core: true,
      label: "Buttons der Aktionsleiste",
      pages: ["watch"],
      run() {
        let n = 0;
        for (const menu of qsa("ytd-watch-metadata #actions ytd-menu-renderer")) n += tagButtons(menu);
        return n;
      }
    },
    {
      id: "guide.entries",
      label: "Seitenleisten-Einträge",
      run() {
        let n = 0;
        for (const el of qsa("ytd-guide-entry-renderer, ytd-mini-guide-entry-renderer")) {
          const d = dataOf(el);
          if (!d) continue;
          const icon2 = d.icon?.iconType || "";
          const name = /SHORTS/.test(icon2) || d.navigationEndpoint?.reelWatchEndpoint ? "shorts" : /SUBSCRIPTIONS/.test(icon2) ? "subscriptions" : /TAB_HOME/.test(icon2) ? "home" : null;
          if (name && el.getAttribute("data-ytx-guide") !== name) el.setAttribute("data-ytx-guide", name);
          if (name) n++;
        }
        for (const el of qsa("ytd-guide-renderer #sections > ytd-guide-section-renderer, ytd-guide-renderer #sections > ytd-guide-collapsible-section-entry-renderer")) {
          const d = dataOf(el);
          const kind = el.tagName === "YTD-GUIDE-COLLAPSIBLE-SECTION-ENTRY-RENDERER" ? "subscriptions" : classifySection(d);
          if (kind && el.getAttribute("data-ytx-guide-section") !== kind) el.setAttribute("data-ytx-guide-section", kind);
          if (kind) n++;
        }
        for (const el of qsa("ytd-guide-renderer #sections > ytd-guide-subscriptions-section-renderer")) {
          el.setAttribute("data-ytx-guide-section", "subscriptions");
          n++;
        }
        return n;
      }
    },
    {
      id: "top.buttons",
      label: "Kopfzeilen-Buttons",
      run() {
        let n = 0;
        for (const el of qsa("ytd-masthead #buttons > *")) {
          const d = dataOf(el);
          const icon2 = String(d?.icon?.iconType || pick(d, "buttonRenderer.icon.iconType") || "");
          const name = /VIDEO_CALL|UPLOAD|ADD/.test(icon2) ? "create" : /NOTIFICATION/.test(icon2) || el.tagName === "YTD-NOTIFICATION-TOPBAR-BUTTON-RENDERER" ? "notifications" : null;
          if (name) {
            el.setAttribute("data-ytx-top", name);
            n++;
          }
        }
        return n;
      }
    },
    {
      id: "channel.tabs",
      label: "Kanal-Tabs",
      pages: ["channel"],
      run() {
        let n = 0;
        const browse = document.querySelector('ytd-browse[page-subtype="channels"]');
        const d = dataOf(browse);
        const tabs = pick(d, "contents.twoColumnBrowseResultsRenderer.tabs") || [];
        const urls = tabs.map((t) => pick(t, "tabRenderer.endpoint.commandMetadata.webCommandMetadata.url") || pick(t, "expandableTabRenderer.endpoint.commandMetadata.webCommandMetadata.url") || "");
        const els = qsa('ytd-browse[page-subtype="channels"] yt-tab-group-shape yt-tab-shape, ytd-browse[page-subtype="channels"] tp-yt-paper-tab');
        if (els.length && els.length <= urls.length) {
          els.forEach((el, i) => {
            const url = urls[i] || "";
            const name = /\/shorts$/.test(url) ? "shorts" : /\/(posts|community)$/.test(url) ? "posts" : /\/videos$/.test(url) ? "videos" : /\/streams$/.test(url) ? "streams" : null;
            if (name) {
              el.setAttribute("data-ytx-tab", name);
              n++;
            }
          });
        }
        return n;
      }
    },
    {
      id: "cards.live",
      label: "Live-Markierung auf Kacheln",
      run() {
        let n = 0;
        for (const b of qsa('badge-shape[class*="Live"], ytd-thumbnail-overlay-time-status-renderer[overlay-style="LIVE"], ytd-badge-supported-renderer .badge-style-type-live-now-alternate')) {
          const card = b.closest("ytd-rich-item-renderer, yt-lockup-view-model, ytd-video-renderer, ytd-compact-video-renderer");
          if (card && !card.hasAttribute("data-ytx-live")) {
            card.setAttribute("data-ytx-live", "");
            n++;
          }
        }
        return n;
      }
    }
  ];

  // src/appliers/hashTokens.js
  function normColor(v) {
    const s2 = String(v || "").trim().toLowerCase().replace(/\s+/g, "");
    let m = s2.match(/^#([0-9a-f]{3})$/);
    if (m) return `#${[...m[1]].map((c) => c + c).join("")}`;
    if (/^#[0-9a-f]{6}$/.test(s2)) return s2;
    m = s2.match(/^rgba?\((\d+),(\d+),(\d+)(?:,([\d.]+))?\)$/);
    if (!m) return null;
    const hex2 = `#${[m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("")}`;
    const a = m[4] == null ? 1 : Number(m[4]);
    return a >= 1 ? hex2 : `${hex2}@${Math.round(a * 1e3) / 1e3}`;
  }
  function discoverTokens(vars, refs) {
    const out = {};
    const wanted = Object.entries(refs).map(([role, v]) => [role, normColor(v)]).filter(([, v]) => v);
    for (const [name, raw] of vars) {
      if (!/^--t[0-9a-f]{8,}$/.test(name)) continue;
      const c = normColor(raw);
      if (!c) continue;
      const [hex2, alpha] = c.split("@");
      for (const [role, ref] of wanted) {
        if (ref === c || role === "bg" && alpha && ref === hex2) (out[role] ||= []).push({ name, alpha: alpha ? Number(alpha) : 1 });
      }
    }
    return out;
  }
  var DARK_REFS = { bg: "#0f0f0f", text: "#f1f1f1", textSecondary: "#aaaaaa", raised: "#212121", menu: "#282828", accent: "#3ea6ff" };
  var LIGHT_REFS = { bg: "#ffffff", text: "#0f0f0f", textSecondary: "#606060", accent: "#065fd4" };
  var found = {};
  var known = /* @__PURE__ */ new Set();
  function discovered() {
    return found;
  }
  function scanPage(dark) {
    const cs = getComputedStyle(document.documentElement);
    const vars = [];
    let total = 0;
    for (let i = 0; i < cs.length; i++) {
      const n = cs[i];
      if (!n.startsWith("--t")) continue;
      total++;
      if (!known.has(n)) vars.push([n, cs.getPropertyValue(n)]);
    }
    if (!total) return -1;
    const map = discoverTokens(vars, dark ? DARK_REFS : LIGHT_REFS);
    let added = 0;
    for (const [role, list] of Object.entries(map)) {
      for (const t of list) {
        ;
        (found[role] ||= []).push(t);
        known.add(t.name);
        added++;
      }
    }
    return added;
  }
  function tokenCount() {
    return Object.fromEntries(Object.entries(found).map(([k, v]) => [k, v.length]));
  }
  function hashTokenDecls(colors, roles) {
    const decl = [];
    for (const role of roles) {
      const v = colors[role];
      if (!v) continue;
      for (const t of found[role] || []) decl.push(`${t.name}: ${t.alpha < 1 ? `color-mix(in srgb, ${v} ${Math.round(t.alpha * 100)}%, transparent)` : v} !important;`);
    }
    return decl;
  }

  // src/registry/designs.js
  var D = (id, label, radius, bg, raised, menu, text, textSecondary, accent, outline, progress = accent) => ({
    id,
    label,
    radius,
    design: true,
    values: { bg, raised, menu, text, textSecondary, accent, outline, playerBar: raised, progress }
  });
  var designs = [
    D("schwarz", "Schwarz", 8, "#000000", "#141414", "#1c1c1c", "#f2f2f2", "#9c9c9c", "#f2f2f2", "#2a2a2a", "#ff3b30"),
    D("graphit", "Graphit", 12, "#17191d", "#23262c", "#2b2f36", "#eceef2", "#9aa1ad", "#8ab4f8", "#363b44"),
    D("flieder", "Flieder", 16, "#1a1625", "#2b2340", "#332a4b", "#f4ecfb", "#ab9fc0", "#ff8fd8", "#41365c"),
    D("mitternacht", "Mitternacht", 12, "#0c1326", "#18223d", "#1f2b4b", "#e8eeff", "#8f9dc2", "#ffc857", "#2b3a61"),
    D("tanne", "Tanne", 12, "#0f1915", "#1b2a23", "#22352c", "#e7f1ea", "#92a89b", "#7fd6a2", "#2f473b"),
    D("kakao", "Kakao", 16, "#1c1512", "#2b211c", "#362a23", "#f5e9df", "#b7a193", "#f0965a", "#47372e")
  ];
  var designsFor = (colorIds) => designs.map((d) => ({ ...d, values: Object.fromEntries(Object.entries(d.values).filter(([k]) => colorIds.includes(k))) }));

  // src/registry/youtube/look.js
  var HASH_ROLES = ["bg", "raised", "menu", "text", "textSecondary", "accent"];
  var TOKEN = (name) => `--yt-sys-color-baseline--${name}`;
  var TOKEN_SCOPE = "html:root:root, html:root:root [dark], html:root:root [light]";
  var LOOK_GROUPS = ["Farben", "Dichte", "Typografie", "Thumbnails", "Buttons", "Allgemein"];
  var colorControls = [
    { id: "bg", label: "Hintergrund", tokens: [TOKEN("base-background"), "--yt-spec-base-background"], extra: (v) => `ytd-app, #masthead-container, ytd-masthead, #background.ytd-masthead, tp-yt-app-drawer #contentContainer, ytd-mini-guide-renderer { background-color: ${v} !important; }
#frosted-glass, ytd-feed-filter-chip-bar-renderer #chips-wrapper, ytd-rich-grid-renderer > #header, .ytItemSectionRendererStickyHeader, ytd-item-section-renderer[page-subtype="playlist"] > #header { background: ${v} !important; backdrop-filter: none !important; }` },
    { id: "raised", label: "Flächen & Karten", tokens: [TOKEN("raised-background"), "--yt-spec-raised-background"] },
    { id: "menu", label: "Menüs & Dialoge", tokens: [TOKEN("menu-background"), "--yt-spec-menu-background"] },
    { id: "text", label: "Text", tokens: [TOKEN("text-primary"), "--yt-spec-text-primary", "--yt-spec-icon-active-other"] },
    { id: "textSecondary", label: "Text gedimmt", tokens: [TOKEN("text-secondary"), "--yt-spec-text-secondary", "--yt-spec-icon-inactive"] },
    { id: "accent", label: "Akzent & Links", tokens: [TOKEN("call-to-action"), TOKEN("call-to-action-hover"), "--yt-spec-call-to-action"] },
    { id: "outline", label: "Rahmen & Trenner", tokens: [TOKEN("outline"), TOKEN("outline-opaque"), "--yt-spec-10-percent-layer"] },
    {
      id: "progress",
      label: "Fortschrittsbalken",
      tokens: [],
      extra: (v) => `#movie_player .ytp-play-progress, .ytProgressBarLineProgressBarPlayed, .ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment, #movie_player .ytp-swatch-background-color, ytd-thumbnail-overlay-resume-playback-renderer #progress, [class*="ProgressBarSegment"] { background: ${v} !important; } #movie_player .ytp-scrubber-button { background: ${v} !important; }`
    }
  ];
  function searchboxCss(colors) {
    const surface = colors.raised || colors.bg;
    if (!surface) return "";
    const border = colors.outline || surface;
    const menu = colors.menu || surface;
    const text = colors.text;
    const text2 = colors.textSecondary || text;
    const accent = colors.accent || border;
    const out = [
      `.ytSearchboxComponentInputBox, .ytSearchboxComponentInputBoxDark { background-color: ${surface} !important; border-color: ${border} !important; }`,
      `.ytSearchboxComponentInputBoxDark.ytSearchboxComponentInputBoxHasFocus, .ytSearchboxComponentInputBoxHasFocus { border-color: ${accent} !important; }`,
      `.ytSearchboxComponentSearchButton, .ytSearchboxComponentSearchButtonDark { background-color: ${surface} !important; border-color: ${border} !important; }`,
      `.ytSearchboxComponentSearchButton:hover, .ytSearchboxComponentSearchButtonDark:hover { background-color: ${border} !important; }`,
      `.ytSearchboxComponentSuggestionsContainer, .ytSearchboxComponentSuggestionsContainerDark, .ytSearchboxComponentSuggestionsContainerUnified, .ytSearchboxComponentSuggestionsContainerShowMoreButtonContainer, .ytSearchboxComponentInputContainerIsFocused { background-color: ${menu} !important; }`
    ];
    if (text) out.push(`.ytSearchboxComponentHostDark, .ytSearchboxComponentHost, .ytSearchboxComponentInput { color: ${text} !important; }`);
    if (text2) out.push(`.ytSearchboxComponentSuggestionsHeader, .ytSearchboxComponentReportButton { color: ${text2} !important; }`);
    return out.join("\n");
  }
  function cardTextCss(colors) {
    const text = colors.text;
    const text2 = colors.textSecondary || text;
    const out = [];
    if (text) out.push(`.ytLockupMetadataViewModelTitle, .ytLockupMetadataViewModelTitle * { color: ${text} !important; }`);
    if (text) out.push(`.ytSpecButtonShapeNextMono:is(.ytSpecButtonShapeNextText, .ytSpecButtonShapeNextOutline, .ytSpecButtonShapeNextTonal), .yt-spec-button-shape-next--mono:is(.yt-spec-button-shape-next--text, .yt-spec-button-shape-next--outline, .yt-spec-button-shape-next--tonal) { color: ${text} !important; }`);
    if (text)
      out.push(
        `:is(like-button-view-model, dislike-button-view-model) svg [fill]:not([fill="none"]) { fill: currentColor !important; }`,
        `:is(like-button-view-model, dislike-button-view-model) svg [stroke]:not([stroke="none"]) { stroke: currentColor !important; }`
      );
    if (text2)
      out.push(
        `.ytContentMetadataViewModelMetadataText, .ytContentMetadataViewModelMetadataText *, .ytAvatarStackViewModelAvatarStackText, .ytAvatarStackViewModelAvatarStackText *, a.ytAttributedStringLink { color: ${text2} !important; }`
      );
    return out.join("\n");
  }
  var themes = [
    { id: "", label: "Original", values: {} },
    ...designsFor(colorControls.map((c) => c.id)),
    { id: "oled", label: "OLED Schwarz", values: { bg: "#000000", raised: "#0e0e0e", menu: "#161616", text: "#ededed", textSecondary: "#9a9a9a", accent: "#5aa9ff", outline: "#262626", progress: "#e53935" } },
    { id: "nord", label: "Nord", values: { bg: "#2e3440", raised: "#3b4252", menu: "#434c5e", text: "#eceff4", textSecondary: "#a9b1c1", accent: "#88c0d0", outline: "#4c566a", progress: "#88c0d0" } },
    { id: "gruvbox", label: "Gruvbox", values: { bg: "#282828", raised: "#3c3836", menu: "#504945", text: "#ebdbb2", textSecondary: "#a89984", accent: "#fabd2f", outline: "#504945", progress: "#fe8019" } },
    { id: "dracula", label: "Dracula", values: { bg: "#282a36", raised: "#343746", menu: "#3e4153", text: "#f8f8f2", textSecondary: "#a4a8c0", accent: "#bd93f9", outline: "#44475a", progress: "#ff79c6" } },
    { id: "solarized", label: "Solarized Dark", values: { bg: "#002b36", raised: "#073642", menu: "#0b4452", text: "#eee8d5", textSecondary: "#93a1a1", accent: "#2aa198", outline: "#0f4b59", progress: "#cb4b16" } }
  ];
  var RICH_GRID = "ytd-rich-grid-renderer";
  var CARD_TITLES = '#video-title, yt-lockup-metadata-view-model h3, yt-lockup-metadata-view-model h3 a, [class*="LockupMetadataViewModelTitle"]';
  var controls = [
    // dichte
    {
      id: "columns",
      label: "Spalten im Raster",
      group: "Dichte",
      type: "range",
      min: 1,
      max: 8,
      step: 1,
      placeholder: 4,
      css: (v) => `${RICH_GRID} { --ytd-rich-grid-items-per-row: ${v} !important; --ytd-rich-grid-posts-per-row: ${v} !important; --ytd-rich-grid-slim-items-per-row: ${Math.max(v, 2)} !important; --ytd-rich-grid-game-cards-per-row: ${v} !important; }`
    },
    {
      id: "gap",
      label: "Abstand zwischen Kacheln",
      group: "Dichte",
      type: "range",
      min: 0,
      max: 40,
      step: 2,
      unit: "px",
      placeholder: 16,
      css: (v) => `${RICH_GRID} { --ytd-rich-grid-item-margin: ${v}px !important; --ytd-rich-grid-row-margin: ${v}px !important; } ytd-rich-item-renderer[rendered-from-rich-grid] { margin-bottom: ${v * 1.5}px !important; }`
    },
    {
      id: "contentWidth",
      label: "Maximale Inhaltsbreite",
      group: "Dichte",
      type: "range",
      min: 800,
      max: 2600,
      step: 50,
      unit: "px",
      placeholder: 1800,
      css: (v) => `ytd-browse[page-subtype="home"] ytd-rich-grid-renderer, ytd-browse[page-subtype="subscriptions"] ytd-rich-grid-renderer, ytd-search ytd-two-column-search-results-renderer { max-width: ${v}px !important; margin-inline: auto !important; }`
    },
    {
      id: "playerWidth",
      label: "Maximale Playerbreite",
      group: "Dichte",
      type: "range",
      min: 640,
      max: 2600,
      step: 20,
      unit: "px",
      placeholder: 1280,
      css: (v) => `:root { --ytx-player-max-w: ${v}px; } ytd-watch-flexy { --ytd-watch-flexy-max-player-width: ${v}px !important; }`
    },
    {
      id: "radius",
      label: "Ecken-Rundung",
      group: "Dichte",
      type: "range",
      min: 0,
      max: 24,
      step: 1,
      unit: "px",
      placeholder: 12,
      css: (v) => `ytd-thumbnail a#thumbnail, ytd-thumbnail yt-image img, ytd-thumbnail #thumbnail, yt-thumbnail-view-model, yt-thumbnail-view-model img, [class*="ThumbnailViewModelImage"], ytd-playlist-thumbnail, ytd-watch-flexy[rounded-player] #ytd-player, ytd-watch-flexy[rounded-player-large] #ytd-player, #cinematics canvas { border-radius: ${v}px !important; }`
    },
    // typografie
    {
      id: "font",
      label: "Schrift",
      group: "Typografie",
      type: "select",
      options: [
        ["", "YouTube (Roboto)"],
        ['system-ui, -apple-system, "Segoe UI", sans-serif', "System"],
        ["Inter, system-ui, sans-serif", "Inter (falls installiert)"],
        ['"Segoe UI", system-ui, sans-serif', "Segoe UI"],
        ['Georgia, "Times New Roman", serif', "Serif"],
        ['"JetBrains Mono", Consolas, monospace', "Monospace"]
      ],
      css: (v) => `ytd-app, ytd-app *:not(yt-icon):not(svg):not(path), tp-yt-paper-dialog, ytd-popup-container * { font-family: ${v} !important; }`
    },
    {
      id: "titleSize",
      label: "Titelgröße Kacheln",
      group: "Typografie",
      type: "range",
      min: 11,
      max: 24,
      step: 1,
      unit: "px",
      placeholder: 16,
      css: (v) => `${CARD_TITLES} { font-size: ${v}px !important; line-height: 1.35 !important; }`
    },
    {
      id: "titleLines",
      label: "Titelzeilen",
      group: "Typografie",
      type: "range",
      min: 1,
      max: 5,
      step: 1,
      placeholder: 2,
      css: (v) => `${CARD_TITLES}, ${CARD_TITLES} span { -webkit-line-clamp: ${v} !important; line-clamp: ${v} !important; max-height: none !important; }`
    },
    {
      id: "titleWeight",
      label: "Titelstärke",
      group: "Typografie",
      type: "select",
      options: [["", "YouTube"], ["400", "Normal"], ["500", "Mittel"], ["600", "Halbfett"], ["700", "Fett"]],
      css: (v) => `${CARD_TITLES} { font-weight: ${v} !important; }`
    },
    {
      id: "metaSize",
      label: "Kanal & Aufrufe",
      group: "Typografie",
      type: "range",
      min: 10,
      max: 18,
      step: 1,
      unit: "px",
      placeholder: 14,
      css: (v) => `#metadata-line, ytd-video-meta-block #metadata, ytd-channel-name #text, yt-content-metadata-view-model, yt-content-metadata-view-model span { font-size: ${v}px !important; line-height: 1.4 !important; }`
    },
    {
      id: "watchTitleSize",
      label: "Videotitel auf Videoseite",
      group: "Typografie",
      type: "range",
      min: 14,
      max: 32,
      step: 1,
      unit: "px",
      placeholder: 20,
      css: (v) => `ytd-watch-metadata #title h1, ytd-watch-metadata #title h1 yt-formatted-string { font-size: ${v}px !important; line-height: 1.3 !important; }`
    },
    // thumbnails
    {
      id: "listThumbWidth",
      label: "Thumbnail-Breite in Listen",
      group: "Thumbnails",
      type: "range",
      min: 100,
      max: 500,
      step: 10,
      unit: "px",
      placeholder: 360,
      css: (v) => `ytd-search ytd-video-renderer ytd-thumbnail, ytd-search yt-lockup-view-model a[class*="ContentImage"], ytd-watch-next-secondary-results-renderer yt-lockup-view-model a[class*="ContentImage"], ytd-compact-video-renderer ytd-thumbnail, ytd-browse[page-subtype="playlist"] yt-lockup-view-model a[class*="ContentImage"], ytd-playlist-video-renderer ytd-thumbnail { width: ${v}px !important; min-width: ${v}px !important; max-width: ${v}px !important; flex: none !important; }`
    },
    // buttons
    {
      id: "actionsScale",
      label: "Größe Aktionsleiste",
      group: "Buttons",
      type: "range",
      min: 60,
      max: 150,
      step: 5,
      unit: "%",
      placeholder: 100,
      css: (v) => `ytd-watch-metadata #actions { zoom: ${v / 100} !important; }`
    },
    // allgemein
    {
      id: "dimOpacity",
      label: "Stärke von „Dimmen“",
      group: "Allgemein",
      type: "range",
      min: 5,
      max: 80,
      step: 5,
      unit: "%",
      placeholder: 30,
      css: (v) => `:root { --ytx-dim-opacity: ${v / 100}; }`
    },
    {
      id: "motion",
      label: "Animationen",
      group: "Allgemein",
      type: "select",
      options: [["", "Normal"], ["reduced", "Reduziert"], ["off", "Aus"]],
      css: (v) => v === "off" ? `ytd-app *, ytd-app *::before, ytd-app *::after { transition-duration: 0s !important; transition-delay: 0s !important; animation-duration: 0s !important; animation-delay: 0s !important; scroll-behavior: auto !important; }` : `ytd-app *, ytd-app *::before, ytd-app *::after { transition-duration: 60ms !important; animation-duration: 60ms !important; }`
    },
    {
      id: "scrollbar",
      label: "Scrollbalken",
      group: "Allgemein",
      type: "select",
      options: [["", "Normal"], ["thin", "Schmal"], ["none", "Versteckt"]],
      css: (v) => v === "none" ? `html, body { scrollbar-width: none !important; } html::-webkit-scrollbar { display: none; }` : `html, body { scrollbar-width: thin !important; }`
    }
  ];
  var controlById = Object.fromEntries([...controls, ...colorControls.map((c) => ({ ...c, type: "color", group: "Farben" }))].map((c) => [c.id, c]));
  function extraCss(colors) {
    const decl = hashTokenDecls(colors, HASH_ROLES);
    return [decl.length && `${TOKEN_SCOPE} { ${decl.join(" ")} }`, searchboxCss(colors), cardTextCss(colors)].filter(Boolean).join("\n");
  }

  // src/registry/youtube/presets.js
  var GRID_PAGES = ["home", "subscriptions", "channel"];
  var layoutPresets = [
    {
      id: "compact",
      label: "Kompakt",
      pages: [...GRID_PAGES, "search"],
      css: (s2) => `
${s2} ytd-rich-grid-renderer { --ytd-rich-grid-items-per-row: 6 !important; --ytd-rich-grid-posts-per-row: 6 !important; --ytd-rich-grid-item-margin: 8px !important; }
${s2} ytd-rich-item-renderer[rendered-from-rich-grid] { margin-bottom: 16px !important; }
${s2} #video-title, ${s2} yt-lockup-metadata-view-model h3 { font-size: 13px !important; line-height: 1.3 !important; }
${s2} yt-content-metadata-view-model, ${s2} #metadata-line { font-size: 12px !important; }
${s2} ytd-search ytd-video-renderer ytd-thumbnail, ${s2} ytd-search yt-lockup-view-model a[class*="ContentImage"] { max-width: 240px !important; min-width: 240px !important; }
${s2} ytd-search #description-text, ${s2} ytd-search .metadata-snippet-container { display: none !important; }`
    },
    {
      id: "list",
      label: "Liste",
      pages: GRID_PAGES,
      css: (s2) => `
${s2} ytd-rich-grid-renderer { --ytd-rich-grid-items-per-row: 1 !important; --ytd-rich-grid-posts-per-row: 1 !important; }
${s2} ytd-rich-grid-renderer > #contents { max-width: 1100px !important; margin: 0 auto !important; }
${s2} ytd-rich-item-renderer[rendered-from-rich-grid] { width: 100% !important; margin: 0 0 12px !important; }
${s2} ytd-rich-item-renderer yt-lockup-view-model > div { flex-direction: row !important; align-items: flex-start !important; }
${s2} ytd-rich-item-renderer yt-lockup-view-model a[class*="ContentImage"] { width: 320px !important; min-width: 320px !important; flex: none !important; margin-right: 16px !important; }
${s2} ytd-rich-item-renderer yt-lockup-view-model [class*="MetadataViewModel"] { flex: 1 !important; }
${s2} ytd-rich-item-renderer ytd-rich-grid-media #dismissible { display: flex !important; flex-direction: row !important; }
${s2} ytd-rich-item-renderer ytd-rich-grid-media ytd-thumbnail { width: 320px !important; min-width: 320px !important; margin-right: 16px !important; }
${s2} ytd-rich-section-renderer { width: 100% !important; max-width: 1100px !important; margin-inline: auto !important; }`
    },
    {
      id: "text",
      label: "Nur Text",
      pages: [...GRID_PAGES, "search"],
      css: (s2) => `
${s2} ytd-rich-grid-renderer { --ytd-rich-grid-items-per-row: 1 !important; }
${s2} ytd-rich-grid-renderer > #contents { max-width: 900px !important; margin: 0 auto !important; }
${s2} ytd-rich-item-renderer[rendered-from-rich-grid] { width: 100% !important; margin: 0 0 4px !important; }
${s2} ytd-thumbnail, ${s2} yt-thumbnail-view-model, ${s2} a[class*="ContentImage"], ${s2} #avatar-link, ${s2} yt-decorated-avatar-view-model { display: none !important; }
${s2} ytd-rich-item-renderer yt-lockup-view-model > div, ${s2} ytd-video-renderer #dismissible { flex-direction: row !important; }
${s2} ytd-rich-item-renderer, ${s2} ytd-video-renderer, ${s2} ytd-search yt-lockup-view-model { border-bottom: 1px solid var(--yt-sys-color-baseline--outline, #333) !important; padding: 8px 0 !important; }
${s2} ytd-search #description-text, ${s2} ytd-search .metadata-snippet-container { display: none !important; }`
    },
    {
      id: "classic",
      label: "Classic",
      pages: [...GRID_PAGES, "search", "watch", "playlist"],
      css: (s2) => `
${s2} ytd-rich-grid-renderer { --ytd-rich-grid-items-per-row: 5 !important; --ytd-rich-grid-posts-per-row: 5 !important; }
${s2} ytd-thumbnail a#thumbnail, ${s2} ytd-thumbnail yt-image img, ${s2} yt-thumbnail-view-model, ${s2} yt-thumbnail-view-model img, ${s2} [class*="ThumbnailViewModelImage"], ${s2} #ytd-player, ${s2} ytd-playlist-thumbnail { border-radius: 0 !important; }
${s2} #video-title, ${s2} yt-lockup-metadata-view-model h3 { font-size: 14px !important; font-weight: 500 !important; }
${s2} #cinematics, ${s2} #cinematics-container { display: none !important; }
${s2} yt-button-shape button, ${s2} button[class*="ButtonShape"] { border-radius: 2px !important; }
${s2} #avatar img, ${s2} yt-avatar-shape img { border-radius: 0 !important; }`
    },
    {
      id: "theater",
      label: "Kino (breit, Empfehlungen unten)",
      pages: ["watch"],
      resize: true,
      css: (s2) => `
${s2} ytd-watch-flexy:not([fullscreen]) #columns { flex-direction: column !important; align-items: center !important; }
${s2} ytd-watch-flexy:not([fullscreen]) #primary { width: min(100%, var(--ytx-player-max-w, 1400px)) !important; max-width: none !important; min-width: 0 !important; margin: 0 auto !important; padding-right: 0 !important; }
${s2} ytd-watch-flexy:not([fullscreen]) #secondary { width: min(100%, var(--ytx-player-max-w, 1400px)) !important; max-width: none !important; padding: 0 !important; margin: 0 auto !important; }
${s2} ytd-watch-flexy:not([fullscreen]) #secondary #related { display: block !important; }`
    },
    {
      id: "focus",
      label: "Fokus (nur Player & Beschreibung)",
      pages: ["watch"],
      resize: true,
      css: (s2) => `
${s2} ytd-watch-flexy:not([fullscreen]) #columns { justify-content: center !important; }
${s2} ytd-watch-flexy:not([fullscreen]) #primary { width: min(100%, var(--ytx-player-max-w, 1280px)) !important; max-width: none !important; min-width: 0 !important; padding-right: 0 !important; margin: 0 auto !important; }
${s2} ytd-watch-flexy:not([fullscreen]) #secondary #related, ${s2} ytd-watch-flexy ytd-comments#comments { display: none !important; }
${s2} ytd-watch-flexy:not([fullscreen]) #secondary:not(:has(ytd-playlist-panel-renderer:not([hidden]))):not(:has(ytd-live-chat-frame)) { display: none !important; }`
    },
    {
      id: "wideList",
      label: "Breite Liste",
      pages: ["playlist", "search"],
      css: (s2) => `
${s2} ytd-search ytd-two-column-search-results-renderer, ${s2} ytd-search #container.ytd-search { max-width: 1400px !important; }
${s2} ytd-browse[page-subtype="playlist"] ytd-two-column-browse-results-renderer { max-width: 1600px !important; }
${s2} ytd-browse[page-subtype="playlist"] ytd-two-column-browse-results-renderer #primary { max-width: none !important; }`
    }
  ];
  var presetById = Object.fromEntries(layoutPresets.map((p) => [p.id, p]));
  var LAYOUT_PAGES = [
    ["home", "Startseite"],
    ["subscriptions", "Abos"],
    ["search", "Suche"],
    ["watch", "Videoseite"],
    ["channel", "Kanal"],
    ["playlist", "Playlist"]
  ];
  var orderGroups = {
    "watch.actions": {
      label: "Aktionsleiste unter dem Video",
      items: [
        ["like", "Like / Dislike"],
        ["share", "Teilen"],
        ["save", "Speichern"],
        ["download", "Herunterladen"],
        ["clip", "Clip"],
        ["thanks", "Super Thanks"],
        ["ask", "KI-Fragen"],
        ["ytx", "ytx-Buttons"]
      ],
      container: `ytd-watch-metadata #actions ytd-menu-renderer { display: flex !important; flex-wrap: nowrap !important; align-items: center !important; }
ytd-watch-metadata #actions ytd-menu-renderer > #top-level-buttons-computed, ytd-watch-metadata #actions ytd-menu-renderer > #flexible-item-buttons { display: contents !important; }
ytd-watch-metadata #actions ytd-menu-renderer > yt-button-shape, ytd-watch-metadata #actions ytd-menu-renderer > yt-icon-button { order: 999 !important; }
ytd-watch-metadata #actions ytd-menu-renderer [data-ytx-btn] { order: 500; }
ytd-watch-metadata #actions ytd-menu-renderer [data-ytx-btn] + [data-ytx-btn] { margin-left: 8px; }`,
      item: (id, i) => id === "ytx" ? `ytd-watch-metadata #actions [data-ytx-mount^="actions."] { order: ${i} !important; }` : `ytd-watch-metadata #actions [data-ytx-btn="${id}"] { order: ${i} !important; }`
    }
  };
  var topbarModes = [
    ["", "Fixiert (YouTube)"],
    ["static", "Mitscrollen"],
    ["autohide", "Beim Runterscrollen ausblenden"]
  ];
  var topbarCss = {
    static: `ytd-app #masthead-container.ytd-app { position: absolute !important; }`,
    autohide: `html[data-ytx-scrolled-down] ytd-app #masthead-container.ytd-app { transform: translateY(-100%) !important; transition: transform .2s ease !important; } ytd-app #masthead-container.ytd-app { transition: transform .2s ease !important; }`
  };

  // src/registry/youtube/pages.js
  function pageFromUrl(href) {
    let u;
    try {
      u = new URL(href, "https://www.youtube.com");
    } catch {
      return "other";
    }
    const p = u.pathname;
    if (p === "/" || p === "") return "home";
    if (p.startsWith("/watch")) return "watch";
    if (p.startsWith("/results")) return "search";
    if (p.startsWith("/playlist")) return "playlist";
    if (p.startsWith("/shorts/")) return "shorts";
    if (p.startsWith("/feed/subscriptions")) return "subscriptions";
    if (p.startsWith("/feed/history")) return "history";
    if (p.startsWith("/feed/you") || p.startsWith("/feed/library")) return "you";
    if (p.startsWith("/feed/")) return "feed";
    if (/^\/(@|channel\/|c\/|user\/)/.test(p)) return "channel";
    return "other";
  }
  function videoIdFromUrl(href) {
    try {
      const u = new URL(href, "https://www.youtube.com");
      return u.pathname.startsWith("/watch") ? u.searchParams.get("v") : null;
    } catch {
      return null;
    }
  }
  var PAGE_LABELS = {
    home: "Startseite",
    watch: "Videoseite",
    search: "Suche",
    playlist: "Playlist",
    subscriptions: "Abos",
    channel: "Kanal",
    shorts: "Shorts",
    history: "Verlauf",
    you: "Mein YouTube",
    feed: "Feed",
    other: "Sonstige"
  };
  var FILTER_PAGES = [
    ["home", "Startseite"],
    ["subscriptions", "Abos"],
    ["search", "Suche"],
    ["watch", "Empfehlungen auf Videoseite"],
    ["channel", "Kanal"],
    ["playlist", "Playlists"]
  ];

  // src/registry/youtube/paths.js
  var paths_exports = {};
  __export(paths_exports, {
    CARD_PARENT: () => CARD_PARENT,
    CARD_SELECTORS: () => CARD_SELECTORS,
    activePageRoots: () => activePageRoots,
    activePlayback: () => activePlayback,
    channelPageInfo: () => channelPageInfo,
    channelRefOf: () => channelRefOf,
    pauseActive: () => pauseActive,
    playActive: () => playActive,
    playlistPage: () => playlistPage,
    playlistPanel: () => playlistPanel,
    readCard: () => readCard,
    readLockupCard: () => readLockupCard,
    readPolymerCard: () => readPolymerCard,
    subscribedChannels: () => subscribedChannels,
    videoMenu: () => videoMenu,
    watch: () => watch
  });

  // src/core/format.js
  function parseDuration(text) {
    if (text == null) return null;
    if (typeof text === "number") return text;
    const m = String(text).trim().match(/(\d+(?::\d{1,2}){1,2})/);
    if (!m) return null;
    let s2 = 0;
    for (const p of m[1].split(":").map(Number)) s2 = s2 * 60 + p;
    return s2;
  }
  function formatDuration(sec, { long = "hours" } = {}) {
    if (sec == null || !isFinite(sec)) return "–";
    sec = Math.max(0, Math.round(sec));
    if (sec === 0) return "0 min";
    if (sec < 60) return "< 1 min";
    let m = Math.floor(sec / 60);
    let h2 = Math.floor(m / 60);
    m %= 60;
    if (long === "days" && h2 >= 24) {
      const d = Math.floor(h2 / 24);
      h2 %= 24;
      return [`${d} d`, h2 && `${h2} h`, m && `${m} min`].filter(Boolean).join(" ");
    }
    if (!h2) return `${m} min`;
    return m ? `${h2} h ${m} min` : `${h2} h`;
  }
  function clock(sec) {
    sec = Math.max(0, Math.floor(sec));
    const h2 = Math.floor(sec / 3600);
    const m = Math.floor(sec % 3600 / 60);
    const s2 = sec % 60;
    const pad3 = (n) => String(n).padStart(2, "0");
    return h2 ? `${h2}:${pad3(m)}:${pad3(s2)}` : `${pad3(m)}:${pad3(s2)}`;
  }
  function subtitleTime(ms, sep) {
    ms = Math.max(0, Math.round(ms));
    const pad3 = (n, l = 2) => String(n).padStart(l, "0");
    const h2 = Math.floor(ms / 36e5);
    const m = Math.floor(ms % 36e5 / 6e4);
    const s2 = Math.floor(ms % 6e4 / 1e3);
    return `${pad3(h2)}:${pad3(m)}:${pad3(s2)}${sep}${pad3(ms % 1e3, 3)}`;
  }
  function firstInt(text) {
    const m = String(text ?? "").match(/\d[\d.,\s]*/);
    if (!m) return null;
    const n = Number(m[0].replace(/[^\d]/g, ""));
    return isFinite(n) ? n : null;
  }
  var AGE_UNITS = [
    [/(sekunde|second)/i, 1 / 86400],
    [/(minute)/i, 1 / 1440],
    [/(stunde|hour)/i, 1 / 24],
    [/(tag|day)/i, 1],
    [/(woche|week)/i, 7],
    [/(monat|month)/i, 30],
    [/(jahr|year)/i, 365]
  ];
  function parseAgeDays(text) {
    if (!text) return null;
    const s2 = String(text);
    if (!/(vor |ago)/i.test(s2)) return null;
    const n = firstInt(s2) ?? 1;
    for (const [re, f] of AGE_UNITS) if (re.test(s2)) return n * f;
    return null;
  }
  function formatDate(iso, withTime = false) {
    const d = new Date(iso);
    if (isNaN(d)) return "";
    const opts = { day: "2-digit", month: "2-digit", year: "numeric" };
    if (withTime) Object.assign(opts, { hour: "2-digit", minute: "2-digit" });
    return d.toLocaleString("de-DE", opts);
  }
  function formatTimeOfDay(date) {
    return date.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
  }

  // src/registry/youtube/chapters.js
  var STAMP = /(?:^|\s|\()((?:\d{1,2}:)?\d{1,2}:\d{2})(?=$|\s|\)|[-–:|.,])/;
  function toSec(stamp2) {
    return stamp2.split(":").map(Number).reduce((a, b) => a * 60 + b, 0);
  }
  function chaptersFromDescription(text) {
    const out = [];
    for (const raw of String(text || "").split("\n")) {
      const line = raw.trim();
      const m = line.match(STAMP);
      if (!m) continue;
      const sec = toSec(m[1]);
      const title2 = line.replace(m[1], "").replace(/^[\s\-–:|.()]+|[\s\-–:|()]+$/g, "").trim();
      if (out.length && sec <= out[out.length - 1].startSec) continue;
      out.push({ title: title2 || m[1], startSec: sec });
    }
    if (out.length < 3 || out[0].startSec !== 0) return [];
    return out;
  }

  // src/registry/youtube/paths.js
  function activePageRoots() {
    const roots = qsa("ytd-page-manager#page-manager > :not([hidden])");
    return roots.length ? roots : [document];
  }
  var CARD_SELECTORS = [
    "ytd-rich-item-renderer",
    "ytd-video-renderer",
    "ytd-compact-video-renderer",
    "ytd-grid-video-renderer",
    "yt-lockup-view-model",
    "ytd-playlist-video-renderer"
  ];
  var CARD_PARENT = "ytd-rich-item-renderer, ytd-video-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, ytd-playlist-video-renderer";
  var videoMenu = {
    popup: "ytd-popup-container tp-yt-iron-dropdown",
    lists: ["ytd-popup-container ytd-menu-popup-renderer tp-yt-paper-listbox#items", "ytd-popup-container yt-sheet-view-model yt-list-view-model", "ytd-popup-container yt-list-view-model"],
    watchOwn: "ytd-watch-metadata",
    // dazu die eintraege der playlist neben dem video
    cards: [...CARD_SELECTORS, "ytd-playlist-panel-video-renderer"].join(", "),
    close() {
      const dd = qsa(this.popup).find((x) => x.getClientRects().length);
      try {
        dd?.close?.();
      } catch {
      }
      if (dd?.getClientRects().length) document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", keyCode: 27, bubbles: true }));
    }
  };
  function parseHref(href) {
    if (!href) return {};
    try {
      const u = new URL(href, location.origin);
      if (u.pathname.startsWith("/shorts/")) return { videoId: u.pathname.split("/")[2], isShort: true };
      return { videoId: u.searchParams.get("v"), list: u.searchParams.get("list"), index: firstInt(u.searchParams.get("index")), radio: u.searchParams.get("start_radio") === "1" };
    } catch {
      return {};
    }
  }
  function overlayInfo(overlays) {
    const out = { durationSec: null, isShort: false, live: false, percent: null };
    for (const o of overlays || []) {
      const ts = o.thumbnailOverlayTimeStatusRenderer;
      if (ts) {
        if (ts.style === "SHORTS") out.isShort = true;
        if (ts.style === "LIVE") out.live = true;
        out.durationSec ??= parseDuration(runsText(ts.text));
      }
      const rp = o.thumbnailOverlayResumePlaybackRenderer;
      if (rp) out.percent = rp.percentDurationWatched ?? null;
    }
    return out;
  }
  function readPolymerCard(el) {
    let d = dataOf(el);
    if (!d) return null;
    if (d.content) d = d.content.videoRenderer || d.content.reelItemRenderer || d.content.lockupViewModel || d.content;
    if (!d.videoId && !d.title) return null;
    const owner = d.ownerText || d.longBylineText || d.shortBylineText;
    const ov = overlayInfo(d.thumbnailOverlays);
    return {
      kind: "video",
      videoId: d.videoId || null,
      title: runsText(d.title) || runsText(d.headline) || "",
      channel: runsText(owner),
      channelUrl: pick(owner, "runs[0].navigationEndpoint.browseEndpoint.canonicalBaseUrl") || "",
      channelId: pick(owner, "runs[0].navigationEndpoint.browseEndpoint.browseId") || "",
      durationSec: parseDuration(runsText(d.lengthText)) ?? ov.durationSec,
      isShort: !!d.navigationEndpoint?.reelWatchEndpoint || ov.isShort,
      live: ov.live || (d.badges || []).some((b) => /LIVE/.test(b.metadataBadgeRenderer?.style || "")),
      percent: ov.percent,
      ageDays: parseAgeDays(runsText(d.publishedTimeText))
    };
  }
  function readLockupCard(el) {
    const a = qs('a[href*="/watch?"], a[href^="/shorts/"], a[href^="/playlist?"]', el);
    const href = a?.getAttribute("href") || "";
    const info2 = parseHref(href);
    const titleEl = qs("h3", el) || qs('[class*="MetadataViewModelTitle"]', el);
    const channelLink = qs('a[href^="/@"], a[href^="/channel/"]', el);
    let channel = channelLink?.textContent.trim() || "";
    const parts = qsa('yt-content-metadata-view-model span[role="text"], yt-content-metadata-view-model span', el).map((s2) => s2.textContent.trim()).filter(Boolean);
    if (!channel && parts.length) channel = parts[0];
    let durationSec = null;
    let live = false;
    for (const b of qsa("badge-shape", el)) {
      const t = b.textContent.trim();
      if (/live/i.test(b.className) || /^(live|live jetzt)$/i.test(t)) live = true;
      durationSec ??= parseDuration(t);
    }
    let percent = null;
    const bar = qs('[class*="ProgressBarSegment"][style*="width"], yt-thumbnail-overlay-progress-bar-view-model [style*="width"]', el);
    if (bar) percent = firstInt(bar.style.width);
    let ageDays = null;
    for (const p of parts) {
      ageDays = parseAgeDays(p);
      if (ageDays != null) break;
    }
    const isPlaylist = href.startsWith("/playlist?") || !!qs("yt-collection-thumbnail-view-model, yt-collections-stack", el);
    return {
      kind: isPlaylist ? "playlist" : info2.radio ? "mix" : "video",
      videoId: info2.videoId || null,
      title: titleEl?.textContent.trim() || a?.getAttribute("title") || "",
      channel,
      channelUrl: channelLink?.getAttribute("href") || "",
      channelId: "",
      durationSec,
      isShort: !!info2.isShort,
      live,
      percent,
      ageDays
    };
  }
  function readCard(el) {
    if (el.tagName === "YT-LOCKUP-VIEW-MODEL") return readLockupCard(el);
    const inner = el.tagName === "YTD-RICH-ITEM-RENDERER" ? qs("yt-lockup-view-model", el) : null;
    if (inner) return readLockupCard(inner);
    const shortsLockup = qs("ytm-shorts-lockup-view-model, ytm-shorts-lockup-view-model-v2", el);
    if (shortsLockup) {
      const a = qs('a[href^="/shorts/"]', shortsLockup);
      return { kind: "video", videoId: parseHref(a?.getAttribute("href")).videoId, title: a?.getAttribute("title") || shortsLockup.textContent.trim(), channel: "", channelUrl: "", durationSec: null, isShort: true, live: false, percent: null, ageDays: null };
    }
    return readPolymerCard(el) || readLockupCard(el);
  }
  var playlistPage = {
    root: 'ytd-browse[page-subtype="playlist"]',
    polymerItems: 'ytd-browse[page-subtype="playlist"] ytd-playlist-video-list-renderer ytd-playlist-video-renderer',
    lockupItems: 'ytd-browse[page-subtype="playlist"] yt-item-section-renderer yt-lockup-view-model, ytd-browse[page-subtype="playlist"] ytd-item-section-renderer yt-lockup-view-model',
    continuation: [
      'ytd-browse[page-subtype="playlist"] ytd-playlist-video-list-renderer ytd-continuation-item-renderer',
      'ytd-browse[page-subtype="playlist"] yt-item-section-renderer #contents > :last-child:not(:has(yt-lockup-view-model))',
      'ytd-browse[page-subtype="playlist"] ytd-item-section-renderer ytd-continuation-item-renderer'
    ],
    dragHandles: 'ytd-browse[page-subtype="playlist"] ytd-playlist-video-renderer #reorder',
    readPolymerItem(el) {
      const d = dataOf(el);
      if (!d) return null;
      const ov = overlayInfo(d.thumbnailOverlays);
      const len = d.lengthSeconds != null ? Number(d.lengthSeconds) : parseDuration(runsText(d.lengthText));
      return {
        el,
        wrapper: el,
        videoId: d.videoId,
        index: firstInt(runsText(d.index)) ?? null,
        title: runsText(d.title),
        channel: runsText(d.shortBylineText),
        durationSec: len || null,
        percent: ov.percent,
        live: ov.live,
        unavailable: d.isPlayable === false || !len
      };
    },
    readLockupItem(el) {
      const c = readLockupCard(el);
      const a = qs('a[href*="/watch?"]', el);
      const info2 = parseHref(a?.getAttribute("href"));
      let wrapper = el;
      while (wrapper.parentElement && wrapper.parentElement.id !== "contents") wrapper = wrapper.parentElement;
      return {
        el,
        wrapper,
        videoId: c.videoId,
        index: info2.index ?? null,
        title: c.title,
        channel: c.channel,
        durationSec: c.durationSec,
        percent: c.percent,
        live: c.live,
        unavailable: !c.durationSec && !c.live
      };
    },
    listContainer(kind) {
      return kind === "polymer" ? qs('ytd-browse[page-subtype="playlist"] ytd-playlist-video-list-renderer #contents') : qs('ytd-browse[page-subtype="playlist"] yt-item-section-renderer #contents, ytd-browse[page-subtype="playlist"] ytd-item-section-renderer #contents');
    },
    total() {
      const d = dataOf(qs('ytd-browse[page-subtype="playlist"]'));
      const fromData = pickAny(d, [
        (x) => runsText(x.header.playlistHeaderRenderer.numVideosText),
        (x) => runsText(x.header.playlistHeaderRenderer.stats[0]),
        (x) => runsText(x.sidebar.playlistSidebarRenderer.items[0].playlistSidebarPrimaryInfoRenderer.stats[0]),
        (x) => x.header.pageHeaderRenderer.content.pageHeaderViewModel.metadata.contentMetadataViewModel.metadataRows.flatMap((r) => r.metadataParts).map((p) => p.text?.content).find((t) => t && /\d/.test(t) && !/[.:]\d{2}\b.*\d{4}/.test(t))
      ]);
      if (fromData) return firstInt(fromData);
      const el = qs('ytd-browse[page-subtype="playlist"] ytd-playlist-byline-renderer, ytd-browse[page-subtype="playlist"] yt-content-metadata-view-model');
      return el ? firstInt(el.textContent) : null;
    },
    playlistId() {
      return new URL(location.href).searchParams.get("list");
    }
  };
  var playlistPanel = {
    root: "ytd-watch-flexy ytd-playlist-panel-renderer#playlist",
    read() {
      const el = qs(this.root);
      if (!el || el.hasAttribute("hidden")) return null;
      const d = dataOf(el);
      if (!d || !Array.isArray(d.contents)) return null;
      const items = [];
      d.contents.forEach((c, pos) => {
        const r = c.playlistPanelVideoRenderer || c.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer;
        if (!r) return;
        const ov = overlayInfo(r.thumbnailOverlays);
        items.push({
          videoId: r.videoId,
          index: r.navigationEndpoint?.watchEndpoint?.index ?? firstInt(runsText(r.indexText)) ?? pos,
          durationSec: parseDuration(runsText(r.lengthText)),
          percent: ov.percent,
          selected: !!r.selected
        });
      });
      const total = d.totalVideos ?? firstInt(runsText(d.totalVideosText));
      const current3 = d.localCurrentIndex ?? d.currentIndex ?? items.find((i) => i.selected)?.index ?? 0;
      return { el, items, total, current: current3, infinite: !!d.isInfinite };
    },
    itemElements() {
      return qsa("ytd-watch-flexy ytd-playlist-panel-renderer#playlist ytd-playlist-panel-video-renderer");
    },
    // titel und kanal eines eintrags im panel
    readElement(el) {
      const d = dataOf(el);
      const r = d?.playlistPanelVideoRenderer || d;
      if (!r) return null;
      return { videoId: r.videoId, title: runsText(r.title), channel: runsText(r.shortBylineText || r.longBylineText) };
    }
  };
  var watch = {
    playerResponse() {
      try {
        return player()?.getPlayerResponse?.() || null;
      } catch {
        return null;
      }
    },
    videoData() {
      try {
        return player()?.getVideoData?.() || null;
      } catch {
        return null;
      }
    },
    captionTracks(pr = this.playerResponse()) {
      return pick(pr, "captions.playerCaptionsTracklistRenderer.captionTracks") || [];
    },
    publishDate(pr = this.playerResponse()) {
      return pickAny(pr, ["microformat.playerMicroformatRenderer.publishDate", "microformat.playerMicroformatRenderer.uploadDate"]);
    },
    description(pr = this.playerResponse()) {
      const flexy = dataOf(qs("ytd-watch-flexy"));
      const fromNext = pickAny(flexy, [
        (x) => x.contents.twoColumnWatchNextResults.results.results.contents.find((c) => c.videoSecondaryInfoRenderer).videoSecondaryInfoRenderer.attributedDescription.content
      ]);
      return fromNext || pick(pr, "videoDetails.shortDescription") || "";
    },
    chapters() {
      const panel = qs('ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-macro-markers-description-chapters"]');
      const list = pick(dataOf(panel), "content.macroMarkersListRenderer.contents") || [];
      const out = [];
      for (const c of list) {
        const r = c.macroMarkersListItemRenderer;
        if (!r) continue;
        const sec = r.onTap?.watchEndpoint?.startTimeSeconds ?? parseDuration(runsText(r.timeDescription));
        if (sec != null) out.push({ title: runsText(r.title), startSec: sec });
      }
      if (out.length) return out;
      const flexy = dataOf(qs("ytd-watch-flexy"));
      const map = pickAny(flexy, ["playerOverlays.playerOverlayRenderer.decoratedPlayerBarRenderer.decoratedPlayerBarRenderer.playerBar.multiMarkersPlayerBarRenderer.markersMap"]) || [];
      for (const m of map) {
        for (const ch of m.value?.chapters || []) {
          const r = ch.chapterRenderer;
          if (r) out.push({ title: runsText(r.title), startSec: Math.round((r.timeRangeStartMillis || 0) / 1e3) });
        }
        if (out.length) break;
      }
      return out.length ? out : chaptersFromDescription(this.description());
    },
    // url die der player selbst mit token fuer untertitel anfragt
    isTimedtextUrl(url) {
      return /\/api\/timedtext\?/.test(url) && /[?&]pot=/.test(url);
    }
  };
  function channelRefOf(card) {
    const url = card?.channelUrl || "";
    const handle = (url.match(/\/(@[^/?#]+)/) || [])[1] || null;
    const idFromUrl = (url.match(/\/channel\/(UC[\w-]{22})/) || [])[1] || null;
    return { id: card?.channelId || idFromUrl || null, handle: handle ? decodeURIComponent(handle).toLowerCase() : null, name: card?.channel || "" };
  }
  function subscribedChannels() {
    const out = /* @__PURE__ */ new Map();
    const walk = (o, d = 0) => {
      if (!o || typeof o !== "object" || d > 14) return;
      const e = o.guideEntryRenderer;
      const ep = e?.navigationEndpoint?.browseEndpoint;
      if (ep?.browseId?.startsWith("UC")) {
        const handle = (String(ep.canonicalBaseUrl || "").match(/\/(@[^/?#]+)/) || [])[1];
        out.set(ep.browseId, { id: ep.browseId, handle: handle ? decodeURIComponent(handle).toLowerCase() : null, name: runsText(e.formattedTitle) || e.formattedTitle?.simpleText || "" });
        return;
      }
      for (const k of Object.keys(o)) walk(o[k], d + 1);
    };
    for (const el of qsa("ytd-guide-renderer")) walk(dataOf(el)?.items);
    return [...out.values()];
  }
  function channelPageInfo() {
    const d = dataOf(qs('ytd-browse[page-subtype="channels"]'));
    const m = d?.metadata?.channelMetadataRenderer;
    if (!m?.externalId) return null;
    const handle = (String(m.vanityChannelUrl || "").match(/\/(@[^/?#]+)/) || [])[1];
    return { id: m.externalId, handle: handle ? decodeURIComponent(handle).toLowerCase() : null, name: m.title || "" };
  }
  function mainPlayer() {
    return qsa("#movie_player").find((p) => typeof p.getPlayerState === "function" && !p.closest("ytd-video-preview, #inline-preview-player, ytd-thumbnail")) || null;
  }
  function activePlayback() {
    const shorts = qs("#shorts-player");
    const shortsOn = shorts && typeof shorts.getPlayerState === "function" && location.pathname.startsWith("/shorts/");
    const p = shortsOn ? shorts : mainPlayer();
    if (!p) return null;
    try {
      const vd = p.getVideoData?.() || {};
      if (!vd.video_id) return null;
      const pr = p.getPlayerResponse?.();
      const details = pr?.videoDetails?.videoId === vd.video_id ? pr.videoDetails : null;
      return {
        videoId: vd.video_id,
        kind: shortsOn ? "short" : "video",
        title: vd.title || details?.title || "",
        channel: { id: details?.channelId || null, name: vd.author || details?.author || "" },
        category: pr?.videoDetails?.videoId === vd.video_id && pr?.microformat?.playerMicroformatRenderer?.category || null,
        playing: p.getPlayerState() === 1,
        ad: p.classList.contains("ad-showing"),
        pos: p.getCurrentTime?.() || 0,
        dur: p.getDuration?.() || 0,
        live: !!vd.isLive
      };
    } catch {
      return null;
    }
  }
  function pauseActive() {
    try {
      const p = location.pathname.startsWith("/shorts/") ? qs("#shorts-player") : mainPlayer();
      p?.pauseVideo?.();
    } catch {
    }
  }
  function playActive() {
    try {
      const p = location.pathname.startsWith("/shorts/") ? qs("#shorts-player") : mainPlayer();
      p?.playVideo?.();
    } catch {
    }
  }

  // src/core/scheduler.js
  var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  function debounce(fn, wait = 150, maxWait = 0) {
    let timer3 = null;
    let first = 0;
    const run2 = () => {
      timer3 = null;
      first = 0;
      fn();
    };
    const call2 = () => {
      const now = Date.now();
      if (!first) first = now;
      clearTimeout(timer3);
      if (maxWait && now - first >= maxWait) return run2();
      timer3 = setTimeout(run2, wait);
    };
    call2.cancel = () => {
      clearTimeout(timer3);
      timer3 = null;
      first = 0;
    };
    call2.flush = () => {
      if (timer3) {
        clearTimeout(timer3);
        run2();
      }
    };
    return call2;
  }
  async function waitFor(check, { timeout = 5e3, interval = 100 } = {}) {
    const end = Date.now() + timeout;
    for (; ; ) {
      let v;
      try {
        v = check();
      } catch {
        v = null;
      }
      if (v) return v;
      if (Date.now() > end) return null;
      await sleep(interval);
    }
  }

  // src/core/shareLink.js
  var DROP = ["si", "pp", "feature", "ab_channel", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content"];
  var HOST = /^(?:youtu\.be|(?:www\.|m\.|music\.)?youtube\.com|youtube-nocookie\.com)$/i;
  var URL_RE = /https?:\/\/[^\s<>"']+/g;
  function cleanShareUrl(url) {
    let u;
    try {
      u = new URL(String(url));
    } catch {
      return String(url);
    }
    if (!HOST.test(u.hostname)) return String(url);
    let changed = false;
    for (const k of DROP) {
      if (u.searchParams.has(k)) {
        u.searchParams.delete(k);
        changed = true;
      }
    }
    return changed ? u.href : String(url);
  }
  function cleanShareText(text) {
    if (text == null) return text;
    return String(text).replace(URL_RE, (m) => {
      const tail = (m.match(/[.,;:!?)]+$/) || [""])[0];
      const body = tail ? m.slice(0, -tail.length) : m;
      return cleanShareUrl(body) + tail;
    });
  }

  // src/behaviors/shareClean.js
  var shareClean = {
    id: "shareClean",
    label: "Teilen-Link ohne Tracking (si=)",
    description: "Entfernt si=, pp= und feature= aus Links, die du über „Teilen“ oder „Link kopieren“ weitergibst. Der Zeitpunkt (t=) bleibt",
    type: "toggle",
    default: true,
    start() {
      const undo = [];
      const wrap = (obj, key2, make2) => {
        if (!obj || typeof obj[key2] !== "function") return;
        const orig = obj[key2];
        const own = Object.prototype.hasOwnProperty.call(obj, key2);
        const fn = make2(orig);
        try {
          Object.defineProperty(obj, key2, { value: fn, configurable: true, writable: true });
          undo.push(() => {
            if (obj[key2] !== fn) return;
            if (own) obj[key2] = orig;
            else delete obj[key2];
          });
        } catch {
        }
      };
      const nav2 = pageWindow.navigator;
      wrap(
        nav2,
        "share",
        (orig) => function(data2) {
          if (data2 && typeof data2 === "object") data2 = { ...data2, url: data2.url == null ? data2.url : cleanShareUrl(data2.url), text: cleanShareText(data2.text) };
          return orig.call(this, data2);
        }
      );
      wrap(
        nav2.clipboard,
        "writeText",
        (orig) => function(text) {
          return orig.call(this, cleanShareText(text));
        }
      );
      const doc = pageWindow.document;
      const onCopy = (e) => {
        try {
          const a = doc.activeElement;
          let sel = "";
          if (a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA") && typeof a.value === "string") sel = a.value.slice(a.selectionStart || 0, a.selectionEnd || 0);
          else sel = String(pageWindow.getSelection?.() || "");
          if (!sel) return;
          const cleaned = cleanShareText(sel);
          if (cleaned === sel) return;
          e.clipboardData?.setData("text/plain", cleaned);
          e.preventDefault();
        } catch {
        }
      };
      doc.addEventListener("copy", onCopy, true);
      undo.push(() => doc.removeEventListener("copy", onCopy, true));
      return () => undo.reverse().forEach((f) => f());
    }
  };

  // src/features/music/metadataProviders/http.js
  function hasGmRequest() {
    return typeof GM_xmlhttpRequest === "function";
  }
  function gmJson(url, { method = "GET", headers = {}, body = null, timeout = 15e3 } = {}) {
    return new Promise((resolve, reject) => {
      if (!hasGmRequest()) return reject(new Error("GM_xmlhttpRequest nicht verfügbar"));
      GM_xmlhttpRequest({
        url,
        method,
        headers,
        data: body,
        timeout,
        responseType: "json",
        onload: (r) => {
          if (r.status < 200 || r.status >= 300) return reject(new Error(`HTTP ${r.status}`));
          try {
            resolve(typeof r.response === "object" && r.response ? r.response : JSON.parse(r.responseText));
          } catch (e) {
            reject(e);
          }
        },
        onerror: () => reject(new Error("Netzwerkfehler")),
        ontimeout: () => reject(new Error("Zeitüberschreitung"))
      });
    });
  }

  // src/core/dislikes.js
  var API = "https://returnyoutubedislikeapi.com/votes?videoId=";
  function parseVotes(j) {
    if (!j || typeof j !== "object") return null;
    const n = (v) => Number.isFinite(Number(v)) && Number(v) >= 0 ? Number(v) : null;
    const dislikes = n(j.dislikes);
    if (dislikes == null) return null;
    return { likes: n(j.likes), dislikes };
  }
  function formatCount(n, locale) {
    try {
      return new Intl.NumberFormat(locale || void 0, { notation: "compact", maximumFractionDigits: 1 }).format(n);
    } catch {
      return String(n);
    }
  }
  function likesFromLabel(label) {
    const m = String(label || "").match(/\d[\d.,\s  ]*\d|\d/g);
    if (!m) return null;
    const best = m.map((x) => x.replace(/\D/g, "")).sort((a, b) => b.length - a.length)[0];
    const n = Number(best);
    return Number.isFinite(n) ? n : null;
  }
  function adjustCount(base2, now, pressed0, pressedNow) {
    if (base2 == null || now == null) return now;
    if (now !== base2) return now;
    return Math.max(0, now + (pressedNow ? 1 : 0) - (pressed0 ? 1 : 0));
  }
  function isPressed(btn2) {
    const el = btn2?.closest?.("[aria-pressed]") || btn2;
    return el?.getAttribute?.("aria-pressed") === "true";
  }

  // src/behaviors/dislikeCount.js
  var BUTTON = "dislike-button-view-model button, #segmented-dislike-button button, ytm-slim-video-action-bar-renderer like-button-view-model + * button";
  var dislikeCount = {
    id: "dislikeCount",
    label: "Dislike-Anzahl (Return YouTube Dislike)",
    description: "Zeigt die Zahl der Dislikes neben dem Daumen nach unten. Die Video-ID wird dafür an returnyoutubedislikeapi.com geschickt (Dienst von Dritten, Schätzwert aus Nutzerdaten)",
    type: "toggle",
    default: false,
    start(ctx) {
      const cache5 = /* @__PURE__ */ new Map();
      let busy = false;
      let first = { id: "", pressed: false };
      const render3 = (v) => {
        const btn2 = document.querySelector(BUTTON);
        if (!btn2) return;
        let span = btn2.querySelector(".ytx-dislikes");
        if (!v) {
          if (span) {
            span.remove();
            btn2.style.removeProperty("width");
            btn2.style.removeProperty("padding");
          }
          return;
        }
        const pressed = isPressed(btn2);
        if (first.id !== ctx.nav.videoId) first = { id: ctx.nav.videoId, pressed };
        const text = formatCount(Math.max(0, v.dislikes + (pressed ? 1 : 0) - (first.pressed ? 1 : 0)), navigator.language);
        if (!span) {
          span = document.createElement("span");
          span.className = "ytx-dislikes";
          span.setAttribute("data-ytx-own", "");
          span.style.cssText = "margin-left:4px;font:500 14px/20px Roboto,Arial,sans-serif;color:inherit;pointer-events:none;white-space:nowrap";
          btn2.append(span);
          btn2.style.setProperty("width", "auto", "important");
          btn2.style.setProperty("padding", "0 8px", "important");
        }
        if (span.textContent !== text) span.textContent = text;
      };
      const tick2 = async () => {
        if (ctx.nav.page !== "watch") return;
        const id = ctx.nav.videoId;
        if (!id) return;
        if (!cache5.has(id) && !busy && hasGmRequest()) {
          busy = true;
          cache5.set(id, null);
          try {
            cache5.set(id, parseVotes(await gmJson(API + encodeURIComponent(id), { timeout: 8e3 })));
          } catch {
            cache5.set(id, null);
          }
          busy = false;
        }
        render3(cache5.get(id));
      };
      const t = setInterval(tick2, 1500);
      tick2();
      return () => {
        clearInterval(t);
        document.querySelectorAll(".ytx-dislikes").forEach((e) => e.remove());
      };
    },
    health: () => ({ status: hasGmRequest() ? "ok" : "warn", detail: hasGmRequest() ? "Anfragen über den Userscript-Manager möglich" : "GM_xmlhttpRequest fehlt" })
  };

  // src/behaviors/likeCount.js
  var BUTTON2 = "like-button-view-model button, #segmented-like-button button";
  var likeCount = {
    id: "likeCount",
    label: "Like-Anzahl am Daumen",
    description: "Zeigt die Zahl der Likes neben dem Daumen nach oben. Sie kommt aus der Beschriftung des Knopfs, es wird nichts nach außen geschickt",
    type: "toggle",
    default: true,
    start(ctx) {
      const clear2 = () => {
        document.querySelectorAll(".ytx-likes").forEach((span) => {
          const btn2 = span.closest("button");
          span.remove();
          if (btn2) {
            btn2.style.removeProperty("width");
            btn2.style.removeProperty("padding");
          }
        });
      };
      let first = { id: "", n: null, pressed: false };
      const tick2 = () => {
        if (ctx.nav.page !== "watch") return;
        const btn2 = document.querySelector(BUTTON2);
        if (!btn2) return;
        const own = btn2.querySelector(".yt-spec-button-shape-next__button-text-content, .ytSpecButtonShapeNextButtonTextContent");
        if (own && own.textContent.trim()) return clear2();
        const raw = likesFromLabel(btn2.getAttribute("aria-label"));
        const pressed = isPressed(btn2);
        if (first.id !== ctx.nav.videoId) first = { id: ctx.nav.videoId, n: raw, pressed };
        const n = adjustCount(first.n, raw, first.pressed, pressed);
        let span = btn2.querySelector(".ytx-likes");
        if (n == null) return span && clear2();
        const text = formatCount(n, navigator.language);
        if (!span) {
          span = document.createElement("span");
          span.className = "ytx-likes";
          span.setAttribute("data-ytx-own", "");
          span.style.cssText = "margin-left:4px;font:500 14px/20px Roboto,Arial,sans-serif;color:inherit;pointer-events:none;white-space:nowrap";
          btn2.append(span);
          btn2.style.setProperty("width", "auto", "important");
          btn2.style.setProperty("padding", "0 8px", "important");
        }
        if (span.textContent !== text) span.textContent = text;
      };
      const t = setInterval(tick2, 1500);
      tick2();
      return () => {
        clearInterval(t);
        clear2();
      };
    }
  };

  // src/core/ytResponses.js
  var listeners = /* @__PURE__ */ new Set();
  var hooked = false;
  function hook() {
    if (hooked) return;
    hooked = true;
    const w = pageWindow;
    const orig = w.fetch;
    if (typeof orig !== "function") return;
    w.fetch = function(...a) {
      const p = orig.apply(this, a);
      try {
        const url = String(a[0]?.url || a[0]);
        if (listeners.size && /\/youtubei\/v1\/(next|get_watch|browse|search)/.test(url)) {
          p.then((r) => r.clone().json()).then((j) => {
            for (const fn of listeners) {
              try {
                fn(j);
              } catch {
              }
            }
          }).catch(() => {
          });
        }
      } catch {
      }
      return p;
    };
  }
  function onYtResponse(fn) {
    hook();
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  // src/core/ytTypes.js
  var TYPE = /^[a-z][A-Za-z0-9]*(Renderer|ViewModel)$/;
  function collectTypes(obj, out = /* @__PURE__ */ new Map(), parent = "", depth = 0) {
    if (!obj || typeof obj !== "object" || depth > 80) return out;
    if (Array.isArray(obj)) {
      for (const x of obj) collectTypes(x, out, parent, depth + 1);
      return out;
    }
    for (const k in obj) {
      const v = obj[k];
      if (TYPE.test(k)) {
        if (!out.has(k)) out.set(k, parent);
        collectTypes(v, out, k, depth + 1);
      } else collectTypes(v, out, parent, depth + 1);
    }
    return out;
  }
  function siteOfHost(host2) {
    if (host2.startsWith("music.")) return "music";
    if (host2.startsWith("m.")) return "mobile";
    return "youtube";
  }

  // src/registry/knownTypes.js
  var KNOWN_TYPES = {
    youtube: [
      "aboutThisAdRenderer",
      "adAvatarViewModel",
      "adBadgeViewModel",
      "adButtonGroupViewModel",
      "adButtonHoverOverlayViewModel",
      "adButtonViewModel",
      "adDetailsLineViewModel",
      "adImageViewModel",
      "adSlotRenderer",
      "adsEngagementPanelContentRenderer",
      "animatedThumbnailOverlayViewModel",
      "autoplaySwitchButtonRenderer",
      "avatarStackViewModel",
      "avatarViewModel",
      "badgeViewModel",
      "basicContentViewModel",
      "bubbleHintRenderer",
      "buttonRenderer",
      "buttonViewModel",
      "cardCollectionRenderer",
      "cardRenderer",
      "channelThumbnailWithLinkRenderer",
      "chapterRenderer",
      "chipBarViewModel",
      "chipCloudChipRenderer",
      "chipCloudRenderer",
      "chipViewModel",
      "cinematicContainerRenderer",
      "collectionThumbnailViewModel",
      "commentImageAttachmentViewModel",
      "commentRepliesRenderer",
      "commentSimpleboxRenderer",
      "commentThreadRenderer",
      "commentViewModel",
      "commentsHeaderRenderer",
      "compactLandscapeNoButtonLayoutViewModel",
      "compositeVideoPrimaryInfoRenderer",
      "confirmDialogRenderer",
      "consentBumpV2Renderer",
      "contentMetadataViewModel",
      "continuationItemRenderer",
      "createRenderer",
      "decoratedAvatarViewModel",
      "decoratedPlayerBarRenderer",
      "defaultButtonViewModel",
      "desktopTopbarRenderer",
      "dialogHeaderViewModel",
      "dialogViewModel",
      "dislikeButtonViewModel",
      "downloadButtonRenderer",
      "downloadListItemViewModel",
      "dropdownItemRenderer",
      "dropdownRenderer",
      "emojiPickerCategoryButtonRenderer",
      "emojiPickerCategoryRenderer",
      "emojiPickerRenderer",
      "endScreenVideoRenderer",
      "engagementPanelSectionListRenderer",
      "engagementPanelTitleHeaderRenderer",
      "expandableMetadataRenderer",
      "expandableVideoDescriptionBodyRenderer",
      "factoidRenderer",
      "feedAdMetadataViewModel",
      "feedNudgeRenderer",
      "feedTabbedHeaderRenderer",
      "floatingButtonViewModel",
      "fusionSearchboxRenderer",
      "gridShelfViewModel",
      "guideCollapsibleEntryRenderer",
      "guideEntryRenderer",
      "guideSectionRenderer",
      "guideSigninPromoRenderer",
      "hintRenderer",
      "horizontalCardListRenderer",
      "hotkeyDialogRenderer",
      "hotkeyDialogSectionOptionRenderer",
      "hotkeyDialogSectionRenderer",
      "imageAttachmentViewModel",
      "inFeedAdLayoutRenderer",
      "infoCardIconRenderer",
      "itemSectionRenderer",
      "likeButtonViewModel",
      "linearLayoutViewModel",
      "listItemLikeCountViewModel",
      "listItemViewCountViewModel",
      "listItemViewModel",
      "listViewModel",
      "lockupAttachmentsViewModel",
      "lockupMetadataViewModel",
      "lockupViewModel",
      "macroMarkersListItemRenderer",
      "macroMarkersListRenderer",
      "mealbarPromoRenderer",
      "menuFlexibleItemRenderer",
      "menuNavigationItemRenderer",
      "menuPopupRenderer",
      "menuRenderer",
      "menuServiceItemDownloadRenderer",
      "menuServiceItemRenderer",
      "metadataBadgeRenderer",
      "metadataRowContainerRenderer",
      "microformatDataRenderer",
      "miniplayerRenderer",
      "modalWithTitleAndButtonRenderer",
      "movingThumbnailRenderer",
      "multiMarkersPlayerBarRenderer",
      "multiPageMenuRenderer",
      "notificationActionRenderer",
      "panelFooterViewModel",
      "playerAnnotationsExpandedRenderer",
      "playerCaptionsTracklistRenderer",
      "playerMicroformatRenderer",
      "playerOverlayAutoplayRenderer",
      "playerOverlayRenderer",
      "playerOverlayVideoDetailsRenderer",
      "quickActionsViewModel",
      "reelPlayerOverlayRenderer",
      "richGridRenderer",
      "richListHeaderRenderer",
      "richSectionRenderer",
      "searchFilterGroupRenderer",
      "searchFilterOptionsDialogRenderer",
      "searchFilterRenderer",
      "searchHeaderRenderer",
      "searchPyvRenderer",
      "searchSubMenuRenderer",
      "sectionHeaderViewModel",
      "sectionListRenderer",
      "segmentedLikeDislikeButtonViewModel",
      "sheetViewModel",
      "shortsLockupViewModel",
      "sideRailViewModel",
      "simpleCardTeaserRenderer",
      "sortFilterSubMenuRenderer",
      "speedmasterEduViewModel",
      "structuredDescriptionContentRenderer",
      "subscribeButtonRenderer",
      "subscriptionNotificationToggleButtonRenderer",
      "tabRenderer",
      "textViewModel",
      "thumbnailBadgeViewModel",
      "thumbnailBottomOverlayViewModel",
      "thumbnailHoverOverlayViewModel",
      "thumbnailOverlayBadgeViewModel",
      "thumbnailOverlayButtonViewModel",
      "thumbnailOverlayInlineUnplayableRenderer",
      "thumbnailOverlayLoadingPreviewRenderer",
      "thumbnailOverlayNowPlayingRenderer",
      "thumbnailOverlayResumePlaybackRenderer",
      "thumbnailOverlayTimeStatusRenderer",
      "thumbnailOverlayToggleButtonRenderer",
      "thumbnailViewModel",
      "toggleButtonRenderer",
      "toggleButtonViewModel",
      "toggledButtonViewModel",
      "tooltipViewModel",
      "topbarLogoRenderer",
      "topbarMenuButtonRenderer",
      "twoColumnBrowseResultsRenderer",
      "twoColumnSearchResultsRenderer",
      "unifiedSharePanelRenderer",
      "videoDescriptionHeaderRenderer",
      "videoDescriptionInfocardsSectionRenderer",
      "videoDescriptionTranscriptSectionRenderer",
      "videoDisplayCompactButtonGroupLayoutViewModel",
      "videoOwnerRenderer",
      "videoPrimaryInfoRenderer",
      "videoRenderer",
      "videoSecondaryInfoRenderer",
      "videoTitleHeaderViewModel",
      "videoViewCountRenderer",
      "viewCountFactoidRenderer",
      "voiceSearchDialogRenderer",
      "watchNextEndScreenRenderer"
    ],
    mobile: [
      "aboutThisAdRenderer",
      "actionCompanionAdRenderer",
      "adBadgeRenderer",
      "adBadgeViewModel",
      "adBreakServiceRenderer",
      "adDurationRemainingRenderer",
      "adHoverTextButtonRenderer",
      "adInfoRenderer",
      "adPlacementRenderer",
      "adPodIndexViewModel",
      "adPreviewRenderer",
      "adSlotRenderer",
      "attributionViewModel",
      "autoplaySwitchButtonRenderer",
      "avatarViewModel",
      "backgroundabilityRenderer",
      "backstageImageRenderer",
      "backstagePostRenderer",
      "backstagePostThreadRenderer",
      "badgeViewModel",
      "basicContentViewModel",
      "belowPlayerAdLayoutRenderer",
      "bkaEnforcementMessageViewModel",
      "buttonRenderer",
      "buttonViewModel",
      "cardCollectionRenderer",
      "cardRenderer",
      "cardViewModel",
      "carouselItemViewModel",
      "carouselTitleViewModel",
      "channelListSubMenuAvatarRenderer",
      "channelListSubMenuRenderer",
      "channelMetadataRenderer",
      "channelThumbnailWithLinkRenderer",
      "chapterRenderer",
      "chipBarViewModel",
      "chipCloudChipRenderer",
      "chipCloudRenderer",
      "chipDividerRenderer",
      "chipViewModel",
      "cinematicContainerRenderer",
      "collapsedRenderer",
      "collectionThumbnailViewModel",
      "commentActionButtonsRenderer",
      "commentTeaserCarouselItemViewModel",
      "commentsEntryPointTeaserViewModel",
      "compactChannelRenderer",
      "compactInfocardRenderer",
      "compactLinkRenderer",
      "compactPlaylistRenderer",
      "compactRadioRenderer",
      "compactVideoRenderer",
      "companionSlotRenderer",
      "confirmDialogRenderer",
      "consentBumpV2Renderer",
      "contentLoadingRenderer",
      "contentMetadataViewModel",
      "continuationItemRenderer",
      "decoratedAvatarViewModel",
      "decoratedPlayerBarRenderer",
      "defaultButtonViewModel",
      "descriptionPreviewViewModel",
      "dialogHeaderViewModel",
      "dialogViewModel",
      "dislikeButtonViewModel",
      "dividerViewModel",
      "dropdownItemRenderer",
      "dropdownRenderer",
      "dynamicTextViewModel",
      "elementRenderer",
      "embeddedPlayerOverlayVideoDetailsCollapsedRenderer",
      "embeddedPlayerOverlayVideoDetailsExpandedRenderer",
      "embeddedPlayerOverlayVideoDetailsRenderer",
      "endScreenPlaylistRenderer",
      "endScreenVideoRenderer",
      "endscreenElementRenderer",
      "endscreenRenderer",
      "engagementPanelSectionListRenderer",
      "engagementPanelTitleHeaderRenderer",
      "expandableVideoDescriptionBodyRenderer",
      "expandedRenderer",
      "factoidRenderer",
      "feedFilterChipBarRenderer",
      "feedNudgeRenderer",
      "feedTabbedHeaderRenderer",
      "flexibleActionsViewModel",
      "floatingButtonViewModel",
      "fullscreenEngagementActionBarRenderer",
      "fullscreenEngagementActionBarSaveButtonRenderer",
      "fullscreenEngagementOverlayRenderer",
      "fullscreenRelatedVideosEntryPointViewModel",
      "ghostGridViewModel",
      "gridShelfViewModel",
      "heatMarkerRenderer",
      "heatmapRenderer",
      "heroCardBackgroundViewModel",
      "heroCardBodyViewModel",
      "heroPlaylistThumbnailRenderer",
      "horizontalCardListRenderer",
      "inPlayerAdLayoutRenderer",
      "infoCardIconRenderer",
      "infoPanelContainerRenderer",
      "infoPanelContentRenderer",
      "instreamAdPlayerOverlayRenderer",
      "instreamVideoAdRenderer",
      "itemSectionHeaderRenderer",
      "itemSectionRenderer",
      "likeButtonRenderer",
      "likeButtonViewModel",
      "linearLayoutViewModel",
      "listItemLikeCountViewModel",
      "listItemViewModel",
      "listViewModel",
      "lockupMetadataViewModel",
      "lockupViewModel",
      "logoViewModel",
      "macroMarkersListItemRenderer",
      "macroMarkersListRenderer",
      "mediaLockupRenderer",
      "menuNavigationItemRenderer",
      "menuRenderer",
      "menuServiceItemRenderer",
      "metadataBadgeRenderer",
      "microformatDataRenderer",
      "mobileTopbarRenderer",
      "modalWithTitleAndButtonRenderer",
      "moreDrawerViewModel",
      "movingThumbnailRenderer",
      "multiMarkersPlayerBarRenderer",
      "multiPageMenuRenderer",
      "multiPageMenuSectionRenderer",
      "navigationItemViewModel",
      "notificationActionRenderer",
      "notificationMultiActionRenderer",
      "notificationTextRenderer",
      "pageHeaderRenderer",
      "pageHeaderViewModel",
      "panelContentRenderer",
      "panelHeaderViewModel",
      "pivotBarItemRenderer",
      "pivotBarRenderer",
      "playerAnnotationsExpandedRenderer",
      "playerBytesAdLayoutRenderer",
      "playerBytesSequentialLayoutRenderer",
      "playerCaptionsTracklistRenderer",
      "playerLegacyDesktopWatchAdsRenderer",
      "playerMicroformatRenderer",
      "playerOverlayAutoplayRenderer",
      "playerOverlayRenderer",
      "playerOverlayVideoDetailsRenderer",
      "playerStoryboardSpecRenderer",
      "playlistBylineRenderer",
      "playlistCardRenderer",
      "playlistCustomThumbnailRenderer",
      "playlistHeaderRenderer",
      "playlistInfoCardContentRenderer",
      "playlistThumbnailOverlayRenderer",
      "playlistVideoListRenderer",
      "playlistVideoRenderer",
      "playlistVideoThumbnailRenderer",
      "postMultiImageRenderer",
      "preskipRenderer",
      "privacyTosFooterRenderer",
      "privacyTosViewModel",
      "quickActionsViewModel",
      "reelPlayerOverlayRenderer",
      "reelShelfRenderer",
      "relatedChipCloudRenderer",
      "richGridRenderer",
      "richItemRenderer",
      "richListHeaderRenderer",
      "richSectionRenderer",
      "searchBarEntryPointViewModel",
      "searchFilterGroupRenderer",
      "searchFilterRenderer",
      "searchSubMenuRenderer",
      "sectionHeaderViewModel",
      "sectionListRenderer",
      "segmentedLikeDislikeButtonViewModel",
      "sentimentFactoidRenderer",
      "sheetViewModel",
      "shortsLockupViewModel",
      "simpleCardTeaserRenderer",
      "simpleMenuHeaderRenderer",
      "singleColumnBrowseResultsRenderer",
      "skipAdRenderer",
      "skipButtonRenderer",
      "skipOrPreviewRenderer",
      "skippableRenderer",
      "slimMetadataButtonRenderer",
      "slimMetadataToggleButtonRenderer",
      "slimOwnerRenderer",
      "slimVideoActionBarRenderer",
      "slimVideoInformationRenderer",
      "slimVideoMetadataSectionRenderer",
      "standaloneCollectionBadgeRenderer",
      "structuredDescriptionContentRenderer",
      "structuredDescriptionVideoLockupRenderer",
      "subscribeButtonRenderer",
      "subscribeButtonViewModel",
      "tabRenderer",
      "thumbnailBadgeViewModel",
      "thumbnailBottomOverlayViewModel",
      "thumbnailOverlayBadgeViewModel",
      "thumbnailOverlayBottomPanelRenderer",
      "thumbnailOverlayProgressBarViewModel",
      "thumbnailOverlayResumePlaybackRenderer",
      "thumbnailOverlaySidePanelRenderer",
      "thumbnailOverlayTimeStatusRenderer",
      "thumbnailRenderer",
      "thumbnailViewModel",
      "timedMarkerDecorationRenderer",
      "toggleButtonRenderer",
      "toggleButtonViewModel",
      "toggledButtonViewModel",
      "topbarLogoRenderer",
      "topbarMenuButtonRenderer",
      "videoBadgeViewModel",
      "videoCardRenderer",
      "videoDescriptionHeaderRenderer",
      "videoDescriptionInfocardsSectionRenderer",
      "videoInfoCardContentRenderer",
      "videoMetadataCarouselViewModel",
      "videoMetadataViewModel",
      "videoSubtitleViewModel",
      "videoTitleHeaderViewModel",
      "videoWithContextRenderer",
      "visitAdvertiserRenderer",
      "voiceSearchDialogRenderer",
      "watchNextEndScreenRenderer",
      "watchOnYoutubeButtonViewModel",
      "youThereRenderer"
    ],
    music: [
      "aboutThisAdRenderer",
      "adBadgeRenderer",
      "adBreakServiceRenderer",
      "adDurationRemainingRenderer",
      "adHoverTextButtonRenderer",
      "adInfoRenderer",
      "adPlacementRenderer",
      "adPreviewRenderer",
      "adSlotRenderer",
      "audioOnlyPlayabilityRenderer",
      "automixPlaylistVideoRenderer",
      "automixPreviewVideoRenderer",
      "browserMediaSessionRenderer",
      "buttonRenderer",
      "buttonViewModel",
      "cardCollectionRenderer",
      "cardRenderer",
      "chipCloudChipRenderer",
      "chipCloudRenderer",
      "compactLinkRenderer",
      "confirmDialogRenderer",
      "counterpartRenderer",
      "defaultButtonViewModel",
      "dialogHeaderViewModel",
      "dialogViewModel",
      "dislikeButtonViewModel",
      "endscreenElementRenderer",
      "endscreenRenderer",
      "gridRenderer",
      "guideEntryRenderer",
      "guideSectionRenderer",
      "guideSigninPromoRenderer",
      "inPlayerAdLayoutRenderer",
      "infoCardIconRenderer",
      "instreamAdPlayerOverlayRenderer",
      "instreamVideoAdRenderer",
      "likeButtonRenderer",
      "likeButtonViewModel",
      "menuNavigationItemRenderer",
      "menuRenderer",
      "menuServiceItemDownloadRenderer",
      "menuServiceItemRenderer",
      "microformatDataRenderer",
      "miniplayerRenderer",
      "modalWithTitleAndButtonRenderer",
      "multiPageMenuRenderer",
      "multiPageMenuSectionRenderer",
      "musicCarouselShelfBasicHeaderRenderer",
      "musicCarouselShelfRenderer",
      "musicCustomIndexColumnRenderer",
      "musicInlineBadgeRenderer",
      "musicItemThumbnailOverlayRenderer",
      "musicMenuTitleRenderer",
      "musicMultiSelectMenuItemRenderer",
      "musicMultiSelectMenuRenderer",
      "musicNavigationButtonRenderer",
      "musicPlayButtonRenderer",
      "musicQueueHeaderRenderer",
      "musicQueueRenderer",
      "musicResponsiveListItemFlexColumnRenderer",
      "musicResponsiveListItemRenderer",
      "musicSideAlignedItemRenderer",
      "musicSortFilterButtonRenderer",
      "musicTastebuilderShelfRenderer",
      "musicTastebuilderShelfThumbnailRenderer",
      "musicThumbnailRenderer",
      "musicTwoRowItemRenderer",
      "notificationActionRenderer",
      "notificationTextRenderer",
      "optionSelectableItemRenderer",
      "optionsRenderer",
      "panelFooterViewModel",
      "playerAnnotationsExpandedRenderer",
      "playerBytesAdLayoutRenderer",
      "playerCaptionsTracklistRenderer",
      "playerLegacyDesktopWatchAdsRenderer",
      "playerOverlayRenderer",
      "playerStoryboardSpecRenderer",
      "playlistInfoCardContentRenderer",
      "playlistPanelRenderer",
      "playlistPanelVideoRenderer",
      "playlistPanelVideoWrapperRenderer",
      "primaryRenderer",
      "radioButtonGroupViewModel",
      "radioButtonItemViewModel",
      "reportFormModalRenderer",
      "sectionListRenderer",
      "segmentedLikeDislikeButtonViewModel",
      "simpleAdBadgeRenderer",
      "simpleCardButtonRenderer",
      "simpleCardContentRenderer",
      "simpleCardTeaserRenderer",
      "singleColumnBrowseResultsRenderer",
      "singleColumnMusicWatchNextResultsRenderer",
      "skipOrPreviewRenderer",
      "subscribeButtonRenderer",
      "tabRenderer",
      "tabbedRenderer",
      "thumbnailOverlayTimeStatusRenderer",
      "thumbnailRenderer",
      "toggleButtonRenderer",
      "toggleButtonViewModel",
      "toggleMenuServiceItemRenderer",
      "toggledButtonViewModel",
      "videoActionBarViewModel",
      "visitAdvertiserRenderer",
      "watchNextTabbedResultsRenderer"
    ]
  };

  // src/registry/music/initialData.js
  var RE = /initialData\.push\(\{path: '((?:\\.|[^'])*)', params: JSON\.parse\('((?:\\.|[^'])*)'\), data: '((?:\\.|[^'])*)'\}\)/g;
  var SIMPLE = { n: "\n", r: "\r", t: "	", b: "\b", f: "\f", v: "\v", 0: "\0" };
  function unescapeJs(s2) {
    return s2.replace(/\\(x[0-9a-fA-F]{2}|u[0-9a-fA-F]{4}|[\s\S])/g, (_, e) => {
      if (e[0] === "x" && e.length === 3) return String.fromCharCode(parseInt(e.slice(1), 16));
      if (e[0] === "u" && e.length === 5) return String.fromCharCode(parseInt(e.slice(1), 16));
      return SIMPLE[e] ?? e;
    });
  }
  function extractInitialData(html) {
    const out = [];
    RE.lastIndex = 0;
    let m;
    while (m = RE.exec(html)) {
      try {
        out.push({ path: unescapeJs(m[1]), params: JSON.parse(unescapeJs(m[2])), data: JSON.parse(unescapeJs(m[3])) });
      } catch (e) {
        out.push({ path: null, error: e.message });
      }
    }
    return out;
  }
  function mainData(html) {
    const blocks = extractInitialData(html);
    const main = blocks.find((b) => b.path && b.path !== "/guide");
    return main ? { path: main.path, params: main.params, data: main.data } : null;
  }

  // src/behaviors/typeRadar.js
  var KEY = "ytx.newTypes";
  var MAX2 = 200;
  var site = "";
  var known2 = /* @__PURE__ */ new Set();
  function init() {
    if (site) return;
    site = siteOfHost(location.hostname);
    known2 = new Set(KNOWN_TYPES[site] || []);
  }
  var seen = /* @__PURE__ */ new Map();
  function load() {
    try {
      const v = JSON.parse(localStorage.getItem(KEY) || "{}");
      return v && typeof v === "object" ? v : {};
    } catch {
      return {};
    }
  }
  var saved = null;
  var timer = 0;
  function remember(types) {
    init();
    saved ||= load();
    let changed = false;
    for (const [name, parent] of types) {
      if (!seen.has(name)) seen.set(name, parent);
      if (known2.has(name)) continue;
      const e = saved[name];
      if (e) {
        e.n++;
        e.last = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      } else if (Object.keys(saved).length < MAX2) {
        saved[name] = { first: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), last: (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), parent, page: location.pathname, n: 1 };
      }
      changed = true;
    }
    if (changed && !timer) {
      timer = setTimeout(() => {
        timer = 0;
        try {
          localStorage.setItem(KEY, JSON.stringify(saved));
        } catch {
        }
      }, 2e3);
    }
  }
  function newTypes() {
    init();
    saved ||= load();
    return Object.entries(saved).filter(([name]) => !known2.has(name)).map(([name, e]) => ({ name, ...e })).sort((a, b) => a.first < b.first ? 1 : -1);
  }
  function scanInitial() {
    init();
    const w = pageWindow;
    const out = /* @__PURE__ */ new Map();
    collectTypes(w.ytInitialData, out);
    collectTypes(w.ytInitialPlayerResponse, out);
    if (site === "music") {
      for (const s2 of document.scripts) {
        if (s2.src || !s2.textContent.includes("initialData.push")) continue;
        for (const b of extractInitialData(s2.textContent)) collectTypes(b.data, out);
      }
    }
    remember(out);
  }
  var typeRadar = {
    id: "typeRadar",
    label: "Neue YouTube-Bausteine erkennen",
    description: "Merkt sich, wenn YouTube Seitenteile ausliefert, die ytx noch nicht kennt (neue Regale, Werbeformen, Umbauten). Zu sehen unter Diagnose",
    type: "toggle",
    default: true,
    start() {
      pageWindow.__ytxTypes = () => Object.fromEntries(seen);
      const t = setTimeout(scanInitial, 1500);
      const off = onYtResponse((j) => remember(collectTypes(j)));
      return () => {
        clearTimeout(t);
        off();
      };
    },
    health() {
      const list = newTypes();
      if (!list.length) return { status: "ok", detail: `${seen.size} Bausteine gesehen, alle bekannt` };
      return { status: "warn", detail: `${list.length} neue: ${list.slice(0, 8).map((e) => `${e.name} (in ${e.parent || "?"}, seit ${e.first})`).join(", ")}${list.length > 8 ? " …" : ""}` };
    }
  };

  // src/core/config.js
  var SCHEMA = 3;
  var SITE_KEYS = ["youtube", "music", "mobile"];
  function defaultFilters() {
    return {
      enabled: false,
      mode: "dim",
      pages: ["home", "subscriptions", "search", "watch"],
      shorts: false,
      live: false,
      channels: { block: [], allowOnly: [] },
      title: { keywords: [], regex: [], caseSensitive: false },
      duration: { minSec: null, maxSec: null },
      age: { maxDays: null },
      watched: { hide: false, minPercent: 90 }
    };
  }
  function emptySection(def) {
    const out = {
      display: {},
      vars: { theme: "" },
      layout: { presets: {}, order: {}, topbar: "", zones: null },
      behavior: {},
      features: {}
    };
    if (def?.filters) out.filters = defaultFilters();
    return out;
  }
  var isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
  var strList = (x) => Array.isArray(x) ? x.map((s2) => String(s2).trim()).filter(Boolean) : [];
  var numOrNull = (x) => x === "" || x === null || x === void 0 || !isFinite(Number(x)) ? null : Number(x);
  function splitLegacy(raw) {
    if (!isObj(raw)) return {};
    if (SITE_KEYS.some((k) => isObj(raw[k]))) return raw;
    if (["display", "vars", "layout", "behavior", "filters", "features"].some((k) => k in raw)) return { youtube: raw };
    return {};
  }
  function normalize(raw, def) {
    const src2 = isObj(raw) ? raw : {};
    const cfg = emptySection(def);
    const look = def.look;
    const presets = def.presets;
    if (isObj(src2.display)) {
      for (const [id, mode] of Object.entries(src2.display)) {
        const t = def.targetById[id];
        if (t && t.modes.includes(mode) && mode !== "show") cfg.display[id] = mode;
      }
    }
    if (isObj(src2.vars)) {
      if (look.themes.some((t) => t.id === src2.vars.theme)) cfg.vars.theme = src2.vars.theme;
      for (const [id, v] of Object.entries(src2.vars)) {
        if (id === "theme") continue;
        const c = look.controlById[id];
        if (!c || v === "" || v === null || v === void 0) continue;
        if (c.type === "range") {
          const n = Number(v);
          if (isFinite(n)) cfg.vars[id] = Math.min(c.max, Math.max(c.min, n));
        } else if (c.type === "color") {
          if (/^#[0-9a-f]{3,8}$/i.test(v)) cfg.vars[id] = v;
        } else if (c.type === "select") {
          if (c.options.some(([val]) => val === v)) cfg.vars[id] = v;
        }
      }
    }
    if (isObj(src2.layout)) {
      if (isObj(src2.layout.presets)) {
        for (const [page, id] of Object.entries(src2.layout.presets)) {
          const p = presets.presetById[id];
          if (p && p.pages.includes(page)) cfg.layout.presets[page] = id;
        }
      }
      if (isObj(src2.layout.order)) {
        for (const [gid, list] of Object.entries(src2.layout.order)) {
          const g = presets.orderGroups[gid];
          if (!g) continue;
          const known3 = new Set(g.items.map(([id]) => id));
          const clean = strList(list).filter((id) => known3.has(id));
          if (clean.length) cfg.layout.order[gid] = [...new Set(clean)];
        }
      }
      if (presets.topbarModes.some(([v]) => v === src2.layout.topbar)) cfg.layout.topbar = src2.layout.topbar;
      if (isObj(src2.layout.zones)) cfg.layout.zones = src2.layout.zones;
    }
    if (isObj(src2.behavior)) {
      for (const [id, v] of Object.entries(src2.behavior)) {
        const b = def.behaviorById[id];
        if (!b) continue;
        if (b.type === "toggle") cfg.behavior[id] = !!v;
        else if (b.type === "select" && b.options.some(([val]) => val === v)) cfg.behavior[id] = v;
        else if (b.type === "textarea") cfg.behavior[id] = String(v ?? "");
      }
    }
    if (def.filters && isObj(src2.filters)) {
      const f = src2.filters;
      const d = cfg.filters;
      d.enabled = !!f.enabled;
      if (["dim", "collapse", "hide"].includes(f.mode)) d.mode = f.mode;
      if (Array.isArray(f.pages)) d.pages = strList(f.pages);
      d.shorts = !!f.shorts;
      d.live = !!f.live;
      d.channels.block = strList(f.channels?.block);
      d.channels.allowOnly = strList(f.channels?.allowOnly);
      d.title.keywords = strList(f.title?.keywords);
      d.title.regex = strList(f.title?.regex);
      d.title.caseSensitive = !!f.title?.caseSensitive;
      d.duration.minSec = numOrNull(f.duration?.minSec);
      d.duration.maxSec = numOrNull(f.duration?.maxSec);
      d.age.maxDays = numOrNull(f.age?.maxDays);
      d.watched.hide = !!f.watched?.hide;
      d.watched.minPercent = numOrNull(f.watched?.minPercent) ?? 90;
    }
    const srcFeatures = isObj(src2.features) ? src2.features : {};
    for (const m of def.features) {
      const s2 = isObj(srcFeatures[m.id]) ? srcFeatures[m.id] : {};
      const out = { enabled: !!s2.enabled };
      for (const [key2, sd] of Object.entries(m.settings || {})) out[key2] = normalizeSetting(sd, s2[key2]);
      cfg.features[m.id] = out;
    }
    return cfg;
  }
  function normalizeProfile(raw, sites2) {
    const split = splitLegacy(raw);
    const out = { schema: SCHEMA };
    for (const key2 of SITE_KEYS) out[key2] = normalize(split[key2], sites2[key2]);
    return out;
  }
  function normalizeSetting(def, v) {
    switch (def.type) {
      case "toggle":
        return v === void 0 ? !!def.default : !!v;
      case "select":
        return def.options.some(([val]) => val === v) ? v : def.default;
      case "multi": {
        const allowed = new Set(def.options.map(([val]) => val));
        return Array.isArray(v) ? v.filter((x) => allowed.has(x)) : def.default.slice();
      }
      case "range": {
        const n = Number(v);
        return isFinite(n) && v !== null && v !== "" ? Math.min(def.max, Math.max(def.min, n)) : def.default;
      }
      case "text":
        return typeof v === "string" ? v : def.default;
      default:
        return v ?? def.default;
    }
  }

  // src/profiles/youtube.js
  var H = "hide";
  var C = "collapse";
  var tidyDisplay = {
    "guide.shorts": H,
    "guide.explore": H,
    "guide.moreYT": H,
    "guide.footer": H,
    "top.create": H,
    "top.voice": H,
    "home.shortsShelf": H,
    "home.chips": H,
    "home.shelves": H,
    "home.banner": H,
    "home.posts": H,
    "watch.sidebar": C,
    "watch.comments": C,
    "watch.shortsShelf": H,
    "watch.merch": H,
    "watch.ads": H,
    "watch.ambient": H,
    "watch.infoCards": H,
    "watch.btn.download": H,
    "watch.btn.clip": H,
    "watch.btn.thanks": H,
    "watch.btn.ask": H,
    "watch.btn.join": H,
    "player.endscreen": H,
    "player.cards": H,
    "player.pauseOverlay": H,
    "player.paidPromo": H,
    "player.watermark": H,
    "player.btn.cast": H,
    "thumb.hoverPreview": H,
    "search.shorts": H,
    "search.peopleAlsoSearch": H,
    "search.shelves": H,
    "search.ads": H,
    "channel.shortsTab": H,
    "channel.shortsShelf": H,
    "subs.shorts": H
  };
  var tidyFeatures = {
    "transcript.copy": { enabled: true },
    "watch.copyInfo": { enabled: true },
    "playlist.duration": { enabled: true },
    "playlist.search": { enabled: true },
    "subs.groups": { enabled: true },
    "watch.time": { enabled: true },
    "playlist.dimWatched": { enabled: false },
    "playlist.sort": { enabled: true },
    "player.endsAt": { enabled: true },
    "watch.publishDate": { enabled: true },
    "thumb.progressBadge": { enabled: true },
    "ui.proxyButtons": { enabled: false }
  };
  var templates = [
    {
      id: "youtube",
      name: "YouTube (Original)",
      description: "Nichts verändert. Zum Vergleichen und als Notausgang",
      config: () => ({})
    },
    {
      id: "aufgeraeumt",
      name: "Aufgeräumt",
      description: "Shorts und Ablenkungen weg, nützliche Features an",
      config: () => ({
        display: { ...tidyDisplay },
        behavior: { shortsRedirect: true, autoplayOff: true, channelTrailerPause: true },
        filters: { enabled: true, mode: "dim", shorts: true, pages: ["home", "subscriptions", "search", "watch"] },
        features: structuredClone(tidyFeatures)
      })
    },
    {
      id: "fokus",
      name: "Fokus",
      description: "Radikal: keine Startseite, keine Empfehlungen, keine Thumbnails",
      config: () => ({
        display: {
          ...tidyDisplay,
          "guide.subs": C,
          "top.notifications": H,
          "home.feedAll": H,
          "watch.sidebar": H,
          "watch.comments": H,
          "watch.chat": C,
          "watch.btn.likeCount": H,
          "player.btn.autoplay": H,
          "thumb.image": H
        },
        layout: { presets: { watch: "focus", subscriptions: "list" } },
        behavior: { shortsRedirect: true, autoplayOff: true, channelTrailerPause: true, homeRedirect: "/feed/subscriptions" },
        filters: { enabled: true, mode: "hide", shorts: true, pages: ["home", "subscriptions", "search", "watch", "channel"] },
        features: structuredClone(tidyFeatures)
      })
    }
  ];
  var templateById = Object.fromEntries(templates.map((t) => [t.id, t]));
  var DEFAULT_ACTIVE = "aufgeraeumt";

  // src/profiles/music.js
  var H2 = "hide";
  var C2 = "collapse";
  var tidyDisplay2 = {
    "m.guide.samples": H2,
    "m.guide.upgrade": H2,
    "m.guide.signin": H2,
    "m.promo.mealbar": H2,
    "m.promo.background": H2,
    "m.promo.upsell": H2,
    "m.home.podcastChip": H2,
    "m.home.podcasts": H2,
    "m.home.samplesShelf": H2,
    "m.explore.podcasts": H2,
    "m.search.podcasts": C2,
    "m.search.profiles": H2,
    "m.nav.openApp": H2
  };
  var tidyFeatures2 = {
    "m.history": { enabled: true },
    "m.favorites": { enabled: true },
    "m.hub": { enabled: true },
    "m.releases": { enabled: true },
    "m.weekly": { enabled: true },
    "m.smartQueue": { enabled: true },
    "m.queueInfo": { enabled: true },
    "m.lyrics": { enabled: true },
    "m.sleepTimer": { enabled: true },
    "m.audio": { enabled: false }
  };
  var musicTemplates = {
    youtube: () => ({}),
    aufgeraeumt: () => ({
      display: { ...tidyDisplay2 },
      behavior: { "m.stillThere": true },
      features: structuredClone(tidyFeatures2)
    }),
    fokus: () => ({
      display: {
        ...tidyDisplay2,
        "m.guide.explore": H2,
        "m.home.chips": H2,
        "m.home.videos": H2,
        "m.home.playlists": C2,
        "m.home.background": H2,
        "m.player.comments": H2,
        "m.player.related": H2,
        "m.search.videos": C2
      },
      behavior: { "m.stillThere": true, "m.closePromoDialogs": true },
      features: { ...structuredClone(tidyFeatures2), "m.audio": { enabled: true, preferAudio: true } }
    })
  };

  // src/profiles/mobile.js
  var H3 = "hide";
  var C3 = "collapse";
  var tidyDisplay3 = {
    "mb.pivot.shorts": H3,
    "mb.pivot.create": H3,
    "mb.top.openApp": H3,
    "mb.home.shorts": H3,
    "mb.games": H3,
    "mb.home.posts": H3,
    "mb.home.nudge": H3,
    "mb.watch.shorts": H3,
    "mb.watch.carousel": H3,
    "mb.watch.endscreen": H3,
    "mb.search.shorts": H3,
    "mb.infoPanel": H3,
    "mb.search.shelves": C3,
    "mb.channel.shortsTab": H3,
    "mb.channel.shorts": H3,
    "mb.subs.shorts": H3,
    "mb.ads": H3,
    "mb.premiumPromo": H3
  };
  var tidyFeatures3 = {
    "transcript.copy": { enabled: true },
    "watch.copyInfo": { enabled: true },
    "playlist.duration": { enabled: true },
    "playlist.search": { enabled: true },
    "playlist.sort": { enabled: true },
    "playlist.dimWatched": { enabled: false },
    "subs.groups": { enabled: true },
    "watch.time": { enabled: true },
    "player.endsAt": { enabled: true },
    "watch.publishDate": { enabled: true },
    "thumb.progressBadge": { enabled: true }
  };
  var mobileTemplates = {
    youtube: () => ({ display: { "mb.pivot.shorts": H3 } }),
    aufgeraeumt: () => ({
      display: { ...tidyDisplay3 },
      behavior: { shortsRedirect: true, autoplayOff: true, channelTrailerPause: true, swipeDownBack: true },
      filters: { enabled: true, mode: "dim", shorts: true, pages: ["home", "subscriptions", "search", "watch"] },
      features: structuredClone(tidyFeatures3)
    }),
    fokus: () => ({
      display: { ...tidyDisplay3, "mb.home.feed": H3, "mb.home.sections": H3, "mb.home.chips": H3, "mb.watch.related": C3, "mb.watch.comments": C3 },
      behavior: { shortsRedirect: true, autoplayOff: true, channelTrailerPause: true, swipeDownBack: true, homeRedirect: "/feed/subscriptions" },
      filters: { enabled: true, mode: "hide", shorts: true, pages: ["home", "subscriptions", "search", "watch", "channel"] },
      features: structuredClone(tidyFeatures3)
    })
  };

  // src/profiles/index.js
  var templates2 = templates.map((t) => ({
    ...t,
    config: () => ({ schema: SCHEMA, youtube: t.config(), music: musicTemplates[t.id]?.() || {}, mobile: mobileTemplates[t.id]?.() || {} })
  }));
  var templateById2 = Object.fromEntries(templates2.map((t) => [t.id, t]));

  // src/core/merge.js
  var isObj2 = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
  var same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
  function merge3(base2, ours, theirs) {
    if (same(ours, base2)) return theirs;
    if (same(theirs, base2)) return ours;
    if (isObj2(ours) && isObj2(theirs)) {
      const b = isObj2(base2) ? base2 : {};
      const out = {};
      for (const k of /* @__PURE__ */ new Set([...Object.keys(ours), ...Object.keys(theirs)])) {
        const v = merge3(b[k], ours[k], theirs[k]);
        if (v !== void 0) out[k] = v;
      }
      return out;
    }
    return ours;
  }

  // src/core/store.js
  var KEY2 = "ytx.store";
  var STATE_KEY = "ytx.state";
  var hasGM = () => typeof GM_getValue === "function" && typeof GM_setValue === "function";
  function readRaw(key2) {
    try {
      if (hasGM()) {
        const v = GM_getValue(key2, null);
        if (v != null) return typeof v === "string" ? JSON.parse(v) : v;
      }
    } catch (e) {
      log.warn("GM_getValue", e);
    }
    try {
      const v = localStorage.getItem(key2);
      return v ? JSON.parse(v) : null;
    } catch {
      return null;
    }
  }
  function writeRaw(key2, value) {
    const json = JSON.stringify(value);
    try {
      if (hasGM()) {
        GM_setValue(key2, json);
        return;
      }
    } catch (e) {
      log.warn("GM_setValue", e);
    }
    try {
      localStorage.setItem(key2, json);
    } catch (e) {
      log.warn("localStorage", e);
    }
  }
  function slug(name) {
    return String(name).toLowerCase().replace(/[äöü]/g, (c) => ({ ä: "ae", ö: "oe", ü: "ue" })[c]).replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "profil";
  }
  var defaultSettings = () => ({ hotkeys: {}, panelButton: true, panelTab: "display", linkLook: true });
  function freshData() {
    const profiles = {};
    for (const t of templates2) profiles[t.id] = { name: t.name, template: t.id, config: t.config() };
    return { schema: SCHEMA, active: DEFAULT_ACTIVE, profiles, settings: defaultSettings(), buckets: {}, migrations: MIGRATIONS.map(([id]) => id) };
  }
  var MIGRATIONS = [
    [
      "schema-3-sites",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          const split = splitLegacy(p.config);
          p.config = { schema: SCHEMA, ...split };
          const t = templateById2[p.template];
          if (!p.config.music && t) p.config.music = t.config().music;
        }
        d.schema = SCHEMA;
      }
    ],
    [
      "thumbs-color-default",
      (d) => {
        const p = d.profiles.aufgeraeumt;
        const disp = p?.config?.youtube?.display;
        if (p?.template === "aufgeraeumt" && disp?.["thumb.image"] === "dim") delete disp["thumb.image"];
      }
    ],
    [
      // neue features in bestehenden profilen einschalten, ausser im original profil
      "playlist-search-on",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          if (p.template === "youtube" || !p.config?.youtube) continue;
          const f = p.config.youtube.features ||= {};
          if (!f["playlist.search"]) f["playlist.search"] = { enabled: true };
        }
      }
    ],
    [
      "groups-watchtime-weekly-on",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          if (p.template === "youtube") continue;
          if (p.config?.youtube) {
            const f = p.config.youtube.features ||= {};
            f["subs.groups"] ||= { enabled: true };
            f["watch.time"] ||= { enabled: true };
          }
          if (p.config?.music) {
            const f = p.config.music.features ||= {};
            f["m.weekly"] ||= { enabled: true };
          }
        }
      }
    ],
    [
      // mobil abschnitt fuer bestehende profile aus der vorlage
      "mobile-section",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          if (!p.config || p.config.mobile) continue;
          const t = templateById2[p.template] || templateById2.aufgeraeumt;
          p.config.mobile = p.template === "youtube" ? {} : t.config().mobile;
        }
      }
    ],
    [
      "mobile-open-app-hidden",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          const m = p.config?.mobile;
          if (!m || p.template === "youtube") continue;
          m.display ||= {};
          if (!("mb.top.openApp" in m.display)) m.display["mb.top.openApp"] = "hide";
        }
      }
    ],
    [
      "transcript-menu-item",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          const f = p.config?.youtube?.features?.["transcript.copy"];
          if (Array.isArray(f?.placement) && !f.placement.includes("menu")) f.placement.push("menu");
        }
      }
    ],
    [
      // handy bekommt die features vom rechner, bestehende profile schalten sie wie die vorlage ein
      "mobile-desktop-features",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          const m = p.config?.mobile;
          if (!m || p.template === "youtube") continue;
          const f = m.features ||= {};
          for (const [id, v] of Object.entries(tidyFeatures3)) if (!f[id]) f[id] = { ...v };
          const b = m.behavior ||= {};
          if (!("autoplayOff" in b)) b.autoplayOff = true;
          if (!("channelTrailerPause" in b)) b.channelTrailerPause = true;
        }
      }
    ],
    [
      "mobile-swipe-down-back",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          const m = p.config?.mobile;
          if (!m || p.template === "youtube") continue;
          const b = m.behavior ||= {};
          if (!("swipeDownBack" in b)) b.swipeDownBack = true;
        }
      }
    ],
    [
      "music-open-app-hidden",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          const m = p.config?.music;
          if (!m || p.template === "youtube") continue;
          m.display ||= {};
          if (!("m.nav.openApp" in m.display)) m.display["m.nav.openApp"] = "hide";
        }
      }
    ],
    [
      "music-sleep-timer-on",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          if (p.template === "youtube" || !p.config?.music) continue;
          const f = p.config.music.features ||= {};
          f["m.sleepTimer"] ||= { enabled: true };
        }
      }
    ],
    [
      // theme und farben gelten fuer youtube und music gemeinsam, wer es ausdruecklich ausgeschaltet hat behaelt das
      "link-look-default-on",
      (d) => {
        d.settings ||= {};
        if (!("linkLook" in d.settings)) d.settings.linkLook = true;
      }
    ],
    [
      "mobile-app-fullscreen",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          const m = p.config?.mobile;
          if (!m || p.template === "youtube") continue;
          const b = m.behavior ||= {};
          if (!("appFullscreen" in b)) b.appFullscreen = true;
          if (!("keepPlaying" in b) && !("m.keepPlaying" in (p.config?.music?.behavior || {}))) (p.config.music ||= {}).behavior = { ...p.config.music.behavior || {}, "m.keepPlaying": true };
        }
      }
    ],
    [
      "mobile-info-panel-shorts-pivot",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          const m = p.config?.mobile;
          if (!m || p.template === "youtube") continue;
          m.display ||= {};
          if (!("mb.infoPanel" in m.display)) m.display["mb.infoPanel"] = "hide";
          if (!("mb.pivot.shorts" in m.display)) m.display["mb.pivot.shorts"] = "hide";
        }
      }
    ],
    [
      "mobile-original-shorts-pivot-off",
      (d) => {
        const p = d.profiles?.youtube;
        const m = p?.config?.mobile;
        if (!m) return;
        m.display ||= {};
        if (!("mb.pivot.shorts" in m.display)) m.display["mb.pivot.shorts"] = "hide";
      }
    ],
    [
      "music-bottom-nav-on",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          const m = p.config?.music;
          if (!m) continue;
          const b = m.behavior ||= {};
          if (!("m.bottomNav" in b)) b["m.bottomNav"] = true;
        }
      }
    ],
    [
      // eigene profile ohne vorlage hatten werbung und spiele regale am handy nie ausgeblendet
      "mobile-ads-games-hidden",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          const m = p.config?.mobile;
          if (!m || p.template === "youtube") continue;
          m.display ||= {};
          for (const id of ["mb.ads", "mb.games", "mb.premiumPromo"]) if (!(id in m.display)) m.display[id] = "hide";
        }
      }
    ],
    [
      // community beitraege im feed ausblenden, ausser im original profil
      "home-posts-hidden",
      (d) => {
        for (const p of Object.values(d.profiles || {})) {
          if (p.template === "youtube") continue;
          for (const [key2, id] of [["mobile", "mb.home.posts"], ["youtube", "home.posts"]]) {
            const c = p.config?.[key2];
            if (!c) continue;
            c.display ||= {};
            if (!(id in c.display)) c.display[id] = "hide";
          }
        }
      }
    ]
  ];
  var data = null;
  var syncMode = "none";
  var config = null;
  var subs = /* @__PURE__ */ new Set();
  var base = null;
  var pending = false;
  function persist() {
    pending = false;
    const stored = readRaw(KEY2);
    if (stored && base && JSON.stringify(stored) !== base) {
      const merged = structuredClone(merge3(JSON.parse(base), data, stored));
      const changed = !same(merged, data);
      data = merged;
      if (changed) {
        recompute();
        emit("sync");
      }
    }
    writeRaw(KEY2, data);
    base = JSON.stringify(data);
  }
  var saveSoon = debounce(persist, 250, 1500);
  var markDirty = () => {
    pending = true;
    saveSoon();
  };
  function onRemote(raw) {
    let remote;
    try {
      remote = typeof raw === "string" ? JSON.parse(raw) : raw;
    } catch {
      return;
    }
    if (!remote?.profiles || !Object.keys(remote.profiles).length) return;
    const json = JSON.stringify(remote);
    if (json === base) return;
    data = structuredClone(pending ? merge3(JSON.parse(base), data, remote) : remote);
    base = json;
    data.settings ||= defaultSettings();
    data.buckets ||= {};
    if (!data.profiles[data.active]) data.active = Object.keys(data.profiles)[0];
    recompute();
    emit("sync");
  }
  function watchRemote() {
    try {
      if (typeof GM_addValueChangeListener === "function") {
        GM_addValueChangeListener(KEY2, (name, oldValue, newValue, remote) => remote && onRemote(newValue));
        return "gm";
      }
    } catch (e) {
      log.warn("GM_addValueChangeListener", e);
    }
    window.addEventListener("storage", (e) => e.key === KEY2 && e.newValue && onRemote(e.newValue));
    return "storage";
  }
  var runtime = readRaw(STATE_KEY) || {};
  var saveState = debounce(() => writeRaw(STATE_KEY, runtime), 500, 3e3);
  function migrate() {
    data.migrations ||= [];
    let changed = false;
    for (const [id, fn] of MIGRATIONS) {
      if (data.migrations.includes(id)) continue;
      try {
        fn(data);
      } catch (e) {
        log.warn(`migration ${id}`, e);
      }
      data.migrations.push(id);
      changed = true;
    }
    if (changed) writeRaw(KEY2, data);
    base = JSON.stringify(data);
  }
  function activeProfile() {
    return data.profiles[data.active] || data.profiles[Object.keys(data.profiles)[0]];
  }
  function recompute() {
    config = normalize(activeProfile()?.config?.[site2.id], site2);
  }
  function emit(reason) {
    for (const fn of subs) {
      try {
        fn(config, reason);
      } catch (e) {
        log.error("store subscriber", e);
      }
    }
  }
  function linkVars(p, oldVars, newVars) {
    for (const id of SITE_KEYS) {
      if (id === site2.id) continue;
      const other = normalize(p.config?.[id], sites[id]);
      let touched = false;
      for (const k of /* @__PURE__ */ new Set([...Object.keys(oldVars), ...Object.keys(newVars)])) {
        if (same(oldVars[k], newVars[k])) continue;
        if (newVars[k] === void 0) delete other.vars[k];
        else other.vars[k] = newVars[k];
        touched = true;
      }
      if (touched) p.config = { ...p.config || {}, schema: SCHEMA, [id]: normalize(other, sites[id]) };
    }
  }
  function commit(reason) {
    recompute();
    markDirty();
    emit(reason);
  }
  var store = {
    init() {
      data = readRaw(KEY2);
      if (!data || typeof data !== "object" || !data.profiles || !Object.keys(data.profiles).length) {
        data = freshData();
        writeRaw(KEY2, data);
      }
      data.settings ||= defaultSettings();
      data.buckets ||= {};
      base = JSON.stringify(data);
      migrate();
      for (const t of templates2) {
        if (!data.profiles[t.id] && !data.deletedTemplates?.includes(t.id)) data.profiles[t.id] = { name: t.name, template: t.id, config: t.config() };
      }
      if (!data.profiles[data.active]) data.active = Object.keys(data.profiles)[0];
      recompute();
      syncMode = watchRemote();
      const flush = () => this.flush();
      window.addEventListener("pagehide", flush);
      document.addEventListener("visibilitychange", () => document.hidden && flush());
    },
    flush() {
      saveSoon.flush();
      saveState.flush();
    },
    get config() {
      return config;
    },
    get data() {
      return data;
    },
    get settings() {
      return data.settings;
    },
    get activeId() {
      return data.active;
    },
    get siteId() {
      return site2.id;
    },
    get syncMode() {
      return syncMode;
    },
    profiles() {
      return Object.entries(data.profiles).map(([id, p]) => ({ id, name: p.name, template: p.template, active: id === data.active }));
    },
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    // mutator bekommt den abschnitt der aktuellen seite
    update(mutator, reason = "update") {
      const p = activeProfile();
      const draft = normalize(p.config?.[site2.id], site2);
      const oldVars = { ...draft.vars };
      mutator(draft);
      const next = normalize(draft, site2);
      p.config = { ...p.config || {}, schema: SCHEMA, [site2.id]: next };
      if (data.settings.linkLook) linkVars(p, oldVars, next.vars);
      commit(reason);
    },
    get linkLook() {
      return !!data.settings.linkLook;
    },
    // look beider seiten koppeln, beim einschalten einmal alle profile angleichen
    setLinkLook(on) {
      data.settings.linkLook = !!on;
      if (on) for (const p of Object.values(data.profiles)) linkVars(p, {}, normalize(p.config?.[site2.id], site2).vars);
      commit("profile");
    },
    // look (theme/farben/dichte/typografie) der jeweils anderen seite im selben profil
    // dient dazu, den style zwischen youtube und music zu uebertragen
    otherLooks() {
      const p = activeProfile();
      return SITE_KEYS.filter((id) => id !== site2.id).map((id) => ({
        id,
        label: sites[id].label,
        vars: normalize(p.config?.[id], sites[id]).vars
      }));
    },
    updateSettings(mutator) {
      mutator(data.settings);
      markDirty();
      emit("settings");
    },
    // seitenweite einstellungen, normalisiert vom besitzer des buckets
    bucket(name, normalizeFn) {
      const b = normalizeFn ? normalizeFn(data.buckets[name]) : data.buckets[name];
      return b;
    },
    updateBucket(name, mutator, normalizeFn) {
      const draft = normalizeFn ? normalizeFn(data.buckets[name]) : structuredClone(data.buckets[name] || {});
      mutator(draft);
      data.buckets[name] = normalizeFn ? normalizeFn(draft) : draft;
      markDirty();
      emit(`bucket:${name}`);
      return data.buckets[name];
    },
    setActive(id) {
      if (!data.profiles[id] || id === data.active) return;
      data.active = id;
      commit("profile");
    },
    cycleProfile() {
      const ids = Object.keys(data.profiles);
      const i = ids.indexOf(data.active);
      this.setActive(ids[(i + 1) % ids.length]);
      return data.profiles[data.active].name;
    },
    createProfile(name, fromId = data.active) {
      let id = slug(name);
      while (data.profiles[id]) id += "-2";
      const src2 = data.profiles[fromId];
      data.profiles[id] = { name: String(name).trim() || "Profil", template: null, config: structuredClone(src2 ? src2.config : {}) };
      data.active = id;
      commit("profile");
      return id;
    },
    renameProfile(id, name) {
      if (!data.profiles[id] || !String(name).trim()) return;
      data.profiles[id].name = String(name).trim();
      markDirty();
      emit("profile");
    },
    deleteProfile(id) {
      if (!data.profiles[id] || Object.keys(data.profiles).length <= 1) return false;
      if (data.profiles[id].template) (data.deletedTemplates ||= []).push(data.profiles[id].template);
      delete data.profiles[id];
      if (data.active === id) data.active = Object.keys(data.profiles)[0];
      commit("profile");
      return true;
    },
    // setzt nur den abschnitt der aktuellen seite zurueck
    resetProfile(id, allSites = false) {
      const p = data.profiles[id];
      if (!p) return;
      const t = templateById2[p.template];
      const fresh = t ? t.config() : {};
      p.config = allSites ? fresh : { ...p.config || {}, schema: SCHEMA, [site2.id]: fresh[site2.id] || {} };
      commit("profile");
    },
    exportJson(all = false) {
      const p = activeProfile();
      const out = all ? { ...data, buckets: void 0, settings: { ...data.settings, cloud: void 0 } } : { schema: SCHEMA, profile: { name: p.name, config: normalizeProfile(p.config, sites) } };
      return JSON.stringify(out, null, 2);
    },
    importJson(text) {
      const obj = JSON.parse(text);
      if (obj.profiles && typeof obj.profiles === "object") {
        for (const [id2, p] of Object.entries(obj.profiles)) {
          if (!p || typeof p !== "object") continue;
          data.profiles[id2] = { name: String(p.name || id2), template: p.template ?? null, config: normalizeProfile(p.config, sites) };
        }
        if (obj.active && data.profiles[obj.active]) data.active = obj.active;
        if (obj.settings) data.settings = { ...data.settings, ...obj.settings };
        commit("import");
        return "Alle Profile importiert";
      }
      const cfg = obj.profile?.config || obj.config || obj;
      const name = obj.profile?.name || "Importiert";
      const id = this.createProfile(name);
      data.profiles[id].config = normalizeProfile(cfg, sites);
      commit("import");
      return `Profil „${name}“ importiert`;
    },
    resetAll() {
      const buckets2 = data.buckets;
      data = freshData();
      data.buckets = buckets2;
      commit("reset");
    },
    state: {
      get(key2, def) {
        return key2 in runtime ? runtime[key2] : def;
      },
      set(key2, value) {
        runtime[key2] = value;
        saveState();
      }
    }
  };

  // src/core/cloudSync.js
  var CLOUD_DEFAULT_URL = "http://pi.tail5f332e.ts.net:8181";
  function cloudConfig() {
    const c = store.settings.cloud || {};
    return { url: c.url || CLOUD_DEFAULT_URL, user: c.user || "", pass: c.pass || "" };
  }
  function cloudReady() {
    const c = cloudConfig();
    return !!(c.url && c.user && c.pass);
  }
  function davBase(c) {
    return `${c.url.replace(/\/+$/, "")}/remote.php/dav/files/${encodeURIComponent(c.user)}/ytx`;
  }
  function request(method, url, c, body, extra = {}) {
    return new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== "function") return reject(new Error("GM_xmlhttpRequest nicht verfügbar"));
      const headers = { Authorization: `Basic ${btoa(unescape(encodeURIComponent(`${c.user}:${c.pass}`)))}` };
      if (body != null) headers["Content-Type"] = "application/json";
      Object.assign(headers, extra);
      GM_xmlhttpRequest({
        url,
        method,
        headers,
        // ohne inhalt gar kein data, sonst schickt der manager "null" und nextcloud meldet 415
        ...body != null ? { data: body } : {},
        timeout: 2e4,
        // ohne browser cookies, sonst lehnt nextcloud bei angemeldeter websitzung mit 401 ab
        anonymous: true,
        onload: (r) => resolve({ status: r.status, text: r.responseText }),
        onerror: () => reject(new Error("Server nicht erreichbar (VPN/Tailscale an?)")),
        ontimeout: () => reject(new Error("Zeitüberschreitung"))
      });
    });
  }
  var fail = (r) => new Error(r.status === 401 ? "Anmeldung abgelehnt, App-Passwort prüfen" : `HTTP ${r.status}`);
  function cloudRequest(method, path, body = null, headers = {}) {
    const c = cloudConfig();
    return request(method, `${davBase(c)}/${path}`.replace(/\/+$/, ""), c, body, headers);
  }
  async function cloudPush() {
    const c = cloudConfig();
    const base2 = davBase(c);
    const mk = await request("MKCOL", base2, c);
    if (![201, 405].includes(mk.status)) throw fail(mk);
    const put = await request("PUT", `${base2}/profiles.json`, c, store.exportJson(true));
    if (put.status < 200 || put.status >= 300) throw fail(put);
    return "Profile hochgeladen";
  }
  async function cloudPull() {
    const c = cloudConfig();
    const r = await request("GET", `${davBase(c)}/profiles.json`, c);
    if (r.status === 404) throw new Error("Noch nichts hochgeladen");
    if (r.status < 200 || r.status >= 300) throw fail(r);
    return store.importJson(r.text);
  }

  // src/core/device.js
  var KEY3 = "ytx.device";
  var cached = null;
  function read() {
    try {
      if (typeof GM_getValue === "function") return GM_getValue(KEY3, null);
    } catch {
    }
    try {
      return localStorage.getItem(KEY3);
    } catch {
      return null;
    }
  }
  function write(v) {
    try {
      if (typeof GM_setValue === "function") return GM_setValue(KEY3, v);
    } catch {
    }
    try {
      localStorage.setItem(KEY3, v);
    } catch {
    }
  }
  function deviceId() {
    if (cached) return cached;
    let v = read();
    if (typeof v !== "string" || !/^d-[a-z0-9]{8,}$/.test(v)) {
      v = `d-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
      write(v);
    }
    cached = v;
    return v;
  }

  // src/core/idb.js
  var req = (r) => new Promise((ok, fail2) => {
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail2(r.error);
  });
  var done = (tx) => new Promise((ok, fail2) => {
    tx.oncomplete = () => ok();
    tx.onerror = () => fail2(tx.error);
    tx.onabort = () => fail2(tx.error || new Error("transaction abgebrochen"));
  });
  function openDatabase(name, migrations) {
    const status = { name, version: migrations.length, open: false, error: null, openedAt: 0, upgradedFrom: null, blocked: false };
    let dbp = null;
    const open2 = () => {
      if (dbp) return dbp;
      dbp = new Promise((ok, fail2) => {
        if (typeof indexedDB === "undefined") return fail2(new Error("IndexedDB nicht verfügbar"));
        const r = indexedDB.open(name, migrations.length);
        r.onupgradeneeded = (e) => {
          const db3 = r.result;
          const tx = r.transaction;
          status.upgradedFrom = e.oldVersion;
          for (let v = e.oldVersion; v < migrations.length; v++) {
            try {
              migrations[v](db3, tx);
            } catch (err) {
              log.error(`idb migration ${name} v${v + 1}`, err);
              tx.abort();
              return;
            }
          }
        };
        r.onblocked = () => {
          status.blocked = true;
          log.warn(`idb ${name} blockiert durch anderen tab`);
        };
        r.onsuccess = () => {
          const db3 = r.result;
          db3.onversionchange = () => {
            db3.close();
            dbp = null;
            status.open = false;
          };
          status.open = true;
          status.openedAt = Date.now();
          ok(db3);
        };
        r.onerror = () => {
          status.error = r.error?.message || "unbekannt";
          dbp = null;
          fail2(r.error);
        };
      });
      return dbp;
    };
    const withStore = async (store2, mode, fn) => {
      const db3 = await open2();
      const tx = db3.transaction(store2, mode);
      const result = fn(tx.objectStore(store2), tx);
      const value = result instanceof IDBRequest ? await req(result) : await result;
      await done(tx);
      return value;
    };
    return {
      status,
      open: open2,
      get: (store2, key2) => withStore(store2, "readonly", (s2) => s2.get(key2)),
      put: (store2, value) => withStore(store2, "readwrite", (s2) => s2.put(value)),
      delete: (store2, key2) => withStore(store2, "readwrite", (s2) => s2.delete(key2)),
      clear: (store2) => withStore(store2, "readwrite", (s2) => s2.clear()),
      count: (store2) => withStore(store2, "readonly", (s2) => s2.count()),
      getAll: (store2, query, count) => withStore(store2, "readonly", (s2) => s2.getAll(query, count)),
      putMany: (store2, values) => withStore(store2, "readwrite", (s2) => {
        for (const v of values) s2.put(v);
      }),
      deleteMany: (store2, keys) => withStore(store2, "readwrite", (s2) => {
        for (const k of keys) s2.delete(k);
      }),
      byIndex: (store2, index, query, count) => withStore(store2, "readonly", (s2) => s2.index(index).getAll(query, count)),
      // neueste zuerst ueber einen index mit cursor
      latest: (store2, index, limit = 50) => withStore(
        store2,
        "readonly",
        (s2) => new Promise((ok, fail2) => {
          const out = [];
          const c = s2.index(index).openCursor(null, "prev");
          c.onsuccess = () => {
            const cur = c.result;
            if (!cur || out.length >= limit) return ok(out);
            out.push(cur.value);
            cur.continue();
          };
          c.onerror = () => fail2(c.error);
        })
      ),
      deleteWhere: (store2, index, range2) => withStore(
        store2,
        "readwrite",
        (s2) => new Promise((ok, fail2) => {
          let n = 0;
          const c = s2.index(index).openCursor(range2);
          c.onsuccess = () => {
            const cur = c.result;
            if (!cur) return ok(n);
            cur.delete();
            n++;
            cur.continue();
          };
          c.onerror = () => fail2(c.error);
        })
      ),
      async exportAll(stores) {
        const db3 = await open2();
        const out = { database: name, version: db3.version, exportedAt: (/* @__PURE__ */ new Date()).toISOString(), stores: {} };
        for (const st of stores || [...db3.objectStoreNames]) out.stores[st] = await withStore(st, "readonly", (s2) => s2.getAll());
        return out;
      },
      async importAll(dump, { replace = false, stores } = {}) {
        const db3 = await open2();
        const names = stores || Object.keys(dump.stores || {}).filter((n) => db3.objectStoreNames.contains(n));
        for (const st of names) {
          await withStore(st, "readwrite", (s2) => {
            if (replace) s2.clear();
            for (const v of dump.stores[st] || []) s2.put(v);
          });
        }
        return names;
      },
      async sizes() {
        const db3 = await open2();
        const out = {};
        for (const st of db3.objectStoreNames) out[st] = await withStore(st, "readonly", (s2) => s2.count());
        return out;
      },
      close() {
        dbp?.then((db3) => db3.close()).catch(() => {
        });
        dbp = null;
        status.open = false;
      }
    };
  }

  // src/features/youtube/watchtime/db.js
  var YT_DB = "ytx-youtube";
  var MIGRATIONS2 = [
    // v1 schauzeit pro video sitzung
    (db3) => {
      const views = db3.createObjectStore("views", { keyPath: "id" });
      views.createIndex("startedAt", "startedAt");
      views.createIndex("day", "day");
      db3.createObjectStore("meta", { keyPath: "key" });
    }
  ];
  var db = null;
  function ytDb() {
    db ||= openDatabase(YT_DB, MIGRATIONS2);
    return db;
  }

  // src/features/music/data/db.js
  var MUSIC_DB = "ytx-music";
  var MIGRATIONS3 = [
    // v1 grundschema
    (db3) => {
      const plays = db3.createObjectStore("plays", { keyPath: "id" });
      plays.createIndex("startedAt", "startedAt");
      plays.createIndex("videoId", "videoId");
      plays.createIndex("artistKeys", "artistKeys", { multiEntry: true });
      const tracks = db3.createObjectStore("tracks", { keyPath: "videoId" });
      tracks.createIndex("seenAt", "seenAt");
      const artists = db3.createObjectStore("artists", { keyPath: "id" });
      artists.createIndex("checkedAt", "checkedAt");
      const favorites = db3.createObjectStore("favorites", { keyPath: "key" });
      favorites.createIndex("type", "type");
      const releases = db3.createObjectStore("releases", { keyPath: "id" });
      releases.createIndex("artistId", "artistId");
      releases.createIndex("firstSeen", "firstSeen");
      db3.createObjectStore("feedback", { keyPath: "key" });
      const cache5 = db3.createObjectStore("cache", { keyPath: "key" });
      cache5.createIndex("ts", "ts");
      db3.createObjectStore("meta", { keyPath: "key" });
    },
    // v2 genre zuordnungen aus genre seiten und suche
    (db3) => {
      const genres = db3.createObjectStore("genres", { keyPath: "key" });
      genres.createIndex("checkedAt", "checkedAt");
    }
  ];
  var USER_STORES = ["plays", "favorites", "feedback", "releases", "meta", "genres"];
  var db2 = null;
  function musicDb() {
    db2 ||= openDatabase(MUSIC_DB, MIGRATIONS3);
    return db2;
  }
  async function getMeta(key2, def = null) {
    const r = await musicDb().get("meta", key2);
    return r ? r.value : def;
  }
  function setMeta(key2, value) {
    return musicDb().put("meta", { key: key2, value, ts: Date.now() });
  }

  // src/features/music/logic/versions.js
  var VERSION_TAGS = [
    ["live", /\blive\b|\(live|\blive at\b|\bunplugged\b/i, "Live"],
    ["remix", /\bremix\b|\brmx\b|\bmix\)|\bedit\)|\bbootleg\b|\bflip\b/i, "Remix"],
    ["spedup", /sped[\s-]*up|speed[\s-]*up|\bnightcore\b|\bfast(er)? version\b/i, "Sped up"],
    ["slowed", /\bslowed\b|\breverb\b|\bslow(ed)? version\b/i, "Slowed"],
    ["karaoke", /\bkaraoke\b|\binstrumental\b|\bbacking track\b/i, "Karaoke"],
    ["acoustic", /\bacoustic\b|\bakustik\b/i, "Akustik"],
    ["cover", /\bcover\b/i, "Cover"],
    ["remaster", /\bremaster(ed)?\b/i, "Remaster"],
    ["radio", /\bradio edit\b|\bradio version\b/i, "Radio Edit"],
    ["extended", /\bextended\b/i, "Extended"]
  ];
  function versionTags(title2) {
    const t = String(title2 || "");
    return VERSION_TAGS.filter(([, re]) => re.test(t)).map(([id]) => id);
  }
  function baseTitle(title2) {
    return String(title2 || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/\((?:[^()]*)\)|\[(?:[^\[\]]*)\]/g, " ").replace(/\s[-–—|]\s.*(live|remix|version|edit|sped|slowed|nightcore|karaoke|instrumental|acoustic|remaster|mix).*$/i, " ").replace(/\b(feat|ft|featuring|prod)\.?\s.*$/i, " ").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  }
  function artistKey(a) {
    if (!a) return "";
    return a.id || `name:${String(a.name || "").trim().toLowerCase()}`;
  }
  function trackKey(track) {
    const first = track?.artists?.[0];
    const who = first ? String(first.name || first.id || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "") : "";
    return `${baseTitle(track?.title)}|${who}`;
  }

  // src/features/music/logic/rules.js
  var DEFAULT_TERMS = ["live", "sped up", "nightcore", "remix", "slowed", "karaoke"];
  var escapeRe = (s2) => s2.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  function termRegex(term) {
    const t = String(term || "").trim();
    if (!t) return null;
    const body = t.split(/[\s-]+/).map(escapeRe).join("[\\s-]*");
    return new RegExp(`(^|[^\\p{L}\\p{N}])${body}($|[^\\p{L}\\p{N}])`, "iu");
  }
  function compileRules(blocklist = {}) {
    const artists = blocklist.artists || [];
    return {
      artistIds: new Set(artists.map((a) => a.id).filter(Boolean)),
      artistNames: new Set(artists.map((a) => String(a.name || "").trim().toLowerCase()).filter(Boolean)),
      songIds: new Set((blocklist.songs || []).map((s2) => s2.videoId).filter(Boolean)),
      terms: (blocklist.terms || []).map((t) => [t, termRegex(t)]).filter(([, re]) => re)
    };
  }
  function blockReason(track, rules2) {
    if (!track || !rules2) return null;
    if (track.videoId && rules2.songIds.has(track.videoId)) return { kind: "song", label: "Song blockiert" };
    for (const a of track.artists || []) {
      if (a.id && rules2.artistIds.has(a.id) || rules2.artistNames.has(String(a.name || "").trim().toLowerCase())) return { kind: "artist", label: `Künstler blockiert: ${a.name}` };
    }
    const title2 = `${track.title || ""} ${track.album?.name || ""}`;
    for (const [term, re] of rules2.terms) if (re.test(title2)) return { kind: "term", label: `Titelbegriff: ${term}` };
    return null;
  }
  function isExcluded(track, excluded = {}) {
    if (!track) return false;
    if ((excluded.songs || []).some((s2) => s2.videoId === track.videoId)) return true;
    const keys = new Set((excluded.artists || []).map(artistKey));
    return (track.artists || []).some((a) => keys.has(artistKey(a)));
  }

  // src/features/music/logic/taste.js
  var DEFAULT_WEIGHTS = {
    complete: 1,
    repeat: 0.6,
    like: 2,
    partial: 0.4,
    skip: -1.6,
    favoriteArtist: 4,
    favoriteSong: 3,
    favoriteAlbum: 2,
    favoritePlaylist: 1,
    feedback: 1.5
  };
  var DAY = 24 * 3600 * 1e3;
  function playScore(p, w = DEFAULT_WEIGHTS) {
    const pct3 = Math.max(0, Math.min(1, p.percent ?? 0));
    let s2 = 0;
    if (p.completed) s2 = w.complete + (p.repeat ? w.repeat : 0);
    else if (p.skipped) s2 = w.skip * Math.pow(1 - pct3, 1.5);
    else s2 = w.partial * pct3;
    if (p.liked) s2 += w.like;
    return s2;
  }
  var decay = (ageMs, halfLifeDays = 120) => Math.pow(0.5, Math.max(0, ageMs) / (halfLifeDays * DAY));
  function bump(map, key2, init2) {
    let v = map.get(key2);
    if (!v) {
      v = init2();
      map.set(key2, v);
    }
    return v;
  }
  var emptyStats = () => ({ score: 0, plays: 0, completes: 0, skips: 0, quickSkips: 0, listenedSec: 0, lastPlayed: 0, firstPlayed: 0, liked: false });
  function buildProfile(plays = [], { favorites = [], feedback = [], excluded = {}, now = Date.now(), weights = DEFAULT_WEIGHTS, halfLifeDays = 120 } = {}) {
    const artists = /* @__PURE__ */ new Map();
    const songs = /* @__PURE__ */ new Map();
    const albums = /* @__PURE__ */ new Map();
    let total = 0;
    let listened = 0;
    for (const p of plays) {
      if (isExcluded(p, excluded)) continue;
      const d = decay(now - (p.startedAt || now), halfLifeDays);
      const sc = playScore(p, weights) * d;
      total++;
      listened += p.listenedSec || 0;
      const touch = (st, name) => {
        st.score += sc;
        st.plays++;
        if (p.completed) st.completes++;
        if (p.skipped) st.skips++;
        if (p.quickSkip) st.quickSkips++;
        if (p.liked) st.liked = true;
        st.listenedSec += p.listenedSec || 0;
        st.lastPlayed = Math.max(st.lastPlayed, p.startedAt || 0);
        st.firstPlayed = st.firstPlayed ? Math.min(st.firstPlayed, p.startedAt || now) : p.startedAt || now;
        if (name && !st.name) st.name = name;
      };
      const song = bump(songs, p.videoId, () => ({ ...emptyStats(), videoId: p.videoId, title: p.title, artists: p.artists || [], album: p.album || null }));
      touch(song, null);
      const list = (p.artists || []).slice(0, 4);
      list.forEach((a, i) => {
        const st = bump(artists, artistKey(a), () => ({ ...emptyStats(), key: artistKey(a), id: a.id || null, name: a.name }));
        const share = i === 0 ? 1 : 0.5;
        const before = st.score;
        touch(st, a.name);
        st.score = before + sc * share;
      });
      if (p.album?.id) touch(bump(albums, p.album.id, () => ({ ...emptyStats(), id: p.album.id, name: p.album.name })), p.album.name);
    }
    for (const f of favorites) {
      if (f.type === "artist") {
        const st = bump(artists, f.id ? f.id : `name:${(f.name || "").toLowerCase()}`, () => ({ ...emptyStats(), key: f.id, id: f.id, name: f.name }));
        st.score += weights.favoriteArtist * (f.weight ?? 1);
        st.favorite = true;
      } else if (f.type === "song") {
        const st = bump(songs, f.id, () => ({ ...emptyStats(), videoId: f.id, title: f.name, artists: f.artists || [] }));
        st.score += weights.favoriteSong * (f.weight ?? 1);
        st.favorite = true;
        for (const a of f.artists || []) {
          const as = bump(artists, artistKey(a), () => ({ ...emptyStats(), key: artistKey(a), id: a.id, name: a.name }));
          as.score += weights.favoriteSong * 0.4;
        }
      } else if (f.type === "album") {
        const st = bump(albums, f.id, () => ({ ...emptyStats(), id: f.id, name: f.name }));
        st.score += weights.favoriteAlbum * (f.weight ?? 1);
        st.favorite = true;
        for (const a of f.artists || []) {
          const as = bump(artists, artistKey(a), () => ({ ...emptyStats(), key: artistKey(a), id: a.id, name: a.name }));
          as.score += weights.favoriteAlbum * 0.5;
        }
      }
    }
    const ignored = /* @__PURE__ */ new Set();
    for (const fb of feedback) {
      if (fb.type === "artist") {
        const st = bump(artists, fb.id, () => ({ ...emptyStats(), key: fb.id, id: fb.id?.startsWith("name:") ? null : fb.id, name: fb.name }));
        st.score += weights.feedback * (fb.value || 0);
        st.feedback = fb.value || 0;
      } else if (fb.type === "song") {
        if (fb.ignore) ignored.add(fb.id);
        const st = bump(songs, fb.id, () => ({ ...emptyStats(), videoId: fb.id, title: fb.name, artists: fb.artists || [] }));
        st.score += weights.feedback * (fb.value || 0);
      }
    }
    const maxArtist = Math.max(1, ...[...artists.values()].map((a) => Math.abs(a.score)));
    const maxSong = Math.max(1, ...[...songs.values()].map((s2) => Math.abs(s2.score)));
    return {
      artists,
      songs,
      albums,
      ignored,
      totals: { plays: total, listenedSec: listened },
      artistAffinity(a) {
        const st = artists.get(typeof a === "string" ? a : artistKey(a));
        return st ? Math.max(-1, Math.min(1, st.score / maxArtist)) : 0;
      },
      songAffinity(videoId) {
        const st = songs.get(videoId);
        return st ? Math.max(-1, Math.min(1, st.score / maxSong)) : 0;
      },
      artistPlays(a) {
        return artists.get(typeof a === "string" ? a : artistKey(a))?.plays || 0;
      },
      songPlays(videoId) {
        return songs.get(videoId)?.plays || 0;
      },
      isHighSkip(videoId, { minSkips = 3, rate = 0.6 } = {}) {
        const st = songs.get(videoId);
        return !!st && st.skips >= minSkips && st.skips / Math.max(1, st.plays) >= rate;
      },
      topArtists(n = 20, { minScore = 0.01 } = {}) {
        return [...artists.values()].filter((a) => a.score > minScore).sort((a, b) => b.score - a.score).slice(0, n);
      },
      topSongs(n = 20) {
        return [...songs.values()].filter((s2) => s2.score > 0).sort((a, b) => b.score - a.score).slice(0, n);
      }
    };
  }

  // src/features/music/data/prefs.js
  var PREFS_BUCKET = "music";
  var isObj3 = (x) => x && typeof x === "object" && !Array.isArray(x);
  var num = (v, def, min, max) => {
    const n = Number(v);
    return v === null || v === void 0 || v === "" || !isFinite(n) ? def : Math.min(max, Math.max(min, n));
  };
  var strList2 = (x) => Array.isArray(x) ? [...new Set(x.map((s2) => String(s2).trim()).filter(Boolean))] : null;
  var artistList = (x) => Array.isArray(x) ? x.filter((a) => isObj3(a) && (a.id || a.name)).map((a) => ({ id: a.id || null, name: String(a.name || a.id) })) : [];
  var songList = (x) => Array.isArray(x) ? x.filter((s2) => isObj3(s2) && s2.videoId).map((s2) => ({ videoId: s2.videoId, title: String(s2.title || ""), artists: artistList(s2.artists) })) : [];
  var PROVIDER_IDS = ["local", "musicbrainz", "lastfm", "ollama"];
  function defaultPrefs() {
    return {
      discovery: 0.5,
      explain: true,
      history: { paused: false, retentionDays: null, minListenSec: 5, recordContext: true },
      blocklist: { artists: [], songs: [], terms: DEFAULT_TERMS.slice() },
      excluded: { artists: [], songs: [] },
      hideVersions: [],
      weights: { ...DEFAULT_WEIGHTS },
      halfLifeDays: 120,
      releases: { enabled: true, intervalHours: 24, maxArtists: 25, includeTopArtists: true, maxAgeDays: 60 },
      smartQueue: { autoSkip: false, skipBlocked: true, skipHighSkip: false, skipDuplicates: true, skipRecentlyPlayed: false, markOnly: false },
      providers: { local: { enabled: true }, musicbrainz: { enabled: false }, lastfm: { enabled: false, apiKey: "" }, ollama: { enabled: false, url: "http://localhost:11434", model: "" } },
      genres: { favorites: [], inForYou: true }
    };
  }
  function normalizePrefs(raw) {
    const d = defaultPrefs();
    if (!isObj3(raw)) return d;
    d.discovery = num(raw.discovery, d.discovery, 0, 1);
    d.explain = raw.explain !== false;
    if (isObj3(raw.history)) {
      d.history.paused = !!raw.history.paused;
      d.history.retentionDays = raw.history.retentionDays == null || raw.history.retentionDays === "" ? null : num(raw.history.retentionDays, null, 1, 3650);
      d.history.minListenSec = num(raw.history.minListenSec, d.history.minListenSec, 0, 120);
      d.history.recordContext = raw.history.recordContext !== false;
    }
    if (isObj3(raw.blocklist)) {
      d.blocklist.artists = artistList(raw.blocklist.artists);
      d.blocklist.songs = songList(raw.blocklist.songs);
      d.blocklist.terms = strList2(raw.blocklist.terms) ?? d.blocklist.terms;
    }
    if (isObj3(raw.excluded)) {
      d.excluded.artists = artistList(raw.excluded.artists);
      d.excluded.songs = songList(raw.excluded.songs);
    }
    d.hideVersions = strList2(raw.hideVersions) || [];
    if (isObj3(raw.weights)) for (const k of Object.keys(d.weights)) d.weights[k] = num(raw.weights[k], d.weights[k], -10, 10);
    d.halfLifeDays = num(raw.halfLifeDays, d.halfLifeDays, 7, 3650);
    if (isObj3(raw.releases)) {
      d.releases.enabled = raw.releases.enabled !== false;
      d.releases.intervalHours = num(raw.releases.intervalHours, d.releases.intervalHours, 6, 24 * 14);
      d.releases.maxArtists = num(raw.releases.maxArtists, d.releases.maxArtists, 1, 100);
      d.releases.includeTopArtists = raw.releases.includeTopArtists !== false;
      d.releases.maxAgeDays = num(raw.releases.maxAgeDays, d.releases.maxAgeDays, 7, 730);
    }
    if (isObj3(raw.smartQueue)) {
      for (const k of Object.keys(d.smartQueue)) if (k in raw.smartQueue) d.smartQueue[k] = !!raw.smartQueue[k];
    }
    if (isObj3(raw.providers)) {
      for (const id of PROVIDER_IDS) {
        const p = raw.providers[id];
        if (!isObj3(p)) continue;
        d.providers[id].enabled = id === "local" ? p.enabled !== false : !!p.enabled;
        for (const k of Object.keys(d.providers[id])) if (k !== "enabled" && typeof p[k] === "string") d.providers[id][k] = p[k];
      }
    }
    if (isObj3(raw.genres)) {
      d.genres.favorites = strList2(raw.genres.favorites) || [];
      d.genres.inForYou = raw.genres.inForYou !== false;
    }
    return d;
  }
  var SESSION_KEY = "ytx.music.session";
  function readSession() {
    try {
      const v = JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
      return v && typeof v === "object" ? v : null;
    } catch {
      return null;
    }
  }
  function writeSession(session) {
    try {
      if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
      else sessionStorage.removeItem(SESSION_KEY);
    } catch {
    }
  }

  // src/features/music/logic/sessions.js
  var SESSION_PRESETS = [
    {
      id: "focus",
      label: "Fokus",
      description: "Ruhig und vertraut, keine Live- oder Remix-Versionen",
      discovery: 0.25,
      extraTerms: ["live", "remix", "sped up", "nightcore"],
      moods: ["konzentration", "focus", "chill", "entspann"],
      skipHighSkip: true
    },
    {
      id: "gym",
      label: "Gym",
      description: "Energie, gerne auch neue Songs",
      discovery: 0.45,
      extraTerms: ["slowed", "acoustic", "akustik", "karaoke"],
      moods: ["workout", "power", "party", "sport"],
      skipHighSkip: true
    },
    {
      id: "evening",
      label: "Abends",
      description: "Entspannt, eher Bekanntes",
      discovery: 0.3,
      extraTerms: ["sped up", "nightcore"],
      moods: ["chill", "entspann", "romantik", "einschlafen", "sleep", "relax"],
      skipHighSkip: true
    },
    {
      id: "explore",
      label: "Entdecken",
      description: "Passende Künstler, die du kaum gehört hast",
      discovery: 0.9,
      extraTerms: [],
      moods: [],
      skipHighSkip: true,
      skipRecentlyPlayed: true
    },
    {
      id: "known",
      label: "Nur bekannte Musik",
      description: "Nur Künstler, die du schon gehört oder favorisiert hast",
      discovery: 0,
      extraTerms: [],
      moods: [],
      onlyKnownArtists: true,
      skipHighSkip: true
    }
  ];
  var presetById2 = Object.fromEntries(SESSION_PRESETS.map((p) => [p.id, p]));
  function effectiveSettings(prefs, session) {
    const p = session?.presetId ? presetById2[session.presetId] : null;
    const terms = [.../* @__PURE__ */ new Set([...prefs.blocklist?.terms || [], ...p?.extraTerms || []])];
    return {
      discovery: p ? p.discovery : prefs.discovery,
      blocklist: { ...prefs.blocklist || {}, terms },
      onlyKnownArtists: !!p?.onlyKnownArtists,
      skipHighSkip: p ? !!p.skipHighSkip : !!prefs.smartQueue?.skipHighSkip,
      skipRecentlyPlayed: p ? !!p.skipRecentlyPlayed : !!prefs.smartQueue?.skipRecentlyPlayed,
      moods: p?.moods || [],
      preset: p
    };
  }
  function matchMood(moods, keywords) {
    if (!keywords?.length) return null;
    const lower2 = keywords.map((k) => k.toLowerCase());
    return moods.find((m) => lower2.some((k) => m.name.toLowerCase().includes(k))) || null;
  }

  // src/features/music/runtime.js
  var handlers = /* @__PURE__ */ new Map();
  function emit2(type, payload) {
    for (const fn of handlers.get(type) || []) {
      try {
        fn(payload);
      } catch (e) {
        log.error(`music event ${type}`, e);
      }
    }
  }
  var profileCache = null;
  var profilePromise = null;
  var invalidate = () => {
    profileCache = null;
    profilePromise = null;
  };
  var music = {
    on(type, fn) {
      if (!handlers.has(type)) handlers.set(type, /* @__PURE__ */ new Set());
      handlers.get(type).add(fn);
      return () => handlers.get(type)?.delete(fn);
    },
    emit: emit2,
    // ---------- vorlieben ----------
    prefs() {
      return store.bucket(PREFS_BUCKET, normalizePrefs);
    },
    updatePrefs(mutator) {
      const next = store.updateBucket(PREFS_BUCKET, mutator, normalizePrefs);
      invalidate();
      emit2("prefs", next);
      return next;
    },
    session() {
      return readSession();
    },
    setSession(presetId) {
      writeSession(presetId ? { presetId, startedAt: Date.now() } : null);
      emit2("session", readSession());
    },
    effective() {
      return effectiveSettings(this.prefs(), readSession());
    },
    rules() {
      return compileRules(this.effective().blocklist);
    },
    // ---------- verlauf ----------
    history: {
      async add(rec) {
        const p = music.prefs();
        if (p.history.paused) return false;
        if ((rec.listenedSec || 0) < p.history.minListenSec && !rec.completed) return false;
        if (!p.history.recordContext) delete rec.context;
        await musicDb().put("plays", rec);
        await musicDb().put("tracks", { videoId: rec.videoId, title: rec.title, artists: rec.artists, album: rec.album, year: rec.year, durationSec: rec.durationSec, seenAt: rec.endedAt }).catch(() => {
        });
        await setMeta("lastPlayAt", rec.endedAt);
        invalidate();
        emit2("plays", rec);
        return true;
      },
      list({ from = 0, to = Date.now() + DAY } = {}) {
        return musicDb().byIndex("plays", "startedAt", IDBKeyRange.bound(from, to));
      },
      recent(limit = 50) {
        return musicDb().latest("plays", "startedAt", limit);
      },
      count() {
        return musicDb().count("plays");
      },
      async remove(id) {
        await musicDb().delete("plays", id);
        invalidate();
        emit2("plays", null);
      },
      async removeMany(ids) {
        await musicDb().deleteMany("plays", ids);
        invalidate();
        emit2("plays", null);
      },
      async clear() {
        await musicDb().clear("plays");
        await musicDb().clear("tracks");
        invalidate();
        emit2("plays", null);
      },
      async applyRetention() {
        const days = music.prefs().history.retentionDays;
        if (!days) return 0;
        const n = await musicDb().deleteWhere("plays", "startedAt", IDBKeyRange.upperBound(Date.now() - days * DAY));
        if (n) {
          invalidate();
          emit2("plays", null);
        }
        return n;
      }
    },
    // ---------- favoriten ----------
    favorites: {
      all() {
        return musicDb().getAll("favorites");
      },
      byType(type) {
        return musicDb().byIndex("favorites", "type", type);
      },
      async has(type, id) {
        return !!await musicDb().get("favorites", `${type}:${id}`);
      },
      async toggle(item) {
        const key2 = `${item.type}:${item.id}`;
        const db3 = musicDb();
        const prev2 = await db3.get("favorites", key2);
        if (prev2) await db3.delete("favorites", key2);
        else await db3.put("favorites", { key: key2, type: item.type, id: item.id, name: item.name || item.title || "", artists: item.artists || [], thumbnail: item.thumbnail || "", weight: item.weight ?? 1, addedAt: Date.now() });
        invalidate();
        emit2("favorites", { key: key2, on: !prev2 });
        return !prev2;
      },
      async setWeight(key2, weight) {
        const db3 = musicDb();
        const prev2 = await db3.get("favorites", key2);
        if (!prev2) return;
        await db3.put("favorites", { ...prev2, weight });
        invalidate();
        emit2("favorites", { key: key2, on: true });
      },
      async remove(key2) {
        await musicDb().delete("favorites", key2);
        invalidate();
        emit2("favorites", { key: key2, on: false });
      }
    },
    // ---------- feedback ----------
    feedback: {
      all() {
        return musicDb().getAll("feedback");
      },
      async adjust({ type, id, name, artists, delta = 0, ignore }) {
        const key2 = `${type}:${id}`;
        const db3 = musicDb();
        const prev2 = await db3.get("feedback", key2) || { key: key2, type, id, name, artists: artists || [], value: 0 };
        const next = { ...prev2, name: name || prev2.name, value: Math.max(-3, Math.min(3, (prev2.value || 0) + delta)), ts: Date.now() };
        if (ignore !== void 0) next.ignore = !!ignore;
        await db3.put("feedback", next);
        invalidate();
        emit2("feedback", next);
        return next;
      },
      async remove(key2) {
        await musicDb().delete("feedback", key2);
        invalidate();
        emit2("feedback", null);
      }
    },
    // aktionen aus empfehlungen und player
    async act(kind, track) {
      const first = track?.artists?.[0];
      const aKey = first ? artistKey(first) : null;
      switch (kind) {
        case "more":
          await music.feedback.adjust({ type: "song", id: track.videoId, name: track.title, artists: track.artists, delta: 1 });
          if (aKey) await music.feedback.adjust({ type: "artist", id: aKey, name: first.name, delta: 0.5 });
          return "Mehr davon gemerkt";
        case "less":
          await music.feedback.adjust({ type: "song", id: track.videoId, name: track.title, artists: track.artists, delta: -1 });
          if (aKey) await music.feedback.adjust({ type: "artist", id: aKey, name: first.name, delta: -0.5 });
          return "Weniger davon gemerkt";
        case "preferArtist":
          if (!aKey) return "Kein Künstler erkannt";
          await music.feedback.adjust({ type: "artist", id: aKey, name: first.name, delta: 2 });
          return `${first.name} wird bevorzugt`;
        case "blockArtist":
          if (!first) return "Kein Künstler erkannt";
          music.updatePrefs((p) => {
            if (!p.blocklist.artists.some((a) => artistKey(a) === aKey)) p.blocklist.artists.push({ id: first.id || null, name: first.name });
          });
          return `${first.name} blockiert`;
        case "ignoreSong":
          await music.feedback.adjust({ type: "song", id: track.videoId, name: track.title, artists: track.artists, delta: -1, ignore: true });
          return "Song wird ignoriert";
        case "excludeArtist":
          if (!first) return "Kein Künstler erkannt";
          music.updatePrefs((p) => {
            if (!p.excluded.artists.some((a) => artistKey(a) === aKey)) p.excluded.artists.push({ id: first.id || null, name: first.name });
          });
          return `${first.name} zählt nicht mehr zum Profil`;
        case "excludeSong":
          music.updatePrefs((p) => {
            if (!p.excluded.songs.some((s2) => s2.videoId === track.videoId)) p.excluded.songs.push({ videoId: track.videoId, title: track.title, artists: track.artists || [] });
          });
          return "Song zählt nicht mehr zum Profil";
        default:
          return "";
      }
    },
    // ---------- neuerscheinungen ----------
    releases: {
      all() {
        return musicDb().getAll("releases");
      },
      latest(limit = 50) {
        return musicDb().latest("releases", "firstSeen", limit);
      },
      async markSeen() {
        await setMeta("releasesSeenAt", Date.now());
        emit2("releases", null);
      },
      async unseenCount() {
        const seen3 = await getMeta("releasesSeenAt", 0) || 0;
        const list = await musicDb().byIndex("releases", "firstSeen", IDBKeyRange.lowerBound(seen3 + 1));
        return list.filter((r) => r.fresh).length;
      }
    },
    // ---------- profil ----------
    async profile({ now = Date.now() } = {}) {
      if (profileCache && now - profileCache.at < 60 * 1e3) return profileCache.value;
      if (profilePromise) return profilePromise;
      profilePromise = (async () => {
        const p = music.prefs();
        const [plays, favorites, feedback] = await Promise.all([musicDb().getAll("plays"), musicDb().getAll("favorites"), musicDb().getAll("feedback")]);
        const value = buildProfile(plays, { favorites, feedback, excluded: p.excluded, now, weights: p.weights, halfLifeDays: p.halfLifeDays });
        value.playsList = plays;
        profileCache = { at: Date.now(), value };
        profilePromise = null;
        return value;
      })().catch((e) => {
        profilePromise = null;
        throw e;
      });
      return profilePromise;
    },
    invalidate,
    // ---------- export und import ----------
    async exportData() {
      const dump = await musicDb().exportAll(USER_STORES);
      dump.prefs = music.prefs();
      dump.app = "ytx-music";
      return dump;
    },
    async importData(dump, { replace = false } = {}) {
      if (!dump || dump.database !== MUSIC_DB || typeof dump.stores !== "object") throw new Error("keine ytx Music Sicherung");
      const names = await musicDb().importAll(dump, { replace, stores: USER_STORES.filter((s2) => Array.isArray(dump.stores[s2])) });
      if (dump.prefs) store.updateBucket(PREFS_BUCKET, (p) => Object.assign(p, normalizePrefs(dump.prefs)), normalizePrefs);
      invalidate();
      emit2("plays", null);
      emit2("favorites", null);
      emit2("prefs", music.prefs());
      return names;
    },
    db: musicDb,
    getMeta,
    setMeta
  };
  var scheduleRetention = debounce(() => {
    music.history.applyRetention().catch((e) => log.warn("music retention", e));
  }, 5e3);

  // src/features/youtube/subGroups/logic.js
  var GROUPS_BUCKET = "youtube.subGroups";
  var NONE = "__none";
  var isObj4 = (x) => x && typeof x === "object" && !Array.isArray(x);
  var lower = (s2) => String(s2 || "").trim().toLowerCase();
  function channelKey(ch) {
    return ch?.id || (ch?.handle ? lower(ch.handle) : null) || (ch?.name ? `name:${lower(ch.name)}` : null);
  }
  function cleanChannel(c) {
    if (!isObj4(c)) return null;
    const ch = { id: typeof c.id === "string" && c.id ? c.id : null, handle: c.handle ? lower(c.handle) : null, name: String(c.name || "").trim() };
    return channelKey(ch) ? ch : null;
  }
  function normalizeGroups(raw) {
    const out = { groups: [] };
    const seen3 = /* @__PURE__ */ new Set();
    for (const g of isObj4(raw) && Array.isArray(raw.groups) ? raw.groups : []) {
      if (!isObj4(g) || !String(g.name || "").trim()) continue;
      let id = String(g.id || "").trim() || `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
      while (seen3.has(id)) id += "x";
      seen3.add(id);
      const chans = /* @__PURE__ */ new Map();
      for (const c of Array.isArray(g.channels) ? g.channels : []) {
        const ch = cleanChannel(c);
        if (ch && !chans.has(channelKey(ch))) chans.set(channelKey(ch), ch);
      }
      out.groups.push({ id, name: String(g.name).trim().slice(0, 40), channels: [...chans.values()] });
    }
    return out;
  }
  function sameChannel(a, b) {
    if (!a || !b) return false;
    if (a.id && b.id) return a.id === b.id;
    if (a.handle && b.handle) return lower(a.handle) === lower(b.handle);
    return !!a.name && !!b.name && lower(a.name) === lower(b.name);
  }
  function groupsOf(ch, data2) {
    return data2.groups.filter((g) => g.channels.some((c) => sameChannel(c, ch)));
  }
  function visibleIn(ch, groupId, data2) {
    if (!groupId) return true;
    if (groupId === NONE) return !groupsOf(ch, data2).length;
    const g = data2.groups.find((x) => x.id === groupId);
    return g ? g.channels.some((c) => sameChannel(c, ch)) : true;
  }
  function toggleChannel(data2, groupId, ch) {
    const g = data2.groups.find((x) => x.id === groupId);
    if (!g) return false;
    const i = g.channels.findIndex((c) => sameChannel(c, ch));
    if (i >= 0) {
      g.channels.splice(i, 1);
      return false;
    }
    g.channels.push({ id: ch.id || null, handle: ch.handle || null, name: ch.name || "" });
    return true;
  }
  function enrich(data2, ch) {
    let changed = false;
    for (const g of data2.groups) {
      for (const c of g.channels) {
        if (!sameChannel(c, ch)) continue;
        if (!c.id && ch.id) c.id = ch.id, changed = true;
        if (!c.handle && ch.handle) c.handle = lower(ch.handle), changed = true;
        if (!c.name && ch.name) c.name = ch.name, changed = true;
      }
    }
    return changed;
  }

  // src/core/css.js
  var sheets = /* @__PURE__ */ new Map();
  function setCss(id, text) {
    let el = sheets.get(id);
    if (!el) {
      el = document.createElement("style");
      el.setAttribute("data-ytx-own", "");
      el.setAttribute("data-ytx-css", id);
      sheets.set(id, el);
    }
    if (el.textContent !== text) el.textContent = text;
    if (!el.isConnected) (document.head || document.documentElement).append(el);
  }
  function removeCss(id) {
    const el = sheets.get(id);
    if (el) {
      el.remove();
      sheets.delete(id);
    }
  }
  function ensureCss() {
    for (const el of sheets.values()) {
      if (!el.isConnected) (document.head || document.documentElement).append(el);
    }
  }
  function cssStats() {
    let rules2 = 0;
    for (const el of sheets.values()) rules2 += el.sheet?.cssRules?.length || 0;
    return { sheets: sheets.size, rules: rules2 };
  }
  onDispose(() => {
    for (const el of sheets.values()) el.remove();
    sheets.clear();
  });

  // src/core/icons.js
  var PATHS = {
    star: "M12 17.27 18.18 21l-1.64-7.03L22 9.24l-7.19-.61L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21z",
    starOutline: "M22 9.24l-7.19-.62L12 2 9.19 8.63 2 9.24l5.46 4.73L5.82 21 12 17.27 18.18 21l-1.63-7.03L22 9.24zM12 15.4l-3.76 2.27 1-4.28-3.32-2.88 4.38-.38L12 6.1l1.71 4.04 4.38.38-3.32 2.88 1 4.28L12 15.4z",
    moon: "M12 3a9 9 0 1 0 9 9c0-.46-.04-.92-.1-1.36a5.39 5.39 0 0 1-4.4 2.26 5.4 5.4 0 0 1-3.14-9.8c-.44-.06-.9-.1-1.36-.1z",
    copy: "M16 1H4c-1.1 0-2 .9-2 2v14h2V3h12V1zm3 4H8c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h11c1.1 0 2-.9 2-2V7c0-1.1-.9-2-2-2zm0 16H8V7h11v14z",
    close: "M19 6.41 17.59 5 12 10.59 6.41 5 5 6.41 10.59 12 5 17.59 6.41 19 12 13.41 17.59 19 19 17.59 13.41 12z",
    play: "M8 5v14l11-7z",
    more: "M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z",
    down: "M16.59 8.59 12 13.17 7.41 8.59 6 10l6 6 6-6z",
    refresh: "M17.65 6.35A7.96 7.96 0 0 0 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08A5.99 5.99 0 0 1 12 18c-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z",
    check: "M9 16.17 4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z",
    expand: "M21 11V3h-8l3.29 3.29-10 10L3 13v8h8l-3.29-3.29 10-10z",
    list: "M4 18h16v-2H4v2zm0-5h16v-2H4v2zm0-7v2h16V6H4z",
    back: "M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z",
    next: "M10 6 8.59 7.41 13.17 12l-4.58 4.59L10 18l6-6z",
    up: "M7.41 15.41 12 10.83l4.59 4.58L18 14l-6-6-6 6z",
    info: "M11 17h2v-6h-2v6zm1-15C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 18c-4.41 0-8-3.59-8-8s3.59-8 8-8 8 3.59 8 8-3.59 8-8 8zM11 9h2V7h-2v2z",
    undo: "M12.5 8c-2.65 0-5.05.99-6.9 2.6L2 7v9h9l-3.62-3.62a7.95 7.95 0 0 1 12.7 3.12l2.37-.78A10.5 10.5 0 0 0 12.5 8z",
    out: "M19 19H5V5h7V3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7h-2v7zM14 3v2h3.59l-9.83 9.83 1.41 1.41L19 6.41V10h2V3h-7z",
    color: "M12 3a9 9 0 0 0 0 18 1.5 1.5 0 0 0 1.1-2.5c-.23-.27-.37-.62-.37-1 0-.83.67-1.5 1.5-1.5H16a5 5 0 0 0 5-5c0-4.42-4.03-8-9-8zm-5.5 9a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3-4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm5 0a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3zm3 4a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3z",
    eye: "M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17a5 5 0 1 1 0-10 5 5 0 0 1 0 10zm0-8a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
    layout: "M3 3h8v8H3V3zm10 0h8v5h-8V3zm0 7h8v11h-8V10zM3 13h8v8H3v-8z",
    sliders: "M3 17v2h6v-2H3zM3 5v2h10V5H3zm10 16v-2h8v-2h-8v-2h-2v6h2zM7 9v2H3v2h4v2h2V9H7zm14 4v-2H11v2h10zm-6-4h2V7h4V5h-4V3h-2v6z",
    filter: "M10 18h4v-2h-4v2zM3 6v2h18V6H3zm3 7h12v-2H6v2z",
    grid: "M4 8h4V4H4v4zm6 12h4v-4h-4v4zm-6 0h4v-4H4v4zm0-6h4v-4H4v4zm6 0h4v-4h-4v4zm6-10v4h4V4h-4zm-6 4h4V4h-4v4zm6 6h4v-4h-4v4zm0 6h4v-4h-4v4z",
    group: "M4 6H2v14a2 2 0 0 0 2 2h14v-2H4V6zm16-4H8a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm0 14H8V4h12v12z",
    download: "M19 9h-4V3H9v6H5l7 7 7-7zM5 18v2h14v-2H5z",
    note: "M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z",
    chart: "M5 9.2h3V19H5V9.2zM10.6 5h2.8v14h-2.8V5zm5.6 8H19v6h-2.8v-6z",
    clock: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 18a8 8 0 1 1 0-16 8 8 0 0 1 0 16zm.5-13H11v6l5.25 3.15.75-1.23-4.5-2.67V7z",
    user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z",
    pulse: "M3 13h3.6l2.6-6.5 4.2 13L16.4 13H21v-2h-6l-1.4 3.2L9.4 1.5 5.4 11H3z"
  };
  var NS = "http://www.w3.org/2000/svg";
  var hasIcon = (name) => Object.hasOwn(PATHS, name);
  function icon(name, size = 24) {
    const svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", size);
    svg.setAttribute("height", size);
    svg.setAttribute("aria-hidden", "true");
    svg.style.cssText = `display:block;flex:none;width:${size}px;height:${size}px;fill:currentColor;pointer-events:none`;
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", PATHS[name]);
    p.setAttribute("fill", "currentColor");
    svg.append(p);
    return svg;
  }

  // src/features/sheet.js
  var T = IS_MUSIC ? { bg: "--ytmusic-brand-background-solid, #212121", fg: "--ytmusic-text-primary, #fff", fg2: "--ytmusic-text-secondary, #aaa" } : { bg: "--yt-sys-color-baseline--menu-background, #282828", fg: "--yt-sys-color-baseline--text-primary, #f1f1f1", fg2: "--yt-sys-color-baseline--text-secondary, #aaa" };
  var SURFACE_VARS = `--yx-bg: var(${T.bg}); --yx-fg: var(${T.fg}); --yx-fg2: var(${T.fg2});
  --yx-tone: color-mix(in srgb, var(--yx-fg) 10%, transparent); --yx-tone2: color-mix(in srgb, var(--yx-fg) 18%, transparent);`;
  var PHONE = "(max-width: 600px), (pointer: coarse) and (max-height: 500px)";
  var CSS = `
.ytx-sheet { ${SURFACE_VARS} position: fixed; z-index: 2350; inset: 0; display: flex; align-items: flex-end; pointer-events: none; }
.ytx-sheet * { box-sizing: border-box; }
.ytx-sheet-box { pointer-events: auto; display: flex; flex-direction: column; width: 380px; max-height: min(720px, calc(100vh - 170px)); margin: 0 0 88px 16px; border-radius: 16px; overflow: hidden;
  font: 400 14px/1.45 Roboto, Arial, sans-serif; color: var(--yx-fg); background: var(--yx-bg); box-shadow: 0 12px 40px rgba(0,0,0,.5); }
.ytx-sheet-head { flex: none; display: flex; align-items: flex-start; gap: 4px; padding: 16px 8px 8px 20px; }
.ytx-sheet-head > div { flex: 1; min-width: 0; }
.ytx-sheet-title { font-size: 20px; line-height: 1.25; font-weight: 700; }
.ytx-sheet-sub { margin-top: 2px; color: var(--yx-fg2); }
.ytx-sheet-ib { all: unset; box-sizing: border-box; flex: none; display: flex; align-items: center; justify-content: center; width: 44px; height: 44px; margin-top: -8px; border-radius: 22px; color: var(--yx-fg); cursor: pointer; -webkit-tap-highlight-color: transparent; }
.ytx-sheet-ib:active, .ytx-sheet-ib:hover { background: var(--yx-tone); }
.ytx-sheet-ib:focus-visible { outline: 2px solid var(--yx-fg); outline-offset: -2px; }
.ytx-sheet-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--yx-tone2) transparent; overscroll-behavior: contain; padding: 8px 20px 20px; }
.ytx-sheet-grip { display: none; }
@media ${PHONE} {
  .ytx-sheet { pointer-events: auto; background: rgba(0,0,0,.6); animation: ytx-sheet-fade .18s ease-out; }
  .ytx-sheet-box { width: 100%; max-width: 640px; max-height: 88vh; margin: 0 auto; border-radius: 24px 24px 0 0; box-shadow: none; animation: ytx-sheet-up .24s cubic-bezier(.2,.8,.2,1); }
  .ytx-sheet-grip { display: block; flex: none; width: 36px; height: 4px; margin: 10px auto 0; border-radius: 2px; background: var(--yx-tone2); }
  .ytx-sheet-head { touch-action: none; }
}
@keyframes ytx-sheet-up { from { transform: translateY(100%); } }
@keyframes ytx-sheet-fade { from { background: transparent; } }
@media (prefers-reduced-motion: reduce) { .ytx-sheet, .ytx-sheet-box { animation: none; } }
`;
  var open = null;
  function closeSheet() {
    open?.();
  }
  function openSheet({ title: title2, sub, body, actions: actions2 = [], css = "", onClose }) {
    closeSheet();
    setCss("sheet", CSS + css);
    const ib = (name, label, run2) => h("button", { type: "button", class: "ytx-sheet-ib", title: label, "aria-label": label, onclick: run2 }, icon(name));
    const head = h(
      "div",
      { class: "ytx-sheet-head" },
      h("div", null, h("div", { class: "ytx-sheet-title", text: title2 }), sub && h("div", { class: "ytx-sheet-sub", text: sub })),
      ...actions2.map((a) => ib(a.icon, a.label, a.run)),
      ib("close", "Schließen", () => close())
    );
    const box2 = h("div", { class: "ytx-sheet-box", role: "dialog", "aria-label": title2 }, h("div", { class: "ytx-sheet-grip" }), head, h("div", { class: "ytx-sheet-body" }, body));
    const root = h("div", { class: "ytx-sheet", "data-ytx-own": "" }, box2);
    const onKey = (e) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close();
    };
    const close = () => {
      if (open !== close) return;
      open = null;
      document.removeEventListener("keydown", onKey, true);
      root.remove();
      onClose?.();
    };
    root.addEventListener("click", (e) => e.target === root && close());
    document.addEventListener("keydown", onKey, true);
    let y0 = null;
    let dy = 0;
    head.addEventListener("pointerdown", (e) => {
      if (!matchMedia(PHONE).matches || e.target.closest("button")) return;
      y0 = e.clientY;
      head.setPointerCapture(e.pointerId);
    });
    head.addEventListener("pointermove", (e) => {
      if (y0 == null) return;
      dy = Math.max(0, e.clientY - y0);
      box2.style.transform = `translateY(${dy}px)`;
    });
    const end = (e) => {
      if (y0 == null) return;
      y0 = null;
      if (e.type === "pointerup" && dy > 90) return close();
      dy = 0;
      box2.style.transform = "";
    };
    head.addEventListener("pointerup", end);
    head.addEventListener("pointercancel", end);
    open = close;
    document.body.append(root);
    return close;
  }
  onDispose(closeSheet);

  // src/features/ui.js
  var CSS2 = `
.ytx-btn { all: initial; visibility: inherit; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 14px; border-radius: 18px; cursor: pointer; white-space: nowrap; user-select: none;
  font: 500 14px/36px Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-primary, #f1f1f1); background: var(--yt-sys-color-baseline--tonal-background, rgba(255,255,255,.1)); }
.ytx-btn:hover { background: var(--yt-sys-color-baseline--mono-tonal-hover, rgba(255,255,255,.2)); }
.ytx-btn:focus-visible { outline: 2px solid var(--yt-sys-color-baseline--call-to-action, #3ea6ff); }
.ytx-btn[disabled] { opacity: .5; cursor: default; }
.ytx-btn .ytx-ico { display: inline-flex; font-size: 16px; line-height: 1; }
.ytx-btn, .ytx-split { flex: none !important; }
.ytx-split { all: initial; visibility: inherit; display: inline-flex; align-items: stretch; margin-left: 8px; vertical-align: middle; }
.ytx-modal { position: fixed; z-index: 2500; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(0,0,0,.5); }
.ytx-modal > div { width: min(720px, 92vw); max-height: 80vh; display: flex; flex-direction: column; gap: 10px; padding: 16px; border-radius: 12px;
  font: 400 14px/1.4 Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-primary, #f1f1f1); background: var(--yt-sys-color-baseline--menu-background, #282828); }
.ytx-modal textarea { flex: 1; min-height: 300px; resize: vertical; padding: 8px; border-radius: 8px; font: 12px/1.4 ui-monospace, Consolas, monospace;
  color: inherit; background: var(--yt-sys-color-baseline--raised-background, #1f1f1f); border: 1px solid var(--yt-sys-color-baseline--outline, #444); }
.ytx-modal .ytx-row { display: flex; gap: 8px; justify-content: flex-end; align-items: center; }
.ytx-split > .ytx-btn:first-child { border-radius: 18px 0 0 18px; padding-right: 10px; }
.ytx-split > .ytx-btn:last-child { border-radius: 0 18px 18px 0; padding: 0 10px; border-left: 1px solid var(--yt-sys-color-baseline--outline, rgba(255,255,255,.2)); }
.ytx-small { height: 28px; line-height: 28px; font-size: 12px; padding: 0 10px; border-radius: 14px; }
.ytx-inline { all: initial; font: inherit; color: inherit; visibility: inherit; }
.ytx-note { all: initial; visibility: inherit; display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; font: 400 12px/1.4 Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-secondary, #aaa); }
.ytx-note b { font-weight: 500; color: var(--yt-sys-color-baseline--text-primary, #f1f1f1); }
.ytx-link { all: initial; visibility: inherit; cursor: pointer; font: 500 12px/1.4 Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--call-to-action, #3ea6ff); }
.ytx-link:hover { text-decoration: underline; }
.ytx-menu { ${SURFACE_VARS} position: fixed; z-index: 2300; min-width: 240px; max-width: 340px; max-height: 70vh; overflow: auto; padding: 8px 0; border-radius: 12px; box-sizing: border-box;
  font: 400 14px/1.35 Roboto, Arial, sans-serif; color: var(--yx-fg); background: var(--yx-bg);
  box-shadow: 0 4px 32px rgba(0,0,0,.4); }
.ytx-menu-title { padding: 8px 16px 6px; font-size: 13px; font-weight: 500; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; color: var(--yx-fg2); }
.ytx-menu-item { display: flex; align-items: center; gap: 10px; width: 100%; padding: 8px 16px; box-sizing: border-box; cursor: pointer; border: 0; background: none; text-align: left; font: inherit; color: inherit; }
.ytx-menu-item:focus { outline: none; box-shadow: none; }
.ytx-menu-item:hover, .ytx-menu-item:focus-visible { outline: none; background: var(--yx-tone); }
.ytx-menu-item[disabled] { opacity: .45; cursor: default; background: none; }
.ytx-menu-item .ytx-check { flex: none; width: 20px; height: 20px; color: var(--yx-fg); }
.ytx-menu-item .ytx-sub { margin-left: auto; padding-left: 12px; font-size: 12px; color: var(--yx-fg2); }
.ytx-menu-sep { height: 1px; margin: 8px 16px; background: var(--yx-tone); }
.ytx-menu-foot { padding: 6px 16px 2px; font-size: 12px; color: var(--yx-fg2); }
.ytx-menu-scrim { display: none; }
/* am handy kommt das menue von unten, mit zeilen in daumengroesse */
@media ${PHONE} {
  .ytx-menu-scrim { display: block; position: fixed; z-index: 2299; inset: 0; background: rgba(0,0,0,.6); }
  .ytx-menu { left: 0 !important; right: 0; top: auto !important; bottom: 0; width: 100%; max-width: 640px; margin: 0 auto; padding: 12px 0 16px; border-radius: 24px 24px 0 0; font-size: 16px; box-shadow: none; animation: ytx-menu-up .2s cubic-bezier(.2,.8,.2,1); }
  .ytx-menu-title { padding: 8px 20px 10px; font-size: 14px; }
  .ytx-menu-item { min-height: 48px; padding: 10px 20px; gap: 16px; }
  .ytx-menu-sep { margin: 8px 20px; }
  .ytx-menu-foot { padding: 8px 20px 0; font-size: 13px; }
}
@keyframes ytx-menu-up { from { transform: translateY(100%); } }
@media (prefers-reduced-motion: reduce) { .ytx-menu { animation: none; } }
.ytx-toast { position: fixed; z-index: 2400; left: 50%; bottom: 32px; transform: translateX(-50%); box-sizing: border-box; width: max-content; max-width: min(480px, calc(100vw - 32px)); padding: 12px 18px; border-radius: 12px;
  font: 400 14px/1.3 Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-primary-inverse, #0f0f0f); background: var(--yt-sys-color-baseline--inverted-background, #f1f1f1); box-shadow: 0 4px 16px rgba(0,0,0,.3); }
.ytx-toast[data-kind="error"] { background: #c62828; color: #fff; }
.ytx-badge { position: absolute; right: 4px; top: 4px; padding: 1px 5px; border-radius: 4px; pointer-events: none; font: 500 11px/16px Roboto, Arial, sans-serif; color: #fff; background: rgba(0,0,0,.75); }
`;
  function initUiCss() {
    setCss("ui", CSS2);
  }
  function button({ label, icon: icon2, title: title2, small, onClick }) {
    const b = h("button", { class: ["ytx-btn", small && "ytx-small"], type: "button", title: title2, "data-ytx-own": "" }, icon2 && h("span", { class: "ytx-ico" }, hasIcon(icon2) ? icon(icon2, 18) : icon2), label && h("span", { class: "ytx-label", text: label }));
    if (onClick)
      b.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        onClick(e);
      });
    return b;
  }
  function splitButton({ label, icon: icon2, title: title2, onMain, onMenu }) {
    const main = button({ label, icon: icon2, title: title2, onClick: onMain });
    const more = button({ icon: "down", title: "Optionen", onClick: (e) => onMenu(more, e) });
    const wrap = h("div", { class: "ytx-split", "data-ytx-own": "" }, main, more);
    wrap.main = main;
    wrap.more = more;
    return wrap;
  }
  var openMenu = null;
  function closeMenu() {
    openMenu?.__scrim.remove();
    openMenu?.remove();
    openMenu = null;
  }
  function showMenu(anchorEl, items) {
    const wasOpenForThis = openMenu && openMenu.__anchor === anchorEl;
    closeMenu();
    if (wasOpenForThis) return;
    const menu = h("div", { class: "ytx-menu", role: "menu", "data-ytx-own": "" });
    menu.__anchor = anchorEl;
    for (const it of items) {
      if (!it) continue;
      if (it.sep) menu.append(h("div", { class: "ytx-menu-sep" }));
      else if (it.title) menu.append(h("div", { class: "ytx-menu-title", text: it.title }));
      else if (it.foot) menu.append(h("div", { class: "ytx-menu-foot", text: it.foot }));
      else {
        const b = h(
          "button",
          { class: "ytx-menu-item", role: "menuitem", type: "button", disabled: it.disabled },
          it.checked !== void 0 && h("span", { class: "ytx-check" }, it.checked && icon("check", 20)),
          h("span", { text: it.label }),
          it.sub && h("span", { class: "ytx-sub", text: it.sub })
        );
        b.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!it.keepOpen) closeMenu();
          it.run?.();
        });
        menu.append(b);
      }
    }
    menu.__scrim = h("div", { class: "ytx-menu-scrim", "data-ytx-own": "" });
    menu.__scrim.addEventListener("click", closeMenu);
    document.body.append(menu.__scrim, menu);
    const r = anchorEl.getBoundingClientRect();
    const mw = menu.offsetWidth;
    const mh = menu.offsetHeight;
    let left = Math.min(r.left, window.innerWidth - mw - 8);
    let top2 = r.bottom + 6;
    if (top2 + mh > window.innerHeight - 8) top2 = Math.max(8, r.top - mh - 6);
    menu.style.left = `${Math.max(8, left)}px`;
    menu.style.top = `${top2}px`;
    openMenu = menu;
    if (matchMedia("(pointer: fine)").matches) menu.querySelector(".ytx-menu-item:not([disabled])")?.focus({ preventScroll: true });
  }
  var toastEl = null;
  var toastTimer = null;
  function toast(text, kind = "info", ms = 2600) {
    toastEl?.remove();
    clearTimeout(toastTimer);
    toastEl = h("div", { class: "ytx-toast", "data-kind": kind, "data-ytx-own": "", role: "status", text });
    document.body.append(toastEl);
    toastTimer = setTimeout(() => {
      toastEl?.remove();
      toastEl = null;
    }, ms);
  }
  function textDialog(title2, text) {
    document.querySelector(".ytx-modal")?.remove();
    const ta = h("textarea", { readonly: true, spellcheck: "false" });
    ta.value = text;
    const close = () => modal.remove();
    const closeBtn = button({ label: "Schließen", onClick: close });
    const modal = h("div", { class: "ytx-modal", "data-ytx-own": "" }, h("div", null, h("b", { text: title2 }), h("span", { class: "ytx-note", text: "Die Zwischenablage war blockiert. Der Text ist markiert, kopiere ihn mit Strg+C." }), ta, h("div", { class: "ytx-row" }, closeBtn)));
    modal.addEventListener("click", (e) => e.target === modal && close());
    modal.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") close();
    });
    document.body.append(modal);
    ta.focus();
    ta.select();
  }
  function setButtonBusy(btn2, busy, label) {
    const l = btn2.querySelector(".ytx-label");
    if (busy) {
      btn2.__label ??= l?.textContent;
      btn2.disabled = true;
      if (l && label) l.textContent = label;
    } else {
      btn2.disabled = false;
      if (l && btn2.__label != null) l.textContent = btn2.__label;
      btn2.__label = null;
    }
  }
  function initMenuDismiss() {
    listen(document, "pointerdown", (e) => {
      if (openMenu && !e.composedPath().includes(openMenu) && !e.composedPath().includes(openMenu.__scrim) && !e.composedPath().includes(openMenu.__anchor)) closeMenu();
    }, true);
    listen(document, "keydown", (e) => e.key === "Escape" && closeMenu(), true);
    listen(window, "resize", closeMenu);
    listen(document, "yt-navigate-start", closeMenu);
    onDispose(() => {
      closeMenu();
      toastEl?.remove();
    });
  }

  // src/features/youtube/subGroups/index.js
  var cards = () => site2.filters;
  var channelRefOf2 = (card) => site2.channels.channelRefOf(card);
  var channelPageInfo2 = () => site2.channels.channelPageInfo();
  var subscribedChannels2 = () => site2.channels.subscribedChannels();
  var readCard2 = (el) => cards().readCard(el);
  var ATTR = "data-ytx-sg-hide";
  var groupsData = () => store.bucket(GROUPS_BUCKET, normalizeGroups);
  var updateGroups = (fn) => store.updateBucket(GROUPS_BUCKET, fn, normalizeGroups);
  function addGroup(name) {
    const n = String(name || "").trim();
    if (!n) return null;
    let id = null;
    updateGroups((d) => {
      id = `g${Date.now().toString(36)}`;
      d.groups.push({ id, name: n, channels: [] });
    });
    return id;
  }
  function knownChannels() {
    const out = /* @__PURE__ */ new Map();
    const add2 = (c) => {
      if (!c?.name && !c?.id) return;
      const key2 = c.id || c.handle || `name:${c.name.toLowerCase()}`;
      const prev2 = out.get(key2);
      out.set(key2, { id: c.id || prev2?.id || null, handle: c.handle || prev2?.handle || null, name: c.name || prev2?.name || "" });
    };
    for (const c of subscribedChannels2()) add2(c);
    for (const el of outerCards()) add2(channelRefOf2(readCard2(el)));
    for (const g of groupsData().groups) for (const c of g.channels) add2(c);
    return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, "de"));
  }
  function outerCards() {
    const out = [];
    const f = cards();
    for (const root of f.activePageRoots()) {
      for (const el of qsa(f.CARD_SELECTORS.join(", "), root)) if (!el.parentElement?.closest(f.CARD_PARENT)) out.push(el);
    }
    return out;
  }
  function openPanelTab() {
    const panel = pageWindow.__ytx?.panel;
    if (!panel) return;
    panel.open();
    panel.select("subGroups");
  }
  var subGroups_default = {
    id: "subs.groups",
    label: "Abo-Gruppen",
    group: "Abos",
    description: "Eigene Gruppen wie „Tech“ oder „Musik“ für deine Abos. Filterleiste über dem Abo-Feed, Zuordnen auf der Kanalseite und im Tab „Abo-Gruppen“",
    pages: ["subscriptions", "channel"],
    stability: "mittel",
    anchors: ["subs.feedTop", "channel.headerButtons"],
    settings: {
      showNone: { type: "toggle", label: "Chip „Ohne Gruppe“ anzeigen", default: true },
      rememberGroup: { type: "toggle", label: "Zuletzt gewählte Gruppe merken", default: false }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      let active = s2.rememberGroup ? ctx.state.get("subs.activeGroup", null) : null;
      const stats2 = { checked: 0, hidden: 0 };
      ctx.css(`[${ATTR}] { display: none !important; }
.ytx-sg-bar { all: initial; visibility: inherit; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 12px 0 8px; font: 500 14px Roboto, Arial, sans-serif; }
.ytx-sg-chip { all: initial; visibility: inherit; cursor: pointer; padding: 6px 12px; border-radius: 8px; font: 500 14px/20px Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-primary, #f1f1f1); background: var(--yt-sys-color-baseline--additive-background, rgba(255,255,255,.1)); }
.ytx-sg-chip:hover { background: var(--yt-sys-color-baseline--mono-tonal-hover, rgba(255,255,255,.2)); }
.ytx-sg-chip[aria-pressed="true"] { color: var(--yt-sys-color-baseline--text-primary-inverse, #0f0f0f); background: var(--yt-sys-color-baseline--text-primary, #f1f1f1); }
.ytx-sg-chip small { opacity: .65; margin-left: 4px; font-size: 12px; }
.ytx-sg-edit { all: initial; visibility: inherit; cursor: pointer; font: 500 13px Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--call-to-action, #3ea6ff); margin-left: 4px; }
.ytx-sg-info { font: 400 12px Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-secondary, #aaa); margin-left: auto; }`);
      function apply() {
        const data2 = groupsData();
        let checked = 0;
        let hidden = 0;
        let learned = false;
        for (const el of outerCards()) {
          const card = readCard2(el);
          if (!card) continue;
          const ch = channelRefOf2(card);
          checked++;
          if (groupsOf(ch, data2).length && enrich(data2, ch)) learned = true;
          const show = ctx.nav.page !== "subscriptions" || visibleIn(ch, active, data2);
          if (show) el.removeAttribute(ATTR);
          else {
            el.setAttribute(ATTR, "");
            hidden++;
          }
        }
        if (learned) updateGroups((d) => Object.assign(d, data2));
        stats2.checked = checked;
        stats2.hidden = hidden;
      }
      function drawBar(node) {
        const data2 = groupsData();
        const chip = (id, label, count) => {
          const b = h("button", { type: "button", class: "ytx-sg-chip", "aria-pressed": String((active || null) === id) }, label, count != null && h("small", { text: String(count) }));
          b.addEventListener("click", () => {
            active = id;
            if (s2.rememberGroup) ctx.state.set("subs.activeGroup", id);
            apply();
            drawBar(node);
            window.scrollTo({ top: 0 });
          });
          return b;
        };
        const edit = h("button", { type: "button", class: "ytx-sg-edit", text: data2.groups.length ? "✎ Gruppen bearbeiten" : "+ Abo-Gruppe anlegen" });
        edit.addEventListener("click", openPanelTab);
        const kids = [chip(null, "Alle")];
        for (const g of data2.groups) kids.push(chip(g.id, g.name, g.channels.length));
        if (s2.showNone && data2.groups.length) kids.push(chip(NONE, "Ohne Gruppe"));
        kids.push(edit);
        if (active) kids.push(h("span", { class: "ytx-sg-info", text: `${stats2.checked - stats2.hidden} von ${stats2.checked} Videos` }));
        node.replaceChildren(...kids);
      }
      const bar = ctx.mount({
        id: "subs.groups.bar",
        anchor: "subs.feedTop",
        position: "before",
        when: () => ctx.nav.page === "subscriptions",
        create: () => h("div", { class: "ytx-sg-bar" }),
        update: (node) => drawBar(node)
      });
      const chan = ctx.mount({
        id: "subs.groups.channel",
        anchor: "channel.headerButtons",
        position: "append",
        when: () => ctx.nav.page === "channel" && !!channelPageInfo2(),
        create: () => {
          const b = button({
            label: "Gruppen",
            icon: "list",
            title: "Kanal einer Abo-Gruppe zuordnen",
            onClick: () => {
              const ch = channelPageInfo2();
              if (!ch) return toast("Kanal noch nicht erkannt");
              const data2 = groupsData();
              const items = [{ title: ch.name }];
              for (const g of data2.groups) {
                const on = groupsOf(ch, data2).some((x) => x.id === g.id);
                items.push({ label: g.name, checked: on, run: () => {
                  updateGroups((d) => toggleChannel(d, g.id, ch));
                  toast(`${ch.name} ${on ? "aus" : "in"} „${g.name}“`);
                  chan.refresh();
                } });
              }
              items.push({ sep: true }, { label: "Neue Gruppe …", run: () => {
                const name = pageWindow.prompt("Name der neuen Abo-Gruppe");
                const id = addGroup(name);
                if (!id) return;
                updateGroups((d) => toggleChannel(d, id, ch));
                toast(`${ch.name} in „${name.trim()}“`);
                chan.refresh();
              } }, { label: "Alle Gruppen verwalten", run: openPanelTab });
              showMenu(chan.node, items);
            }
          });
          b.style.marginLeft = "8px";
          return b;
        },
        update: (node) => {
          const ch = channelPageInfo2();
          const names = ch ? groupsOf(ch, groupsData()).map((g) => g.name) : [];
          const label = node.querySelector(".ytx-label");
          const text = names.length ? names.join(", ") : "Gruppen";
          if (label && label.textContent !== text) label.textContent = text;
        }
      });
      const off = ctx.onSweep(() => {
        if (ctx.nav.page === "subscriptions") {
          apply();
          if (bar.node && active) drawBar(bar.node);
        }
      });
      return {
        onPage(page) {
          if (page !== "subscriptions") for (const el of qsa(`[${ATTR}]`)) el.removeAttribute(ATTR);
          bar.refresh();
          chan.refresh();
        },
        update(next) {
          s2 = next;
          bar.refresh();
        },
        dispose() {
          off();
          for (const el of qsa(`[${ATTR}]`)) el.removeAttribute(ATTR);
          bar.destroy();
          chan.destroy();
        },
        health() {
          const n = groupsData().groups.length;
          if (ctx.nav.page === "subscriptions") return bar.ok ? { status: "ok", detail: `${n} Gruppen · ${active ? `Filter aktiv, ${stats2.hidden}/${stats2.checked} ausgeblendet` : "kein Filter"}` } : { status: "warn", detail: "Abo-Feed nicht gefunden (Anmeldung nötig)" };
          if (ctx.nav.page === "channel") return chan.ok ? { status: "ok", detail: "Gruppen-Button auf der Kanalseite" } : { status: "warn", detail: "Kanal-Kopf nicht gefunden" };
          return { status: "skip", detail: `${n} Gruppen` };
        },
        debug: { apply, setActive: (id) => (active = id, apply()), stats: stats2 }
      };
    }
  };

  // src/features/stats/logic.js
  var DAY2 = 24 * 3600 * 1e3;
  var pad = (n) => String(n).padStart(2, "0");
  var dayKey = (ts) => {
    const d = new Date(ts);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  function fromViews(views, groupsOf2 = () => []) {
    const out = [];
    for (const v of views || []) {
      if (!v || !(v.wallSec > 0)) continue;
      const key2 = v.channel?.id || v.channel?.name || "?";
      const cats = [...v.category ? [v.category] : [], ...groupsOf2(v.channel || {})];
      out.push({
        id: `yt:${v.id}`,
        src: "yt",
        start: v.startedAt,
        sec: v.wallSec,
        key: key2,
        name: v.channel?.name || "Unbekannt",
        item: v.videoId,
        title: v.title || v.videoId,
        cats,
        kind: v.kind || "video",
        done: v.percent != null ? v.percent >= 0.9 : null,
        skipped: v.percent != null ? v.percent < 0.3 : null,
        skipAt: v.percent ?? null,
        liked: false,
        device: v.device || null
      });
    }
    return out;
  }
  function fromPlays(plays, genresOf = () => []) {
    const out = [];
    for (const p of plays || []) {
      if (!p || !(p.listenedSec > 0)) continue;
      const a = p.artists?.[0];
      const key2 = p.artistKeys?.[0] || a?.id || a?.name || "?";
      out.push({
        id: `music:${p.id}`,
        src: "music",
        start: p.startedAt,
        sec: p.listenedSec,
        key: key2,
        name: a?.name || "Unbekannt",
        item: p.videoId,
        title: p.title || p.videoId,
        cats: genresOf(p) || [],
        kind: "song",
        done: !!p.completed,
        skipped: !!p.skipped,
        skipAt: p.skipped ? p.skipAtPct ?? null : null,
        liked: !!p.liked,
        device: p.device || null
      });
    }
    return out;
  }
  function dedupe(events) {
    const seen3 = /* @__PURE__ */ new Map();
    for (const e of events) if (!seen3.has(e.id)) seen3.set(e.id, e);
    return [...seen3.values()].sort((a, b) => a.start - b.start);
  }
  function period(kind, now = Date.now(), offset = 0, first = null) {
    const d = new Date(now);
    d.setHours(0, 0, 0, 0);
    if (kind === "week") {
      const dow = (d.getDay() + 6) % 7;
      const from2 = new Date(d.getFullYear(), d.getMonth(), d.getDate() - dow + offset * 7);
      const to = new Date(from2.getFullYear(), from2.getMonth(), from2.getDate() + 7);
      return { kind, from: +from2, to: +to, label: `Woche ab ${from2.getDate()}.${from2.getMonth() + 1}.` };
    }
    if (kind === "month") {
      const from2 = new Date(d.getFullYear(), d.getMonth() + offset, 1);
      const to = new Date(from2.getFullYear(), from2.getMonth() + 1, 1);
      return { kind, from: +from2, to: +to, label: from2.toLocaleDateString("de-DE", { month: "long", year: "numeric" }) };
    }
    if (kind === "year") {
      const from2 = new Date(d.getFullYear() + offset, 0, 1);
      return { kind, from: +from2, to: +new Date(from2.getFullYear() + 1, 0, 1), label: String(from2.getFullYear()) };
    }
    const from = first ? +new Date(new Date(first).setHours(0, 0, 0, 0)) : +d - 365 * DAY2;
    return { kind: "all", from, to: +d + DAY2, label: "Gesamt" };
  }
  function previous(p) {
    if (p.kind === "all") return null;
    return period(p.kind, p.from, -1);
  }
  function buckets(p) {
    const days = Math.round((p.to - p.from) / DAY2);
    const out = [];
    if (days <= 45) {
      for (let t = p.from; t < p.to; t += DAY2) {
        const d2 = new Date(t);
        out.push({ from: t, to: t + DAY2, label: `${d2.getDate()}.${d2.getMonth() + 1}.` });
      }
      for (const b of out) {
        b.from = +new Date(new Date(b.from + 36e5 * 3).setHours(0, 0, 0, 0));
        b.to = b.from + DAY2;
      }
      return { unit: "day", list: out };
    }
    if (days <= 400) {
      let t = p.from;
      while (t < p.to) {
        const d2 = new Date(t);
        const next = +new Date(d2.getFullYear(), d2.getMonth(), d2.getDate() + 7);
        out.push({ from: t, to: Math.min(next, p.to), label: `${d2.getDate()}.${d2.getMonth() + 1}.` });
        t = next;
      }
      return { unit: "week", list: out };
    }
    let d = new Date(new Date(p.from).getFullYear(), new Date(p.from).getMonth(), 1);
    while (+d < p.to) {
      const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
      out.push({ from: +d, to: +next, label: `${pad(d.getMonth() + 1)}/${String(d.getFullYear()).slice(2)}` });
      d = next;
    }
    return { unit: "month", list: out };
  }
  var inRange = (e, p) => e.start >= p.from && e.start < p.to;
  function rank(list, keyOf, nameOf, limit) {
    const m = /* @__PURE__ */ new Map();
    for (const e of list) {
      const k = keyOf(e);
      if (k == null) continue;
      const v = m.get(k) || { key: k, name: nameOf(e), src: e.src, sec: 0, count: 0 };
      v.sec += e.sec;
      v.count++;
      m.set(k, v);
    }
    return [...m.values()].sort((a, b) => b.sec - a.sec).slice(0, limit);
  }
  function withTrend(cur, prevList) {
    const prev2 = new Map(prevList.map((x, i) => [x.key, { ...x, place: i + 1 }]));
    return cur.map((x, i) => {
      const p = prev2.get(x.key);
      return { ...x, place: i + 1, prevSec: p?.sec || 0, prevPlace: p?.place || null, delta: p ? x.sec / Math.max(1, p.sec) - 1 : null };
    });
  }
  function shares(list, limit = 8) {
    const m = /* @__PURE__ */ new Map();
    let total = 0;
    for (const e of list) {
      if (!e.cats.length) continue;
      const part = e.sec / e.cats.length;
      for (const c of e.cats) m.set(c, (m.get(c) || 0) + part);
      total += e.sec;
    }
    const all = [...m.entries()].sort((a, b) => b[1] - a[1]);
    const top2 = all.slice(0, limit).map(([name, sec]) => ({ name, sec, share: total ? sec / total : 0 }));
    const rest = all.slice(limit).reduce((n, [, s2]) => n + s2, 0);
    if (rest) top2.push({ name: "Sonstige", sec: rest, share: rest / total, other: true });
    return { total, list: top2, unknownSec: list.filter((e) => !e.cats.length).reduce((n, e) => n + e.sec, 0) };
  }
  function behavior(list) {
    const n = list.length;
    const known3 = list.filter((e) => e.done != null);
    const skips = list.filter((e) => e.skipAt != null && (e.src === "yt" || e.skipped));
    const skipBins2 = Array(10).fill(0);
    for (const e of skips) skipBins2[Math.min(9, Math.floor(e.skipAt * 10))]++;
    return {
      count: n,
      done: known3.length ? known3.filter((e) => e.done).length / known3.length : null,
      skipped: known3.length ? known3.filter((e) => e.skipped).length / known3.length : null,
      skipBins: skipBins2,
      liked: n ? list.filter((e) => e.liked).length : 0,
      shorts: list.filter((e) => e.kind === "short").reduce((s2, e) => s2 + e.sec, 0)
    };
  }
  function sessions(list, gapMs = 10 * 60 * 1e3) {
    const out = [];
    let cur = null;
    for (const e of [...list].sort((a, b) => a.start - b.start)) {
      const end = e.start + e.sec * 1e3;
      if (cur && e.start - cur.end <= gapMs) {
        cur.end = Math.max(cur.end, end);
        cur.sec += e.sec;
      } else {
        cur = { start: e.start, end, sec: e.sec };
        out.push(cur);
      }
    }
    return out;
  }
  function records(all) {
    const byDay = /* @__PURE__ */ new Map();
    for (const e of all) byDay.set(dayKey(e.start), (byDay.get(dayKey(e.start)) || 0) + e.sec);
    const days = [...byDay.keys()].sort();
    let best = 0;
    let run2 = 0;
    let prev2 = null;
    for (const d of days) {
      const t = +/* @__PURE__ */ new Date(`${d}T12:00:00`);
      run2 = prev2 && Math.round((t - prev2) / DAY2) === 1 ? run2 + 1 : 1;
      best = Math.max(best, run2);
      prev2 = t;
    }
    const topDay = [...byDay.entries()].sort((a, b) => b[1] - a[1])[0] || null;
    const longest = sessions(all).sort((a, b) => b.sec - a.sec)[0] || null;
    return { streak: best, topDay: topDay && { day: topDay[0], sec: topDay[1] }, longestSession: longest, totalSec: all.reduce((n, e) => n + e.sec, 0), count: all.length };
  }
  function discovery(all, p) {
    const first = /* @__PURE__ */ new Map();
    for (const e of all) {
      const k = `${e.src}:${e.key}`;
      if (!first.has(k) || e.start < first.get(k).start) first.set(k, e);
    }
    const inP = all.filter((e) => inRange(e, p));
    const keys = new Set(inP.map((e) => `${e.src}:${e.key}`));
    const fresh = [...keys].filter((k) => inRange(first.get(k), p));
    const freshSet = new Set(fresh);
    const newSec = inP.filter((e) => freshSet.has(`${e.src}:${e.key}`)).reduce((n, e) => n + e.sec, 0);
    const total = inP.reduce((n, e) => n + e.sec, 0);
    return { total: keys.size, fresh: fresh.length, newShare: total ? newSec / total : 0, freshList: fresh.map((k) => first.get(k)).map((e) => ({ src: e.src, key: e.key, name: e.name, first: e.start })) };
  }
  var MARKS = [10, 50, 100, 250, 500, 1e3];
  function milestones(all, p) {
    const count = /* @__PURE__ */ new Map();
    const out = [];
    for (const e of all) {
      if (e.start >= p.to) break;
      const k = `${e.src}:${e.key}`;
      const n = (count.get(k) || 0) + 1;
      count.set(k, n);
      if (MARKS.includes(n) && inRange(e, p)) out.push({ src: e.src, key: e.key, name: e.name, n, at: e.start });
    }
    return out.sort((a, b) => b.n - a.n).slice(0, 8);
  }
  function analyze(allEvents, p, { limit = 10 } = {}) {
    const all = dedupe(allEvents);
    const list = all.filter((e) => inRange(e, p));
    const prevP = previous(p);
    const prevList = prevP ? all.filter((e) => inRange(e, prevP)) : [];
    const bySrc = (l, s2) => l.filter((e) => e.src === s2);
    const sum = (l) => l.reduce((n, e) => n + e.sec, 0);
    const b = buckets(p);
    const bars3 = b.list.map((x) => {
      const inB = list.filter((e) => e.start >= x.from && e.start < x.to);
      return { ...x, yt: sum(bySrc(inB, "yt")), music: sum(bySrc(inB, "music")) };
    });
    const heat = { yt: Array.from({ length: 7 }, () => Array(24).fill(0)), music: Array.from({ length: 7 }, () => Array(24).fill(0)) };
    for (const e of list) {
      const d = new Date(e.start);
      heat[e.src][(d.getDay() + 6) % 7][d.getHours()] += e.sec;
    }
    const side = (s2) => {
      const cur = bySrc(list, s2);
      const prev2 = bySrc(prevList, s2);
      return {
        sec: sum(cur),
        prevSec: prevP ? sum(prev2) : null,
        top: withTrend(rank(cur, (e) => e.key, (e) => e.name, limit), rank(prev2, (e) => e.key, (e) => e.name, 100)),
        items: rank(cur, (e) => e.item, (e) => `${e.title}\0${e.name}`, limit).map((x) => {
          const [title2, by] = x.name.split("\0");
          return { ...x, name: title2, by };
        }),
        cats: shares(cur),
        behavior: behavior(cur),
        sessions: sessions(cur)
      };
    };
    return {
      period: p,
      prevPeriod: prevP,
      total: sum(list),
      prevTotal: prevP ? sum(prevList) : null,
      unit: b.unit,
      bars: bars3,
      heat,
      yt: side("yt"),
      music: side("music"),
      discovery: discovery(all, p),
      milestones: milestones(all, p),
      records: records(all),
      devices: [...new Set(list.map((e) => e.device).filter(Boolean))]
    };
  }
  function detail(allEvents, { src: src2, key: key2, cat }, p) {
    const all = dedupe(allEvents).filter((e) => (src2 ? e.src === src2 : true) && (key2 != null ? e.key === key2 : true) && (cat ? e.cats.includes(cat) : true));
    const list = all.filter((e) => inRange(e, p));
    const b = buckets(p);
    const hours = Array(24).fill(0);
    for (const e of list) hours[new Date(e.start).getHours()] += e.sec;
    return {
      name: all[0]?.name || cat || key2,
      total: list.reduce((n, e) => n + e.sec, 0),
      count: list.length,
      first: all[0]?.start || null,
      allTime: all.reduce((n, e) => n + e.sec, 0),
      bars: b.list.map((x) => ({ ...x, sec: list.filter((e) => e.start >= x.from && e.start < x.to).reduce((n, e) => n + e.sec, 0) })),
      hours,
      items: rank(list, (e) => e.item, (e) => e.title, 10),
      behavior: behavior(list)
    };
  }

  // src/features/stats/dav.js
  var unxml = (s2) => s2.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  function tag(block, name) {
    const m = block.match(new RegExp(`<(?:[\\w-]+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, "i"));
    return m ? unxml(m[1].trim()) : "";
  }
  function parseDavList(xml) {
    const out = [];
    const re = /<(?:[\w-]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?response>/gi;
    for (const [, block] of String(xml).matchAll(re)) {
      let href = tag(block, "href");
      try {
        href = decodeURIComponent(href);
      } catch {
      }
      const dir = /<(?:[\w-]+:)?collection\b/i.test(block);
      out.push({ name: href.replace(/\/+$/, "").split("/").pop(), etag: tag(block, "getetag"), dir });
    }
    return out;
  }

  // src/features/stats/data.js
  var isMusic = () => site2.id === "music";
  var SRC = () => isMusic() ? "music" : "yt";
  async function localEvents(from = 0) {
    if (isMusic()) return fromPlays(await music.history.list({ from }));
    const views = await ytDb().byIndex("views", "startedAt", IDBKeyRange.lowerBound(from));
    const data2 = groupsData();
    return fromViews(views, (ch) => groupsOf(ch, data2).map((g) => g.name));
  }
  var cacheDb = null;
  var cache = () => cacheDb ||= openDatabase("ytx-stats", [(db3) => db3.createObjectStore("remote", { keyPath: "path" })]);
  var monthKey = (ts) => {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  };
  async function pushHistory({ months = 2 } = {}) {
    if (!cloudReady()) return { pushed: 0, skipped: "Nextcloud nicht eingerichtet" };
    const dev = deviceId();
    const now = /* @__PURE__ */ new Date();
    const from = +new Date(now.getFullYear(), now.getMonth() - (months - 1), 1);
    const events = await localEvents(from);
    for (const dir of ["history", `history/${dev}`]) {
      const r = await cloudRequest("MKCOL", dir);
      if (![201, 405].includes(r.status)) throw new Error(`Nextcloud ${dir}: HTTP ${r.status}`);
    }
    const byMonth = /* @__PURE__ */ new Map();
    for (const e of events) {
      const k = monthKey(e.start);
      if (!byMonth.has(k)) byMonth.set(k, []);
      byMonth.get(k).push(e);
    }
    let pushed = 0;
    for (const [month, list] of byMonth) {
      const body = JSON.stringify({ v: 1, device: dev, site: site2.id, src: SRC(), month, at: Date.now(), events: list });
      const r = await cloudRequest("PUT", `history/${dev}/${site2.id}-${month}.json`, body);
      if (r.status < 200 || r.status >= 300) throw new Error(`Nextcloud hochladen: HTTP ${r.status}`);
      pushed += list.length;
    }
    return { pushed, months: byMonth.size };
  }
  var LIST_BODY = '<?xml version="1.0"?><d:propfind xmlns:d="DAV:"><d:prop><d:getetag/><d:resourcetype/></d:prop></d:propfind>';
  async function listDir(path) {
    const r = await cloudRequest("PROPFIND", path, LIST_BODY, { Depth: "1", "Content-Type": "application/xml" });
    if (r.status === 404) return [];
    if (r.status !== 207) throw new Error(`Nextcloud Liste: HTTP ${r.status}`);
    return parseDavList(r.text).slice(1);
  }
  async function remoteEvents() {
    if (!cloudReady()) return { events: [], files: 0, note: "Nextcloud nicht eingerichtet, nur Daten dieses Geräts" };
    const dev = deviceId();
    const db3 = cache();
    const events = [];
    let files = 0;
    const devices = (await listDir("history")).filter((x) => x.dir);
    for (const d of devices) {
      for (const f of await listDir(`history/${d.name}`)) {
        if (f.dir || !f.name.endsWith(".json")) continue;
        if (d.name === dev && f.name.startsWith(`${site2.id}-`)) continue;
        const path = `history/${d.name}/${f.name}`;
        let hit = await db3.get("remote", path).catch(() => null);
        if (!hit || hit.etag !== f.etag) {
          const r = await cloudRequest("GET", path);
          if (r.status !== 200) continue;
          try {
            const j = JSON.parse(r.text);
            hit = { path, etag: f.etag, device: j.device, site: j.site, events: Array.isArray(j.events) ? j.events : [] };
            await db3.put("remote", hit);
          } catch (e) {
            log.warn(`statistik ${path}`, e);
            continue;
          }
        }
        files++;
        events.push(...hit.events);
      }
    }
    return { events, files, devices: devices.length };
  }
  async function cachedRemote() {
    try {
      const dev = deviceId();
      const all = await cache().getAll("remote");
      return all.filter((x) => !(x.device === dev && x.site === site2.id)).flatMap((x) => x.events);
    } catch {
      return [];
    }
  }

  // src/panel/styles.js
  var PANEL_CSS = `
:host { all: initial; }
* { box-sizing: border-box; scrollbar-width: thin; scrollbar-color: var(--tone2) transparent; }
.panel {
  --bg: var(--yt-sys-color-baseline--menu-background, #212121);
  --bg2: var(--yt-sys-color-baseline--raised-background, #2a2a2a);
  --fg: var(--yt-sys-color-baseline--text-primary, #f1f1f1);
  --fg2: var(--yt-sys-color-baseline--text-secondary, #aaa);
  --line: var(--yt-sys-color-baseline--outline, rgba(255,255,255,.12));
  --hover: var(--yt-sys-color-baseline--additive-background, rgba(255,255,255,.08));
  --accent: var(--yt-sys-color-baseline--call-to-action, #3ea6ff);
  --tone: color-mix(in srgb, var(--fg) 8%, transparent); --tone2: color-mix(in srgb, var(--fg) 15%, transparent); --ok: #3fb950; --warn: #d29922; --fail: #f85149; --skip: #6e7681;
  position: fixed; z-index: 2250; top: 64px; right: 12px; bottom: 12px; width: min(440px, calc(100vw - 24px));
  min-width: min(300px, calc(100vw - 16px)); min-height: min(220px, calc(100vh - 16px)); max-width: calc(100vw - 16px); max-height: calc(100vh - 16px);
  display: flex; flex-direction: column; overflow: hidden; resize: both; border-radius: 16px;
  font: 400 14px/1.45 Roboto, "Segoe UI", Arial, sans-serif; color: var(--fg); background: var(--bg);
  box-shadow: 0 8px 40px rgba(0,0,0,.45); border: 1px solid var(--line);
}
.panel[hidden] { display: none; }
header { flex: none; display: flex; align-items: center; gap: 8px; padding: 12px 8px 8px 16px; cursor: move; user-select: none; touch-action: none; }
header button { cursor: pointer; }
header .logo { flex: 1; min-width: 0; font-weight: 700; font-size: 20px; line-height: 1.2; }
header .back { margin-left: -8px; }
.iconbtn { display: inline-flex; align-items: center; justify-content: center; padding: 0; width: 36px; height: 36px; border: 0; border-radius: 50%; background: none; color: var(--fg2); cursor: pointer; font-size: 16px; }
.iconbtn:hover { background: var(--hover); color: var(--fg); }
.nav { display: flex; align-items: center; gap: 16px; width: 100%; padding: 12px 0; border: 0; background: none; color: var(--fg); cursor: pointer; font: 500 15px/1.3 inherit; font-family: inherit; text-align: left; }
.nav .name { flex: 1; min-width: 0; }
.nav .extra { color: var(--fg2); font-weight: 400; font-size: 13px; }
.nav > svg:first-child { color: var(--accent); }
.nav > svg:last-child { color: var(--fg2); }
.nav:hover .name { text-decoration: underline; text-underline-offset: 3px; }
[hidden] { display: none !important; }
.keep { white-space: nowrap; }
.why { display: inline-flex; vertical-align: middle; margin: -8px 0 -8px -2px; padding: 8px; border: 0; background: none; color: var(--fg2); opacity: .7; cursor: pointer; }
.why[aria-expanded="true"] { color: var(--accent); opacity: 1; }
.pick:focus-visible, .nav:focus-visible, .why:focus-visible, .title:focus-visible, .btn:focus-visible, .chip:focus-visible, .seg button:focus-visible, .switch:focus-visible, .iconbtn:focus-visible, summary:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
.parts { margin: 0 0 12px; }
.parts .seg { display: flex; }
.parts .seg button { flex: 1; padding: 9px 8px; font-size: 13px; }
.designs { display: grid; grid-template-columns: repeat(auto-fill, minmax(104px, 1fr)); gap: 16px 12px; margin: 4px 0 12px; }
.design { padding: 0; border: 0; background: none; color: var(--fg); cursor: pointer; font: 500 13px/1.3 inherit; font-family: inherit; text-align: left; }
.design .mini { display: flex; flex-direction: column; gap: 5px; padding: 8px 8px 10px; border-radius: 12px; box-shadow: 0 0 0 1px var(--line); }
.design i { display: block; height: 4px; border-radius: 2px; }
.design .pic { position: relative; height: 40px; margin-bottom: 3px; overflow: hidden; }
.design .bar { position: absolute; left: 0; bottom: 0; width: 45%; height: 3px; border-radius: 0; }
.design .pill { width: 30px; height: 9px; margin-top: 3px; border-radius: 5px; }
.design[aria-pressed="true"] .mini { box-shadow: 0 0 0 2px var(--bg), 0 0 0 4px var(--accent); }
.design .name { display: flex; align-items: center; gap: 4px; margin-top: 8px; }
.design:focus-visible { outline: none; }
.design:focus-visible .mini { outline: 2px solid var(--fg); outline-offset: 5px; }
main { flex: 1 1 auto; min-height: 120px; overflow: auto; overscroll-behavior: contain; padding: 12px 16px 24px; }
.flash { position: absolute; left: 16px; right: 16px; bottom: 16px; padding: 12px 16px; border-radius: 12px; background: var(--fg); color: var(--bg); font-size: 14px; }
h3 { margin: 28px 0 8px; font-size: 16px; line-height: 1.3; font-weight: 700; color: var(--fg); }
h3:first-child { margin-top: 4px; }
details { border-bottom: 1px solid var(--line); }
details > summary { list-style: none; cursor: pointer; padding: 14px 0; font-size: 15px; font-weight: 500; display: flex; align-items: center; gap: 8px; }
details > summary::-webkit-details-marker { display: none; }
details > summary::after { content: ''; flex: none; width: 8px; height: 8px; margin: -4px 4px 0 4px; border: solid var(--fg2); border-width: 0 2px 2px 0; transform: rotate(45deg); transition: transform .15s; }
details[open] > summary::after { transform: translateY(4px) rotate(225deg); }
details > summary .count { margin-left: auto; color: var(--fg2); font-weight: 400; font-size: 13px; }
details > summary:not(:has(.count))::after { margin-left: auto; }
details > .body { padding: 0 0 12px; }
.row { display: flex; align-items: center; gap: 16px; padding: 9px 0; }
.row .label { flex: 1; min-width: 0; }
.row .label small { display: block; color: var(--fg2); font-size: 12px; line-height: 1.4; margin-top: 2px; }
.row.stack { flex-direction: column; align-items: stretch; gap: 6px; }
.badge { display: inline-block; padding: 0 6px; border-radius: 6px; font-size: 11px; line-height: 18px; vertical-align: 1px; margin-left: 6px; background: var(--tone); color: var(--fg2); }
.badge.radical { background: rgba(248,81,73,.15); color: var(--fail); }
.badge.hits { min-width: 18px; text-align: center; }
.badge.hits.zero { opacity: .45; }
.seg { display: inline-flex; flex: none; padding: 2px; border-radius: 10px; background: var(--tone); }
.seg button { border: 0; border-radius: 8px; padding: 6px 9px; background: none; color: var(--fg2); cursor: pointer; font: 500 12px/1.2 inherit; font-family: inherit; }
.seg button:hover { color: var(--fg); }
.seg button[aria-pressed="true"] { background: var(--fg); color: var(--bg); }
select, input[type="text"], input[type="number"], input[type="search"], textarea {
  font: inherit; color: var(--fg); background: var(--tone); border: 1px solid transparent; border-radius: 10px; padding: 7px 10px; min-width: 0; }
select option { color: var(--fg); background: var(--bg); }
select:focus, input:focus, textarea:focus { outline: 2px solid var(--accent); outline-offset: -1px; }
textarea { width: 100%; min-height: 64px; resize: vertical; font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
input[type="number"] { width: 90px; }
input[type="search"] { width: 100%; }
input[type="color"] { width: 34px; height: 26px; padding: 0; border: 1px solid var(--line); border-radius: 6px; background: none; cursor: pointer; }
input[type="range"] { width: 130px; accent-color: var(--accent); }
.val { width: 58px; text-align: right; color: var(--fg2); font-variant-numeric: tabular-nums; font-size: 12px; }
.val.set { color: var(--fg); font-weight: 500; }
.switch { position: relative; flex: none; width: 40px; height: 24px; border-radius: 12px; border: 0; background: var(--tone2); cursor: pointer; transition: background .15s; }
.switch::after { content: ''; position: absolute; top: 4px; left: 4px; width: 16px; height: 16px; border-radius: 50%; background: var(--fg2); transition: transform .15s; }
.switch[aria-checked="true"] { background: var(--accent); }
.switch[aria-checked="true"]::after { transform: translateX(16px); background: var(--bg); }
.btn { border: 0; border-radius: 18px; padding: 9px 14px; background: var(--tone); color: var(--fg); cursor: pointer; font: 500 13px/1.2 inherit; font-family: inherit; }
.btn:hover { background: var(--tone2); }
.btn.primary { background: var(--fg); color: var(--bg); }
.btn.danger { color: var(--fail); }
.btn.tiny { padding: 6px 10px; font-size: 12px; }
.btns { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px 0; }
.reset { display: inline-flex; border: 0; background: none; color: var(--fg2); cursor: pointer; font-size: 13px; padding: 2px 4px; visibility: hidden; }
.reset.on { visibility: visible; }
.reset:hover { color: var(--fg); }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { border: 0; border-radius: 8px; padding: 7px 11px; background: var(--tone); color: var(--fg); cursor: pointer; font: 500 12px/1.2 inherit; font-family: inherit; }
.chip[aria-pressed="true"] { background: var(--fg); color: var(--bg); }
.card > .head { display: flex; align-items: center; gap: 12px; }
.card > .head .title { flex: 1; min-width: 0; display: flex; align-items: center; gap: 8px; padding: 12px 0; border: 0; background: none; color: var(--fg); cursor: pointer; text-align: left; font: 500 15px/1.3 inherit; font-family: inherit; }
.card > .head .title .dot { margin: 0; }
.card > .more { padding: 0 0 12px; }
.card .desc { margin: 0 52px 4px 0; color: var(--fg2); font-size: 13px; }
.status { display: flex; align-items: flex-start; gap: 10px; padding: 8px 0; }
.dot { flex: none; width: 8px; height: 8px; margin-top: 5px; border-radius: 50%; background: var(--skip); }
.dot.ok { background: var(--ok); } .dot.warn { background: var(--warn); } .dot.fail { background: var(--fail); }
.status .txt { flex: 1; min-width: 0; }
.status .txt small { display: block; color: var(--fg2); font-size: 11px; word-break: break-word; }
.summary { display: flex; gap: 12px; margin: 4px 0 8px; font-size: 12px; }
.summary span b { font-size: 15px; margin-right: 3px; }
.muted { color: var(--fg2); font-size: 12px; }
.hint { color: var(--fg2); font-size: 11px; margin: 4px 0; }
.err { color: var(--fail); font-size: 11px; }
.orderlist { display: flex; flex-direction: column; gap: 4px; margin: 6px 0; }
.orderlist .item { display: flex; align-items: center; gap: 6px; padding: 4px 6px; border: 1px solid var(--line); border-radius: 8px; }
.orderlist .item span { flex: 1; }
.pick { flex: 1; min-width: 0; display: flex; align-items: center; gap: 12px; padding: 10px 0; border: 0; background: none; color: var(--fg); cursor: pointer; text-align: left; font: 500 15px/1.3 inherit; font-family: inherit; }
.pick > .mark { flex: none; width: 22px; height: 22px; display: grid; place-items: center; border-radius: 50%; box-shadow: inset 0 0 0 2px var(--fg2); }
.pick[aria-pressed="true"] > .mark { background: var(--accent); color: var(--bg); box-shadow: none; }
.profiles .prow { display: flex; align-items: center; gap: 8px; }
.kbd { font-family: ui-monospace, Consolas, monospace; font-size: 11px; padding: 3px 8px; min-width: 90px; text-align: center; }
.kbd.rec { outline: 2px solid var(--accent); }
/* handy: ein blatt von unten, volle breite, zeilen in daumengroesse */
@media (max-width: 600px) {
  .panel { left: 0 !important; right: 0 !important; top: auto !important; bottom: 0 !important; width: auto !important; max-width: none; height: 88vh !important; max-height: 88vh; resize: none; border: 0; border-radius: 24px 24px 0 0; box-shadow: 0 0 0 100vmax rgba(0,0,0,.6); }
  header { cursor: default; padding: 16px 8px 8px 20px; }
  main { padding: 12px 20px 32px; }
  /* auswahl mit mehreren stufen passt nicht neben den text */
  .row:has(> .seg) { flex-wrap: wrap; gap: 8px; }
  .row:has(> .seg) > .label { flex-basis: 100%; }
  .row:has(> .seg) > .seg { flex: 1; }
  .row > .seg button { flex: 1; }
  .row:has(> select) { flex-wrap: wrap; gap: 8px; }
  .row:has(> select) > .label { flex-basis: 100%; }
  .row > select { flex: 1; width: 100%; }
}
@media (pointer: coarse) {
  .panel { font-size: 15px; }
  .nav { padding: 14px 0; font-size: 16px; }
  .seg button { padding: 10px 9px; font-size: 13px; }
  .switch { width: 52px; height: 32px; border-radius: 16px; }
  .switch::after { top: 6px; left: 6px; width: 20px; height: 20px; }
  .switch[aria-checked="true"]::after { transform: translateX(20px); }
  .btn { padding: 12px 16px; border-radius: 22px; font-size: 14px; }
  .btn.tiny { padding: 9px 12px; font-size: 13px; }
  .chip { padding: 10px 12px; font-size: 13px; }
  .iconbtn { width: 44px; height: 44px; }
  .row .label small { font-size: 13px; }
  select, input[type="text"], input[type="number"], input[type="search"] { padding: 10px 12px; font-size: 15px; }
  input[type="range"] { width: 120px; }
}
.log { font-family: ui-monospace, Consolas, monospace; font-size: 11px; white-space: pre-wrap; word-break: break-word; color: var(--fg2); max-height: 200px; overflow: auto; }
`;

  // src/features/music/logic/genres.js
  var GENRE_GROUPS = [
    ["Techno", ["Techno", "Hard Techno", "Melodic Techno", "Minimal Techno", "Peak Time Techno", "Acid Techno", "Industrial Techno", "Schranz", "Hypnotic Techno", "Rave"]],
    ["Hardstyle & Hard Dance", ["Hardstyle", "Euphoric Hardstyle", "Rawstyle", "Hardcore", "Frenchcore", "Uptempo Hardcore", "Hard Dance", "Hardtekk", "Happy Hardcore"]],
    ["Hip-Hop & Rap", ["Deutschrap", "Straßenrap", "Trap", "Deutsch Trap", "Drill", "UK Drill", "Boom Bap", "Cloud Rap", "Phonk", "Lo-Fi Hip-Hop", "Old School Hip-Hop", "Conscious Rap", "Afro Trap", "Melodic Rap", "R&B"]],
    ["Elektronisch", ["House", "Tech House", "Deep House", "Afro House", "Drum & Bass", "Dubstep", "Trance", "Psytrance", "EDM", "Future Bass"]],
    ["Weitere", ["Pop", "Deutschpop", "Indie", "Rock", "Metal", "Punk", "Reggaeton", "Afrobeats", "Schlager", "Jazz", "Klassik", "Soundtrack"]]
  ];
  var ALL_GENRES = GENRE_GROUPS.flatMap(([, list]) => list);
  function suggestGenres(favorites = [], { extra = [], limit = 10 } = {}) {
    const have = new Set(favorites.map((g) => g.toLowerCase()));
    const near = GENRE_GROUPS.filter(([, list]) => list.some((g) => have.has(g.toLowerCase()))).flatMap(([, list]) => list);
    const spread = GENRE_GROUPS.flatMap(([, list]) => list.slice(0, 2));
    return [.../* @__PURE__ */ new Set([...extra, ...near, ...spread])].filter((g) => g && !have.has(g.toLowerCase())).slice(0, limit);
  }

  // src/features/stats/colors.js
  var SRC_COLOR = { yt: "#ff5a4f", music: "#b07cff" };
  var SRC_LABEL = { yt: "YouTube", music: "Music" };
  var YT_CATEGORIES = {
    "Film & Animation": ["Film & Animation", "#e8a33d"],
    "Autos & Vehicles": ["Autos & Fahrzeuge", "#8d9aa6"],
    Music: ["Musik", "#b07cff"],
    "Pets & Animals": ["Tiere", "#7cc576"],
    Sports: ["Sport", "#2fb3a5"],
    "Travel & Events": ["Reisen & Events", "#4fa3e0"],
    Gaming: ["Gaming", "#3fbf5f"],
    "People & Blogs": ["Menschen & Blogs", "#f08ab8"],
    Comedy: ["Comedy", "#f5d042"],
    Entertainment: ["Unterhaltung", "#ff8a4c"],
    "News & Politics": ["Nachrichten & Politik", "#5b7cfa"],
    "Howto & Style": ["Anleitungen & Stil", "#d97fd0"],
    Education: ["Bildung", "#39c2e8"],
    "Science & Technology": ["Wissenschaft & Technik", "#22a7f0"],
    "Nonprofits & Activism": ["Gemeinnützig", "#a3b84f"]
  };
  var catLabel = (name) => YT_CATEGORIES[name]?.[0] || name;
  var PALETTE = ["#ff8a4c", "#3fbf5f", "#5b7cfa", "#f5d042", "#e8619a", "#2fb3a5", "#b07cff", "#e8a33d", "#39c2e8", "#a3b84f", "#d97fd0", "#c9784f"];
  var GROUP_HUE = { "Techno": 174, "Hardstyle & Hard Dance": 350, "Hip-Hop & Rap": 28, "Elektronisch": 205, "Weitere": 280 };
  var GENRE_COLOR = /* @__PURE__ */ new Map();
  for (const [group, list] of GENRE_GROUPS) {
    const hue = GROUP_HUE[group] ?? 0;
    list.forEach((g, i) => GENRE_COLOR.set(g.toLowerCase(), `hsl(${hue + (i % 3 - 1) * 8} ${62 + i % 2 * 10}% ${48 + i % 4 * 7}%)`));
  }
  function hash(s2) {
    let x = 2166136261;
    for (let i = 0; i < s2.length; i++) x = Math.imul(x ^ s2.charCodeAt(i), 16777619);
    return x >>> 0;
  }
  function catColor(name) {
    if (!name || name === "Sonstige") return "#7a7a7a";
    return YT_CATEGORIES[name]?.[1] || GENRE_COLOR.get(String(name).toLowerCase()) || PALETTE[hash(String(name).toLowerCase()) % PALETTE.length];
  }
  function catColors(names) {
    const used = /* @__PURE__ */ new Set();
    const out = /* @__PURE__ */ new Map();
    for (const n of names) {
      let c = catColor(n);
      if (used.has(c) && n !== "Sonstige") {
        const start = hash(String(n).toLowerCase());
        for (let i = 1; i <= PALETTE.length && used.has(c); i++) c = PALETTE[(start + i) % PALETTE.length];
      }
      used.add(c);
      out.set(n, c);
    }
    return out;
  }

  // src/features/stats/charts.js
  var NS2 = "http://www.w3.org/2000/svg";
  function s(tag2, attrs = {}, ...kids) {
    const el = document.createElementNS(NS2, tag2);
    for (const [k, v] of Object.entries(attrs)) if (v != null) el.setAttribute(k, String(v));
    for (const c of kids.flat()) if (c) el.append(c);
    return el;
  }
  var title = (text) => s("title", {}, document.createTextNode(text));
  var mins = (sec) => formatDuration(sec);
  function stackedBars(bars3, { srcs = ["yt", "music"], onPick } = {}) {
    const W = 320;
    const H5 = 110;
    const n = bars3.length || 1;
    const gap = n > 40 ? 1 : 3;
    const bw = Math.max(2, (W - gap * (n - 1)) / n);
    const max = Math.max(60, ...bars3.map((b) => srcs.reduce((t, k) => t + (b[k] || 0), 0)));
    const svg = s("svg", { viewBox: `0 0 ${W} ${H5 + 16}`, class: "chart", role: "img" });
    bars3.forEach((b, i) => {
      const x = i * (bw + gap);
      let y = H5;
      const total = srcs.reduce((t, k) => t + (b[k] || 0), 0);
      const g = s("g", { class: onPick ? "pick" : null }, title(`${b.label}: ${mins(total)}${srcs.length > 1 ? ` (YouTube ${mins(b.yt || 0)}, Music ${mins(b.music || 0)})` : ""}`));
      if (!total) g.append(s("rect", { x, y: H5 - 2, width: bw, height: 2, fill: "currentColor", opacity: 0.18 }));
      for (const k of srcs) {
        const hgt = (b[k] || 0) / max * H5;
        if (!hgt) continue;
        y -= hgt;
        g.append(s("rect", { x, y, width: bw, height: Math.max(1, hgt), rx: 1.5, fill: SRC_COLOR[k] }));
      }
      if (onPick) g.addEventListener("click", () => onPick(b));
      svg.append(g);
    });
    const marks = n <= 8 ? bars3.map((_, i) => i) : [0, Math.floor(n / 2), n - 1];
    for (const i of marks) {
      const anchor = n <= 8 ? "middle" : i === 0 ? "start" : i === n - 1 ? "end" : "middle";
      const x = anchor === "start" ? 0 : anchor === "end" ? W : i * (bw + gap) + bw / 2;
      const t = s("text", { x, y: H5 + 12, "text-anchor": anchor, class: "axis" });
      t.textContent = bars3[i]?.label || "";
      svg.append(t);
    }
    return svg;
  }
  var WD = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  function heatmap(grid, color2) {
    const cw = 12;
    const ch = 12;
    const L = 20;
    const svg = s("svg", { viewBox: `0 0 ${L + 24 * cw} ${7 * ch + 14}`, class: "chart", role: "img" });
    const max = Math.max(1, ...grid.flat());
    grid.forEach((row2, d) => {
      const t = s("text", { x: 0, y: d * ch + 9, class: "axis" });
      t.textContent = WD[d];
      svg.append(t);
      row2.forEach((v, hr) => {
        svg.append(s("rect", { x: L + hr * cw + 0.5, y: d * ch + 0.5, width: cw - 1, height: ch - 1, rx: 2, fill: v ? color2 : "currentColor", opacity: v ? 0.15 + 0.85 * Math.sqrt(v / max) : 0.06 }, title(`${WD[d]} ${hr}–${hr + 1} Uhr: ${mins(v)}`)));
      });
    });
    for (const hr of [0, 6, 12, 18]) {
      const t = s("text", { x: L + hr * cw, y: 7 * ch + 11, class: "axis" });
      t.textContent = `${hr}`;
      svg.append(t);
    }
    return svg;
  }
  function shareBar(cats, { onPick } = {}) {
    const bar = h("div", { class: "share" });
    const legend = h("div", { class: "legend" });
    const colors = catColors(cats.list.map((c) => c.name));
    for (const c of cats.list) {
      const color2 = colors.get(c.name);
      const label = catLabel(c.name);
      bar.append(h("span", { title: `${label}: ${Math.round(c.share * 100)} %`, style: { flex: `${c.share} 0 0`, background: color2 } }));
      const item = h("button", { type: "button", class: "leg", disabled: c.other || !onPick }, h("i", { style: { background: color2 } }), `${label} `, h("small", { text: `${Math.round(c.share * 100)} %` }));
      if (onPick && !c.other) item.addEventListener("click", () => onPick(c.name));
      legend.append(item);
    }
    return h("div", null, bar, legend);
  }
  function rankList(list, { color: color2, onPick, sub } = {}) {
    const max = Math.max(1, ...list.map((x) => x.sec));
    return h("ol", { class: "rank" }, ...list.map((x) => {
      let trend = null;
      if (x.prevPlace == null && x.place) trend = h("span", { class: "tr new", text: "neu" });
      else if (x.prevPlace && x.prevPlace > x.place) trend = h("span", { class: "tr up", text: `▲${x.prevPlace - x.place}` });
      else if (x.prevPlace && x.prevPlace < x.place) trend = h("span", { class: "tr down", text: `▼${x.place - x.prevPlace}` });
      const row2 = h(
        "li",
        { class: onPick ? "pick" : null },
        h("div", { class: "rl" }, h("span", { class: "nm", text: x.name }), trend, h("span", { class: "val", text: mins(x.sec) })),
        sub ? h("small", { text: sub(x) }) : null,
        h("div", { class: "rb" }, h("span", { style: { width: `${x.sec / max * 100}%`, background: color2 } }))
      );
      if (onPick) row2.addEventListener("click", () => onPick(x));
      return row2;
    }));
  }
  function skipBins(bins, color2) {
    const max = Math.max(1, ...bins);
    const svg = s("svg", { viewBox: "0 0 200 60", class: "chart small", role: "img" });
    bins.forEach((v, i) => {
      const hgt = v / max * 44;
      svg.append(s("rect", { x: i * 20 + 1, y: 46 - hgt, width: 18, height: Math.max(1, hgt), rx: 2, fill: color2, opacity: v ? 1 : 0.2 }, title(`${i * 10}–${i * 10 + 10} %: ${v}`)));
    });
    for (const [x, l] of [[1, "0 %"], [100, "50 %"], [199, "100 %"]]) {
      const t = s("text", { x, y: 58, "text-anchor": x > 150 ? "end" : x > 50 ? "middle" : "start", class: "axis" });
      t.textContent = l;
      svg.append(t);
    }
    return svg;
  }
  function hourBars(hours, color2) {
    const max = Math.max(1, ...hours);
    const svg = s("svg", { viewBox: "0 0 240 56", class: "chart small", role: "img" });
    hours.forEach((v, i) => {
      const hgt = v / max * 40;
      svg.append(s("rect", { x: i * 10 + 0.5, y: 42 - hgt, width: 9, height: Math.max(1, hgt), rx: 1.5, fill: color2, opacity: v ? 1 : 0.2 }, title(`${i}–${i + 1} Uhr: ${mins(v)}`)));
    });
    for (const hr of [0, 6, 12, 18, 23]) {
      const t = s("text", { x: hr * 10 + 4, y: 54, "text-anchor": "middle", class: "axis" });
      t.textContent = `${hr}`;
      svg.append(t);
    }
    return svg;
  }
  var CHART_CSS = `
.chart { width: 100%; height: auto; display: block; color: var(--fg2); overflow: visible; }
.chart .axis { font-size: 8px; fill: var(--fg2); }
.chart.small { max-width: 360px; }
.chart .pick { cursor: pointer; }
.share { display: flex; height: 14px; border-radius: 7px; overflow: hidden; margin: 6px 0; gap: 1px; }
.legend { display: flex; flex-wrap: wrap; gap: 4px 10px; }
.leg { display: inline-flex; align-items: center; gap: 5px; border: 0; background: none; color: var(--fg); padding: 2px 0; font: inherit; cursor: pointer; }
.leg[disabled] { cursor: default; }
.leg i { width: 9px; height: 9px; border-radius: 50%; display: inline-block; }
.leg small, .rank small { color: var(--fg2); }
.rank { list-style: none; margin: 4px 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.rank li.pick { cursor: pointer; }
.rank .rl { display: flex; align-items: baseline; gap: 6px; }
.rank .nm { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rank .val { color: var(--fg2); font-variant-numeric: tabular-nums; white-space: nowrap; }
.rank .rb { height: 4px; border-radius: 2px; background: color-mix(in srgb, var(--fg2) 18%, transparent); margin-top: 2px; }
.rank .rb span { display: block; height: 100%; border-radius: 2px; }
.tr { font-size: 10px; font-weight: 600; }
.tr.up { color: #3fbf5f; }
.tr.down { color: #ff5a4f; }
.tr.new { color: var(--accent); }
`;

  // src/features/stats/view.js
  var KINDS = [["week", "Woche"], ["month", "Monat"], ["year", "Jahr"], ["all", "Gesamt"]];
  var SRCS = [["all", "Alle"], ["yt", "YouTube"], ["music", "Music"]];
  var pct = (x) => x == null ? "–" : `${Math.round(x * 100)} %`;
  var change = (cur, prev2) => prev2 ? `${cur >= prev2 ? "+" : "−"}${Math.round(Math.abs(cur / prev2 - 1) * 100)} %` : null;
  var VIEW_CSS = `
.st { display: flex; flex-direction: column; gap: 4px; }
.st .bar { display: flex; flex-direction: column; gap: 10px; }
.st .bar .chips { display: flex; gap: 6px; flex-wrap: nowrap; }
.st .bar .chips .chip { flex: 1; justify-content: center; text-align: center; padding-left: 4px; padding-right: 4px; white-space: nowrap; }
.st .nav { display: flex; align-items: center; justify-content: space-between; }
.st .nav button { border: 0; background: var(--hover); color: var(--fg); border-radius: 50%; width: 36px; height: 36px; font-size: 18px; line-height: 1; cursor: pointer; }
.st .nav button:disabled { opacity: .35; }
.st .nav span { font-weight: 600; }
.st.full .bar { flex-direction: row; flex-wrap: wrap; align-items: center; justify-content: space-between; }
.st.full .nav { gap: 12px; }
.st .kpis { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 14px 0 6px; }
.st.full .kpis { grid-template-columns: repeat(auto-fit, minmax(130px, 1fr)); }
.st .kpi { background: var(--hover); border-radius: 12px; padding: 12px 14px; }
.st .kpi b { display: block; font-size: 20px; font-weight: 700; line-height: 1.3; white-space: nowrap; }
.st .kpi small { color: var(--fg2); }
.st .kpi .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 4px; }
.st .cols { display: grid; gap: 4px 20px; }
.st.full .cols { grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); }
.st .sec h3 { display: flex; align-items: center; gap: 6px; }
.st .sec h3 i { width: 8px; height: 8px; border-radius: 50%; }
.st .note { color: var(--fg2); font-size: 11px; }
.st .pills { display: flex; flex-wrap: wrap; gap: 6px; }
.st .pill { background: var(--hover); border-radius: 12px; padding: 4px 10px; }
.st .back { align-self: flex-start; }
.st .heat2 { display: grid; gap: 8px; }
.st.full .heat2 { grid-template-columns: 1fr 1fr; }
.st .heat2 small { color: var(--fg2); }
`;
  var full = null;
  function closeFull() {
    full?.remove();
    full = null;
  }
  function openFull() {
    closeFull();
    full = h("ytx-stats", { "data-ytx-own": "" });
    const shadow = full.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = `${PANEL_CSS}
${CHART_CSS}
${VIEW_CSS}
.panel.fullv { inset: 0; top: 0; right: 0; bottom: 0; width: auto; max-width: none; max-height: none; border-radius: 0; resize: none; z-index: 2300; }
.fullv header { cursor: default; }
.fullv main { padding: 12px 16px 40px; max-width: 1100px; width: 100%; margin: 0 auto; }
.fullv .chart:not(.small) { max-width: 760px; margin: 0 auto; }`;
    const close = h("button", { class: "iconbtn", title: "Schließen", "aria-label": "Schließen" }, icon("close", 22));
    close.addEventListener("click", closeFull);
    const main = h("main");
    shadow.append(style, h("div", { class: "panel fullv" }, h("header", null, h("span", { class: "logo", text: "ytx Statistik" }), h("span", { style: { flex: "1" } }), close), main));
    document.body.append(full);
    renderStats(main, { full: true });
  }
  function renderStats(root, { full: isFull = false, onFull } = {}) {
    const ui = { kind: "week", offset: 0, src: "all", detail: null };
    const st = { events: [], remote: [], syncNote: "", syncing: false, devices: 0 };
    const box2 = h("div", { class: ["st", isFull && "full"] });
    if (!isFull) {
      const style = h("style", { text: `${CHART_CSS}
${VIEW_CSS}` });
      root.append(style);
    }
    root.append(box2);
    const limit = isFull ? 10 : 5;
    const chip = (label, on, fn) => {
      const b = h("button", { type: "button", class: "chip", "aria-pressed": String(on), text: label });
      b.addEventListener("click", fn);
      return b;
    };
    function controls4(p, { noSrc = false } = {}) {
      const prev2 = h("button", { type: "button", title: "Zeitraum davor", text: "‹" });
      const next = h("button", { type: "button", title: "Zeitraum danach", text: "›", disabled: ui.offset >= 0 });
      prev2.addEventListener("click", () => (ui.offset -= 1, draw()));
      next.addEventListener("click", () => (ui.offset = Math.min(0, ui.offset + 1), draw()));
      return h(
        "div",
        { class: "bar" },
        h("div", { class: "chips" }, ...KINDS.map(([k, l]) => chip(l, ui.kind === k, () => (ui.kind = k, ui.offset = 0, draw())))),
        ui.kind === "all" ? null : h("div", { class: "nav" }, prev2, h("span", { text: p.label }), next),
        noSrc ? null : h("div", { class: "chips" }, ...SRCS.map(([k, l]) => chip(l, ui.src === k, () => (ui.src = k, draw())))),
        onFull ? h("button", { type: "button", class: "chip", text: "Große Ansicht", onclick: onFull }) : null
      );
    }
    const events = () => {
      const all = [...st.events, ...st.remote];
      return ui.src === "all" ? all : all.filter((e) => e.src === ui.src);
    };
    const openDetail = (d) => {
      ui.detail = d;
      draw();
      box2.scrollIntoView?.({ block: "start" });
    };
    function kpi(label, value, sub, color2) {
      return h("div", { class: "kpi" }, h("b", { text: value }), h("small", null, color2 ? h("span", { class: "dot", style: { background: color2 } }) : null, label, sub ? h("small", { style: { display: "block" }, text: sub }) : ""));
    }
    function sideSection(r, src2) {
      const side = r[src2];
      const color2 = SRC_COLOR[src2];
      const isYt = src2 === "yt";
      const sec = h("div", { class: "sec" }, h("h3", null, h("i", { style: { background: color2 } }), SRC_LABEL[src2]));
      if (!side.sec) {
        sec.append(h("p", { class: "muted", text: "Keine Daten in diesem Zeitraum." }));
        return sec;
      }
      sec.append(h("h3", { text: isYt ? "YouTuber" : "Künstler" }), rankList(side.top, { color: color2, onPick: (x) => openDetail({ src: src2, key: x.key }), sub: (x) => `${x.count} ${isYt ? "Videos" : "Songs"}` }));
      sec.append(h("h3", { text: isYt ? "Videos" : "Songs" }), rankList(side.items.slice(0, limit), { color: color2, sub: (x) => `${x.by} · ${x.count}×` }));
      sec.append(h("h3", { text: isYt ? "Kategorien & Gruppen" : "Genres" }));
      if (side.cats.list.length) sec.append(shareBar(side.cats, { onPick: (cat) => openDetail({ src: src2, cat }) }));
      if (side.cats.unknownSec) sec.append(h("p", { class: "note", text: isYt ? `${mins(side.cats.unknownSec)} ohne Kategorie (ältere Einträge vor dem 22.11.2026)` : `${mins(side.cats.unknownSec)} noch ohne Genre. Genres ergänzt später der Mini-PC (MusicBrainz).` }));
      const b = side.behavior;
      const ses = side.sessions;
      const avg = ses.length ? ses.reduce((n, x) => n + x.sec, 0) / ses.length : 0;
      sec.append(h("h3", { text: "Verhalten" }), h(
        "div",
        { class: "kpis" },
        kpi(isYt ? "zu Ende geschaut" : "zu Ende gehört", pct(b.done)),
        kpi(isYt ? "früh abgebrochen" : "übersprungen", pct(b.skipped)),
        isYt ? kpi("Shorts", pct(side.sec ? b.shorts / side.sec : 0)) : kpi("Likes", String(b.liked)),
        kpi("Ø Sitzung", mins(avg), `${ses.length}×`)
      ));
      if (b.skipBins.some(Boolean)) sec.append(h("div", { class: "note", text: isYt ? "Wie weit du Videos schaust" : "Wo du überspringst (Stelle im Song)" }), skipBins(b.skipBins, color2));
      return sec;
    }
    function overview(r) {
      const p = r.period;
      const nodes = [controls4(p)];
      if (!r.total) {
        nodes.push(h("p", { class: "muted", text: "In diesem Zeitraum keine Daten. Schauzeit (YouTube) und Hörverlauf (Music) müssen an sein." }));
        return nodes;
      }
      nodes.push(h(
        "div",
        { class: "kpis" },
        kpi("gesamt", mins(r.total), r.prevPeriod ? `${change(r.total, r.prevTotal) || "neu"} zu davor` : null),
        ui.src !== "music" ? kpi("YouTube", mins(r.yt.sec), change(r.yt.sec, r.yt.prevSec), SRC_COLOR.yt) : null,
        ui.src !== "yt" ? kpi("Music", mins(r.music.sec), change(r.music.sec, r.music.prevSec), SRC_COLOR.music) : null,
        kpi("neu entdeckt", String(r.discovery.fresh), `${pct(r.discovery.newShare)} der Zeit`)
      ));
      const srcs = ui.src === "all" ? ["yt", "music"] : [ui.src];
      nodes.push(h("h3", { text: { day: "Pro Tag", week: "Pro Woche", month: "Pro Monat" }[r.unit] }), stackedBars(r.bars, { srcs }));
      nodes.push(h("h3", { text: "Wann" }), h("div", { class: "heat2" }, ...srcs.map((k) => h("div", null, srcs.length > 1 ? h("small", { text: SRC_LABEL[k] }) : null, heatmap(r.heat[k], SRC_COLOR[k])))));
      nodes.push(h("div", { class: "cols" }, ...srcs.map((k) => sideSection(r, k))));
      const extra = h("div", { class: "sec" }, h("h3", { text: "Rekorde & Meilensteine" }));
      const rec = r.records;
      extra.append(h(
        "div",
        { class: "pills" },
        h("span", { class: "pill", text: `längste Serie ${rec.streak} Tage` }),
        rec.topDay ? h("span", { class: "pill", text: `stärkster Tag ${formatDate(rec.topDay.day)} · ${mins(rec.topDay.sec)}` }) : null,
        rec.longestSession ? h("span", { class: "pill", text: `längste Sitzung ${mins(rec.longestSession.sec)}` }) : null,
        h("span", { class: "pill", text: `seit Beginn ${mins(rec.totalSec)}` })
      ));
      if (r.milestones.length) extra.append(h("div", { class: "pills", style: { marginTop: "6px" } }, ...r.milestones.map((m) => h("span", { class: "pill", text: `${m.n}. Mal ${m.name}` }))));
      if (r.discovery.freshList.length) {
        extra.append(h("h3", { text: `Neu entdeckt · ${r.discovery.fresh}` }), h("div", { class: "pills" }, ...r.discovery.freshList.slice(0, isFull ? 30 : 12).map((x) => {
          const b = h("button", { type: "button", class: "chip", text: x.name, style: { borderColor: SRC_COLOR[x.src] } });
          b.addEventListener("click", () => openDetail({ src: x.src, key: x.key }));
          return b;
        })));
      }
      nodes.push(extra);
      return nodes;
    }
    function detailView(d, p) {
      const r = detail([...st.events, ...st.remote], d, p);
      const color2 = d.cat ? catColor(d.cat) : SRC_COLOR[d.src];
      const back = h("button", { type: "button", class: "chip back", text: "‹ Übersicht" });
      back.addEventListener("click", () => (ui.detail = null, draw()));
      const bars3 = r.bars.map((x) => ({ ...x, [d.src]: x.sec }));
      return [
        back,
        controls4(p, { noSrc: true }),
        h("h3", { text: d.cat ? catLabel(d.cat) : r.name, style: { fontSize: "15px", textTransform: "none", color: "var(--fg)" } }),
        h(
          "div",
          { class: "kpis" },
          kpi("in diesem Zeitraum", mins(r.total), `${r.count}×`, color2),
          kpi("seit Beginn", mins(r.allTime)),
          kpi("zuerst", r.first ? formatDate(new Date(r.first).toISOString()) : "–"),
          kpi(d.src === "yt" ? "zu Ende geschaut" : "zu Ende gehört", pct(r.behavior.done))
        ),
        h("h3", { text: "Verlauf" }),
        stackedBars(bars3, { srcs: [d.src] }),
        h("h3", { text: "Uhrzeit" }),
        hourBars(r.hours, color2),
        h("h3", { text: d.src === "yt" ? "Videos" : "Songs" }),
        r.items.length ? rankList(r.items, { color: color2, sub: (x) => `${x.count}×` }) : h("p", { class: "muted", text: "Keine in diesem Zeitraum." })
      ];
    }
    function syncLine() {
      const t = st.syncing ? "gleicht mit der Nextcloud ab …" : st.syncNote;
      return h("p", { class: "note", text: t });
    }
    function draw() {
      const p = period(ui.kind, Date.now(), ui.offset, Math.min(Date.now(), ...[...st.events, ...st.remote].map((e) => e.start)));
      const body = ui.detail ? detailView(ui.detail, p) : overview(analyze(events(), p, { limit }));
      box2.replaceChildren(...body, syncLine());
    }
    async function load5() {
      box2.replaceChildren(h("p", { class: "muted", text: "rechnet …" }));
      try {
        st.events = await localEvents(0);
        st.remote = await cachedRemote();
      } catch (e) {
        box2.replaceChildren(h("p", { class: "err", text: e.message }));
        return;
      }
      draw();
      st.syncing = true;
      draw();
      try {
        await pushHistory();
        const r = await remoteEvents();
        st.remote = r.events;
        st.syncNote = r.note || `Daten von ${r.devices} Gerät${r.devices === 1 ? "" : "en"} · ${r.files} Dateien aus der Nextcloud`;
      } catch (e) {
        st.syncNote = `Abgleich nicht möglich: ${e.message}. Gezeigt wird der letzte Stand.`;
      }
      st.syncing = false;
      draw();
    }
    load5();
    return { reload: load5 };
  }

  // src/behaviors/statsSync.js
  var EVERY = 6 * 3600 * 1e3;
  var key = () => `ytx.statsPush.${site2.id}`;
  function last() {
    try {
      return Number(localStorage.getItem(key())) || 0;
    } catch {
      return 0;
    }
  }
  var statsSync = {
    id: "statsSync",
    label: "Statistik über Nextcloud abgleichen",
    description: "Legt Schauzeit und Hörverlauf dieses Geräts alle 6 Stunden in der Nextcloud ab (ytx/history), damit die Statistik auf allen Geräten alles zeigt. Nur wenn die Nextcloud im Tab Profile eingerichtet ist",
    type: "toggle",
    default: true,
    start() {
      const state2 = { at: last(), error: null, pushed: null };
      const t = setTimeout(async () => {
        if (!cloudReady() || Date.now() - state2.at < EVERY) return;
        try {
          state2.pushed = await pushHistory();
          state2.at = Date.now();
          try {
            localStorage.setItem(key(), String(state2.at));
          } catch {
          }
        } catch (e) {
          state2.error = e.message;
        }
      }, 6e4);
      statsSync.state = state2;
      return () => {
        clearTimeout(t);
        closeFull();
      };
    },
    health() {
      const s2 = statsSync.state;
      if (!cloudReady()) return { status: "skip", detail: "Nextcloud nicht eingerichtet" };
      if (s2?.error) return { status: "warn", detail: s2.error };
      return { status: "ok", detail: s2?.at ? `zuletzt ${new Date(s2.at).toLocaleString("de-DE")}` : "noch nicht abgeglichen" };
    }
  };

  // src/behaviors/youtube.js
  var QUALITY_ORDER = ["highres", "hd2880", "hd2160", "hd1440", "hd1080", "hd720", "large", "medium", "small", "tiny"];
  function shortsId(url) {
    const m = String(url || "").match(/\/shorts\/([\w-]{6,})/);
    return m ? m[1] : null;
  }
  var AUTONAV = "#movie_player .ytp-autonav-toggle-button, button.ytwAutonavToggleButtonHost";
  var autonavOn = (el) => {
    const v = el.getAttribute("aria-checked") ?? el.getAttribute("aria-pressed");
    return v == null ? null : v === "true";
  };
  var behaviors = [
    {
      id: "shortsRedirect",
      label: "Shorts als normales Video öffnen",
      description: "/shorts/ID wird zu /watch?v=ID umgeleitet",
      type: "toggle",
      default: false,
      early: true,
      start(ctx) {
        const go = (url) => {
          const id = shortsId(url);
          if (id) location.replace(`/watch?v=${id}`);
        };
        go(location.href);
        const a = ctx.nav.on("start", (page, url) => page === "shorts" && go(url));
        const b = ctx.nav.on("page", (page) => page === "shorts" && go(location.href));
        return () => {
          a();
          b();
        };
      },
      health: (ctx) => ({ status: ctx.nav.eventsSeen.has("yt-navigate-start") || ctx.nav.page !== "other" ? "ok" : "warn", detail: ctx.nav.eventsSeen.has("yt-navigate-start") ? "Navigations-Events kommen an" : "Noch kein Navigations-Event gesehen – Umleitung greift beim Laden trotzdem" })
    },
    {
      id: "homeRedirect",
      label: "Startseite umleiten",
      description: "Die Startseite wird beim Öffnen sofort ersetzt",
      type: "select",
      options: [
        ["", "Aus"],
        ["/feed/subscriptions", "Abos"],
        ["/feed/history", "Verlauf"],
        ["/playlist?list=WL", "Später ansehen"],
        ["/feed/playlists", "Playlists"]
      ],
      default: "",
      radical: true,
      early: true,
      start(ctx, target) {
        const go = () => {
          if (location.pathname === "/") location.replace(target);
        };
        go();
        const a = ctx.nav.on("start", (page) => page === "home" && location.replace(target));
        const b = ctx.nav.on("page", (page) => page === "home" && go());
        return () => {
          a();
          b();
        };
      }
    },
    {
      id: "autoplayOff",
      label: "Autoplay ausschalten",
      description: "Schaltet den Autoplay-Schalter im Player einmal pro Video aus. Wer ihn danach selbst anmacht, wird nicht überstimmt",
      type: "toggle",
      default: false,
      start(ctx) {
        let userTouched = false;
        let lastTry = 0;
        let clicks = 0;
        const offUser = listen(
          document,
          "click",
          (e) => {
            if (e.isTrusted && e.target?.closest?.(`${AUTONAV}, #movie_player .ytp-autonav-toggle`)) userTouched = true;
          },
          true
        );
        const offVideo = ctx.nav.on("video", () => clicks = 0);
        const check = () => {
          if (ctx.nav.page !== "watch" || userTouched || clicks >= 10) return;
          const now = Date.now();
          if (now - lastTry < 1200 || !player()?.getPlayerState) return;
          const toggle2 = qs(AUTONAV);
          if (!toggle2 || autonavOn(toggle2) !== true) return;
          const btn2 = toggle2.closest("button") || toggle2;
          btn2.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
          lastTry = now;
          clicks++;
          log.info(`autoplay ausgeschaltet (${clicks})`);
        };
        const off = ctx.onSweep(check);
        const iv = setInterval(check, 1500);
        check();
        return () => {
          off();
          offUser();
          offVideo();
          clearInterval(iv);
        };
      },
      health: () => {
        if (!document.querySelector("#movie_player")) return { status: "skip", detail: "Kein Player auf dieser Seite" };
        const btn2 = qs(AUTONAV);
        return btn2 ? { status: "ok", detail: `Schalter gefunden (an: ${autonavOn(btn2)})` } : { status: "warn", detail: "Autoplay-Schalter nicht gefunden" };
      }
    },
    {
      id: "forceQuality",
      label: "Bevorzugte Qualität",
      description: "Setzt beim Start jedes Videos die Qualität, oder die nächst niedrigere verfügbare",
      type: "select",
      options: [["", "YouTube entscheidet"], ["hd2160", "2160p"], ["hd1440", "1440p"], ["hd1080", "1080p"], ["hd720", "720p"], ["large", "480p"], ["medium", "360p"]],
      default: "",
      start(ctx, quality) {
        let applied = null;
        const apply = async () => {
          if (ctx.nav.page !== "watch" || !ctx.nav.videoId || applied === ctx.nav.videoId) return;
          const vid = ctx.nav.videoId;
          const levels = await waitFor(() => {
            const l = player()?.getAvailableQualityLevels?.();
            return l && l.length ? l : null;
          }, { timeout: 8e3, interval: 250 });
          if (!levels || vid !== ctx.nav.videoId) return;
          const want = QUALITY_ORDER.indexOf(quality);
          const pick2 = levels.filter((l) => l !== "auto").find((l) => QUALITY_ORDER.indexOf(l) >= want) || levels[0];
          const p = player();
          try {
            p.setPlaybackQualityRange?.(pick2, pick2);
            p.setPlaybackQuality?.(pick2);
            applied = vid;
            log.info(`qualitaet ${pick2}`);
          } catch (e) {
            log.warn("qualitaet setzen", e);
          }
        };
        const off = ctx.nav.on("video", () => {
          applied = null;
          apply();
        });
        const off2 = listen(document, "playing", (e) => e.target?.closest?.("#movie_player") && apply(), true);
        apply();
        return () => {
          off();
          off2();
        };
      },
      health: () => {
        const p = player();
        if (!p) return { status: "skip", detail: "Kein Player" };
        return typeof p.setPlaybackQualityRange === "function" ? { status: "ok", detail: `Aktuell ${p.getPlaybackQuality?.()}` } : { status: "fail", detail: "Player-API setPlaybackQualityRange fehlt" };
      }
    },
    {
      id: "speedMemory",
      label: "Geschwindigkeit merken",
      description: "Neue Videos starten mit der zuletzt gewählten Geschwindigkeit",
      type: "toggle",
      default: false,
      start(ctx) {
        let saved2 = Number(ctx.state.get("speed", 1)) || 1;
        let setting = false;
        const inMainPlayer = (v) => v?.tagName === "VIDEO" && v.closest("#movie_player");
        const adShowing2 = () => !!qs("#movie_player.ad-showing");
        const a = listen(
          document,
          "ratechange",
          (e) => {
            if (setting || !inMainPlayer(e.target) || adShowing2()) return;
            saved2 = e.target.playbackRate;
            ctx.state.set("speed", saved2);
          },
          true
        );
        const b = listen(
          document,
          "playing",
          (e) => {
            const v = e.target;
            if (!inMainPlayer(v) || adShowing2() || Math.abs(v.playbackRate - saved2) < 0.01) return;
            setting = true;
            try {
              const p = player();
              if (p?.setPlaybackRate) p.setPlaybackRate(saved2);
              else v.playbackRate = saved2;
            } finally {
              setTimeout(() => setting = false, 100);
            }
          },
          true
        );
        return () => {
          a();
          b();
        };
      }
    },
    {
      id: "pauseOnBlur",
      label: "Pausieren wenn Tab im Hintergrund",
      type: "select",
      options: [["", "Aus"], ["pause", "Nur pausieren"], ["resume", "Pausieren und beim Zurückkommen fortsetzen"]],
      default: "",
      start(ctx, mode) {
        let pausedByUs = false;
        return listen(document, "visibilitychange", () => {
          const p = player();
          if (!p || ctx.nav.page !== "watch") return;
          if (document.hidden) {
            if (p.getPlayerState?.() === 1) {
              p.pauseVideo();
              pausedByUs = true;
            }
          } else if (mode === "resume" && pausedByUs) {
            p.playVideo();
            pausedByUs = false;
          }
        });
      }
    },
    {
      id: "channelTrailerPause",
      label: "Kanal-Trailer nicht automatisch abspielen",
      type: "toggle",
      default: false,
      start() {
        return listen(
          document,
          "playing",
          (e) => {
            const v = e.target;
            if (v?.tagName === "VIDEO" && v.closest("ytd-channel-video-player-renderer, ytm-channel-video-player-renderer")) v.pause();
          },
          true
        );
      }
    },
    {
      id: "experimentalFlags",
      label: "Experiment-Flags (experimentell)",
      description: "Eine Zeile pro Flag: name=wert. Wirkt erst nach Neuladen und oft gar nicht, YouTube kann Flags jederzeit ignorieren",
      type: "textarea",
      default: "",
      radical: true,
      early: true,
      start(ctx, text) {
        const flags = parseFlags(text);
        if (!Object.keys(flags).length) return () => {
        };
        let stopped = false;
        (async () => {
          for (let i = 0; i < 200 && !stopped; i++) {
            const cfg = pageWindow.ytcfg;
            if (cfg?.set && cfg?.get) {
              try {
                cfg.set({ EXPERIMENT_FLAGS: { ...cfg.get("EXPERIMENT_FLAGS") || {}, ...flags } });
                log.info(`flags gesetzt ${Object.keys(flags).length}`);
              } catch (e) {
                log.warn("flags", e);
              }
              return;
            }
            await sleep(25);
          }
        })();
        return () => stopped = true;
      },
      health: (ctx, text) => {
        const flags = parseFlags(text);
        const keys = Object.keys(flags);
        if (!keys.length) return { status: "skip", detail: "Keine Flags gesetzt" };
        const cur = pageWindow.ytcfg?.get?.("EXPERIMENT_FLAGS") || {};
        const ok = keys.filter((k) => String(cur[k]) === String(flags[k]));
        return { status: ok.length === keys.length ? "ok" : "warn", detail: `${ok.length}/${keys.length} Flags im ytcfg wirksam` };
      }
    },
    shareClean,
    dislikeCount,
    likeCount,
    typeRadar,
    statsSync
  ];
  function parseFlags(text) {
    const out = {};
    for (const line of String(text || "").split("\n")) {
      const m = line.trim().match(/^([\w.]+)\s*=\s*(.+)$/);
      if (!m) continue;
      const v = m[2].trim();
      out[m[1]] = v === "true" ? true : v === "false" ? false : isFinite(Number(v)) ? Number(v) : v;
    }
    return out;
  }
  var behaviorById = Object.fromEntries(behaviors.map((b) => [b.id, b]));

  // src/registry/mobile/paths.js
  var paths_exports2 = {};
  __export(paths_exports2, {
    CARD_PARENT: () => CARD_PARENT2,
    CARD_SELECTORS: () => CARD_SELECTORS2,
    activePageRoots: () => activePageRoots2,
    activePlayback: () => activePlayback2,
    channelPageInfo: () => channelPageInfo3,
    pauseActive: () => pauseActive2,
    playActive: () => playActive2,
    playlistPage: () => playlistPage2,
    playlistPanel: () => playlistPanel2,
    readCard: () => readCard3,
    subscribedChannels: () => subscribedChannels3,
    videoMenu: () => videoMenu2,
    watch: () => watch2
  });
  function activePageRoots2() {
    const root = qs("ytm-app .page-container");
    return root ? [root] : [document];
  }
  var CARD_SELECTORS2 = ["ytm-rich-item-renderer", "ytm-video-with-context-renderer", "ytm-compact-video-renderer", "ytm-shorts-lockup-view-model", "ytm-playlist-video-renderer", "yt-lockup-view-model"];
  var CARD_PARENT2 = "ytm-rich-item-renderer, ytm-video-with-context-renderer, ytm-compact-video-renderer, ytm-playlist-video-renderer";
  function parseHref2(href) {
    if (!href) return {};
    try {
      const u = new URL(href, location.origin);
      if (u.pathname.startsWith("/shorts/")) return { videoId: u.pathname.split("/")[2], isShort: true };
      return { videoId: u.searchParams.get("v"), radio: u.searchParams.get("start_radio") === "1" };
    } catch {
      return {};
    }
  }
  function readCard3(el) {
    const a = qs('a[href^="/watch"], a[href^="/shorts/"], a[href^="/playlist"]', el);
    const href = a?.getAttribute("href") || "";
    const info2 = parseHref2(href);
    const channelLink = qs('a[href^="/@"], a[href^="/channel/"]', el);
    const lines2 = qsa(".ytmBadgeAndBylineRendererItemByline, ytm-badge-and-byline-renderer", el).map((x) => x.textContent.trim()).filter(Boolean);
    const parts = lines2.flatMap((l) => l.split("•").map((s2) => s2.trim())).filter(Boolean);
    const title2 = (qs('.media-item-headline, h3, [class*="Headline"], [class*="Title"]', el)?.textContent || a?.getAttribute("title") || a?.getAttribute("aria-label") || "").trim();
    const badge2 = qs("ytm-thumbnail-overlay-time-status-renderer, badge-shape", el);
    const live = badge2?.getAttribute("data-style") === "LIVE" || /live/i.test(badge2?.className || "");
    const bar = qs('ytm-thumbnail-overlay-resume-playback-renderer [style*="width"], [class*="ResumePlayback"] [style*="width"], [class*="ProgressBarSegment"][style*="width"]', el);
    let ageDays = null;
    for (const p of parts) {
      ageDays = parseAgeDays(p);
      if (ageDays != null) break;
    }
    const isShort = !!info2.isShort || el.tagName === "YTM-SHORTS-LOCKUP-VIEW-MODEL";
    return {
      kind: href.startsWith("/playlist") ? "playlist" : info2.radio ? "mix" : "video",
      videoId: info2.videoId || null,
      title: title2,
      // erste zeile der byline ist der kanal, avatar link liefert das handle
      channel: isShort ? "" : parts[0] || "",
      channelUrl: channelLink?.getAttribute("href") || "",
      channelId: "",
      durationSec: parseDuration(badge2?.textContent || ""),
      isShort,
      live,
      percent: bar ? firstInt(bar.style.width) : null,
      ageDays
    };
  }
  function channelPageInfo3() {
    const m = location.pathname.match(/^\/(@[^/]+)/);
    const id = (location.pathname.match(/^\/channel\/(UC[\w-]{22})/) || [])[1] || null;
    if (!m && !id) return null;
    const name = qs("ytm-browse yt-page-header-view-model h1, ytm-browse yt-page-header-renderer h1, ytm-browse .page-header-view-model-wiz__page-header-title")?.textContent.trim() || "";
    return { id, handle: m ? decodeURIComponent(m[1]).toLowerCase() : null, name: name || (m ? decodeURIComponent(m[1]).slice(1) : "") };
  }
  function subscribedChannels3() {
    return [];
  }
  function mainPlayer2() {
    return qsa("#movie_player").find((p) => typeof p.getPlayerState === "function") || null;
  }
  function activePlayback2() {
    const page = pageFromUrl(location.href);
    if (page !== "watch" && page !== "shorts") return null;
    const p = mainPlayer2();
    if (!p) return null;
    try {
      const vd = p.getVideoData?.() || {};
      if (!vd.video_id) return null;
      const pr = p.getPlayerResponse?.();
      const details = pr?.videoDetails?.videoId === vd.video_id ? pr.videoDetails : null;
      return {
        videoId: vd.video_id,
        kind: page === "shorts" ? "short" : "video",
        title: vd.title || details?.title || "",
        channel: { id: details?.channelId || null, name: vd.author || details?.author || "" },
        category: pr?.videoDetails?.videoId === vd.video_id && pr?.microformat?.playerMicroformatRenderer?.category || null,
        playing: p.getPlayerState() === 1,
        ad: p.classList.contains("ad-showing"),
        pos: p.getCurrentTime?.() || 0,
        dur: p.getDuration?.() || 0,
        live: !!vd.isLive
      };
    } catch {
      return null;
    }
  }
  function pauseActive2() {
    try {
      mainPlayer2()?.pauseVideo?.();
    } catch {
    }
  }
  function playActive2() {
    try {
      mainPlayer2()?.playVideo?.();
    } catch {
    }
  }
  var watch2 = {
    playerResponse() {
      try {
        return mainPlayer2()?.getPlayerResponse?.() || null;
      } catch {
        return null;
      }
    },
    videoData() {
      try {
        return mainPlayer2()?.getVideoData?.() || null;
      } catch {
        return null;
      }
    },
    captionTracks(pr = this.playerResponse()) {
      return watch.captionTracks(pr);
    },
    publishDate(pr = this.playerResponse()) {
      return watch.publishDate(pr);
    },
    description(pr = this.playerResponse()) {
      return pr?.videoDetails?.shortDescription || "";
    },
    chapters() {
      const out = [];
      for (const el of qsa("ytm-macro-markers-list-item-renderer")) {
        const title2 = qs('h4, [class*="title" i]', el)?.textContent.trim() || "";
        const time = qs('[class*="time" i]', el)?.textContent.trim() || "";
        const sec = parseDuration(time);
        if (title2 && sec != null && !out.some((c) => c.startSec === sec)) out.push({ title: title2, startSec: sec });
      }
      return out.length ? out : chaptersFromDescription(this.description());
    },
    isTimedtextUrl(url) {
      return watch.isTimedtextUrl(url);
    }
  };
  var PL = "ytm-browse";
  var playlistPage2 = {
    root: PL,
    // die Playlist Seite nutzt ytm-playlist-video-renderer (gleiche Bausteine wie im Panel unter dem Video)
    polymerItems: `${PL} ytm-playlist-video-renderer`,
    lockupItems: `${PL} yt-item-section-renderer yt-lockup-view-model, ${PL} ytm-item-section-renderer yt-lockup-view-model`,
    continuation: [`${PL} yt-continuation-item-view-model`, `${PL} ytm-continuation-item-renderer`],
    dragHandles: "ytx-none",
    readPolymerItem(el) {
      const a = qs('a[href*="/watch?"]', el);
      if (!a) return null;
      const u = new URL(a.getAttribute("href"), location.origin);
      const idx = firstInt(u.searchParams.get("index"));
      const bar = qs('ytw-thumbnail-overlay-resume-playback-renderer [style*="width"], [class*="ResumePlayback"] [style*="width"]', el);
      const dur = parseDuration(qs("ytm-thumbnail-overlay-time-status-renderer, badge-shape", el)?.textContent || "");
      const live = qs("ytm-thumbnail-overlay-time-status-renderer", el)?.getAttribute("data-style") === "LIVE";
      return {
        el,
        wrapper: el,
        videoId: u.searchParams.get("v"),
        index: idx != null ? idx - 1 : null,
        title: qs('h4, [class*="Headline"]', el)?.textContent.trim() || "",
        channel: qs(".YtmCompactMediaItemByline", el)?.textContent.trim() || "",
        durationSec: dur || null,
        percent: bar ? firstInt(bar.style.width) : null,
        live,
        unavailable: !dur && !live
      };
    },
    readLockupItem: (el) => playlistPage.readLockupItem(el),
    listContainer() {
      return qs(`${PL} ytm-playlist-video-list-renderer, ${PL} yt-item-section-renderer #contents, ${PL} ytm-item-section-renderer #contents`);
    },
    // „41 Videos“ im kopf, der kanalname davor kann selbst zahlen enthalten
    total() {
      const text = qs(`${PL} yt-page-header-view-model yt-content-metadata-view-model, ${PL} .amsterdam-playlist-stats-text`)?.textContent || "";
      const m = text.match(/(\d[\d.]*)\s*(?:Videos?|videos?|Titel|Folgen)/);
      return m ? firstInt(m[1].replace(/\./g, "")) : null;
    },
    playlistId() {
      return new URL(location.href).searchParams.get("list");
    }
  };
  function panelCount() {
    const t = qs(".playlist-engagement-panel-list-count, ytm-playlist-panel-entry-point .playlist-panel-subhead")?.textContent || "";
    const m = t.match(/(\d+)\s*\/\s*(\d+)/);
    return m ? { current: Number(m[1]) - 1, total: Number(m[2]) } : null;
  }
  var playlistPanel2 = {
    root: "ytm-playlist-engagement-panel, ytm-playlist-panel-entry-point",
    read() {
      if (!new URL(location.href).searchParams.get("list") || !qs(this.root)) return null;
      const items = [];
      for (const el of this.itemElements()) {
        const a = qs('a[href*="/watch?"]', el);
        const u = new URL(a?.getAttribute("href") || "/", location.origin);
        const idx = firstInt(u.searchParams.get("index"));
        const bar = qs('[class*="ResumePlayback"] [style*="width"], ytm-thumbnail-overlay-resume-playback-renderer [style*="width"], [class*="ProgressBar"] [style*="width"]', el);
        items.push({
          videoId: u.searchParams.get("v"),
          index: idx != null ? idx - 1 : items.length,
          durationSec: parseDuration(qs("ytm-thumbnail-overlay-time-status-renderer, badge-shape", el)?.textContent || ""),
          percent: bar ? firstInt(bar.style.width) : null,
          selected: el.getAttribute("aria-selected") === "true"
        });
      }
      const c = panelCount();
      const current3 = c?.current ?? items.find((i) => i.selected)?.index ?? 0;
      return { el: qs(this.root), items, total: c?.total ?? null, current: current3, infinite: false };
    },
    itemElements() {
      return qsa("ytm-playlist-panel-video-renderer");
    },
    readElement(el) {
      const a = qs('a[href*="/watch?"]', el);
      const videoId = a ? new URL(a.getAttribute("href"), location.origin).searchParams.get("v") : null;
      const title2 = qs('h4, [class*="Headline"]', el)?.textContent.trim() || "";
      const channel = qs('[class*="Byline"], [class*="Subhead"], [class*="subhead"]', el)?.textContent.trim() || "";
      return videoId ? { videoId, title: title2, channel } : null;
    }
  };
  var videoMenu2 = {
    popup: "bottom-sheet-container, #menu.menu-container",
    lists: ["bottom-sheet-container .bottom-sheet-media-menu-item", "bottom-sheet-container yt-list-view-model", "#menu.menu-container .menu-content"],
    watchOwn: "ytm-slim-video-action-bar-renderer",
    cards: [...CARD_SELECTORS2, "ytm-playlist-panel-video-renderer"].join(", "),
    async close() {
      const scrim = qsa("ytw-scrim .ytWebScrimHiddenButton, ytw-scrim button").find((b) => b.getClientRects().length);
      if (scrim) scrim.click();
      else if (/^#(bottom-sheet|menu)$/.test(location.hash)) history.back();
      await new Promise((r) => setTimeout(r, 350));
    }
  };

  // src/features/youtube/sitePaths.js
  var src = SITE_ID === "mobile" ? paths_exports2 : paths_exports;
  var watch3 = src.watch;
  var playlistPage3 = src.playlistPage;
  var playlistPanel3 = src.playlistPanel;
  var videoMenu3 = src.videoMenu;
  var readCard4 = src.readCard;

  // src/features/youtube/transcript/panelSource.js
  var PANEL = 'ytd-engagement-panel-section-list-renderer[target-id="engagement-panel-searchable-transcript"]';
  var OPENER = "ytd-watch-metadata ytd-video-description-transcript-section-renderer button";
  var SEGMENTS = "ytd-transcript-segment-renderer, transcript-segment-view-model";
  function readSegments() {
    const out = [];
    for (const el of qsa(SEGMENTS)) {
      const d = dataOf(el);
      let startMs = Number(d?.startMs);
      let endMs = Number(d?.endMs);
      let text = runsText(d?.snippet);
      if (!text) text = (qs('.segment-text, yt-formatted-string:not(.segment-timestamp), [class*="SegmentText"]', el) || el).textContent || "";
      if (!isFinite(startMs)) {
        const ts = qs('.segment-timestamp, [class*="Timestamp"]', el)?.textContent || "";
        const parts = ts.trim().split(":").map(Number);
        startMs = parts.every(isFinite) ? parts.reduce((a, b) => a * 60 + b, 0) * 1e3 : NaN;
      }
      text = text.replace(/\s+/g, " ").trim();
      if (!text || !isFinite(startMs)) continue;
      out.push({ startMs, endMs: isFinite(endMs) ? endMs : startMs, text });
    }
    return out;
  }
  async function transcriptFromPanel() {
    const panels = qsa(PANEL);
    const openBefore = panels.find((p) => p.getAttribute("visibility") === "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED");
    let opened = false;
    if (!openBefore) {
      const opener = qs(OPENER);
      if (!opener) return null;
      document.documentElement.setAttribute("data-ytx-hide-transcript-panel", "");
      opener.click();
      opened = true;
    }
    try {
      const first = await waitFor(() => qsa(SEGMENTS).length || null, { timeout: 9e3, interval: 200 });
      if (!first) return null;
      let last3 = -1;
      for (let i = 0; i < 10; i++) {
        const n = qsa(SEGMENTS).length;
        if (n === last3) break;
        last3 = n;
        await sleep(250);
      }
      const segs = readSegments();
      return segs.length ? { events: segs.map((s2) => ({ tStartMs: s2.startMs, dDurationMs: Math.max(0, s2.endMs - s2.startMs), segs: [{ utf8: s2.text }] })) } : null;
    } finally {
      if (opened) {
        const p = qsa(PANEL).find((x) => x.getAttribute("visibility") === "ENGAGEMENT_PANEL_VISIBILITY_EXPANDED");
        qs("#visibility-button button, #visibility-button yt-button-shape button", p || document)?.click();
        setTimeout(() => document.documentElement.removeAttribute("data-ytx-hide-transcript-panel"), 300);
      }
    }
  }
  var PANEL_HIDE_CSS = `html[data-ytx-hide-transcript-panel] ${PANEL} { position: absolute !important; left: -99999px !important; }`;

  // src/features/youtube/transcript/source.js
  var tokenUrls = /* @__PURE__ */ new Map();
  var sourceStats = { captured: 0, observer: false, lastError: null, lastMethod: null };
  function record(url) {
    if (!watch3.isTimedtextUrl(url)) return;
    try {
      const v = new URL(url).searchParams.get("v");
      if (v) {
        tokenUrls.set(v, url);
        sourceStats.captured++;
      }
    } catch {
    }
  }
  function scanEntries() {
    try {
      for (const e of performance.getEntriesByType("resource")) record(e.name);
    } catch {
    }
  }
  function initTimedtextCapture() {
    scanEntries();
    try {
      const po = new PerformanceObserver((list) => {
        for (const e of list.getEntries()) record(e.name);
      });
      po.observe({ type: "resource", buffered: true });
      sourceStats.observer = true;
      onDispose(() => po.disconnect());
    } catch (e) {
      log.warn("PerformanceObserver", e);
    }
  }
  function hasToken(videoId) {
    if (!tokenUrls.has(videoId)) scanEntries();
    return tokenUrls.has(videoId);
  }
  function listTracks(pr = watch3.playerResponse()) {
    return watch3.captionTracks(pr).map((t) => {
      const u = new URL(t.baseUrl, location.origin);
      const kind = t.kind || u.searchParams.get("kind") || "";
      const name = t.name?.simpleText || t.name?.runs?.map((r) => r.text).join("") || t.languageCode;
      return {
        id: t.vssId || `${kind}.${t.languageCode}`,
        lang: t.languageCode,
        kind,
        auto: kind === "asr",
        label: name,
        baseUrl: t.baseUrl
      };
    });
  }
  function pickTrack(tracks, { language = "auto", preferManual = true } = {}) {
    if (!tracks.length) return null;
    const manual = (lang) => tracks.find((t) => !t.auto && t.lang.split("-")[0] === lang);
    const auto = (lang) => tracks.find((t) => t.auto && t.lang.split("-")[0] === lang);
    const spoken = tracks.find((t) => t.auto)?.lang.split("-")[0];
    const ui = (document.documentElement.lang || "de").split("-")[0];
    const order = [];
    if (language === "auto") {
      try {
        const cur = player()?.getOption?.("captions", "track");
        if (cur?.languageCode) order.push(tracks.find((t) => t.lang === cur.languageCode && (t.kind || "") === (cur.kind || "")));
      } catch {
      }
    }
    const langs = language === "ui" ? [ui, spoken] : language === "auto" || language === "original" ? [spoken, ui] : [language, spoken, ui];
    for (const l of langs) {
      if (!l) continue;
      if (preferManual) order.push(manual(l), auto(l));
      else order.push(auto(l), manual(l));
    }
    order.push(tracks.find((t) => !t.auto), tracks[0]);
    return order.find(Boolean);
  }
  var CAPTION_PREFS = ["yt-player-caption-persistence", "yt-player-caption-sticky-language"];
  function snapshotPrefs() {
    const out = {};
    for (const k of CAPTION_PREFS) {
      try {
        out[k] = localStorage.getItem(k);
      } catch {
      }
    }
    return out;
  }
  function restorePrefs(snap) {
    for (const k of CAPTION_PREFS) {
      try {
        if (snap[k] == null) localStorage.removeItem(k);
        else localStorage.setItem(k, snap[k]);
      } catch {
      }
    }
  }
  var CC_BUTTON = "#movie_player .ytp-subtitles-button, .ytmClosedCaptioningButtonButton";
  function captionsOn() {
    const btn2 = document.querySelector(CC_BUTTON);
    return btn2 ? btn2.getAttribute("aria-pressed") === "true" : null;
  }
  async function triggerPlayer(videoId, track) {
    const p = player();
    if (!p) return null;
    const prefs = snapshotPrefs();
    let prev2 = null;
    try {
      prev2 = p.getOption?.("captions", "track");
    } catch {
    }
    const wasOn = captionsOn() ?? !!prev2?.languageCode;
    try {
      p.loadModule?.("captions");
    } catch {
    }
    try {
      p.setOption?.("captions", "track", { languageCode: track.lang, ...track.kind ? { kind: track.kind } : {} });
    } catch {
    }
    const url = await waitFor(() => {
      scanEntries();
      return tokenUrls.get(videoId);
    }, { timeout: 7e3, interval: 150 });
    try {
      if (wasOn && prev2?.languageCode) p.setOption?.("captions", "track", prev2);
      else if (!wasOn) {
        p.setOption?.("captions", "track", {});
        p.unloadModule?.("captions");
      }
    } catch {
    }
    for (let i = 0; i < 4 && !wasOn; i++) {
      await sleep(i ? 700 : 150);
      if (captionsOn() !== true) continue;
      document.querySelector(CC_BUTTON)?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    }
    restorePrefs(prefs);
    sourceStats.lastTrigger = { wasOn, restoredOff: captionsOn() !== true || wasOn };
    return url;
  }
  function buildUrl(base2, track) {
    const u = new URL(base2);
    const t = new URL(track.baseUrl, location.origin);
    for (const key2 of ["lang", "kind", "name", "tlang"]) {
      const v = t.searchParams.get(key2);
      if (v) u.searchParams.set(key2, v);
      else u.searchParams.delete(key2);
    }
    if (track.kind) u.searchParams.set("kind", track.kind);
    u.searchParams.set("fmt", "json3");
    return u.toString();
  }
  async function load2(url) {
    const res = await fetch(url, { credentials: "include" });
    const text = await res.text();
    if (!res.ok || !text.trim()) return null;
    return JSON.parse(text);
  }
  var cache2 = /* @__PURE__ */ new Map();
  var adShowing = () => !!document.querySelector("#movie_player.ad-showing");
  async function fetchTrack(videoId, track, { onStatus } = {}) {
    const key2 = `${videoId}|${track.id}`;
    if (cache2.has(key2)) return cache2.get(key2);
    const t0 = performance.now();
    let json = null;
    let base2 = hasToken(videoId) ? tokenUrls.get(videoId) : null;
    if (base2) {
      json = await load2(buildUrl(base2, track));
      if (json) sourceStats.lastMethod = "Token (bereits vorhanden)";
    }
    let panelTried = false;
    const tryPanel = async () => {
      if (panelTried) return null;
      panelTried = true;
      onStatus?.("Versuche Transkript-Panel …");
      try {
        const r = await transcriptFromPanel();
        if (r) sourceStats.lastMethod = "Transkript-Panel (Fallback, Sprache wie im Panel)";
        return r;
      } catch (e) {
        log.warn("panel fallback", e);
        return null;
      }
    };
    if (!json && adShowing()) json = await tryPanel();
    if (!json) {
      tokenUrls.delete(videoId);
      if (adShowing()) {
        onStatus?.("Warte auf Werbung …");
        await waitFor(() => !adShowing(), { timeout: 6e4, interval: 500 });
      }
      onStatus?.("Lädt …");
      base2 = await triggerPlayer(videoId, track);
      if (base2) {
        json = await load2(buildUrl(base2, track));
        if (json) sourceStats.lastMethod = "Token (über Player angefordert)";
      }
    }
    if (!json) json = await tryPanel();
    sourceStats.lastMs = Math.round(performance.now() - t0);
    if (!json || !Array.isArray(json.events)) {
      const state2 = player()?.getPlayerState?.();
      const hint = adShowing() ? "Werbung läuft noch" : state2 === -1 ? "Video einmal kurz starten und erneut versuchen" : "YouTube hat keine Untertitel geliefert";
      sourceStats.lastError = hint;
      throw new Error(`Transkript nicht verfügbar: ${hint}`);
    }
    sourceStats.lastError = null;
    if (sourceStats.lastMethod.startsWith("Token")) cache2.set(key2, json);
    if (cache2.size > 20) cache2.delete(cache2.keys().next().value);
    return json;
  }

  // src/features/youtube/transcript/formats.js
  function parseJson3(json) {
    const segs = [];
    for (const ev of json.events || []) {
      if (!ev.segs) continue;
      const raw = ev.segs.map((s2) => s2.utf8 || "").join("");
      const text = raw.replace(/\s+/g, " ").trim();
      if (!text) continue;
      const startMs = ev.tStartMs || 0;
      segs.push({ startMs, endMs: startMs + (ev.dDurationMs || 0), text });
    }
    segs.sort((a, b) => a.startMs - b.startMs);
    for (let i = 0; i < segs.length - 1; i++) {
      if (segs[i].endMs > segs[i + 1].startMs) segs[i].endMs = Math.max(segs[i].startMs, segs[i + 1].startMs);
    }
    const out = [];
    for (const s2 of segs) {
      const prev2 = out[out.length - 1];
      if (prev2 && prev2.text === s2.text && s2.startMs - prev2.endMs < 1500) {
        prev2.endMs = s2.endMs;
        continue;
      }
      out.push(s2);
    }
    return out;
  }
  var TAG_RE = /\[(?:musik|music|applaus|applause|gelächter|laughter|lachen|geräusche|noise|__)\]|\((?:musik|music|applaus|applause)\)|♪+/gi;
  function cleanSegments(segs, { stripTags = true, speakerHeuristic = true } = {}) {
    const out = [];
    for (const s2 of segs) {
      let text = s2.text;
      let speaker = false;
      if (speakerHeuristic && /^(>>|&gt;&gt;|- )/.test(text)) {
        speaker = true;
        text = text.replace(/^(>>|&gt;&gt;|- )\s*/, "");
      }
      if (stripTags) text = text.replace(TAG_RE, "").replace(/\s+/g, " ").trim();
      if (!text) continue;
      out.push({ ...s2, text, speaker });
    }
    return out;
  }
  var SENTENCE_END = /[.!?…:;"“”)]$/;
  function toParagraphs(segs, { mode = "pause", pauseMs = 1500, chapters = [], maxChars = 900 } = {}) {
    const useChapters = mode === "chapters" && chapters.length > 1;
    const splitPause = mode !== "none";
    const paras = [];
    let cur = null;
    let chIdx = -1;
    const chapterFor = (ms) => {
      let idx = -1;
      for (let i = 0; i < chapters.length; i++) if (chapters[i].startSec * 1e3 <= ms + 500) idx = i;
      return idx;
    };
    for (let i = 0; i < segs.length; i++) {
      const s2 = segs[i];
      const prev2 = segs[i - 1];
      let title2 = null;
      if (useChapters) {
        const idx = chapterFor(s2.startMs);
        if (idx !== chIdx) {
          chIdx = idx;
          if (idx >= 0) title2 = chapters[idx].title;
        }
      }
      const gap = prev2 ? s2.startMs - prev2.endMs : 0;
      const long = cur && cur.chars > maxChars && SENTENCE_END.test(prev2?.text || "");
      const brk = !cur || title2 !== null || s2.speaker || splitPause && (gap >= pauseMs || long);
      if (brk) {
        cur = { startMs: s2.startMs, title: title2, segs: [], chars: 0 };
        paras.push(cur);
      }
      cur.segs.push(s2);
      cur.chars += s2.text.length + 1;
    }
    return paras;
  }
  function stats(segs) {
    const words = segs.reduce((n, s2) => n + s2.text.split(/\s+/).filter(Boolean).length, 0);
    return { words, readingMin: Math.max(1, Math.round(words / 230)) };
  }
  var joinText = (segs) => segs.map((s2) => s2.text).join(" ").replace(/\s+([,.!?;:])/g, "$1");
  function videoLink(videoId, sec) {
    return `https://www.youtube.com/watch?v=${videoId}${sec ? `&t=${Math.floor(sec)}s` : ""}`;
  }
  function mdHeader(meta) {
    const lines2 = [`# ${meta.title}`, ""];
    if (meta.author) lines2.push(`- **Kanal:** ${meta.channelUrl ? `[${meta.author}](${meta.channelUrl})` : meta.author}`);
    lines2.push(`- **Video:** ${videoLink(meta.videoId)}`);
    if (meta.publishDate) lines2.push(`- **Veröffentlicht:** ${formatDate(meta.publishDate)}`);
    if (meta.durationSec) lines2.push(`- **Länge:** ${clock(meta.durationSec)}`);
    if (meta.trackLabel) lines2.push(`- **Transkript:** ${meta.trackLabel}`);
    lines2.push("");
    return lines2.join("\n");
  }
  function textHeader(meta) {
    return [meta.title, [meta.author, videoLink(meta.videoId)].filter(Boolean).join(" – "), meta.trackLabel ? `Transkript: ${meta.trackLabel}` : "", ""].filter((x, i) => x || i === 3).join("\n");
  }
  function render(format, { meta, segs, paras }, { header = true, timestampEvery = "paragraph" } = {}) {
    if (format === "srt") {
      return segs.map((s2, i) => `${i + 1}
${subtitleTime(s2.startMs, ",")} --> ${subtitleTime(Math.max(s2.endMs, s2.startMs + 500), ",")}
${s2.text}
`).join("\n");
    }
    if (format === "vtt") {
      return `WEBVTT

${segs.map((s2) => `${subtitleTime(s2.startMs, ".")} --> ${subtitleTime(Math.max(s2.endMs, s2.startMs + 500), ".")}
${s2.text}
`).join("\n")}`;
    }
    const out = [];
    if (format === "markdown") {
      if (header) out.push(mdHeader(meta));
      for (const p of paras) {
        if (p.title) out.push(`## [${p.title}](${videoLink(meta.videoId, p.startMs / 1e3)})`, "");
        if (timestampEvery === "segment") {
          out.push(p.segs.map((s2) => `[${clock(s2.startMs / 1e3)}](${videoLink(meta.videoId, s2.startMs / 1e3)}) ${s2.text}`).join("  \n"), "");
        } else {
          out.push(`[${clock(p.startMs / 1e3)}](${videoLink(meta.videoId, p.startMs / 1e3)}) ${joinText(p.segs)}`, "");
        }
      }
      return out.join("\n").trim() + "\n";
    }
    if (header) out.push(textHeader(meta));
    for (const p of paras) {
      if (p.title) out.push(format === "timestamps" ? `[${clock(p.startMs / 1e3)}] ${p.title}` : p.title, "");
      if (format === "timestamps") {
        if (timestampEvery === "segment") out.push(p.segs.map((s2) => `[${clock(s2.startMs / 1e3)}] ${s2.text}`).join("\n"), "");
        else out.push(`[${clock(p.startMs / 1e3)}] ${joinText(p.segs)}`, "");
      } else {
        out.push(joinText(p.segs), "");
      }
    }
    return out.join("\n").trim() + "\n";
  }
  var FORMAT_LABELS = {
    plain: "Nur Text",
    timestamps: "Text mit Zeitstempeln",
    markdown: "Markdown mit Zeitlinks",
    srt: "SRT-Untertitel",
    vtt: "WebVTT-Untertitel"
  };

  // src/features/youtube/transcript/index.js
  var FORMATS = Object.entries(FORMAT_LABELS);
  var PENDING = "ytx.transcript.pending";
  var MENU_CSS = `.ytx-yt-item { display: flex; align-items: center; gap: 16px; width: 100%; min-height: 36px; box-sizing: border-box; padding: 0 36px 0 16px; border: 0; background: none; cursor: pointer; text-align: left;
  font: 400 14px/20px Roboto, Arial, sans-serif; color: var(--yt-spec-text-primary, #f1f1f1); }
.ytx-yt-item:hover, .ytx-yt-item:focus-visible { background: var(--yt-spec-10-percent-layer, rgba(255,255,255,.1)); outline: none; }
.ytx-yt-item svg { width: 24px; height: 24px; flex: none; fill: currentColor; }
html[data-ytx-site="mobile"] .ytx-yt-item { min-height: 48px; gap: 12px; padding: 0 12px; font-size: 16px; color: var(--yt-sys-color-baseline--text-primary, #f1f1f1); }`;
  function menuIcon() {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M5 4h14a2 2 0 012 2v12a2 2 0 01-2 2H5a2 2 0 01-2-2V6a2 2 0 012-2Zm0 2v12h14V6H5Zm2 3h10v2H7V9Zm0 4h6v2H7v-2Z");
    svg.append(path);
    return svg;
  }
  function readPending() {
    try {
      const p = JSON.parse(sessionStorage.getItem(PENDING) || "null");
      return p && Date.now() - p.at < 6e4 ? p : null;
    } catch {
      return null;
    }
  }
  function savePending(p) {
    try {
      if (p) sessionStorage.setItem(PENDING, JSON.stringify(p));
      else sessionStorage.removeItem(PENDING);
    } catch {
    }
  }
  var transcript_default = {
    id: "transcript.copy",
    label: "Transkript kopieren",
    group: "Videoseite",
    description: "Komplettes Transkript mit einem Klick in die Zwischenablage. Button erscheint nur, wenn das Video Untertitel hat. Im Drei-Punkte-Menü einer Videokachel öffnet es das Video und kopiert, sobald es geladen ist",
    stability: "mittel",
    anchors: ["watch.actions", "transcript.panelHeader"],
    settings: {
      format: { type: "select", label: "Standardformat", options: FORMATS, default: "markdown" },
      language: { type: "select", label: "Sprache", options: [["auto", "Automatisch (Player / Originalsprache)"], ["original", "Originalsprache"], ["ui", "Oberflächensprache"], ["de", "Deutsch"], ["en", "Englisch"]], default: "auto" },
      preferManual: { type: "toggle", label: "Manuelle Untertitel bevorzugen", default: true },
      paragraphs: { type: "select", label: "Absätze", options: [["none", "Keine"], ["pause", "Bei Sprechpausen"], ["chapters", "Nach Kapiteln (sonst Pausen)"]], default: "chapters" },
      pauseMs: { type: "range", label: "Pause für neuen Absatz", min: 500, max: 6e3, step: 250, unit: "ms", default: 1500 },
      timestampEvery: { type: "select", label: "Zeitstempel", options: [["paragraph", "Pro Absatz"], ["segment", "Pro Untertitelzeile"]], default: "paragraph" },
      header: { type: "toggle", label: "Titel, Kanal und Link voranstellen", default: true },
      stripTags: { type: "toggle", label: "[Musik], [Applaus] entfernen", default: true },
      speakerHeuristic: { type: "toggle", label: "Sprecherwechsel (>>) als Absatz", default: true },
      placement: { type: "multi", label: "Button-Position", options: [["actions", "Aktionsleiste"], ["panel", "Transkript-Panel"], ["menu", "Drei-Punkte-Menü"]], default: ["actions", "panel", "menu"] },
      showStats: { type: "toggle", label: "Wortzahl und Lesezeit anzeigen", default: true }
    },
    hotkeys: [
      ["transcript.copy", "Transkript kopieren", "Alt+T"],
      ["transcript.quote", "Aktuelle Stelle zitieren", "Alt+Q"]
    ],
    setup(ctx) {
      let s2 = ctx.settings;
      let tracks = [];
      let chosen = /* @__PURE__ */ new Map();
      let lastStats = null;
      let lastError = null;
      let busy = false;
      const available = () => ctx.nav.page === "watch" && tracks.length > 0;
      const refreshTracks = () => {
        const pr = watch3.playerResponse();
        const vid = ctx.nav.videoId;
        const prVid = pr?.videoDetails?.videoId;
        tracks = prVid && prVid === vid ? listTracks(pr) : [];
      };
      const currentTrack2 = () => chosen.get(ctx.nav.videoId) || pickTrack(tracks, s2);
      async function buildDoc(track, onStatus) {
        const vid = ctx.nav.videoId;
        const json = await fetchTrack(vid, track, { onStatus });
        const pr = watch3.playerResponse();
        const vd = pr?.videoDetails || {};
        const segsRaw = parseJson3(json);
        const segs = cleanSegments(segsRaw, s2);
        const chapters = s2.paragraphs === "chapters" ? watch3.chapters() : [];
        const paras = toParagraphs(segs, { mode: s2.paragraphs === "none" ? "none" : s2.paragraphs, pauseMs: s2.pauseMs, chapters });
        const meta = {
          videoId: vid,
          title: vd.title || document.title.replace(/ - YouTube$/, ""),
          author: vd.author,
          channelUrl: vd.channelId ? `https://www.youtube.com/channel/${vd.channelId}` : "",
          publishDate: watch3.publishDate(pr),
          durationSec: Number(vd.lengthSeconds) || null,
          trackLabel: track.label
        };
        lastStats = { ...stats(segs), segments: segs.length, track: track.label, video: vid };
        return { meta, segs, paras };
      }
      async function copy(format = s2.format, track = currentTrack2(), btn2) {
        if (busy) return;
        if (!track) return toast("Für dieses Video gibt es kein Transkript", "error");
        busy = true;
        if (btn2) setButtonBusy(btn2, true, "Lädt …");
        try {
          const doc = await buildDoc(track, (label) => btn2 && setButtonBusy(btn2, true, label));
          if (!doc.segs.length) throw new Error("Transkript ist leer");
          const text = render(format, doc, s2);
          const ok = await ctx.copyText(text);
          lastError = null;
          const extra = s2.showStats ? ` · ${lastStats.words.toLocaleString("de-DE")} Wörter · ~${lastStats.readingMin} min Lesezeit` : "";
          if (ok) toast(`Kopiert: ${FORMAT_LABELS[format]}${extra}`);
          else textDialog(`Transkript (${FORMAT_LABELS[format]})`, text);
        } catch (e) {
          lastError = e.message;
          ctx.log.warn("transcript", e);
          toast(e.message, "error", 4e3);
        } finally {
          busy = false;
          if (btn2) setButtonBusy(btn2, false);
        }
      }
      async function quote() {
        const track = currentTrack2();
        if (!track) return toast("Kein Transkript für dieses Video", "error");
        const t = (player()?.getCurrentTime?.() || 0) * 1e3;
        try {
          const doc = await buildDoc(track);
          const i = doc.segs.findIndex((x) => x.endMs >= t);
          const pick2 = doc.segs.slice(Math.max(0, i - 1), i + 2);
          if (!pick2.length) throw new Error("Keine Zeile an dieser Stelle");
          const start = pick2[0].startMs / 1e3;
          const text = `> ${pick2.map((x) => x.text).join(" ")}
> — [${doc.meta.title} @ ${clock(start)}](${videoLink(doc.meta.videoId, start)})
`;
          if (await ctx.copyText(text)) toast(`Zitat bei ${clock(start)} kopiert`);
          else textDialog("Zitat", text);
        } catch (e) {
          toast(e.message, "error");
        }
      }
      function openMenu3(anchor) {
        const cur = currentTrack2();
        const items = [{ title: "Kopieren als" }];
        for (const [id, label] of FORMATS) items.push({ label, sub: id === s2.format ? "Standard" : "", run: () => copy(id, cur, anchor.parentElement?.main) });
        items.push({ sep: true }, { label: "Aktuelle Stelle zitieren", sub: "Alt+Q", run: quote });
        if (tracks.length > 1) {
          items.push({ sep: true }, { title: "Spur" });
          const sorted = [...tracks].sort((a, b) => a.auto - b.auto || a.label.localeCompare(b.label, "de"));
          for (const t of sorted.slice(0, 40)) {
            items.push({ label: t.label, checked: t.id === cur?.id, run: () => chosen.set(ctx.nav.videoId, t) });
          }
        }
        if (lastStats && lastStats.video === ctx.nav.videoId) items.push({ sep: true }, { foot: `${lastStats.words.toLocaleString("de-DE")} Wörter · ~${lastStats.readingMin} min Lesezeit · ${lastStats.track}` });
        showMenu(anchor, items);
      }
      const mounts2 = [];
      const mountAll = () => {
        for (const m of mounts2.splice(0)) m.destroy();
        if (s2.placement.includes("actions")) {
          mounts2.push(
            ctx.mount({
              id: "actions.transcript",
              anchor: "watch.actions",
              position: "before",
              when: available,
              create: () => {
                const sb = splitButton({ label: "Transkript", icon: "copy", title: "Transkript kopieren (Alt+T)", onMain: () => copy(s2.format, currentTrack2(), sb.main), onMenu: (more) => openMenu3(more) });
                return sb;
              }
            })
          );
        }
        if (s2.placement.includes("panel")) {
          mounts2.push(
            ctx.mount({
              id: "panel.transcript",
              anchor: "transcript.panelHeader",
              position: "append",
              when: available,
              create: () => {
                const b = button({ label: "Kopieren", icon: "copy", small: true, title: "Komplettes Transkript kopieren", onClick: () => copy(s2.format, currentTrack2(), b) });
                b.style.marginLeft = "8px";
                return b;
              }
            })
          );
        }
      };
      let menuFor = null;
      let pending2 = readPending();
      async function fromMenu() {
        const target = menuFor;
        await videoMenu3.close();
        if (!target) return;
        if (ctx.nav.page === "watch" && target.videoId === ctx.nav.videoId) {
          refreshTracks();
          return copy();
        }
        pending2 = { videoId: target.videoId, at: Date.now() };
        savePending(pending2);
        toast("Video wird geöffnet, das Transkript wird danach kopiert");
        const link = target.card?.isConnected && qs('a[href*="/watch?"]', target.card);
        if (link) link.click();
        else location.assign(`/watch?v=${target.videoId}`);
      }
      function checkPending() {
        if (!pending2 || busy || ctx.nav.videoId !== pending2.videoId) return;
        refreshTracks();
        if (tracks.length) {
          pending2 = null;
          savePending(null);
          copy();
        } else if (Date.now() - pending2.at > 2e4) {
          pending2 = null;
          savePending(null);
          toast("Für dieses Video gibt es kein Transkript", "error");
        }
      }
      const addItem = (list) => {
        const item = h("div", { class: "ytx-yt-item", role: "menuitem", tabindex: "0" }, menuIcon(), h("span", { text: "Transkript kopieren" }));
        item.addEventListener("click", (e) => {
          e.preventDefault();
          e.stopPropagation();
          fromMenu();
        });
        list.append(item);
        const ref = [...list.children].find((c) => c !== item && c.querySelector("svg") && c.getClientRects().length);
        const icon2 = ref?.querySelector("svg");
        const label = ref && [...ref.querySelectorAll("span, yt-formatted-string, div")].find((x) => x.children.length === 0 && x.textContent.trim());
        if (icon2 && label) {
          const box2 = item.getBoundingClientRect();
          const ir = icon2.getBoundingClientRect();
          const lr = label.getBoundingClientRect();
          const cs = getComputedStyle(label);
          Object.assign(item.style, { paddingLeft: `${Math.max(0, ir.left - box2.left)}px`, gap: `${Math.max(0, lr.left - ir.right)}px`, minHeight: `${ref.getBoundingClientRect().height}px`, font: cs.font, color: cs.color });
          item.querySelector("svg").style.cssText = `width:${ir.width}px;height:${ir.height}px`;
        }
        for (let e = list, i = 0; e && i < 6; e = e.parentElement, i++) {
          if (e.style?.maxHeight?.endsWith("px")) e.style.maxHeight = `${Math.min(parseFloat(e.style.maxHeight) + item.offsetHeight, innerHeight * 0.9)}px`;
        }
        try {
          list.closest("tp-yt-iron-dropdown")?.refit?.();
        } catch {
        }
      };
      const onMenuClick = (e) => {
        const t = e.target instanceof Element ? e.target : null;
        if (!t || t.closest(videoMenu3.popup) || !t.closest("button, yt-icon-button")) return;
        for (const old of qsa(".ytx-yt-item")) old.remove();
        menuFor = null;
        if (!s2.placement.includes("menu")) return;
        const card = t.closest(videoMenu3.cards);
        let videoId = null;
        if (card) {
          const c = readCard4(card);
          if (c?.kind === "video" && !c.live) videoId = c.videoId;
        } else if (ctx.nav.page === "watch" && t.closest(videoMenu3.watchOwn)) videoId = ctx.nav.videoId;
        if (!videoId) return;
        menuFor = { videoId, card };
        waitFor(() => videoMenu3.lists.map((sel) => qsa(sel).find(isVisible)).find(Boolean), { timeout: 2500, interval: 60 }).then((list) => {
          if (list && menuFor?.videoId === videoId && !qs(".ytx-yt-item", list)) addItem(list);
        });
      };
      document.addEventListener("click", onMenuClick, true);
      ctx.action("transcript.copy", () => available() && copy());
      ctx.action("transcript.quote", () => available() && quote());
      ctx.css(`${PANEL_HIDE_CSS}
${MENU_CSS}`);
      mountAll();
      return {
        onVideo() {
          refreshTracks();
          mounts2.forEach((m) => m.refresh());
          checkPending();
        },
        onSweep() {
          const before = tracks.length;
          refreshTracks();
          if (before !== tracks.length) mounts2.forEach((m) => m.refresh());
          checkPending();
        },
        update(next) {
          const placementChanged = JSON.stringify(next.placement) !== JSON.stringify(s2.placement);
          s2 = next;
          if (placementChanged) mountAll();
        },
        dispose() {
          mounts2.forEach((m) => m.destroy());
          document.removeEventListener("click", onMenuClick, true);
          for (const old of qsa(".ytx-yt-item")) old.remove();
        },
        health() {
          refreshTracks();
          if (!ctx.nav.videoId) return { status: "skip", detail: "Kein Video" };
          if (!tracks.length) return { status: "skip", detail: "Video hat keine Untertitel, Button bleibt ausgeblendet" };
          const m = mounts2.map((x) => `${x.ok ? "✓" : "✗"}`).join(" ");
          const token = hasToken(ctx.nav.videoId) ? "Token vorhanden" : "Token wird beim Kopieren angefordert";
          const err = lastError || sourceStats.lastError;
          const method = sourceStats.lastMethod ? ` · zuletzt: ${sourceStats.lastMethod} (${sourceStats.lastMs} ms)` : "";
          return { status: err ? "warn" : mounts2.some((x) => x.ok) ? "ok" : "warn", detail: `${tracks.length} Spuren · ${token} · Buttons ${m}${method}${err ? ` · letzter Fehler: ${err}` : ""}` };
        },
        debug: { copy, buildDoc, currentTrack: currentTrack2, tracks: () => tracks }
      };
    }
  };

  // src/features/youtube/playlist/common.js
  function readPlaylist() {
    const polymer = qsa(playlistPage3.polymerItems);
    const kind = polymer.length ? "polymer" : "lockup";
    const els = kind === "polymer" ? polymer : qsa(playlistPage3.lockupItems);
    const items = [];
    for (const el of els) {
      const it = kind === "polymer" ? playlistPage3.readPolymerItem(el) : playlistPage3.readLockupItem(el);
      if (it) items.push(it);
    }
    const total = playlistPage3.total();
    let continuation = findContinuation();
    if (continuation?.matches(LAZY) && !continuation.childElementCount && (exhausted === location.href || total != null && items.length >= total)) continuation = null;
    return { kind, items, total, continuation, complete: !continuation };
  }
  var LAZY = "yt-continuation-item-view-model, ytm-continuation-item-renderer";
  var exhausted = null;
  function findContinuation() {
    const el = qsFirst(playlistPage3.continuation);
    if (!el) return null;
    if (el.matches(LAZY)) return el;
    if (el.matches("ytd-continuation-item-renderer") || el.querySelector('ytd-continuation-item-renderer, tp-yt-paper-spinner, [class*="Spinner"], yt-spinner, [class*="continuation" i]')) return el;
    return null;
  }
  function summarize(items, { doneThreshold = 90 } = {}) {
    let total = 0;
    let watched = 0;
    let unavailable = 0;
    let live = 0;
    let withProgress = 0;
    for (const it of items) {
      if (it.live) {
        live++;
        continue;
      }
      if (it.unavailable || !it.durationSec) {
        unavailable++;
        continue;
      }
      total += it.durationSec;
      if (it.percent != null && it.percent > 0) {
        withProgress++;
        watched += it.percent >= doneThreshold ? it.durationSec : it.durationSec * it.percent / 100;
      }
    }
    return { total, watched, remaining: Math.max(0, total - watched), unavailable, live, withProgress, count: items.length };
  }
  var loading = null;
  async function loadAll(onProgress) {
    if (loading) return loading;
    loading = (async () => {
      const y0 = window.scrollY;
      let stale = 0;
      let rounds = 0;
      try {
        while (rounds < 200) {
          const before = readPlaylist();
          onProgress?.(before);
          if (!before.continuation) break;
          before.continuation.scrollIntoView({ block: "center" });
          window.dispatchEvent(new Event("scroll"));
          let grew = false;
          for (let i = 0; i < 40; i++) {
            await sleep(150);
            const n = readPlaylist().items.length;
            if (n > before.items.length) {
              grew = true;
              break;
            }
            if (!findContinuation()) break;
          }
          rounds++;
          if (!grew) {
            stale++;
            if (stale >= 3) {
              exhausted = location.href;
              break;
            }
            window.scrollBy(0, -200);
            await sleep(200);
          } else {
            stale = 0;
          }
        }
      } finally {
        window.scrollTo(0, y0);
      }
      const result = readPlaylist();
      onProgress?.(result);
      return result;
    })();
    try {
      return await loading;
    } finally {
      loading = null;
    }
  }
  function isLoading() {
    return !!loading;
  }

  // src/features/youtube/playlist/duration.js
  var duration_default = {
    id: "playlist.duration",
    label: "Playlist-Dauer",
    group: "Playlist",
    description: "Gesamtdauer, gesehene und verbleibende Zeit auf Playlist-Seiten und im Playlist-Panel neben Videos",
    pages: ["playlist", "watch"],
    stability: "mittel-hoch",
    anchors: ["playlist.header", "watch.playlistInfo"],
    settings: {
      show: { type: "multi", label: "Anzeigen", options: [["total", "Gesamt"], ["watched", "Gesehen"], ["remaining", "Übrig"]], default: ["total", "remaining"] },
      doneThreshold: { type: "range", label: "Gilt als gesehen ab", min: 50, max: 100, step: 5, unit: "%", default: 90 },
      speed: { type: "select", label: "Zusätzlich umgerechnet auf", options: [["", "Aus"], ["player", "Aktuelle Player-Geschwindigkeit"], ["1.25", "1,25×"], ["1.5", "1,5×"], ["1.75", "1,75×"], ["2", "2×"]], default: "" },
      panelFromHere: { type: "toggle", label: "Im Playlist-Panel: Rest ab aktuellem Video", default: true },
      autoLoadAll: { type: "toggle", label: "Große Playlists automatisch komplett laden", default: false },
      longFormat: { type: "select", label: "Lange Dauer als", options: [["hours", "Stunden (27 h)"], ["days", "Tage (1 d 3 h)"]], default: "hours" }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      let last3 = null;
      let autoTriedFor = null;
      const rate = () => {
        if (!s2.speed) return null;
        if (s2.speed === "player") {
          const r = player()?.getPlaybackRate?.();
          return r && r !== 1 ? r : null;
        }
        return Number(s2.speed);
      };
      const fmt = (sec) => formatDuration(sec, { long: s2.longFormat });
      function statsParts(sum, complete, approx) {
        const pre = complete ? "" : "≥ ";
        const parts = [];
        if (s2.show.includes("total")) parts.push([`${pre}${fmt(sum.total)}`, "gesamt"]);
        if (s2.show.includes("watched") && sum.withProgress) parts.push([`~${fmt(sum.watched)}`, "gesehen"]);
        if (s2.show.includes("remaining")) parts.push([`${approx && sum.withProgress ? "~" : pre}${fmt(sum.remaining)}`, "übrig"]);
        const r = rate();
        if (r) parts.push([`${pre}${fmt(sum.remaining / r)}`, `bei ${String(r).replace(".", ",")}×`]);
        return parts;
      }
      function renderPage(node) {
        const data2 = readPlaylist();
        const sum = summarize(data2.items, s2);
        last3 = { ...sum, loaded: data2.items.length, expected: data2.total, complete: data2.complete, kind: data2.kind };
        clear(node);
        node.append(h("span", { text: "⏱" }));
        for (const [val, label] of statsParts(sum, data2.complete, true)) node.append(h("span", null, h("b", { text: val }), ` ${label}`));
        if (sum.unavailable) node.append(h("span", { text: `${sum.unavailable} ohne Dauer` }));
        if (sum.live) node.append(h("span", { text: `${sum.live} live` }));
        if (!data2.complete) {
          node.append(h("span", { text: `${data2.items.length}${data2.total ? ` / ${data2.total}` : ""} geladen` }));
          if (isLoading()) node.append(h("span", { text: "lädt …" }));
          else {
            const link = h("button", { class: "ytx-link", type: "button", text: "Alle laden" });
            link.addEventListener("click", (e) => {
              e.preventDefault();
              startLoad(node);
            });
            node.append(link);
          }
        }
      }
      async function startLoad(node) {
        renderPage(node);
        await loadAll(() => renderPage(node));
        renderPage(node);
      }
      function renderPanel(node) {
        const d = playlistPanel3.read();
        if (!d || !d.items.length) {
          clear(node);
          return;
        }
        const maxIndex = Math.max(...d.items.map((i) => i.index));
        const minIndex = Math.min(...d.items.map((i) => i.index));
        const total = d.total ?? d.items.length;
        const cur = d.current ?? 0;
        const complete = !d.infinite && maxIndex >= total - 1;
        const all = summarize(d.items.map((i) => ({ ...i, unavailable: !i.durationSec })), s2);
        const rest = d.items.filter((i) => i.index >= cur);
        let restSec = rest.reduce((n, i) => n + (i.durationSec || 0), 0);
        const t = player()?.getCurrentTime?.() || 0;
        if (rest.find((i) => i.index === cur)?.durationSec) restSec -= Math.min(t, rest.find((i) => i.index === cur).durationSec);
        const pre = complete ? "" : "≥ ";
        clear(node);
        const parts = [];
        if (s2.panelFromHere) parts.push([`${pre}${fmt(restSec)}`, "ab hier"]);
        if (s2.show.includes("total")) parts.push([`${complete && minIndex === 0 ? "" : "≥ "}${fmt(all.total)}`, "gesamt"]);
        const r = rate();
        if (r && s2.panelFromHere) parts.push([`${pre}${fmt(restSec / r)}`, `bei ${String(r).replace(".", ",")}×`]);
        node.append(h("span", { text: "⏱" }), ...parts.map(([v, l]) => h("span", null, h("b", { text: v }), ` ${l}`)));
        last3 = { panel: true, restSec, loaded: d.items.length, expected: total, complete };
      }
      const pageMount = ctx.mount({
        id: "playlist.duration",
        anchor: "playlist.header",
        position: "after",
        when: () => ctx.nav.page === "playlist",
        create: () => h("div", { class: "ytx-note", style: { display: "flex", margin: "8px 0" } }),
        update: (node) => {
          if (!isLoading()) renderPage(node);
        }
      });
      const panelMount = ctx.mount({
        id: "watch.playlist.duration",
        anchor: "watch.playlistInfo",
        position: "append",
        when: () => ctx.nav.page === "watch" && !!playlistPanel3.read(),
        create: () => h("div", { class: "ytx-note", style: { display: "flex", marginTop: "4px" } }),
        update: (node) => renderPanel(node)
      });
      const iv = setInterval(() => {
        if (ctx.nav.page === "watch" && panelMount.node?.isConnected) renderPanel(panelMount.node);
      }, 5e3);
      return {
        onSweep() {
          if (s2.autoLoadAll && ctx.nav.page === "playlist" && autoTriedFor !== ctx.nav.url && pageMount.node?.isConnected) {
            autoTriedFor = ctx.nav.url;
            const d = readPlaylist();
            if (!d.complete && d.items.length) startLoad(pageMount.node);
          }
        },
        update(next) {
          s2 = next;
          pageMount.refresh();
          panelMount.refresh();
        },
        dispose() {
          clearInterval(iv);
          pageMount.destroy();
          panelMount.destroy();
        },
        health() {
          if (ctx.nav.page === "playlist") {
            if (!pageMount.ok) return { status: "fail", detail: "Anker im Playlist-Kopf nicht gefunden" };
            if (!last3 || !last3.loaded) return { status: "warn", detail: "Keine Einträge erkannt" };
            return { status: "ok", detail: `${last3.kind === "lockup" ? "neue Komponenten" : "Polymer"} · ${last3.loaded}${last3.expected ? `/${last3.expected}` : ""} geladen · ${fmt(last3.total ?? 0)} · ${last3.complete ? "vollständig" : "teilweise"} · ${last3.unavailable} ohne Dauer` };
          }
          if (!playlistPanel3.read()) return { status: "skip", detail: "Keine Playlist im Video" };
          return panelMount.ok ? { status: "ok", detail: `Panel · ${last3?.loaded ?? 0}/${last3?.expected ?? "?"} Einträge` } : { status: "warn", detail: "Anker im Playlist-Panel fehlt" };
        },
        debug: { readPlaylist, loadAll: () => loadAll(), last: () => last3 }
      };
    }
  };

  // src/features/youtube/playlist/dimWatched.js
  var ATTR2 = "data-ytx-watched";
  var dimWatched_default = {
    id: "playlist.dimWatched",
    label: "Gesehene Videos in Playlists markieren",
    group: "Playlist",
    description: "Räumt „Später ansehen“ optisch auf ohne etwas zu löschen",
    pages: ["playlist", "watch"],
    stability: "mittel",
    settings: {
      mode: { type: "select", label: "Darstellung", options: [["dim", "Dimmen"], ["hide", "Ausblenden"]], default: "dim" },
      threshold: { type: "range", label: "Ab Fortschritt", min: 10, max: 100, step: 5, unit: "%", default: 90 }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      let marked = 0;
      ctx.css(`
[${ATTR2}="dim"] { opacity: var(--ytx-dim-opacity, .35) !important; }
[${ATTR2}="dim"]:hover { opacity: 1 !important; }
[${ATTR2}="hide"] { display: none !important; }`);
      const clearAll = () => {
        for (const el of qsa(`[${ATTR2}]`)) el.removeAttribute(ATTR2);
      };
      const run2 = () => {
        marked = 0;
        if (ctx.nav.page === "playlist") {
          for (const it of readPlaylist().items) {
            const on = it.percent != null && it.percent >= s2.threshold;
            if (on) {
              it.wrapper.setAttribute(ATTR2, s2.mode);
              marked++;
            } else if (it.wrapper.hasAttribute(ATTR2)) it.wrapper.removeAttribute(ATTR2);
          }
        } else if (ctx.nav.page === "watch") {
          const d = playlistPanel3.read();
          if (!d) return;
          const els = playlistPanel3.itemElements();
          els.forEach((el, i) => {
            const it = d.items[i];
            const on = it && !it.selected && it.percent != null && it.percent >= s2.threshold;
            if (on) {
              el.setAttribute(ATTR2, "dim");
              marked++;
            } else if (el.hasAttribute(ATTR2)) el.removeAttribute(ATTR2);
          });
        }
      };
      return {
        onSweep: run2,
        onPage: run2,
        update(next) {
          s2 = next;
          clearAll();
          run2();
        },
        dispose() {
          clearAll();
          ctx.css("");
        },
        health: () => ({ status: "ok", detail: `${marked} Einträge markiert (Fortschritt nur sichtbar wenn angemeldet)` })
      };
    }
  };

  // src/features/youtube/playlist/sort.js
  var SORTS = [
    ["", "Reihenfolge: Original"],
    ["duration-asc", "Dauer: kurz zuerst"],
    ["duration-desc", "Dauer: lang zuerst"],
    ["progress-asc", "Fortschritt: ungesehen zuerst"],
    ["progress-desc", "Fortschritt: angefangen zuerst"],
    ["title", "Titel A–Z"],
    ["channel", "Kanal A–Z"],
    ["reverse", "Umgekehrt"]
  ];
  var cmpText = (a, b) => a.localeCompare(b, "de", { sensitivity: "base" });
  function sorter(key2) {
    switch (key2) {
      case "duration-asc":
        return (a, b) => (a.durationSec ?? Infinity) - (b.durationSec ?? Infinity);
      case "duration-desc":
        return (a, b) => (b.durationSec ?? -1) - (a.durationSec ?? -1);
      case "progress-asc":
        return (a, b) => (a.percent ?? 0) - (b.percent ?? 0);
      case "progress-desc":
        return (a, b) => (b.percent ?? 0) - (a.percent ?? 0);
      case "title":
        return (a, b) => cmpText(a.title || "", b.title || "");
      case "channel":
        return (a, b) => cmpText(a.channel || "", b.channel || "") || (a.index ?? 0) - (b.index ?? 0);
      case "reverse":
        return (a, b) => (b.index ?? 0) - (a.index ?? 0);
      default:
        return null;
    }
  }
  var sort_default = {
    id: "playlist.sort",
    label: "Playlist sortieren (nur Anzeige)",
    group: "Playlist",
    description: "Sortiert die Anzeige von Playlists und „Später ansehen“. Bei YouTube wird nichts verändert",
    pages: ["playlist"],
    stability: "mittel",
    settings: {
      loadBeforeSort: { type: "toggle", label: "Vor dem Sortieren alle Einträge laden", default: true }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      let key2 = "";
      let applied = 0;
      ctx.css(`
[data-ytx-sorted] { display: flex !important; flex-direction: column !important; }
${playlistPage3.dragHandles} { visibility: hidden !important; }
[data-ytx-sorted] ytd-playlist-video-renderer #reorder { visibility: hidden !important; }`);
      const reset = () => {
        for (const c of qsa("[data-ytx-sorted]")) {
          c.removeAttribute("data-ytx-sorted");
          for (const child of c.children) child.style.removeProperty("order");
        }
        applied = 0;
      };
      const apply = () => {
        if (!key2) return reset();
        const data2 = readPlaylist();
        const container = playlistPage3.listContainer(data2.kind);
        if (!container) return;
        const cmp = sorter(key2);
        const sorted = data2.items.slice().sort((a, b) => cmp(a, b) || (a.index ?? 0) - (b.index ?? 0));
        container.setAttribute("data-ytx-sorted", key2);
        sorted.forEach((it, i) => it.wrapper.style.setProperty("order", String(i)));
        for (const child of container.children) if (!child.style.order) child.style.setProperty("order", "999999");
        applied = sorted.length;
      };
      const select2 = h("select", { class: "ytx-btn ytx-small", title: "Anzeige sortieren", style: { paddingRight: "8px" } }, SORTS.map(([v, l]) => h("option", { value: v, text: l })));
      select2.addEventListener("change", async () => {
        key2 = select2.value;
        if (key2 && s2.loadBeforeSort && !readPlaylist().complete) {
          select2.disabled = true;
          toast("Lade alle Einträge zum Sortieren …");
          await loadAll();
          select2.disabled = false;
        }
        apply();
      });
      const mount2 = ctx.mount({
        id: "playlist.sort",
        anchor: "playlist.header",
        position: "after",
        when: () => ctx.nav.page === "playlist",
        create: () => h("div", { style: { margin: "4px 0 8px" } }, select2)
      });
      return {
        onPage() {
          key2 = "";
          select2.value = "";
          reset();
        },
        onLeave() {
          reset();
        },
        onSweep() {
          if (key2 && !isLoading()) apply();
        },
        update(next) {
          s2 = next;
        },
        dispose() {
          reset();
          mount2.destroy();
          ctx.css("");
        },
        health: () => qs('ytd-browse[page-subtype="playlist"]') ? { status: mount2.ok ? "ok" : "warn", detail: key2 ? `${applied} Einträge sortiert (${key2})` : "Original-Reihenfolge" } : { status: "skip" }
      };
    }
  };

  // src/features/youtube/playlist/search.js
  var ATTR3 = "data-ytx-plhide";
  function norm(text) {
    return String(text || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");
  }
  function matches(item, query) {
    const words = norm(query).split(/\s+/).filter(Boolean);
    if (!words.length) return true;
    const hay = norm(`${item.title} ${item.channel}`);
    return words.every((w) => hay.includes(w));
  }
  function clearHidden() {
    for (const el of qsa(`[${ATTR3}]`)) el.removeAttribute(ATTR3);
  }
  var search_default = {
    id: "playlist.search",
    label: "Playlist durchsuchen",
    group: "Playlist",
    description: "Suchfeld auf Playlist-Seiten und im Playlist-Panel neben Videos: filtert nach Videotitel oder Kanalname",
    pages: ["playlist", "watch"],
    stability: "mittel-hoch",
    anchors: ["playlist.header", "watch.playlistHeader"],
    settings: {
      autoLoad: { type: "toggle", label: "Beim Suchen große Playlists komplett nachladen", default: true }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      const q2 = { page: "", panel: "" };
      const stats2 = { page: null, panel: null };
      ctx.css(`[${ATTR3}] { display: none !important; }`);
      function applyPage() {
        const data2 = readPlaylist();
        let shown = 0;
        for (const it of data2.items) {
          const ok = matches(it, q2.page);
          if (ok) shown++;
          if (ok) it.wrapper.removeAttribute(ATTR3);
          else it.wrapper.setAttribute(ATTR3, "");
        }
        stats2.page = { shown, loaded: data2.items.length, total: data2.total, complete: data2.complete };
        return stats2.page;
      }
      function applyPanel() {
        let shown = 0;
        let loaded = 0;
        for (const el of playlistPanel3.itemElements()) {
          const it = playlistPanel3.readElement(el);
          if (!it) continue;
          loaded++;
          const ok = matches(it, q2.panel);
          if (ok) shown++;
          if (ok) el.removeAttribute(ATTR3);
          else el.setAttribute(ATTR3, "");
        }
        stats2.panel = { shown, loaded };
        return stats2.panel;
      }
      function box2(kind) {
        const input = h("input", { type: "search", placeholder: "In Playlist suchen: Titel oder Kanal", value: q2[kind], spellcheck: "false" });
        const info2 = h("span", { class: "ytx-note" });
        Object.assign(input.style, { all: "initial", boxSizing: "border-box", flex: "1", minWidth: "0", height: "34px", padding: "0 12px", borderRadius: "17px", font: "400 14px Roboto, Arial, sans-serif", color: "var(--yt-sys-color-baseline--text-primary, #f1f1f1)", background: "var(--yt-sys-color-baseline--additive-background, rgba(255,255,255,.08))", border: "1px solid var(--yt-sys-color-baseline--outline, rgba(255,255,255,.15))" });
        const wrap = h("div", { style: { display: "flex", alignItems: "center", gap: "10px", margin: kind === "page" ? "8px 0" : "6px 0 2px", maxWidth: "640px" } }, input, info2);
        for (const t of ["keydown", "keyup", "keypress"]) input.addEventListener(t, (e) => e.key !== "Escape" && e.stopPropagation());
        input.addEventListener("keydown", (e) => {
          if (e.key === "Escape") {
            input.value = "";
            run2();
          }
        });
        const run2 = () => {
          q2[kind] = input.value.trim();
          refresh(kind);
        };
        const later = debounce(run2, 150);
        input.addEventListener("input", later);
        wrap.__info = info2;
        return wrap;
      }
      const autoLoad = debounce(async () => {
        if (!s2.autoLoad || !q2.page || isLoading()) return;
        const d = readPlaylist();
        if (d.complete) return;
        await loadAll(() => refresh("page"));
        refresh("page");
      }, 700);
      function refresh(kind) {
        if (kind === "page") {
          const st = applyPage();
          const info2 = pageMount.node?.__info;
          if (info2) {
            info2.textContent = !q2.page ? "" : `${st.shown} Treffer${st.complete ? "" : ` · ${isLoading() ? "lädt weitere …" : `nur ${st.loaded}${st.total ? `/${st.total}` : ""} geladen`}`}`;
          }
          if (q2.page && !st.complete) autoLoad();
        } else {
          const st = applyPanel();
          const info2 = panelMount.node?.__info;
          if (info2) info2.textContent = q2.panel ? `${st.shown}/${st.loaded}` : "";
        }
      }
      const pageMount = ctx.mount({
        id: "playlist.search",
        anchor: "playlist.header",
        position: "after",
        when: () => ctx.nav.page === "playlist",
        create: () => box2("page")
      });
      const panelMount = ctx.mount({
        id: "watch.playlist.search",
        anchor: "watch.playlistHeader",
        position: "append",
        when: () => ctx.nav.page === "watch" && !!playlistPanel3.read(),
        create: () => box2("panel")
      });
      return {
        // nachgeladene eintraege gleich mitfiltern
        onSweep() {
          if (q2.page && ctx.nav.page === "playlist") refresh("page");
          if (q2.panel && ctx.nav.page === "watch") refresh("panel");
        },
        onPage() {
          q2.page = "";
          q2.panel = "";
          clearHidden();
          for (const m of [pageMount, panelMount]) {
            const input = m.node?.querySelector("input");
            if (input) input.value = "";
            if (m.node?.__info) m.node.__info.textContent = "";
          }
        },
        update(next) {
          s2 = next;
        },
        dispose() {
          clearHidden();
          pageMount.destroy();
          panelMount.destroy();
        },
        health() {
          if (ctx.nav.page === "playlist") return pageMount.ok ? { status: "ok", detail: stats2.page && q2.page ? `${stats2.page.shown}/${stats2.page.loaded} passend` : "Suchfeld da" } : { status: "warn", detail: "Anker im Playlist-Kopf fehlt" };
          if (!playlistPanel3.read()) return { status: "skip", detail: "Keine Playlist im Video" };
          return panelMount.ok ? { status: "ok", detail: "Suchfeld im Panel" } : { status: "warn", detail: "Anker im Playlist-Panel fehlt" };
        }
      };
    }
  };

  // src/features/youtube/watchtime/logic.js
  var DAY3 = 24 * 3600 * 1e3;
  function dayKey2(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function startOfDay(ts) {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
  }
  function createSession(p, now, device = null) {
    return { id: `${now}-${p.videoId}`, videoId: p.videoId, kind: p.kind, title: p.title, channel: p.channel, category: p.category || null, device, startedAt: now, endedAt: now, day: dayKey2(now), wallSec: 0, maxPos: 0, durationSec: Math.round(p.dur || 0) };
  }
  function tickSession(s2, p, dtSec, now) {
    if (p.playing && !p.ad) s2.wallSec += dtSec;
    s2.maxPos = Math.max(s2.maxPos, p.pos || 0);
    if (p.dur) s2.durationSec = Math.round(p.dur);
    if (!s2.title && p.title) s2.title = p.title;
    if (!s2.channel?.name && p.channel?.name) s2.channel = p.channel;
    if (!s2.category && p.category) s2.category = p.category;
    s2.endedAt = now;
    s2.percent = s2.durationSec ? Math.min(1, s2.maxPos / s2.durationSec) : null;
    return s2;
  }
  function reminderDue({ todaySec, streakSec, limitMin, breakMin, remindEveryMin, state: state2 }) {
    if (limitMin > 0 && !state2.limitOff && todaySec >= limitMin * 60) {
      const next = state2.limitNext ?? (state2.limitAt == null ? limitMin * 60 : state2.limitAt + Math.max(1, remindEveryMin) * 60);
      if (todaySec >= next) return { kind: "limit", mark: todaySec };
    }
    if (breakMin > 0 && streakSec >= breakMin * 60 && (state2.breakAt == null || streakSec >= state2.breakAt + breakMin * 60)) return { kind: "break", mark: streakSec };
    return null;
  }
  function add(map, key2, init2, sec) {
    const v = map.get(key2) || { ...init2, sec: 0, count: 0 };
    v.sec += sec;
    v.count++;
    map.set(key2, v);
  }
  function watchStats(views, { from, to, now = Date.now(), days = 7, limit = 10 }) {
    const list = views.filter((v) => v.startedAt >= from && v.startedAt < to && v.wallSec > 0);
    const byDay = /* @__PURE__ */ new Map();
    for (let i = days - 1; i >= 0; i--) byDay.set(dayKey2(startOfDay(now) - i * DAY3), 0);
    const channels = /* @__PURE__ */ new Map();
    const videos = /* @__PURE__ */ new Map();
    let total = 0;
    let shorts = 0;
    for (const v of list) {
      total += v.wallSec;
      if (v.kind === "short") shorts += v.wallSec;
      if (byDay.has(v.day)) byDay.set(v.day, byDay.get(v.day) + v.wallSec);
      const ck = v.channel?.id || v.channel?.name || "?";
      add(channels, ck, { name: v.channel?.name || "Unbekannt", id: v.channel?.id || null }, v.wallSec);
      add(videos, v.videoId, { videoId: v.videoId, title: v.title, channel: v.channel?.name || "", kind: v.kind }, v.wallSec);
    }
    const top2 = (m) => [...m.values()].sort((a, b) => b.sec - a.sec).slice(0, limit);
    const activeDays = [...byDay.values()].filter((x) => x > 0).length;
    return {
      total,
      shorts,
      videos: videos.size,
      avgPerDay: days ? total / days : 0,
      activeDays,
      byDay: [...byDay.entries()].map(([day, sec]) => ({ day, sec })),
      topChannels: top2(channels),
      topVideos: top2(videos)
    };
  }

  // src/features/youtube/watchtime/index.js
  var activePlayback3 = () => site2.playback.activePlayback();
  var pauseActive3 = () => site2.playback.pauseActive();
  var playActive3 = () => site2.playback.playActive?.();
  var REMIND_KEY = "ytx.wtRemind";
  var freshRemind = () => ({ limitAt: null, breakAt: null, limitNext: null, limitOff: false });
  function loadRemind(day) {
    try {
      const r = JSON.parse(localStorage.getItem(REMIND_KEY) || "null");
      if (r?.day === day) return { ...freshRemind(), limitAt: r.limitAt ?? null, limitNext: r.limitNext ?? null, limitOff: !!r.limitOff };
    } catch {
    }
    return freshRemind();
  }
  function saveRemind(day, r) {
    try {
      localStorage.setItem(REMIND_KEY, JSON.stringify({ day, limitAt: r.limitAt, limitNext: r.limitNext, limitOff: r.limitOff }));
    } catch {
    }
  }
  var current = null;
  var watchTime = {
    get instance() {
      return current;
    }
  };
  var watchtime_default = {
    id: "watch.time",
    label: "Schauzeit & Tageslimit",
    group: "Wohlbefinden",
    description: "Misst lokal, wie lange Videos wirklich laufen (Werbung zählt nicht). „Heute: 42 min“ oben rechts, sanfte Erinnerung beim Tageslimit und nach langem Schauen am Stück. Statistik im Tab „Schauzeit“",
    stability: "mittel-hoch",
    anchors: ["top.buttons"],
    settings: {
      record: { type: "toggle", label: "Schauzeit aufzeichnen", default: true },
      showToday: { type: "toggle", label: "„Heute: …“ in der Kopfzeile", default: true },
      limitMinutes: { type: "range", label: "Tageslimit (Minuten, 0 = aus)", min: 0, max: 480, step: 15, default: 120 },
      remindEveryMinutes: { type: "range", label: "Nach dem Limit erneut erinnern alle (Minuten)", min: 5, max: 60, step: 5, default: 15 },
      breakMinutes: { type: "range", label: "Pausen-Erinnerung nach (Minuten am Stück, 0 = aus)", min: 0, max: 240, step: 15, default: 60 },
      pauseAtLimit: { type: "toggle", label: "Beim Tageslimit Video anhalten", default: false },
      countShorts: { type: "toggle", label: "Shorts mitzählen", default: true },
      retentionDays: { type: "range", label: "Aufbewahren (Tage)", min: 30, max: 730, step: 30, default: 365 }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      const db3 = ytDb();
      const st = { session: null, day: dayKey2(Date.now()), todayBase: 0, lastTick: Date.now(), lastSave: 0, streak: 0, lastPlayAt: 0, remind: freshRemind(), error: null, saved: 0 };
      st.remind = loadRemind(st.day);
      const loadToday = async () => {
        try {
          const list = await db3.byIndex("views", "day", st.day);
          st.todayBase = list.filter((v) => v.id !== st.session?.id).reduce((n, v) => n + (v.wallSec || 0), 0);
        } catch (e) {
          st.error = e.message;
        }
      };
      loadToday();
      const save3 = (sess) => {
        if (!sess || sess.wallSec < 3) return;
        db3.put("views", { ...sess, wallSec: Math.round(sess.wallSec) }).then(() => st.saved++).catch((e) => st.error = e.message);
      };
      const todaySec = () => st.todayBase + (st.session?.wallSec || 0);
      const badge2 = ctx.mount({
        id: "top.watchtime",
        anchor: "top.buttons",
        position: "prepend",
        when: () => s2.showToday && s2.record,
        create: () => {
          const b = button({ label: "Heute –", small: true, title: "Schauzeit heute (ytx)", onClick: () => {
            const panel = pageWindow.__ytx?.panel;
            panel?.open();
            panel?.select("watchStats");
          } });
          b.style.margin = "0 4px";
          return b;
        },
        update: (node) => {
          const sec = todaySec();
          const t = sec < 60 ? "0 min" : formatDuration(sec);
          const text = innerWidth < 520 ? `⏱ ${t}` : `Heute ${t}`;
          const label = node.querySelector(".ytx-label");
          if (label && label.textContent !== text) label.textContent = text;
          const over = s2.limitMinutes > 0 && sec >= s2.limitMinutes * 60;
          node.style.color = over ? "var(--yt-sys-color-baseline--call-to-action, #3ea6ff)" : "";
        }
      });
      let card = null;
      const closeCard = () => {
        card?.remove();
        card = null;
      };
      const remind = (kind) => {
        closeCard();
        const sec = todaySec();
        const paused = kind === "limit" && s2.pauseAtLimit;
        if (paused) pauseActive3();
        const title2 = kind === "limit" ? "Tageslimit erreicht" : "Zeit für eine kurze Pause?";
        const text = kind === "limit" ? `Du hast heute schon ${formatDuration(sec)} geschaut (Limit ${formatDuration(s2.limitMinutes * 60)}).${paused ? " Das Video ist angehalten." : ""}` : `Du schaust seit ${formatDuration(st.streak)} am Stück.`;
        const actions2 = h("div", { class: "ytx-row" });
        if (!paused) actions2.append(button({ label: "Video anhalten", small: true, onClick: () => {
          pauseActive3();
          closeCard();
        } }));
        if (kind === "limit") {
          const keep = (change2) => () => {
            change2(st.remind);
            saveRemind(st.day, st.remind);
            if (paused) playActive3();
            closeCard();
          };
          actions2.append(button({ label: "+1 Stunde", small: true, onClick: keep((r) => r.limitNext = todaySec() + 3600) }));
          actions2.append(button({ label: "Heute ignorieren", small: true, onClick: keep((r) => r.limitOff = true) }));
        } else actions2.append(button({ label: "Weiter", small: true, onClick: closeCard }));
        card = h("div", { class: "ytx-wt-card", role: "status", "data-ytx-own": "" }, h("b", { text: title2 }), h("div", { text }), actions2);
        document.body.append(card);
      };
      ctx.css(`.ytx-wt-card { position: fixed; z-index: 2400; left: 50%; bottom: 28px; transform: translateX(-50%); width: min(420px, 92vw); box-sizing: border-box; display: flex; flex-direction: column; gap: 8px; padding: 14px 16px; border-radius: 12px;
  font: 400 14px/1.4 Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-primary, #f1f1f1); background: var(--yt-sys-color-baseline--menu-background, #282828); box-shadow: 0 6px 28px rgba(0,0,0,.45); border: 1px solid var(--yt-sys-color-baseline--outline, rgba(255,255,255,.12)); }
.ytx-wt-card b { font-size: 15px; font-weight: 500; }
.ytx-wt-card .ytx-row { display: flex; gap: 8px; justify-content: flex-end; }`);
      const tick2 = () => {
        const now = Date.now();
        const dt = Math.min(2, Math.max(0, (now - st.lastTick) / 1e3));
        st.lastTick = now;
        const day = dayKey2(now);
        if (day !== st.day) {
          if (st.session) save3(st.session);
          st.session = null;
          st.day = day;
          st.todayBase = 0;
          st.remind = freshRemind();
          saveRemind(day, st.remind);
        }
        if (!s2.record) return;
        let p = activePlayback3();
        if (p && p.kind === "short" && !s2.countShorts) p = null;
        if (st.session && (!p || p.videoId !== st.session.videoId)) {
          save3(st.session);
          st.todayBase += st.session.wallSec;
          st.session = null;
        }
        if (p) {
          st.session ||= createSession(p, now, deviceId());
          tickSession(st.session, p, dt, now);
          if (now - st.lastSave > 15e3) {
            st.lastSave = now;
            save3(st.session);
          }
        }
        if (p?.playing && !p.ad) {
          st.streak += dt;
          st.lastPlayAt = now;
        } else if (now - st.lastPlayAt > 5 * 60 * 1e3 && st.streak) {
          st.streak = 0;
          st.remind.breakAt = null;
        }
        const due = reminderDue({ todaySec: todaySec(), streakSec: st.streak, limitMin: s2.limitMinutes, breakMin: s2.breakMinutes, remindEveryMin: s2.remindEveryMinutes, state: st.remind });
        if (due) {
          if (due.kind === "limit") {
            st.remind.limitAt = due.mark;
            st.remind.limitNext = null;
            saveRemind(st.day, st.remind);
          } else st.remind.breakAt = due.mark;
          remind(due.kind);
        }
      };
      const timer3 = setInterval(tick2, 1e3);
      const badgeTimer = setInterval(() => badge2.refresh(), 1e4);
      const offHide = listen(window, "pagehide", () => save3(st.session));
      const prune = () => db3.deleteWhere("views", "startedAt", IDBKeyRange.upperBound(Date.now() - s2.retentionDays * DAY3)).catch(() => {
      });
      const pruneTimer = setTimeout(prune, 2e4);
      const inst = {
        todaySec,
        get session() {
          return st.session;
        },
        state: st,
        remind,
        update(next) {
          s2 = next;
          badge2.refresh();
        },
        dispose() {
          clearInterval(timer3);
          clearInterval(badgeTimer);
          clearTimeout(pruneTimer);
          offHide();
          save3(st.session);
          closeCard();
          badge2.destroy();
          if (current === inst) current = null;
        },
        health() {
          if (!s2.record) return { status: "skip", detail: "Aufzeichnung aus" };
          if (st.error) return { status: "fail", detail: `Speichern: ${st.error}` };
          const p = st.session;
          return { status: "ok", detail: `heute ${formatDuration(todaySec())}${p ? ` · läuft: ${p.title || p.videoId} (${Math.round(p.wallSec)} s)` : ""} · am Stück ${Math.round(st.streak / 60)} min${s2.limitMinutes ? ` · Limit ${s2.limitMinutes} min` : ""}` };
        }
      };
      current = inst;
      return inst;
    }
  };

  // src/features/youtube/watchExtras.js
  var endsAt = {
    id: "player.endsAt",
    label: "Endzeit im Player",
    group: "Videoseite",
    description: "„endet 21:47“ neben der Zeitanzeige, rechnet Geschwindigkeit mit ein",
    pages: ["watch"],
    stability: "hoch",
    anchors: ["player.timeDisplay"],
    settings: {
      showRemaining: { type: "toggle", label: "Restzeit anzeigen (−12:34)", default: false },
      speedAdjusted: { type: "toggle", label: "Geschwindigkeit berücksichtigen", default: true }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      let lastText = "";
      const text = () => {
        const p = player();
        if (!p) return "";
        const vd = p.getVideoData?.();
        if (vd?.isLive || p.classList?.contains("ad-showing")) return "";
        const dur = p.getDuration?.() || 0;
        const cur = p.getCurrentTime?.() || 0;
        if (!dur) return "";
        const r = s2.speedAdjusted ? p.getPlaybackRate?.() || 1 : 1;
        const left = Math.max(0, (dur - cur) / r);
        const end = formatTimeOfDay(new Date(Date.now() + left * 1e3));
        return `${s2.showRemaining ? ` · −${clock(left)}` : ""} · endet ${end}`;
      };
      const m = ctx.mount({
        id: "player.endsAt",
        anchor: "player.timeDisplay",
        position: "append",
        when: () => ctx.nav.page === "watch",
        create: () => h("span", { class: "ytx-inline", style: { color: "inherit", font: "inherit", whiteSpace: "nowrap" } }),
        update: (node) => {
          const t = text();
          if (t !== lastText) node.textContent = lastText = t;
        }
      });
      let tick2 = 0;
      const off = listen(document, "timeupdate", (e) => {
        if (!e.target?.closest?.("#movie_player")) return;
        const now = Date.now();
        if (now - tick2 < 1e3) return;
        tick2 = now;
        m.refresh();
      }, true);
      const off2 = listen(document, "ratechange", () => m.refresh(), true);
      return {
        update(next) {
          s2 = next;
          lastText = "";
          m.refresh();
        },
        dispose() {
          off();
          off2();
          m.destroy();
        },
        health: () => m.ok ? { status: "ok", detail: lastText.trim() || "wartet auf Wiedergabe" } : { status: "warn", detail: "Zeitanzeige im Player nicht gefunden" }
      };
    }
  };
  var publishDate = {
    id: "watch.publishDate",
    label: "Exaktes Veröffentlichungsdatum",
    group: "Videoseite",
    description: "Zeigt das Datum unter dem Video statt nur „vor 3 Jahren“",
    pages: ["watch"],
    stability: "mittel-hoch",
    anchors: ["watch.titleRow"],
    settings: {
      withTime: { type: "toggle", label: "Mit Uhrzeit", default: false }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      let shown = "";
      const m = ctx.mount({
        id: "watch.publishDate",
        anchor: "watch.titleRow",
        position: "append",
        when: () => ctx.nav.page === "watch" && !!watch3.publishDate(),
        create: () => h("div", { class: "ytx-note", style: { marginTop: "4px" } }),
        update: (node) => {
          const pr = watch3.playerResponse();
          if (pr?.videoDetails?.videoId !== ctx.nav.videoId) return;
          const iso = watch3.publishDate(pr);
          const t = iso ? `Veröffentlicht am ${formatDate(iso, s2.withTime && /T/.test(iso))}` : "";
          if (t !== shown) node.textContent = shown = t;
        }
      });
      return {
        onVideo: () => m.refresh(),
        update(next) {
          s2 = next;
          shown = "";
          m.refresh();
        },
        dispose: () => m.destroy(),
        health: () => m.ok ? { status: "ok", detail: shown } : { status: watch3.publishDate() ? "warn" : "skip", detail: watch3.publishDate() ? "Anker unter dem Titel fehlt" : "Kein Datum in Player-Daten" }
      };
    }
  };
  var copyInfo = {
    id: "watch.copyInfo",
    label: "Kapitel, Beschreibung und Link kopieren",
    group: "Videoseite",
    description: "Kleiner Kopieren-Button in der Aktionsleiste, funktioniert auch ohne Transkript",
    pages: ["watch"],
    stability: "mittel-hoch",
    anchors: ["watch.actions"],
    settings: {
      linkFormat: { type: "select", label: "Links als", options: [["markdown", "Markdown"], ["plain", "Nur URL"]], default: "markdown" }
    },
    hotkeys: [["info.linkHere", "Link an aktueller Stelle kopieren", "Alt+L"]],
    setup(ctx) {
      let s2 = ctx.settings;
      const meta = () => {
        const pr = watch3.playerResponse();
        const vd = pr?.videoDetails || {};
        return { id: ctx.nav.videoId, title: vd.title || document.title.replace(/ - YouTube$/, ""), author: vd.author || "", pr };
      };
      const done2 = async (text, what) => {
        if (!text) return toast(`${what}: nichts vorhanden`, "error");
        if (await ctx.copyText(text)) toast(`${what} kopiert`);
        else textDialog(what, text);
      };
      const link = (title2, sec) => s2.linkFormat === "markdown" ? `[${title2}](${videoLink(meta().id, sec)})` : videoLink(meta().id, sec);
      const chaptersText = (md) => {
        const m = meta();
        const ch = watch3.chapters();
        if (!ch.length) return null;
        return ch.map((c) => md ? `- [${clock(c.startSec)}](${videoLink(m.id, c.startSec)}) ${c.title}` : `${clock(c.startSec)} ${c.title}`).join("\n");
      };
      const linkHere = () => {
        const t = Math.floor(player()?.getCurrentTime?.() || 0);
        done2(link(`${meta().title} @ ${clock(t)}`, t), `Link bei ${clock(t)}`);
      };
      ctx.action("info.linkHere", () => ctx.nav.page === "watch" && linkHere());
      const open2 = (anchor) => {
        const m = meta();
        const hasChapters = watch3.chapters().length > 0;
        showMenu(anchor, [
          { title: "Kopieren" },
          { label: "Titel mit Link", run: () => done2(link(m.title), "Link") },
          { label: "Link an aktueller Stelle", sub: "Alt+L", run: linkHere },
          { label: "Kapitel (Text)", disabled: !hasChapters, run: () => done2(chaptersText(false), "Kapitel") },
          { label: "Kapitel (Markdown mit Zeitlinks)", disabled: !hasChapters, run: () => done2(`## ${m.title}

${chaptersText(true)}
`, "Kapitel") },
          { label: "Beschreibung", run: () => done2(watch3.description(m.pr), "Beschreibung") }
        ]);
      };
      const mt = ctx.mount({
        id: "actions.copyInfo",
        anchor: "watch.actions",
        position: "before",
        when: () => ctx.nav.page === "watch",
        create: () => {
          const b = button({ icon: "copy", title: "Titel, Link, Kapitel oder Beschreibung kopieren", onClick: () => open2(b) });
          b.style.marginLeft = "8px";
          return b;
        }
      });
      return {
        update(next) {
          s2 = next;
        },
        dispose: () => mt.destroy(),
        health: () => mt.ok ? { status: "ok", detail: `${watch3.chapters().length} Kapitel erkannt` } : { status: "warn", detail: "Aktionsleiste nicht gefunden" }
      };
    }
  };

  // src/features/youtube/cardExtras.js
  var BARS = ['ytd-thumbnail-overlay-resume-playback-renderer #progress[style*="width"]', 'yt-thumbnail-view-model [class*="ProgressBarSegment"][style*="width"]', 'yt-thumbnail-overlay-progress-bar-view-model [style*="width"]', 'ytm-thumbnail-overlay-resume-playback-renderer [style*="width"]', 'ytm-thumbnail-cover [class*="ResumePlayback"] [style*="width"]'];
  var progressBadge = {
    id: "thumb.progressBadge",
    label: "Fortschritt als Zahl auf Thumbnails",
    group: "Thumbnails",
    description: "„62 %“ statt nur dünnem roten Balken. Braucht Anmeldung, sonst liefert YouTube keinen Fortschritt",
    stability: "mittel",
    settings: {
      min: { type: "range", label: "Erst ab", min: 1, max: 95, step: 1, unit: "%", default: 1 },
      doneLabel: { type: "toggle", label: "Ab 95 % „✓ gesehen“ zeigen", default: true }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      let count = 0;
      const run2 = () => {
        count = 0;
        for (const bar of qsa(BARS.join(", "))) {
          const pct3 = firstInt(bar.style.width);
          const thumb = bar.closest("ytd-thumbnail, yt-thumbnail-view-model, ytm-thumbnail-cover, ytm-compact-thumbnail");
          if (!thumb) continue;
          let badge2 = thumb.querySelector(":scope > .ytx-badge");
          if (pct3 == null || pct3 < s2.min) {
            badge2?.remove();
            continue;
          }
          const text = s2.doneLabel && pct3 >= 95 ? "✓ gesehen" : `${pct3} %`;
          if (!badge2) {
            badge2 = h("span", { class: "ytx-badge", "data-ytx-own": "" });
            if (getComputedStyle(thumb).position === "static") thumb.style.position = "relative";
            thumb.append(badge2);
          }
          if (badge2.textContent !== text) badge2.textContent = text;
          count++;
        }
      };
      return {
        onSweep: run2,
        update(next) {
          s2 = next;
          run2();
        },
        dispose() {
          for (const b of qsa(".ytx-badge")) b.remove();
        },
        health: () => ({ status: count ? "ok" : "skip", detail: `${count} Badges · ohne Anmeldung gibt es keinen Fortschritt` })
      };
    }
  };
  var PROXY = [
    ["share", "Teilen", "↗"],
    ["save", "Speichern", "＋"],
    ["download", "Herunterladen", "⤓"],
    ["clip", "Clip", "✂"],
    ["thanks", "Super Thanks", "♥"],
    ["like", "Like", "👍"]
  ];
  var proxyButtons = {
    id: "ui.proxyButtons",
    label: "Buttons spiegeln",
    group: "Videoseite",
    description: "Eigene Buttons an anderer Stelle, die den Original-Button fernsteuern. Das Original darf ausgeblendet sein",
    pages: ["watch"],
    stability: "mittel",
    anchors: ["top.buttons", "player.rightControls", "watch.titleRow"],
    settings: {
      buttons: { type: "multi", label: "Buttons", options: PROXY.map(([id, l]) => [id, l]), default: ["share", "save"] },
      placement: { type: "select", label: "Position", options: [["watch.titleRow", "Unter dem Titel"], ["top.buttons", "Kopfzeile"], ["player.rightControls", "Player rechts"]], default: "watch.titleRow" },
      labels: { type: "toggle", label: "Beschriftung zeigen", default: true }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      let missing = [];
      let m = null;
      const clickOriginal = (id) => {
        const orig = document.querySelector(`ytd-watch-metadata [data-ytx-btn="${id}"] button, ytd-watch-metadata [data-ytx-btn="${id}"] a, ytd-watch-metadata [data-ytx-btn="${id}"]`);
        if (!orig) return false;
        orig.click();
        return true;
      };
      const build = () => {
        m?.destroy();
        m = ctx.mount({
          id: "proxy.buttons",
          anchor: s2.placement,
          position: s2.placement === "player.rightControls" ? "prepend" : "append",
          when: () => ctx.nav.page === "watch",
          create: () => {
            const row2 = h("div", { style: { display: "inline-flex", gap: "6px", alignItems: "center", margin: s2.placement === "watch.titleRow" ? "8px 0" : "0 6px" } });
            for (const [id, label, icon2] of PROXY) {
              if (!s2.buttons.includes(id)) continue;
              const b = button({ label: s2.labels ? label : "", icon: icon2, small: true, title: label, onClick: () => clickOriginal(id) });
              b.dataset.proxy = id;
              row2.append(b);
            }
            return row2;
          },
          update: (node) => {
            missing = [];
            for (const b of node.querySelectorAll("[data-proxy]")) {
              const ok = !!document.querySelector(`ytd-watch-metadata [data-ytx-btn="${b.dataset.proxy}"]`);
              b.disabled = !ok;
              if (!ok) missing.push(b.dataset.proxy);
            }
          }
        });
      };
      build();
      return {
        update(next) {
          s2 = next;
          build();
        },
        dispose: () => m?.destroy(),
        health: () => m?.ok ? { status: missing.length ? "warn" : "ok", detail: missing.length ? `Original fehlt: ${missing.join(", ")} (evtl. im ⋯-Menü oder nicht angemeldet)` : "alle Originale gefunden" } : { status: "warn", detail: "Anker nicht gefunden" }
      };
    }
  };

  // src/features/youtube/index.js
  var featureManifests = [transcript_default, copyInfo, duration_default, search_default, sort_default, subGroups_default, watchtime_default, dimWatched_default, endsAt, publishDate, progressBadge, proxyButtons];

  // src/appliers/vars.js
  function lookColors(vars, look = site2.look) {
    const theme = look.themes.find((t) => t.id === vars.theme) || look.themes[0];
    const colors = { ...theme.values };
    for (const c of look.colorControls) if (vars[c.id]) colors[c.id] = vars[c.id];
    return colors;
  }
  function buildVarsCss(vars, look = site2.look) {
    const colors = lookColors(vars, look);
    const out = [];
    const decl = [];
    for (const c of look.colorControls) {
      const v = colors[c.id];
      if (!v) continue;
      for (const token of c.tokens) decl.push(`${token}: ${v} !important;`);
      if (c.extra) out.push(c.extra(v));
    }
    if (decl.length) out.unshift(`${look.tokenScope} { ${decl.join(" ")} }`);
    const extra = look.extraCss?.(colors);
    if (extra) out.push(extra);
    for (const c of look.controls) {
      const v = vars[c.id];
      if (v === void 0 || v === null || v === "") continue;
      out.push(c.css(v));
    }
    return out.join("\n");
  }
  function applyVars(cfg) {
    setCss("vars", buildVarsCss(cfg.vars));
  }

  // src/sites/hashBoot.js
  function bootHashTokens(isDark, label, onMode) {
    let tries = 0;
    let dark = null;
    const scan2 = () => {
      if (dark === null) {
        dark = !!isDark();
        onMode?.(dark);
      }
      const added = scanPage(dark);
      if (added > 0) applyVars(store.config);
      return added;
    };
    const t = setInterval(() => {
      const added = scan2();
      if (added <= 0) dark = null;
      if (added > 0 || ++tries > 40) {
        clearInterval(t);
        log.info(`${label} farben erkannt: ${Object.entries(tokenCount()).map(([k, v]) => `${k} ${v}`).join(", ") || "keine"}`);
        for (const ms of [4e3, 15e3, 45e3]) setTimeout(scan2, ms);
      }
    }, 500);
  }

  // src/sites/youtube.js
  var youtubeSite = {
    id: "youtube",
    label: "YouTube",
    appHost: "ytd-app",
    pageFromUrl,
    videoIdFromUrl,
    PAGE_LABELS,
    targets,
    GROUPS,
    targetById,
    anchors,
    tagRules,
    look: { colorControls, controls, themes, LOOK_GROUPS, controlById, tokenScope: TOKEN_SCOPE, extraCss },
    presets: { layoutPresets, presetById, LAYOUT_PAGES, orderGroups, topbarModes, topbarCss },
    behaviors,
    behaviorById,
    features: featureManifests,
    templates,
    filters: { pages: FILTER_PAGES, CARD_SELECTORS, CARD_PARENT, readCard, activePageRoots },
    channels: { channelRefOf, channelPageInfo, subscribedChannels },
    playback: { activePlayback, pauseActive, playActive },
    panelTabs: ["display", "look", "layout", "behavior", "filters", "features", "subGroups", "watchStats", "stats", "profiles", "diagnose"],
    boot() {
      initTimedtextCapture();
      bootHashTokens(() => document.documentElement.hasAttribute("dark"), "youtube");
    }
  };

  // src/registry/music/targets.js
  var GROUPS2 = ["Navigation", "Werbung & Premium", "Startseite", "Entdecken", "Player", "Playerleiste", "Suche", "Künstlerseite"];
  var targets2 = [
    // navigation
    {
      id: "m.guide.samples",
      label: "Samples",
      group: "Navigation",
      modes: SH,
      sel: ['ytmusic-guide-entry-renderer[data-ytx-mguide="samples"]', 'ytmusic-pivot-bar-item-renderer[data-ytx-mguide="samples"]']
    },
    {
      id: "m.guide.explore",
      label: "Entdecken",
      group: "Navigation",
      modes: SH,
      sel: ['ytmusic-guide-entry-renderer[data-ytx-mguide="explore"]']
    },
    {
      id: "m.guide.upgrade",
      label: "Upgrade / Premium",
      group: "Navigation",
      modes: SH,
      sel: ['ytmusic-guide-entry-renderer[data-ytx-mguide="upgrade"]', 'ytmusic-pivot-bar-item-renderer[data-ytx-mguide="upgrade"]']
    },
    {
      id: "m.guide.playlists",
      label: "Playlists in der Seitenleiste",
      group: "Navigation",
      modes: SDCH,
      sel: ['ytmusic-guide-section-renderer[data-ytx-mguide-section="playlists"]']
    },
    {
      id: "m.guide.signin",
      label: "Anmelde-Hinweis in der Seitenleiste",
      group: "Navigation",
      modes: SH,
      sel: ["ytmusic-guide-signin-promo-renderer"]
    },
    {
      id: "m.nav.cast",
      label: "Cast-Button",
      group: "Navigation",
      modes: SH,
      sel: ["ytmusic-nav-bar ytmusic-cast-button", "ytmusic-nav-bar .cast-button"]
    },
    {
      id: "m.nav.openApp",
      label: "„App öffnen“ oben (Handy)",
      group: "Navigation",
      modes: SH,
      sel: ["ytmusic-nav-bar a.app-install-link"]
    },
    {
      id: "m.nav.history",
      label: "Verlaufs-Button oben",
      group: "Navigation",
      modes: SH,
      sel: ["ytmusic-nav-bar .history-icon-button"]
    },
    // werbung und premium
    {
      id: "m.promo.mealbar",
      label: "Premium-Hinweisleisten",
      group: "Werbung & Premium",
      modes: SH,
      sel: ["ytmusic-mealbar-promo-renderer", "ytmusic-statement-banner-renderer", "ytmusic-popup-container ytmusic-mealbar-promo-renderer", "tp-yt-paper-toast:has(ytmusic-notification-action-renderer [data-ytx-mpromo])"]
    },
    {
      id: "m.promo.background",
      label: "Premium-Werbekarten",
      group: "Werbung & Premium",
      modes: SH,
      sel: ["ytmusic-background-promo-renderer", 'ytmusic-carousel-shelf-renderer[data-ytx-mshelf-kind="promo"]', "ytmusic-message-renderer[data-ytx-mpromo]"]
    },
    {
      id: "m.promo.upsell",
      label: "Upsell-Dialoge („Hintergrundwiedergabe mit Premium“)",
      group: "Werbung & Premium",
      modes: SH,
      note: "Blendet den Dialog nur aus, die Funktion bleibt Premium",
      sel: ["tp-yt-paper-dialog:has(ytmusic-mealbar-promo-renderer)", "ytmusic-upsell-dialog-renderer", "tp-yt-paper-dialog:has(ytmusic-upsell-dialog-renderer)"]
    },
    // startseite
    {
      id: "m.home.chips",
      label: "Stimmungs-Chips oben",
      group: "Startseite",
      pages: ["home"],
      modes: SDH,
      sel: ["ytmusic-browse-response ytmusic-section-list-renderer > #header ytmusic-chip-cloud-renderer"]
    },
    {
      id: "m.home.podcastChip",
      label: "Podcast-Chip",
      group: "Startseite",
      pages: ["home"],
      modes: SH,
      sel: ['ytmusic-chip-cloud-chip-renderer[data-ytx-mchip="podcasts"]']
    },
    {
      id: "m.home.podcasts",
      label: "Podcast-Regale",
      group: "Startseite",
      modes: SDCH,
      sel: ['ytmusic-carousel-shelf-renderer[data-ytx-mshelf-kind="podcast"]', 'ytmusic-shelf-renderer[data-ytx-mshelf-kind="podcast"]']
    },
    {
      id: "m.home.videos",
      label: "Musikvideo-Regale",
      group: "Startseite",
      modes: SDCH,
      sel: ['ytmusic-carousel-shelf-renderer[data-ytx-mshelf-kind="video"]']
    },
    {
      id: "m.home.samplesShelf",
      label: "Samples-/Kurzvideo-Regale",
      group: "Startseite",
      modes: SDCH,
      sel: ['ytmusic-carousel-shelf-renderer[data-ytx-mshelf-kind="samples"]', "ytmusic-immersive-carousel-shelf-renderer"]
    },
    {
      id: "m.home.playlists",
      label: "Playlist-Empfehlungen",
      group: "Startseite",
      pages: ["home"],
      modes: SDCH,
      sel: ['ytmusic-carousel-shelf-renderer[data-ytx-mshelf-kind="playlist"]']
    },
    {
      id: "m.home.background",
      label: "Großes Hintergrundbild",
      group: "Startseite",
      modes: SH,
      sel: ["ytmusic-browse-response > #background", "ytmusic-browse-response #background ytmusic-fullbleed-thumbnail-renderer"]
    },
    // entdecken
    {
      id: "m.explore.newVideos",
      label: "Neue Musikvideos",
      group: "Entdecken",
      pages: ["explore"],
      modes: SDCH,
      sel: ['ytmusic-browse-response ytmusic-carousel-shelf-renderer[data-ytx-mshelf-kind="video"]']
    },
    {
      id: "m.explore.podcasts",
      label: "Podcasts auf Entdecken",
      group: "Entdecken",
      pages: ["explore"],
      modes: SDCH,
      sel: ['ytmusic-browse-response ytmusic-carousel-shelf-renderer[data-ytx-mshelf-kind="podcast"]']
    },
    // player seite
    {
      id: "m.player.comments",
      label: "Kommentare-Tab",
      group: "Player",
      modes: SH,
      sel: ['ytmusic-player-page tp-yt-paper-tab[data-ytx-mtab="comments"]']
    },
    {
      id: "m.player.related",
      label: "Ähnliche-Titel-Tab",
      group: "Player",
      modes: SH,
      sel: ['ytmusic-player-page tp-yt-paper-tab[data-ytx-mtab="related"]']
    },
    {
      id: "m.player.avToggle",
      label: "Titel/Video-Umschalter",
      group: "Player",
      modes: SH,
      sel: ["ytmusic-player-page ytmusic-av-toggle"]
    },
    {
      id: "m.player.chips",
      label: "Warteschlangen-Chips (Stimmung/Filter)",
      group: "Player",
      modes: SDH,
      sel: ["ytmusic-player-queue ytmusic-chip-cloud-renderer", "ytmusic-tab-renderer ytmusic-chip-cloud-renderer"]
    },
    {
      id: "m.player.video",
      label: "Video/Albumcover im Player",
      group: "Player",
      radical: true,
      modes: SDH,
      sel: ["ytmusic-player-page #player", "ytmusic-player-page #song-image"]
    },
    // playerleiste
    {
      id: "m.bar.volume",
      label: "Lautstärke-Regler",
      group: "Playerleiste",
      modes: SH,
      sel: ["ytmusic-player-bar #volume-slider", "ytmusic-player-bar .volume"]
    },
    {
      id: "m.bar.repeatShuffle",
      label: "Wiederholen & Zufall",
      group: "Playerleiste",
      modes: SH,
      sel: ["ytmusic-player-bar .repeat", "ytmusic-player-bar .shuffle"]
    },
    {
      id: "m.bar.dislike",
      label: "Dislike-Button",
      group: "Playerleiste",
      modes: SH,
      sel: ["ytmusic-player-bar ytmusic-like-button-renderer #button-shape-dislike", "ytmusic-player-bar ytmusic-like-button-renderer .dislike"]
    },
    {
      id: "m.bar.thumbnail",
      label: "Cover in der Playerleiste",
      group: "Playerleiste",
      modes: SH,
      sel: ["ytmusic-player-bar .thumbnail-image-wrapper"]
    },
    // suche
    {
      id: "m.search.podcasts",
      label: "Podcasts & Folgen in der Suche",
      group: "Suche",
      pages: ["search"],
      modes: SDCH,
      sel: ['ytmusic-shelf-renderer[data-ytx-mshelf-kind="podcast"]', 'ytmusic-responsive-list-item-renderer[data-ytx-mitem="podcast"]', 'ytmusic-responsive-list-item-renderer[data-ytx-mitem="episode"]']
    },
    {
      id: "m.search.videos",
      label: "Videos in der Suche",
      group: "Suche",
      pages: ["search"],
      modes: SDCH,
      sel: ['ytmusic-shelf-renderer[data-ytx-mshelf-kind="video"]']
    },
    {
      id: "m.search.profiles",
      label: "Profile in der Suche",
      group: "Suche",
      pages: ["search"],
      modes: SDCH,
      sel: ['ytmusic-shelf-renderer[data-ytx-mshelf-kind="profile"]', 'ytmusic-responsive-list-item-renderer[data-ytx-mitem="profile"]']
    },
    // kuenstler
    {
      id: "m.artist.videos",
      label: "Videos-Regal",
      group: "Künstlerseite",
      pages: ["artist"],
      modes: SDCH,
      sel: ['ytmusic-carousel-shelf-renderer[data-ytx-mshelf-kind="video"]']
    },
    {
      id: "m.artist.featured",
      label: "Playlists mit dem Künstler",
      group: "Künstlerseite",
      pages: ["artist"],
      modes: SDCH,
      sel: ['ytmusic-carousel-shelf-renderer[data-ytx-mshelf-kind="playlist"]']
    }
  ];
  var targetById2 = Object.fromEntries(targets2.map((t) => [t.id, t]));

  // src/registry/music/anchors.js
  var anchors2 = {
    "top.buttons": {
      label: "Kopfzeile rechts",
      sel: ["ytmusic-nav-bar #right-content", "ytmusic-nav-bar .right-content"]
    },
    "m.bar.right": {
      label: "Playerleiste rechts",
      sel: ["ytmusic-player-bar .right-controls-buttons", "ytmusic-player-bar #right-controls"]
    },
    "m.bar.info": {
      label: "Playerleiste Titelinfo",
      sel: ["ytmusic-player-bar .content-info-wrapper", "ytmusic-player-bar .middle-controls"]
    },
    // auf dem handy gibt es keine grosse playerleiste, dort neben dem titel in der player ansicht
    "m.bar.middleButtons": {
      label: "Playerleiste neben Like",
      sel: ["ytmusic-player-bar .middle-controls-buttons", "ytmusic-player-page ytmusic-player-controls .content-info-wrapper"]
    },
    "m.player.tabs": {
      label: "Tab-Leiste im Player",
      sel: ["ytmusic-player-page tp-yt-paper-tabs.tab-header-container", "ytmusic-player-page #side-panel tp-yt-paper-tabs"]
    },
    "m.player.tabContent": {
      label: "Tab-Inhalt im Player",
      sel: ["ytmusic-player-page ytmusic-tab-renderer#tab-renderer"]
    },
    "m.queue.top": {
      label: "Warteschlange oben",
      sel: ["ytmusic-player-page ytmusic-player-queue", "ytmusic-player-page #queue"]
    },
    "m.lyrics": {
      label: "Songtext im Player",
      visibleOnly: true,
      sel: ["ytmusic-player-page ytmusic-tab-renderer ytmusic-description-shelf-renderer", "ytmusic-player-page ytmusic-tab-renderer ytmusic-message-renderer"]
    },
    "m.browse.top": {
      label: "Seitenanfang (Startseite, Entdecken)",
      visibleOnly: true,
      sel: ["ytmusic-browse-response:not([hidden]) ytmusic-section-list-renderer > #contents", "ytmusic-browse-response:not([hidden]) #content-wrapper"]
    },
    "m.header.buttons": {
      label: "Kopfbereich Künstler/Album/Playlist",
      visibleOnly: true,
      sel: [
        "ytmusic-browse-response:not([hidden]) ytmusic-responsive-header-renderer .action-buttons",
        "ytmusic-browse-response:not([hidden]) ytmusic-immersive-header-renderer .buttons",
        "ytmusic-browse-response:not([hidden]) ytmusic-visual-header-renderer .buttons",
        "ytmusic-browse-response:not([hidden]) ytmusic-detail-header-renderer .buttons"
      ]
    },
    "m.header.title": {
      label: "Titel im Kopfbereich",
      visibleOnly: true,
      sel: [
        "ytmusic-browse-response:not([hidden]) ytmusic-responsive-header-renderer .strapline",
        "ytmusic-browse-response:not([hidden]) ytmusic-responsive-header-renderer h1",
        "ytmusic-browse-response:not([hidden]) ytmusic-immersive-header-renderer h1",
        "ytmusic-browse-response:not([hidden]) ytmusic-visual-header-renderer h1"
      ]
    },
    "m.search.top": {
      label: "Suchergebnisse oben",
      visibleOnly: true,
      sel: ["ytmusic-search-page ytmusic-tabbed-search-results-renderer", "ytmusic-search-page #contents"]
    }
  };

  // src/registry/music/parse.js
  var runsText2 = (t) => t ? t.simpleText ?? (t.runs || []).map((r) => r.text).join("") : "";
  function pageTypeOf(ep) {
    const t = ep?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || "";
    return t.replace("MUSIC_PAGE_TYPE_", "");
  }
  function videoTypeOf(ep) {
    return (ep?.watchEndpoint?.watchEndpointMusicSupportedConfigs?.watchEndpointMusicConfig?.musicVideoType || "").replace("MUSIC_VIDEO_TYPE_", "");
  }
  var YEAR = /^(19|20)\d{2}$/;
  function parseByline(runs = []) {
    const artists = [];
    let album = null;
    let year = null;
    let owner = null;
    for (const r of runs) {
      const ep = r.navigationEndpoint;
      const id = ep?.browseEndpoint?.browseId;
      const pt = pageTypeOf(ep);
      const text = (r.text || "").trim();
      if (id && (pt === "ARTIST" || !pt && /^UC/.test(id))) artists.push({ id, name: text });
      else if (id && pt === "ALBUM") album = { id, name: text };
      else if (id && pt === "USER_CHANNEL") owner = { id, name: text };
      else if (YEAR.test(text)) year = Number(text);
    }
    return { artists, album, year, owner };
  }
  function splitArtistNames(text) {
    return String(text || "").split(/\s*(?:,|&| und | and | x | feat\.? | ft\.? )\s*/i).map((s2) => s2.trim()).filter(Boolean);
  }
  var flexRuns = (r, i) => r.flexColumns?.[i]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs || [];
  var fixedText = (r) => (r.fixedColumns || []).map((c) => runsText2(c.musicResponsiveListItemFixedColumnRenderer?.text)).join(" ");
  function thumbOf(r) {
    const list = r?.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || r?.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails || r?.thumbnail?.thumbnails || [];
    return list.length ? list[Math.min(list.length - 1, 1)].url : "";
  }
  function parseListItem(r) {
    if (!r) return null;
    const title2 = runsText2({ runs: flexRuns(r, 0) });
    const videoId = r.playlistItemData?.videoId || flexRuns(r, 0)[0]?.navigationEndpoint?.watchEndpoint?.videoId || null;
    const playEp = r.overlay?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint;
    const vType = videoTypeOf(playEp) || videoTypeOf(flexRuns(r, 0)[0]?.navigationEndpoint);
    const allRuns = [...flexRuns(r, 1), ...flexRuns(r, 2), ...flexRuns(r, 3)];
    const by = parseByline(allRuns);
    const thumbnail = thumbOf(r);
    if (videoId) {
      if (vType === "PODCAST_EPISODE") return { type: "episode", videoId, title: title2, thumbnail };
      const durationSec = parseDuration(fixedText(r)) ?? parseDuration(runsText2({ runs: allRuns.filter((x) => /^\d+:\d{2}/.test(x.text || "")) }));
      if (!by.artists.length) {
        const plain = runsText2({ runs: flexRuns(r, 1) });
        if (plain && !/\d/.test(plain)) by.artists.push(...splitArtistNames(plain).map((name) => ({ id: null, name })));
      }
      return {
        type: vType === "OMV" || vType === "UGC" ? "video" : "song",
        videoId,
        title: title2,
        artists: by.artists,
        album: by.album,
        year: by.year,
        durationSec,
        videoType: vType || null,
        thumbnail,
        setVideoId: r.playlistItemData?.playlistSetVideoId || null
      };
    }
    const ep = r.navigationEndpoint;
    const id = ep?.browseEndpoint?.browseId;
    const pt = pageTypeOf(ep);
    if (!id) return null;
    if (pt === "ARTIST") return { type: "artist", id, name: title2, thumbnail };
    if (pt === "ALBUM") return { type: "album", id, title: title2, artists: by.artists, year: by.year, thumbnail };
    if (pt === "PLAYLIST") return { type: "playlist", id: id.replace(/^VL/, ""), title: title2, owner: by.owner, editorial: !by.owner, thumbnail };
    if (pt === "PODCAST_SHOW_DETAIL_PAGE") return { type: "podcast", id, title: title2, thumbnail };
    if (pt === "USER_CHANNEL") return { type: "profile", id, name: title2, thumbnail };
    return { type: "other", id, title: title2, pageType: pt };
  }
  function parseTwoRow(r) {
    if (!r) return null;
    const ep = r.navigationEndpoint;
    const title2 = runsText2(r.title);
    const subRuns = r.subtitle?.runs || [];
    const by = parseByline(subRuns);
    const thumbnail = thumbOf(r);
    if (ep?.watchEndpoint?.videoId) {
      const vType = videoTypeOf(ep);
      return { type: vType === "ATV" ? "song" : "video", videoId: ep.watchEndpoint.videoId, title: title2, artists: by.artists, album: by.album, year: by.year, videoType: vType || null, thumbnail };
    }
    const id = ep?.browseEndpoint?.browseId;
    const pt = pageTypeOf(ep);
    if (!id) return null;
    if (pt === "ARTIST") return { type: "artist", id, name: title2, subtitle: runsText2(r.subtitle), thumbnail };
    if (pt === "ALBUM") {
      const parts = runsText2(r.subtitle).split("•").map((s2) => s2.trim()).filter(Boolean);
      const kind = parts.length > 1 && !YEAR.test(parts[0]) ? parts[0] : "Album";
      return { type: "album", id, title: title2, kind, year: by.year ?? firstYear(parts), artists: by.artists, thumbnail };
    }
    if (pt === "PLAYLIST") return { type: "playlist", id: id.replace(/^VL/, ""), title: title2, owner: by.owner, editorial: !by.owner && !subRuns.some((x) => x.navigationEndpoint), subtitle: runsText2(r.subtitle), thumbnail };
    if (pt === "PODCAST_SHOW_DETAIL_PAGE") return { type: "podcast", id, title: title2, thumbnail };
    return { type: "other", id, title: title2, pageType: pt };
  }
  var firstYear = (parts) => {
    const y = parts.find((p) => YEAR.test(p));
    return y ? Number(y) : null;
  };
  function parseItem(it) {
    if (!it) return null;
    if (it.musicResponsiveListItemRenderer) return parseListItem(it.musicResponsiveListItemRenderer);
    if (it.musicTwoRowItemRenderer) return parseTwoRow(it.musicTwoRowItemRenderer);
    return null;
  }
  function sectionsOf(data2) {
    const c = data2?.contents;
    return c?.singleColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || c?.twoColumnBrowseResultsRenderer?.secondaryContents?.sectionListRenderer?.contents || c?.tabbedSearchResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || c?.sectionListRenderer?.contents || [];
  }
  function parseShelves(data2) {
    const out = [];
    for (const s2 of sectionsOf(data2)) {
      const key2 = Object.keys(s2)[0];
      const v = s2[key2];
      const head = v?.header?.musicCarouselShelfBasicHeaderRenderer;
      const items = (v?.contents || []).map(parseItem).filter(Boolean);
      out.push({
        kind: key2,
        title: runsText2(head?.title) || runsText2(v?.title),
        more: head?.moreContentButton?.buttonRenderer?.navigationEndpoint?.browseEndpoint?.browseId || null,
        items
      });
    }
    return out;
  }
  function parseArtistPage(data2, browseId = null) {
    const header = data2?.header?.musicImmersiveHeaderRenderer || data2?.header?.musicVisualHeaderRenderer || {};
    const shelves = parseShelves(data2);
    const artist = { id: browseId, name: runsText2(header.title), thumbnail: thumbOf(header), channelId: header.subscriptionButton?.subscribeButtonRenderer?.channelId || null, topSongs: [], releases: [], videos: [], featuredOn: [], ownPlaylists: [], similar: [] };
    for (const sh of shelves) {
      for (const it of sh.items) {
        if (it.type === "song" && sh.kind === "musicShelfRenderer") artist.topSongs.push(it);
        else if (it.type === "album") artist.releases.push(it);
        else if (it.type === "video" || it.type === "song" && sh.kind !== "musicShelfRenderer") artist.videos.push(it);
        else if (it.type === "playlist") (it.editorial ? artist.featuredOn : artist.ownPlaylists).push(it);
        else if (it.type === "artist") artist.similar.push(it);
      }
    }
    if (!artist.id) artist.id = artist.topSongs.flatMap((s2) => s2.artists).find((a) => a.name === artist.name)?.id || null;
    for (const r of artist.releases) if (!r.artists.length && artist.id) r.artists = [{ id: artist.id, name: artist.name }];
    return artist;
  }
  function responsiveHeader(data2) {
    const tabs = data2?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer?.contents || [];
    for (const t of tabs) if (t.musicResponsiveHeaderRenderer) return t.musicResponsiveHeaderRenderer;
    return data2?.header?.musicDetailHeaderRenderer || data2?.header?.musicResponsiveHeaderRenderer || null;
  }
  function parseCollectionPage(data2, params = {}) {
    const h2 = responsiveHeader(data2) || {};
    const pageType = (params.browseEndpointContextSupportedConfigs ? JSON.parse(params.browseEndpointContextSupportedConfigs)?.browseEndpointContextMusicConfig?.pageType : "")?.replace("MUSIC_PAGE_TYPE_", "") || "";
    const straps = parseByline(h2.straplineTextOne?.runs || []);
    const subParts = runsText2(h2.subtitle).split("•").map((s2) => s2.trim());
    const tracks = [];
    const related = [];
    for (const s2 of sectionsOf(data2)) {
      const v = s2.musicShelfRenderer || s2.musicPlaylistShelfRenderer;
      if (v) for (const it of v.contents || []) {
        const p = parseItem(it);
        if (p && (p.type === "song" || p.type === "video")) tracks.push(p);
      }
      if (s2.musicCarouselShelfRenderer) related.push(...(s2.musicCarouselShelfRenderer.contents || []).map(parseItem).filter(Boolean));
    }
    const artists = straps.artists;
    const year = firstYear(subParts) ?? straps.year;
    const isAlbum = pageType === "ALBUM" || /^MPREb_/.test(params.browseId || "");
    const thumbnail = thumbOf(h2);
    if (isAlbum) for (const t of tracks) {
      t.thumbnail ||= thumbnail;
      t.type = "song";
      if (!t.artists.length || t.artists.every((a) => !a.id)) t.artists = artists.length ? artists : t.artists;
      t.album ||= { id: params.browseId || null, name: runsText2(h2.title) };
      t.year ??= year;
    }
    return {
      type: isAlbum ? "album" : "playlist",
      id: (params.browseId || "").replace(/^VL/, "") || null,
      title: runsText2(h2.title),
      kind: subParts.length > 1 ? subParts[0] : null,
      year,
      artists,
      trackCount: firstInt(runsText2(h2.secondSubtitle)),
      thumbnail,
      tracks,
      related
    };
  }
  function parseSearchPage(data2) {
    const out = { songs: [], videos: [], artists: [], albums: [], playlists: [], podcasts: [], top: null };
    for (const s2 of sectionsOf(data2)) {
      if (s2.musicCardShelfRenderer) {
        const c = s2.musicCardShelfRenderer;
        const ep = c.title?.runs?.[0]?.navigationEndpoint;
        out.top = { title: runsText2(c.title), subtitle: runsText2(c.subtitle), id: ep?.browseEndpoint?.browseId || ep?.watchEndpoint?.videoId || null, pageType: pageTypeOf(ep) };
        continue;
      }
      const v = s2.itemSectionRenderer || s2.musicShelfRenderer;
      for (const it of v?.contents || []) {
        const p = parseItem(it);
        if (!p) continue;
        if (p.type === "song") out.songs.push(p);
        else if (p.type === "video") out.videos.push(p);
        else if (p.type === "artist") out.artists.push(p);
        else if (p.type === "album") out.albums.push(p);
        else if (p.type === "playlist") out.playlists.push(p);
        else if (p.type === "podcast" || p.type === "episode") out.podcasts.push(p);
      }
    }
    return out;
  }
  function parseMoodsPage(data2) {
    const groups = [];
    const walk = (o, d = 0) => {
      if (!o || typeof o !== "object" || d > 20) return;
      if (o.gridRenderer) {
        const g = o.gridRenderer;
        groups.push({
          title: runsText2(g.header?.gridHeaderRenderer?.title),
          items: (g.items || []).map((i) => i.musicNavigationButtonRenderer).filter(Boolean).map((b) => ({ name: runsText2(b.buttonText), params: b.clickCommand?.browseEndpoint?.params || null, browseId: b.clickCommand?.browseEndpoint?.browseId || null }))
        });
        return;
      }
      for (const k of Object.keys(o)) walk(o[k], d + 1);
    };
    walk(data2);
    return { moods: groups[0]?.items || [], genres: groups[1]?.items || [], groups };
  }
  function parseQueueItem(item) {
    const r = item?.playlistPanelVideoRenderer || item?.playlistPanelVideoWrapperRenderer?.primaryRenderer?.playlistPanelVideoRenderer;
    if (!r) return null;
    const counterpart = item?.playlistPanelVideoWrapperRenderer?.counterpart?.[0]?.counterpartRenderer?.playlistPanelVideoRenderer;
    const by = parseByline(r.longBylineText?.runs || r.shortBylineText?.runs || []);
    if (!by.artists.length) {
      const first = runsText2(r.shortBylineText || r.longBylineText).split("•")[0];
      by.artists.push(...splitArtistNames(first).map((name) => ({ id: null, name })));
    }
    return {
      type: "song",
      videoId: r.videoId,
      counterpartVideoId: counterpart?.videoId || null,
      title: runsText2(r.title),
      artists: by.artists,
      album: by.album,
      year: by.year,
      durationSec: parseDuration(runsText2(r.lengthText)),
      selected: !!r.selected,
      setVideoId: r.playlistSetVideoId || null,
      thumbnail: (r.thumbnail?.thumbnails || [])[0]?.url || ""
    };
  }

  // src/registry/music/tags.js
  var TAG_ATTRS = ["data-ytx-mguide", "data-ytx-mguide-section", "data-ytx-mshelf-kind", "data-ytx-mitem", "data-ytx-mchip", "data-ytx-mtab", "data-ytx-mpromo"];
  function guideName(d) {
    const id = d?.navigationEndpoint?.browseEndpoint?.browseId || "";
    const icon2 = String(d?.icon?.iconType || "");
    if (id === "FEmusic_home") return "home";
    if (id === "FEmusic_explore") return "explore";
    if (id === "FEmusic_library_landing") return "library";
    if (/immersive|samples/i.test(id) || /SAMPLES|SHORTS|IMMERSIVE/.test(icon2)) return "samples";
    if (/^SP|unlimited/i.test(id) || /UNLIMITED|PREMIUM|UPGRADE/.test(icon2) || d?.navigationEndpoint?.urlEndpoint) return "upgrade";
    return null;
  }
  function chipKind(d) {
    const params = d?.navigationEndpoint?.browseEndpoint?.params;
    if (params) {
      try {
        const bin = atob(params.replace(/-/g, "+").replace(/_/g, "/"));
        if (bin.includes("\b\f")) return "podcasts";
      } catch {
      }
    }
    return null;
  }
  function shelfKind(d) {
    const items = d?.contents || [];
    const counts2 = {};
    for (const it of items.slice(0, 12)) {
      const key2 = Object.keys(it || {})[0];
      if (key2 === "musicMultiRowListItemRenderer") {
        counts2.podcast = (counts2.podcast || 0) + 1;
        continue;
      }
      const p = parseItem(it);
      if (!p) continue;
      let k = p.type;
      if (k === "episode") k = "podcast";
      counts2[k] = (counts2[k] || 0) + 1;
    }
    const ep = d?.header?.musicCarouselShelfBasicHeaderRenderer?.moreContentButton?.buttonRenderer?.navigationEndpoint;
    if (/immersive/i.test(ep?.browseEndpoint?.browseId || "")) return "samples";
    const top2 = Object.entries(counts2).sort((a, b) => b[1] - a[1])[0];
    return top2 ? top2[0] : null;
  }
  var tagRules2 = [
    {
      id: "m.guide",
      label: "Seitenleisten-Einträge",
      core: true,
      run() {
        let n = 0;
        for (const el of qsa("ytmusic-guide-entry-renderer, ytmusic-pivot-bar-item-renderer")) {
          const name = guideName(dataOf(el));
          if (name) {
            if (el.getAttribute("data-ytx-mguide") !== name) el.setAttribute("data-ytx-mguide", name);
            n++;
          }
        }
        for (const sec of qsa("ytmusic-guide-section-renderer")) {
          const d = dataOf(sec);
          const entries2 = (d?.items || []).map((x) => Object.keys(x || {})[0]);
          const kind = entries2.some((k) => k === "guideEntryRenderer") && (d?.items || []).some((x) => x.guideEntryRenderer?.navigationEndpoint?.browseEndpoint?.browseId?.startsWith("VL")) ? "playlists" : null;
          if (kind) {
            sec.setAttribute("data-ytx-mguide-section", kind);
            n++;
          }
        }
        return n;
      }
    },
    {
      id: "m.shelves",
      label: "Regale nach Inhalt",
      run() {
        let n = 0;
        for (const el of qsa("ytmusic-carousel-shelf-renderer, ytmusic-shelf-renderer")) {
          const d = dataOf(el);
          if (!d) continue;
          if (el.__ytxShelfData === d) {
            n++;
            continue;
          }
          el.__ytxShelfData = d;
          const kind = shelfKind(d);
          if (kind) el.setAttribute("data-ytx-mshelf-kind", kind);
          else el.removeAttribute("data-ytx-mshelf-kind");
          n++;
        }
        return n;
      }
    },
    {
      id: "m.items",
      label: "Listeneinträge nach Typ",
      pages: ["search", "library", "artist", "other"],
      run() {
        let n = 0;
        for (const el of qsa("ytmusic-responsive-list-item-renderer")) {
          const d = dataOf(el);
          if (!d || el.__ytxItemData === d) continue;
          el.__ytxItemData = d;
          const p = parseItem({ musicResponsiveListItemRenderer: d });
          if (p?.type) {
            el.setAttribute("data-ytx-mitem", p.type);
            n++;
          }
        }
        return n;
      }
    },
    {
      id: "m.chips",
      label: "Chips",
      pages: ["home"],
      run() {
        let n = 0;
        for (const el of qsa("ytmusic-chip-cloud-chip-renderer")) {
          const k = chipKind(dataOf(el));
          if (k) {
            el.setAttribute("data-ytx-mchip", k);
            n++;
          }
        }
        return n;
      }
    },
    {
      id: "m.playerTabs",
      label: "Player-Tabs",
      run() {
        const tabs = qsa("ytmusic-player-page tp-yt-paper-tab");
        const page = document.querySelector("ytmusic-player-page");
        const st = page?.polymerController?.store?.getState?.() || document.querySelector("ytmusic-app")?.polymerController?.store?.getState?.();
        const data2 = st?.playerPage?.playerPageTabs || [];
        let n = 0;
        tabs.forEach((el, i) => {
          const t = data2[i]?.tabRenderer;
          const pt = t?.endpoint?.browseEndpoint?.browseEndpointContextSupportedConfigs?.browseEndpointContextMusicConfig?.pageType || "";
          const id = t?.endpoint?.browseEndpoint?.browseId || "";
          let name = null;
          if (t?.content?.musicQueueRenderer) name = "queue";
          else if (t?.content?.sectionListRenderer && !t.endpoint) name = "comments";
          else if (id.startsWith("MPLYt") || /LYRICS/.test(pt)) name = "lyrics";
          else if (/COMMENT/.test(pt) || /comment/i.test(id)) name = "comments";
          else if (id.startsWith("MPTRt") || /TRACK_RELATED/.test(pt)) name = "related";
          if (name) {
            el.setAttribute("data-ytx-mtab", name);
            n++;
          }
        });
        return n;
      }
    }
  ];

  // src/registry/music/look.js
  var T2 = (name) => `--ytmusic-${name}`;
  var TOKEN_SCOPE2 = "html:root:root, html:root:root body, html:root:root ytmusic-app, html:root:root ytmusic-player-page, html:root:root ytmusic-player-bar";
  var LOOK_GROUPS2 = ["Farben", "Dichte", "Typografie", "Player", "Allgemein"];
  var colorControls2 = [
    {
      id: "bg",
      label: "Hintergrund",
      tokens: [T2("background"), T2("general-background-c"), T2("nav-bar"), T2("player-page-background"), T2("color-black4")],
      extra: (v) => `html:root body, ytmusic-app-layout #nav-bar-background, ytmusic-app-layout #mini-guide-background, ytmusic-app-layout #guide-wrapper, ytmusic-browse-response #background, ytmusic-tabs.stuck { background-color: ${v} !important; }`
    },
    { id: "raised", label: "Flächen & Karten", tokens: [T2("brand-background-solid"), T2("color-black1"), T2("color-black2"), T2("search-background"), T2("horizontal-action-card-background")] },
    { id: "menu", label: "Menüs & Dialoge", tokens: [], extra: (v) => `ytmusic-menu-popup-renderer, tp-yt-paper-listbox, ytmusic-dialog, tp-yt-paper-dialog, ytmusic-search-suggestions-section { background-color: ${v} !important; }` },
    { id: "text", label: "Text", tokens: [T2("text-primary"), T2("color-white1"), "--yt-spec-text-primary", "--yt-spec-icon-active-other"] },
    { id: "textSecondary", label: "Text gedimmt", tokens: [T2("text-secondary"), T2("overlay-text-secondary"), T2("search-box-text-secondary"), "--yt-spec-text-secondary", "--yt-spec-icon-inactive"] },
    { id: "accent", label: "Akzent & Links", tokens: [T2("search-suggestion-focus-active")], extra: (v) => `ytmusic-app a.yt-simple-endpoint:hover, ytmusic-chip-cloud-chip-renderer[is-selected] { color: ${v} !important; }` },
    { id: "outline", label: "Rahmen & Trenner", tokens: [T2("divider"), T2("guide-divider"), T2("search-border"), T2("search-bar-border-bauhaus")] },
    {
      id: "playerBar",
      label: "Playerleiste",
      tokens: [T2("player-bar-background")],
      extra: (v) => `ytmusic-player-bar, ytmusic-app-layout #player-bar-background { background: ${v} !important; }`
    },
    {
      id: "progress",
      label: "Fortschrittsbalken",
      tokens: [],
      extra: (v) => `ytmusic-player-bar #progress-bar, ytmusic-player-page #progress-bar { --paper-slider-active-color: ${v} !important; --paper-slider-knob-color: ${v} !important; --paper-slider-knob-start-color: ${v} !important; } ytmusic-player-bar #progress-bar #primaryProgress { background: ${v} !important; }`
    }
  ];
  var themes2 = [
    { id: "", label: "Original", values: {} },
    ...designsFor(colorControls2.map((c) => c.id)),
    { id: "oled", label: "OLED Schwarz", values: { bg: "#000000", raised: "#0e0e0e", menu: "#161616", text: "#ededed", textSecondary: "#9a9a9a", accent: "#5aa9ff", outline: "#262626", playerBar: "#0a0a0a", progress: "#e53935" } },
    { id: "nord", label: "Nord", values: { bg: "#2e3440", raised: "#3b4252", menu: "#434c5e", text: "#eceff4", textSecondary: "#a9b1c1", accent: "#88c0d0", outline: "#4c566a", playerBar: "#3b4252", progress: "#88c0d0" } },
    { id: "gruvbox", label: "Gruvbox", values: { bg: "#282828", raised: "#3c3836", menu: "#504945", text: "#ebdbb2", textSecondary: "#a89984", accent: "#fabd2f", outline: "#504945", playerBar: "#32302f", progress: "#fe8019" } },
    { id: "dracula", label: "Dracula", values: { bg: "#282a36", raised: "#343746", menu: "#3e4153", text: "#f8f8f2", textSecondary: "#a4a8c0", accent: "#bd93f9", outline: "#44475a", playerBar: "#343746", progress: "#ff79c6" } },
    { id: "solarized", label: "Solarized Dark", values: { bg: "#002b36", raised: "#073642", menu: "#0b4452", text: "#eee8d5", textSecondary: "#93a1a1", accent: "#2aa198", outline: "#0f4b59", playerBar: "#073642", progress: "#cb4b16" } },
    { id: "vinyl", label: "Vinyl (warm)", values: { bg: "#1b1612", raised: "#2a221c", menu: "#342a22", text: "#f3e9dc", textSecondary: "#b8a590", accent: "#e0a458", outline: "#3d3128", playerBar: "#241d18", progress: "#e0a458" } }
  ];
  var CARD_TITLES2 = "ytmusic-two-row-item-renderer .title, ytmusic-responsive-list-item-renderer .title";
  var controls2 = [
    {
      id: "thumbSize",
      label: "Kachelgröße in Karussells",
      group: "Dichte",
      type: "range",
      min: 120,
      max: 320,
      step: 10,
      unit: "px",
      placeholder: 180,
      css: (v) => `ytmusic-carousel ytmusic-two-row-item-renderer:not([aspect-ratio="MUSIC_TWO_ROW_ITEM_THUMBNAIL_ASPECT_RATIO_RECTANGLE_16_9"]) { width: ${v}px !important; } ytmusic-carousel ytmusic-two-row-item-renderer #item-thumbnail, ytmusic-carousel ytmusic-two-row-item-renderer ytmusic-thumbnail-renderer { width: ${v}px !important; height: ${v}px !important; }`
    },
    {
      id: "rowHeight",
      label: "Zeilenhöhe in Listen",
      group: "Dichte",
      type: "range",
      min: 40,
      max: 80,
      step: 2,
      unit: "px",
      placeholder: 56,
      css: (v) => `ytmusic-responsive-list-item-renderer[height-style="MUSIC_RESPONSIVE_LIST_ITEM_HEIGHT_MEDIUM"], ytmusic-responsive-list-item-renderer { min-height: ${v}px !important; height: auto !important; } ytmusic-player-queue-item { height: ${v}px !important; }`
    },
    {
      id: "contentWidth",
      label: "Maximale Inhaltsbreite",
      group: "Dichte",
      type: "range",
      min: 800,
      max: 2600,
      step: 50,
      unit: "px",
      placeholder: 1478,
      css: (v) => `ytmusic-browse-response #content-wrapper, ytmusic-search-page #contents, ytmusic-section-list-renderer.ytmusic-browse-response { max-width: ${v}px !important; margin-inline: auto !important; } ytmusic-app { --ytmusic-content-width: ${v}px !important; }`
    },
    {
      id: "radius",
      label: "Ecken-Rundung",
      group: "Dichte",
      type: "range",
      min: 0,
      max: 24,
      step: 1,
      unit: "px",
      placeholder: 4,
      css: (v) => `ytmusic-thumbnail-renderer img, ytmusic-two-row-item-renderer #item-thumbnail, ytmusic-responsive-list-item-renderer ytmusic-thumbnail-renderer, ytmusic-player-bar .thumbnail-image-wrapper img, ytmusic-player-queue-item .thumbnail img, #song-image img { border-radius: ${v}px !important; }`
    },
    {
      id: "font",
      label: "Schrift",
      group: "Typografie",
      type: "select",
      options: [
        ["", "YouTube Music"],
        ['system-ui, -apple-system, "Segoe UI", sans-serif', "System"],
        ["Inter, system-ui, sans-serif", "Inter (falls installiert)"],
        ['"Segoe UI", system-ui, sans-serif', "Segoe UI"],
        ['Georgia, "Times New Roman", serif', "Serif"],
        ['"JetBrains Mono", Consolas, monospace', "Monospace"]
      ],
      css: (v) => `ytmusic-app, ytmusic-app *:not(yt-icon):not(svg):not(path), ytmusic-popup-container * { font-family: ${v} !important; }`
    },
    {
      id: "titleSize",
      label: "Titelgröße",
      group: "Typografie",
      type: "range",
      min: 11,
      max: 22,
      step: 1,
      unit: "px",
      placeholder: 14,
      css: (v) => `${CARD_TITLES2} { font-size: ${v}px !important; line-height: 1.35 !important; }`
    },
    {
      id: "lyricsSize",
      label: "Songtext-Schriftgröße",
      group: "Typografie",
      type: "range",
      min: 12,
      max: 40,
      step: 1,
      unit: "px",
      placeholder: 18,
      css: (v) => `ytmusic-player-page ytmusic-description-shelf-renderer .description, ytmusic-player-page ytmusic-description-shelf-renderer yt-formatted-string.description { font-size: ${v}px !important; line-height: 1.5 !important; }`
    },
    {
      id: "playerBarHeight",
      label: "Höhe Playerleiste",
      group: "Player",
      type: "range",
      min: 56,
      max: 110,
      step: 2,
      unit: "px",
      placeholder: 72,
      css: (v) => `ytmusic-app-layout { --ytmusic-player-bar-height: ${v}px !important; } ytmusic-player-bar { height: ${v}px !important; }`
    },
    {
      id: "coverBlur",
      label: "Hintergrund-Unschärfe Player",
      group: "Player",
      type: "range",
      min: 0,
      max: 100,
      step: 5,
      unit: "%",
      placeholder: 100,
      css: (v) => `ytmusic-player-page #background, ytmusic-browse-response #background { opacity: ${v / 100} !important; }`
    },
    {
      id: "dimOpacity",
      label: "Stärke von „Dimmen“",
      group: "Allgemein",
      type: "range",
      min: 5,
      max: 80,
      step: 5,
      unit: "%",
      placeholder: 30,
      css: (v) => `:root { --ytx-dim-opacity: ${v / 100}; }`
    },
    {
      id: "motion",
      label: "Animationen",
      group: "Allgemein",
      type: "select",
      options: [["", "Normal"], ["reduced", "Reduziert"], ["off", "Aus"]],
      css: (v) => v === "off" ? `ytmusic-app *, ytmusic-app *::before, ytmusic-app *::after { transition-duration: 0s !important; transition-delay: 0s !important; animation-duration: 0s !important; animation-delay: 0s !important; }` : `ytmusic-app *, ytmusic-app *::before, ytmusic-app *::after { transition-duration: 60ms !important; animation-duration: 60ms !important; }`
    },
    {
      id: "scrollbar",
      label: "Scrollbalken",
      group: "Allgemein",
      type: "select",
      options: [["", "Normal"], ["thin", "Schmal"], ["none", "Versteckt"]],
      css: (v) => v === "none" ? `html, body { scrollbar-width: none !important; } html::-webkit-scrollbar, body::-webkit-scrollbar { display: none; }` : `html, body { scrollbar-width: thin !important; }`
    }
  ];
  var controlById2 = Object.fromEntries([...controls2, ...colorControls2.map((c) => ({ ...c, type: "color", group: "Farben" }))].map((c) => [c.id, c]));
  function extraCss2(colors) {
    const out = [];
    const map = { bg: "base-background", raised: "raised-background", menu: "menu-background", text: "text-primary", textSecondary: "text-secondary", accent: "call-to-action", outline: "outline" };
    const decl = Object.entries(map).filter(([k]) => colors[k]).map(([k, t]) => `--yt-sys-color-baseline--${t}: ${colors[k]};`);
    if (decl.length) out.push(`html:root:root { ${decl.join(" ")} }`);
    const text = colors.text;
    if (text) out.push(`.ytSpecButtonShapeNextMono:is(.ytSpecButtonShapeNextText, .ytSpecButtonShapeNextOutline, .ytSpecButtonShapeNextTonal), .yt-spec-button-shape-next--mono:is(.yt-spec-button-shape-next--text, .yt-spec-button-shape-next--outline, .yt-spec-button-shape-next--tonal) { color: ${text} !important; }`);
    if (text) {
      const dim = colors.textSecondary || `color-mix(in srgb, ${text} 70%, transparent)`;
      if (!colors.textSecondary) {
        const tokens = colorControls2.find((c) => c.id === "textSecondary").tokens;
        out.push(`${TOKEN_SCOPE2} { ${tokens.map((t) => `${t}: ${dim} !important;`).join(" ")} --yt-sys-color-baseline--text-secondary: ${dim}; }`);
      }
      out.push(`ytmusic-player-page tp-yt-paper-tab .tab-content, ytmusic-player-page .byline, ytmusic-player-page .subtitle, ytmusic-player-page .current-time, ytmusic-player-page .total-time, ytmusic-player-bar .byline, ytmusic-player-bar .time-info { color: ${dim} !important; }
ytmusic-player-page tp-yt-paper-tab.iron-selected .tab-content { color: ${text} !important; }
ytmusic-player-page tp-yt-paper-tabs #selectionBar { border-color: ${text} !important; }`);
      out.push(`ytmusic-menu-popup-renderer yt-icon, ytmusic-nav-bar #guide-icon { color: ${text} !important; }
ytmusic-inline-badge-renderer yt-icon { color: ${dim} !important; }`);
    }
    return out.join("\n");
  }

  // src/registry/music/presets.js
  var layoutPresets2 = [
    {
      id: "compact",
      label: "Kompakt",
      pages: ["home", "explore", "artist", "library"],
      css: (s2) => `
${s2} ytmusic-carousel ytmusic-two-row-item-renderer:not([aspect-ratio*="16_9"]) { width: 140px !important; }
${s2} ytmusic-carousel ytmusic-two-row-item-renderer #item-thumbnail, ${s2} ytmusic-carousel ytmusic-two-row-item-renderer ytmusic-thumbnail-renderer { width: 140px !important; height: 140px !important; }
${s2} ytmusic-carousel-shelf-renderer { margin-bottom: 20px !important; }
${s2} ytmusic-responsive-list-item-renderer { min-height: 44px !important; }`
    },
    {
      id: "list",
      label: "Listen statt Karussells",
      pages: ["home", "explore"],
      css: (s2) => `
${s2} ytmusic-carousel-shelf-renderer ytmusic-carousel #items { display: flex !important; flex-wrap: wrap !important; gap: 12px !important; transform: none !important; }
${s2} ytmusic-carousel-shelf-renderer ytmusic-carousel { overflow: visible !important; }
${s2} ytmusic-carousel-shelf-renderer #next-items-button, ${s2} ytmusic-carousel-shelf-renderer #previous-items-button { display: none !important; }`
    },
    {
      id: "lyricsFocus",
      label: "Songtext groß",
      pages: ["watch"],
      css: (s2) => `
${s2} ytmusic-player-page #side-panel { flex: 1 1 60% !important; max-width: none !important; }
${s2} ytmusic-player-page #main-panel { flex: 1 1 40% !important; }
${s2} ytmusic-player-page ytmusic-description-shelf-renderer .description { font-size: 22px !important; line-height: 1.6 !important; }`
    },
    {
      id: "queueWide",
      label: "Warteschlange breit",
      pages: ["watch"],
      css: (s2) => `
${s2} ytmusic-player-page #side-panel { flex: 1 1 55% !important; max-width: none !important; }
${s2} ytmusic-player-page #main-panel { flex: 1 1 45% !important; }`
    }
  ];
  var presetById3 = Object.fromEntries(layoutPresets2.map((p) => [p.id, p]));
  var LAYOUT_PAGES2 = [
    ["home", "Startseite"],
    ["explore", "Entdecken"],
    ["artist", "Künstler"],
    ["library", "Mediathek"],
    ["watch", "Player"]
  ];
  var orderGroups2 = {};
  var topbarModes2 = [
    ["", "Fixiert (YouTube Music)"],
    ["autohide", "Beim Runterscrollen ausblenden"]
  ];
  var topbarCss2 = {
    autohide: `html[data-ytx-scrolled-down] ytmusic-nav-bar, html[data-ytx-scrolled-down] ytmusic-app-layout #nav-bar-background { transform: translateY(-100%) !important; } html[data-ytx-scrolled-down] ytmusic-app-layout #nav-bar-divider { opacity: 0 !important; } ytmusic-nav-bar, ytmusic-app-layout #nav-bar-background { transition: transform .2s ease !important; }`
  };

  // src/registry/music/pages.js
  var PAGE_LABELS2 = {
    home: "Startseite",
    explore: "Entdecken",
    library: "Mediathek",
    watch: "Player",
    search: "Suche",
    artist: "Künstler",
    album: "Album",
    playlist: "Playlist",
    moods: "Stimmungen & Genres",
    genre: "Genre",
    charts: "Charts",
    newReleases: "Neuerscheinungen",
    history: "Verlauf",
    podcast: "Podcast",
    other: "Sonstige"
  };
  var BROWSE_PAGES = [
    [/^FEmusic_home$/, "home"],
    [/^FEmusic_explore$/, "explore"],
    [/^FEmusic_(library|liked)/, "library"],
    [/^FEmusic_history$/, "history"],
    [/^FEmusic_moods_and_genres_category$/, "genre"],
    [/^FEmusic_moods_and_genres$/, "moods"],
    [/^FEmusic_charts$/, "charts"],
    [/^FEmusic_new_releases/, "newReleases"],
    [/^MPREb_/, "album"],
    [/^(VL|RD|OLAK|PL)/, "playlist"],
    [/^MPSP/, "podcast"],
    [/^UC[\w-]{22}$/, "artist"]
  ];
  function browseIdFromUrl(href) {
    try {
      const u = new URL(href, "https://music.youtube.com");
      const m = u.pathname.match(/^\/(?:browse|channel)\/([^/?#]+)/);
      return m ? decodeURIComponent(m[1]) : null;
    } catch {
      return null;
    }
  }
  function pageFromUrl2(href) {
    let u;
    try {
      u = new URL(href, "https://music.youtube.com");
    } catch {
      return "other";
    }
    const p = u.pathname;
    if (p === "/" || p === "") return "home";
    if (p === "/watch") return "watch";
    if (p === "/search") return "search";
    if (p === "/explore") return "explore";
    if (p === "/playlist") return "playlist";
    if (p === "/podcasts") return "podcast";
    if (p === "/library" || p.startsWith("/library/")) return "library";
    if (p === "/moods_and_genres") return "moods";
    if (p === "/charts") return "charts";
    if (p === "/new_releases") return "newReleases";
    if (p === "/history") return "history";
    if (/^\/@[^/]+\/?$/.test(p)) return "artist";
    const id = browseIdFromUrl(href);
    if (id) {
      for (const [re, page] of BROWSE_PAGES) if (re.test(id)) return page;
    }
    return "other";
  }
  function videoIdFromUrl2(href) {
    try {
      const u = new URL(href, "https://music.youtube.com");
      return u.pathname === "/watch" ? u.searchParams.get("v") : null;
    } catch {
      return null;
    }
  }

  // src/registry/music/player.js
  var appEl = () => document.querySelector("ytmusic-app");
  function appStore() {
    try {
      const s2 = appEl()?.polymerController?.store;
      return s2 && typeof s2.getState === "function" ? s2 : null;
    } catch {
      return null;
    }
  }
  function appState() {
    try {
      return appStore()?.getState() || null;
    } catch {
      return null;
    }
  }
  function playerApi() {
    const p = document.getElementById("movie_player");
    return p && typeof p.getVideoData === "function" ? p : null;
  }
  function mediaEl() {
    return document.querySelector("#movie_player video") || document.querySelector("ytmusic-player video");
  }
  function isLoggedIn() {
    try {
      const cfg = (window.wrappedJSObject || window).ytcfg?.get?.("LOGGED_IN");
      if (typeof cfg === "boolean") return cfg;
    } catch {
    }
    return !document.querySelector("ytmusic-nav-bar a.sign-in-link");
  }
  function queueRaw() {
    return appState()?.queue || null;
  }
  function queueItems() {
    const q2 = queueRaw();
    if (!q2?.items) return [];
    const out = [];
    q2.items.forEach((it, i) => {
      const p = parseQueueItem(it);
      if (p) out.push({ ...p, index: i });
    });
    const auto = [];
    (q2.automixItems || []).forEach((it, i) => {
      const p = parseQueueItem(it);
      if (p) auto.push({ ...p, index: q2.items.length + i, automix: true });
    });
    return out.concat(auto);
  }
  function selectedIndex() {
    const q2 = queueRaw();
    return typeof q2?.selectedItemIndex === "number" ? q2.selectedItemIndex : -1;
  }
  function likeOf(videoId) {
    const st = appState();
    const v = st?.likeStatus?.videos?.[videoId];
    if (v) return v;
    const bar = document.querySelector("ytmusic-player-bar ytmusic-like-button-renderer");
    return bar?.getAttribute("like-status") || "INDIFFERENT";
  }
  function isPlayerPageOpen() {
    return document.querySelector("ytmusic-app-layout")?.hasAttribute("player-page-open") || false;
  }
  function currentTrack() {
    const p = playerApi();
    const st = appState();
    const vd = st?.player?.playerResponse?.videoDetails;
    let vid = null;
    try {
      vid = p?.getVideoData?.()?.video_id || null;
    } catch {
    }
    vid ||= vd?.videoId || null;
    if (!vid) return null;
    const items = queueItems();
    const item = items.find((x) => x.videoId === vid || x.counterpartVideoId === vid) || items.find((x) => x.index === selectedIndex()) || null;
    const sameItem = item && (item.videoId === vid || item.counterpartVideoId === vid);
    let pos = 0;
    let dur = 0;
    let rate = 1;
    let state2 = -1;
    try {
      pos = p?.getCurrentTime?.() || 0;
      dur = p?.getDuration?.() || 0;
      rate = p?.getPlaybackRate?.() || 1;
      state2 = p?.getPlayerState?.() ?? -1;
    } catch {
    }
    if (!dur && vd?.lengthSeconds) dur = Number(vd.lengthSeconds) || 0;
    const ad = !!(st?.player?.adPlaying || p?.classList?.contains("ad-showing"));
    const playing = typeof st?.player?.isPlaying === "boolean" ? st.player.isPlaying : state2 === 1;
    return {
      videoId: vid,
      title: sameItem && item.title || (vd?.videoId === vid ? vd.title : "") || "",
      artists: sameItem && item.artists?.length ? item.artists : vd?.videoId === vid && vd.author ? [{ id: vd.channelId || null, name: vd.author.replace(/ - Topic$/, "") }] : [],
      album: sameItem ? item.album : null,
      year: sameItem ? item.year : null,
      durationSec: dur || (sameItem ? item.durationSec : 0),
      thumbnail: sameItem ? item.thumbnail : "",
      videoType: vd?.videoId === vid ? vd.musicVideoType || null : null,
      counterpartVideoId: sameItem ? item.videoId === vid ? item.counterpartVideoId : item.videoId : null,
      liked: likeOf(vid) === "LIKE",
      disliked: likeOf(vid) === "DISLIKE",
      ad,
      playing,
      pos,
      dur,
      rate,
      audioOnly: !!st?.player?.audioOnly,
      queueIndex: sameItem ? item.index : -1
    };
  }
  function lyricsBrowseId() {
    const tabs = appState()?.playerPage?.playerPageTabs || [];
    for (const t of tabs) {
      const id = t?.tabRenderer?.endpoint?.browseEndpoint?.browseId;
      if (id && id.startsWith("MPLYt")) return id;
    }
    return null;
  }
  function lyricsTabIndex() {
    const tabs = appState()?.playerPage?.playerPageTabs || [];
    return tabs.findIndex((t) => t?.tabRenderer?.endpoint?.browseEndpoint?.browseId?.startsWith("MPLYt"));
  }
  function lyricsData() {
    const st = appState();
    const id = lyricsBrowseId();
    const tabs = st?.playerPage?.playerPageTabs || [];
    const tabIdx = lyricsTabIndex();
    const unselectable = tabIdx >= 0 && tabs[tabIdx]?.tabRenderer?.unselectable;
    if (!id) return tabs.length ? { available: false, reason: unselectable ? "kein Songtext" : "kein Songtext-Tab" } : null;
    const content = st?.playerPage?.playerPageTabsContent?.[id];
    if (!content) return null;
    const sections = content?.contents?.sectionListRenderer?.contents || [];
    for (const s2 of sections) {
      const timed = s2.musicTimedLyricsRenderer || s2.timedLyricsRenderer;
      if (timed?.timedLyricsData) {
        return {
          available: true,
          timed: true,
          lines: timed.timedLyricsData.map((l) => ({ text: l.lyricLine || "", startMs: Number(l.cueRange?.startTimeMilliseconds) || 0 })),
          source: runsText2(timed.footer || timed.sourceMessage)
        };
      }
      const d = s2.musicDescriptionShelfRenderer;
      if (d?.description) {
        const text = runsText2(d.description);
        return { available: true, timed: false, lines: text.split("\n").map((t) => ({ text: t })), source: runsText2(d.footer) };
      }
    }
    const msg = sections.map((s2) => runsText2(s2.messageRenderer?.text || s2.musicMessageRenderer?.text)).find(Boolean);
    return { available: false, reason: msg || "kein Songtext" };
  }
  var lastTouchAt = 0;
  if (typeof document !== "undefined") document.addEventListener("touchend", () => lastTouchAt = Date.now(), { capture: true, passive: true });
  function navigateEndpoint(endpoint) {
    const app = appEl();
    if (!app || !endpoint) return false;
    const ys = document.createElement("yt-formatted-string");
    ys.setAttribute("data-ytx-own", "");
    ys.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;overflow:hidden";
    app.append(ys);
    ys.text = { runs: [{ text: "ytx", navigationEndpoint: endpoint }] };
    return new Promise((resolve) => {
      let tries = 0;
      const go = () => {
        const a = ys.querySelector("a");
        if (a) {
          if (Date.now() - lastTouchAt < 2600) a.dispatchEvent(new CustomEvent("tap", { bubbles: true, composed: true, cancelable: true, detail: { x: 0, y: 0, sourceEvent: new MouseEvent("click", { bubbles: true, cancelable: true }) } }));
          else a.click();
          ys.remove();
          resolve(true);
        } else if (++tries > 20) {
          ys.remove();
          resolve(false);
        } else {
          setTimeout(go, 25);
        }
      };
      go();
    });
  }
  var endpoints = {
    play: (videoId, playlistId) => ({ watchEndpoint: { videoId, ...playlistId ? { playlistId } : {} } }),
    radio: (videoId) => ({ watchEndpoint: { videoId, playlistId: `RDAMVM${videoId}`, params: "wAEB" } }),
    playlist: (playlistId) => ({ watchEndpoint: { playlistId } }),
    browse: (browseId, params, pageType) => ({ browseEndpoint: { browseId, ...params ? { params } : {}, ...pageType ? { browseEndpointContextSupportedConfigs: { browseEndpointContextMusicConfig: { pageType: `MUSIC_PAGE_TYPE_${pageType}` } } } : {} } }),
    search: (query) => ({ searchEndpoint: { query } })
  };
  function nextVideo() {
    const p = playerApi();
    if (!p?.nextVideo) return false;
    p.nextVideo();
    return true;
  }
  function currentBrowse() {
    const main = appState()?.navigation?.mainContent;
    const data2 = main?.endpoint?.data;
    if (!data2?.browseId || !main?.response) return null;
    return { browseId: data2.browseId, params: data2.params || null, response: main.response };
  }

  // src/behaviors/musicBack.js
  var CLOSED = ["", "PLAYER_BAR_ONLY", "INACTIVE", "MINIPLAYER"];
  var isOpen = () => {
    const s2 = document.querySelector("ytmusic-app-layout")?.getAttribute("player-ui-state") || "";
    return !CLOSED.includes(s2);
  };
  var tap = (el) => el.dispatchEvent(new CustomEvent("tap", { bubbles: true, composed: true, detail: { x: 0, y: 0 } }));
  var INTERACTIVE = "button, a, tp-yt-paper-slider, tp-yt-paper-icon-button, yt-icon-button, ytmusic-like-button-renderer, #progress-bar, .right-controls, .left-controls, input";
  var openFromBar = (e) => {
    const bar = e.target?.closest?.("ytmusic-player-bar");
    if (!bar || isOpen() || e.target.closest(INTERACTIVE)) return;
    const part = bar.querySelector(".thumbnail-image-wrapper, .image, .content-info-wrapper, .middle-controls");
    if (!part || part.contains(e.target)) return;
    tap(part);
    setTimeout(() => !isOpen() && part.click(), 150);
  };
  var collapse = () => {
    const b = document.querySelector("ytmusic-player-page #collapse-button, ytmusic-player-page .collapse-button");
    if (!b) return false;
    tap(b);
    let waited = 0;
    const check = setInterval(() => {
      waited += 50;
      if (!isOpen()) clearInterval(check);
      else if (waited >= 450) {
        clearInterval(check);
        (b.querySelector("button") || b).click();
      }
    }, 50);
    return true;
  };
  var musicBack = {
    id: "m.backClosesPlayer",
    label: "Player: Zurück klappt zu, Tipp auf die Leiste öffnet (App)",
    description: "Wie in der YouTube-Music-App: Die Zurück-Geste schließt den großen Player, ein Tipp irgendwo auf die Leiste unten öffnet ihn",
    type: "toggle",
    default: true,
    start() {
      if (!window.__ytxNative) return () => {
      };
      const underlay = () => {
        if (history.length !== 1 || !location.pathname.startsWith("/watch") || history.state?.ytxHome) return;
        const st = history.state;
        const url = location.href;
        history.replaceState({ ytxHome: 1, command: { browseEndpoint: { browseId: "FEmusic_home" } } }, "", "/");
        history.pushState(st, "", url);
      };
      const onPop = () => {
        if (!history.state?.ytxHome) return;
        setTimeout(() => {
          if (isOpen()) collapse();
          if (!document.querySelector("ytmusic-browse-response:not([hidden])")) location.replace("/");
        }, 400);
      };
      const wait = setInterval(() => {
        if (!document.querySelector("ytmusic-app-layout")) return;
        clearInterval(wait);
        underlay();
      }, 300);
      window.addEventListener("popstate", onPop, true);
      document.addEventListener("click", openFromBar, true);
      return () => {
        clearInterval(wait);
        window.removeEventListener("popstate", onPop, true);
        document.removeEventListener("click", openFromBar, true);
      };
    }
  };
  var musicByline = {
    id: "m.bylineOpensArtist",
    label: "Player: Tipp auf den Künstlernamen öffnet den Künstler",
    description: "Im großen Player führt ein Tipp auf den Künstlernamen zur Künstler-Seite, der Player klappt dabei zu. Auf dem Handy ist der Name sonst nur Text",
    type: "toggle",
    default: true,
    start() {
      const onClick = (e) => {
        const by = e.target?.closest?.("ytmusic-player-page ytmusic-player-controls .byline");
        if (!by || e.target.closest("a") || !isOpen()) return;
        const id = currentTrack()?.artists?.find((a) => a.id)?.id;
        if (id) navigateEndpoint(endpoints.browse(id, null, "ARTIST"));
      };
      document.addEventListener("click", onClick, true);
      return () => document.removeEventListener("click", onClick, true);
    }
  };

  // src/behaviors/musicRows.js
  var ROWS = "ytmusic-responsive-list-item-renderer, ytmusic-two-row-item-renderer";
  var OWN = 'a, button, input, yt-button-shape, tp-yt-paper-icon-button, yt-icon-button, ytmusic-menu-renderer, ytmusic-play-button-renderer, ytmusic-like-button-renderer, ytmusic-thumbnail-renderer, ytmusic-item-thumbnail-overlay-renderer, [role="button"], tp-yt-paper-checkbox, ytmusic-toggle-button-renderer';
  var musicRows = {
    id: "m.rowTap",
    label: "Ganze Zeile antippbar (App)",
    description: "Ein Tipp auf den Text einer Zeile oder Karte (Schnellauswahl, Listen, Regale) startet den Titel oder öffnet das Album, nicht nur der Tipp aufs Bild",
    type: "toggle",
    default: true,
    start() {
      if (!window.__ytxNative) return () => {
      };
      let last3 = 0;
      const onClick = (e) => {
        if (!e.isTrusted) return;
        const t = e.target;
        if (!t?.closest || t.closest(OWN)) return;
        const row2 = t.closest(ROWS);
        if (!row2) return;
        const ep = (row2.data || row2.__data?.data)?.navigationEndpoint;
        if (!ep) return;
        const now = Date.now();
        if (now - last3 < 800) return;
        last3 = now;
        e.stopPropagation();
        e.preventDefault();
        setTimeout(() => navigateEndpoint(ep), 30);
      };
      document.addEventListener("click", onClick, true);
      return () => document.removeEventListener("click", onClick, true);
    }
  };

  // src/behaviors/musicTap.js
  var CARDS = "[data-ytx-card], ytmusic-responsive-list-item-renderer, ytmusic-two-row-item-renderer";
  var SKIP = "ytmusic-menu-renderer, ytmusic-like-button-renderer, ytmusic-toggle-button-renderer, tp-yt-paper-checkbox, input";
  var TEXT_LINK = "yt-formatted-string a";
  var MAX_MS = 8e3;
  var CSS3 = `
.ytx-tap-load { position: fixed; z-index: 2; pointer-events: none; border-radius: 4px; background: rgba(0,0,0,.5); display: flex; align-items: center; justify-content: center; }
.ytx-tap-load::after { content: ''; width: 40%; max-width: 36px; aspect-ratio: 1; border-radius: 50%; box-sizing: border-box; border: 3px solid rgba(255,255,255,.3); border-top-color: #fff; animation: ytx-tap-spin .7s linear infinite; will-change: transform; }
@keyframes ytx-tap-spin { to { transform: rotate(360deg); } }
.ytx-tap-bar { position: fixed; z-index: 1000; pointer-events: none; display: flex; align-items: center; overflow: hidden; }
.ytx-tap-bar img { flex: none; object-fit: cover; border-radius: 4px; }
.ytx-tap-bar div { min-width: 0; font: 400 14px/1.4 Roboto, Arial, sans-serif; }
.ytx-tap-bar p { margin: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--ytmusic-text-primary, #fff); }
.ytx-tap-bar p + p { color: var(--ytmusic-text-secondary, #aaa); }
`;
  var make = (cls, r) => {
    const el = document.createElement("div");
    el.className = cls;
    el.setAttribute("data-ytx-own", "");
    el.style.cssText = `left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px`;
    return el;
  };
  var isSong = (row2) => {
    if (row2.dataset.ytxCard) return row2.dataset.ytxCard === "song";
    const d = row2.data || row2.__data?.data;
    if (d?.navigationEndpoint) return !!d.navigationEndpoint.watchEndpoint;
    return !!d?.playlistItemData?.videoId;
  };
  var textOf = (row2) => {
    const els = row2.dataset.ytxCard ? row2.querySelectorAll(":scope > div") : row2.querySelectorAll(".title-column .title, .secondary-flex-columns, .details .title, .details .subtitle");
    return [...els].map((x) => x.textContent.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 2);
  };
  var pageHeader = () => [...document.querySelectorAll("ytmusic-responsive-header-renderer")].find((x) => x.getBoundingClientRect().width);
  var barTitle = () => document.querySelector("ytmusic-player-bar .title")?.textContent.trim() || "";
  function barPreview(row2, src2) {
    const bar = document.querySelector("ytmusic-player-bar");
    const pic = [...bar?.querySelectorAll(".mweb-thumbnail-image-wrapper, .thumbnail-image-wrapper, img.image") || []].find((x) => x.getBoundingClientRect().width);
    const info2 = bar?.querySelector(".content-info-wrapper");
    const p = pic?.getBoundingClientRect();
    const t = info2?.getBoundingClientRect();
    if (!p?.width || !t?.left) return null;
    const b = bar.getBoundingClientRect();
    if (b.top >= innerHeight) return null;
    const [title2, all = ""] = textOf(row2);
    let sub = all.replace(/^(Mix|Titel|Song|Video) [·•] /, "").split(/[·•]/)[0].trim();
    if (/^\d+:\d\d|Wiedergaben|Aufrufe/.test(sub)) sub = "";
    if (!src2) sub = pageHeader()?.querySelector(".strapline-text")?.textContent.trim() || "";
    if (!title2) return null;
    const btns = [...bar.querySelectorAll("button")].map((x) => x.getBoundingClientRect()).filter((r) => r.width && r.left > t.left);
    const right = Math.min(b.right, ...btns.map((r) => r.left));
    const el = make("ytx-tap-bar", { left: p.left, top: b.top + 3, width: right - p.left, height: b.height - 4 });
    const bg = getComputedStyle(bar).backgroundColor;
    el.style.background = /rgba\(.*, 0\)|transparent/.test(bg) ? "#111" : bg;
    const im = document.createElement("img");
    im.style.cssText = `width:${p.width}px;height:${p.height}px;margin-right:${Math.max(8, t.left - p.right)}px`;
    src2 ||= [...pageHeader()?.querySelectorAll("img") || []].sort((x, y) => y.getBoundingClientRect().width - x.getBoundingClientRect().width)[0]?.src;
    if (src2) im.src = src2;
    else im.style.visibility = "hidden";
    const box2 = document.createElement("div");
    for (const x of [title2, sub]) {
      const line = document.createElement("p");
      line.textContent = x;
      box2.append(line);
    }
    el.append(im, box2);
    return el;
  }
  var musicTap = {
    id: "m.tapFeedback",
    label: "Sofort-Anzeige beim Antippen (App)",
    description: "Ein Tipp auf einen Titel zeigt sofort einen Ladekreis auf dem Bild und den neuen Titel in der Leiste unten, statt erst nach ein paar Sekunden",
    type: "toggle",
    default: true,
    start() {
      if (!window.__ytxNative) return () => {
      };
      setCss("music.tap", CSS3);
      let stop = () => {
      };
      const show = (row2) => {
        stop();
        const im = [...row2.querySelectorAll("img")].find((x) => x.getBoundingClientRect().width > 30);
        const r = (im || row2.querySelector(".left-items") || row2).getBoundingClientRect();
        const song = isSong(row2);
        const spin = im || row2.querySelector(".left-items") ? make("ytx-tap-load", r) : null;
        const bar = song ? barPreview(row2, im?.currentSrc || im?.src) : null;
        if (spin) {
          row2.append(spin);
          const s2 = spin.getBoundingClientRect();
          spin.style.left = `${2 * r.left - s2.left}px`;
          spin.style.top = `${2 * r.top - s2.top}px`;
        }
        if (bar) document.body.append(bar);
        const started = Date.now();
        const href = location.href;
        const before = barTitle();
        let blank = false;
        const offSpin = () => {
          spin?.remove();
          document.removeEventListener("scroll", offSpin, true);
        };
        const onPlaying = (e) => e.target === mediaEl() && offSpin();
        const timer3 = setInterval(() => {
          const now = barTitle();
          if (!now) blank = true;
          const ready = song ? now && (blank || now !== before) : location.href !== href;
          if (ready || Date.now() - started > MAX_MS) stop();
        }, 100);
        document.addEventListener("playing", onPlaying, true);
        document.addEventListener("scroll", offSpin, true);
        stop = () => {
          clearInterval(timer3);
          document.removeEventListener("playing", onPlaying, true);
          offSpin();
          bar?.remove();
          stop = () => {
          };
        };
      };
      let lastRow = null;
      let lastAt = 0;
      const onTap = (e) => {
        if (e.type === "click" && !e.isTrusted || !e.target?.closest || e.target.closest(SKIP)) return;
        const row2 = e.target.closest(CARDS);
        if (!row2) return;
        const link = e.target.closest(TEXT_LINK);
        if (link && !link.href.includes("watch")) return;
        if (row2 === lastRow && Date.now() - lastAt < 800) return;
        lastRow = row2;
        lastAt = Date.now();
        show(row2);
      };
      window.addEventListener("click", onTap, true);
      window.addEventListener("tap", onTap, true);
      return () => {
        window.removeEventListener("click", onTap, true);
        window.removeEventListener("tap", onTap, true);
        stop();
        removeCss("music.tap");
      };
    }
  };

  // src/behaviors/musicQueue.js
  var FN = "rendererStamperApplyChangeRecord_";
  var LISTS = ["contents", "automix-contents"];
  var FIRST_MS = 350;
  var STEP_MS = 80;
  var STEP = 6;
  var closed = () => !document.querySelector("ytmusic-app-layout")?.hasAttribute("player-page-open");
  var dataOf2 = (el) => el?.polymerController?.data ?? el?.data;
  var idOf = (d) => d?.videoId || d?.primaryRenderer?.playlistPanelVideoRenderer?.videoId;
  var itemId = (it) => idOf(it?.playlistPanelVideoRenderer || it?.playlistPanelVideoWrapperRenderer);
  function sameStart(have, want) {
    let n = 0;
    while (n < have.length && n < want.length && want[n] && have[n] === want[n]) n++;
    return n;
  }
  function hook2(el) {
    const c = el.polymerController;
    const host2 = [c?.ytRendererstamperBehavior, c, el].find((x) => typeof x?.[FN] === "function");
    if (!host2) return null;
    const orig = host2[FN];
    const own = Object.prototype.hasOwnProperty.call(host2, FN);
    const jobs = /* @__PURE__ */ new Map();
    const finish = (id) => {
      const j = jobs.get(id);
      if (!j) return;
      clearTimeout(j.timer);
      jobs.delete(id);
      orig.apply(host2, j.args);
    };
    const patched = function(prop, id, change2) {
      const list = change2?.value;
      const whole = change2?.path === prop && Array.isArray(list);
      if (!LISTS.includes(id)) return orig.apply(this, arguments);
      if (!whole) {
        if (change2?.path === prop) clearTimeout(jobs.get(id)?.timer), jobs.delete(id);
        else finish(id);
        return orig.apply(this, arguments);
      }
      const was = jobs.get(id);
      clearTimeout(was?.timer);
      jobs.delete(id);
      const box2 = el.querySelector(`#${id}`);
      const done2 = sameStart([...box2?.children || []].map((x) => idOf(dataOf2(x))), list.map(itemId));
      if (!box2 || list.length - done2 <= STEP || !closed() && !was) return orig.apply(this, arguments);
      const job = { args: [prop, id, change2], n: done2, timer: 0 };
      const step = () => {
        job.timer = 0;
        if (closed()) return;
        job.n += STEP;
        if (job.n >= list.length) return finish(id);
        job.timer = setTimeout(step, STEP_MS);
        orig.call(host2, prop, id, { ...change2, value: list.slice(0, job.n) });
      };
      job.go = () => {
        if (!job.timer) job.timer = setTimeout(step, FIRST_MS);
      };
      jobs.set(id, job);
      if (!closed()) job.go();
    };
    host2[FN] = patched;
    const off = () => {
      for (const id of [...jobs.keys()]) finish(id);
      if (host2[FN] !== patched) return;
      if (own) host2[FN] = orig;
      else delete host2[FN];
    };
    return { off, open: () => jobs.forEach((j) => j.go()) };
  }
  var musicQueue = {
    id: "m.lazyQueue",
    label: "Titel schneller anzeigen (App)",
    description: "Beim Start eines Titels baut Music die Warteschlange erst auf, wenn der Player aufgeht. Titel und Bild erscheinen früher und das Scrollen bleibt flüssig",
    type: "toggle",
    default: true,
    start() {
      if (!window.__ytxNative) return () => {
      };
      const hooked2 = /* @__PURE__ */ new Map();
      let watched = null;
      const mo = new MutationObserver(() => {
        if (!closed()) for (const h2 of hooked2.values()) h2.open();
      });
      const look = () => {
        for (const el of hooked2.keys()) if (!el.isConnected) hooked2.get(el).off(), hooked2.delete(el);
        for (const el of document.querySelectorAll("ytmusic-player-queue")) {
          if (hooked2.has(el)) continue;
          const h2 = hook2(el);
          if (h2) hooked2.set(el, h2);
        }
        const layout = document.querySelector("ytmusic-app-layout");
        if (layout && layout !== watched) {
          mo.disconnect();
          mo.observe(watched = layout, { attributes: true, attributeFilter: ["player-page-open"] });
        }
      };
      look();
      const timer3 = setInterval(look, 1500);
      return () => {
        clearInterval(timer3);
        mo.disconnect();
        for (const h2 of hooked2.values()) h2.off();
      };
    }
  };

  // src/behaviors/appAudio.js
  var audioFocus = {
    id: "appAudioFocus",
    label: "Wenn eine andere App Ton abspielt (App)",
    description: "Weiterspielen: ytx läuft weiter, bis du selbst stoppst. Pausieren: wie bei normalen Musik-Apps, eine andere Wiedergabe (Spotify, Anruf, Sprachnachricht) pausiert ytx, nach kurzen Unterbrechungen geht es weiter",
    type: "select",
    options: [
      ["", "Weiterspielen, bis ich stoppe"],
      ["pause", "Pausieren, wenn etwas anderes spielt"]
    ],
    default: "",
    start(ctx, mode) {
      window.__ytxNative?.({ a: mode === "pause" ? "af1" : "af0" });
      return () => window.__ytxNative?.({ a: "af0" });
    }
  };

  // src/core/diagnose.js
  var checks = /* @__PURE__ */ new Map();
  function registerCheck(id, group, label, run2) {
    checks.set(id, { id, group, label, run: run2 });
    return () => checks.delete(id);
  }
  function runChecks() {
    const out = [];
    for (const c of checks.values()) {
      let r;
      try {
        r = c.run() || { status: "skip", detail: "" };
      } catch (e) {
        r = { status: "fail", detail: `Prüfung abgestürzt: ${e.message}` };
        log.error(`check ${c.id}`, e);
      }
      const list = Array.isArray(r) ? r : [r];
      for (const item of list) out.push({ id: item.id || c.id, group: c.group, label: item.label || c.label, status: item.status, detail: item.detail || "" });
    }
    return out;
  }
  function summarize2(results) {
    const s2 = { ok: 0, warn: 0, fail: 0, skip: 0 };
    for (const r of results) s2[r.status] = (s2[r.status] || 0) + 1;
    return s2;
  }
  function reportText(results, meta) {
    const lines2 = [`ytx Diagnose ${(/* @__PURE__ */ new Date()).toISOString()}`, ...Object.entries(meta).map(([k, v]) => `${k}: ${v}`), ""];
    let group = null;
    for (const r of results) {
      if (r.group !== group) {
        group = r.group;
        lines2.push(`## ${group}`);
      }
      lines2.push(`[${r.status.toUpperCase()}] ${r.label}${r.detail ? ` – ${r.detail}` : ""}`);
    }
    const errs = log.entries().filter((e) => e.level !== "info");
    if (errs.length) {
      lines2.push("", "## Log");
      for (const e of errs.slice(-30)) lines2.push(`${new Date(e.t).toISOString()} ${e.level} ${e.msg}${e.n > 1 ? ` ×${e.n}` : ""}`);
    }
    return lines2.join("\n");
  }

  // src/behaviors/heatmap.js
  var maps = /* @__PURE__ */ new Map();
  function find(o, key2, d = 0) {
    if (!o || typeof o !== "object" || d > 40) return void 0;
    if (!Array.isArray(o) && o[key2] !== void 0) return o[key2];
    for (const k in o) {
      const hit = find(o[k], key2, d + 1);
      if (hit !== void 0) return hit;
    }
    return void 0;
  }
  function findHeatList(o, d = 0) {
    if (!o || typeof o !== "object" || d > 40) return void 0;
    if (o.markerType === "MARKER_TYPE_HEATMAP" && Array.isArray(o.markers)) return o.markers;
    for (const k in o) {
      const hit = findHeatList(o[k], d + 1);
      if (hit !== void 0) return hit;
    }
    return void 0;
  }
  function extractHeatmap(json) {
    const raw = find(json, "heatMarkers") || findHeatList(json);
    if (!Array.isArray(raw) || raw.length < 2) return null;
    const points = raw.map((m) => m?.heatMarkerRenderer || m).map((m) => ({ t: Number(m?.timeRangeStartMillis ?? m?.startMillis) || 0, v: Number(m?.heatMarkerIntensityScoreNormalized ?? m?.intensityScoreNormalized) })).filter((p) => Number.isFinite(p.v)).sort((a, b) => a.t - b.t).map((p) => Math.min(1, Math.max(0, p.v)));
    if (points.length < 2) return null;
    const id = find(find(json, "currentVideoEndpoint"), "videoId");
    return { id: typeof id === "string" ? id : null, points };
  }
  function heatmapPath(points, w, h2) {
    const n = points.length;
    const x = (i) => i / (n - 1) * w;
    const lo = Math.min(...points);
    const span = Math.max(...points) - lo;
    const y = (v) => h2 - Math.max(0.06, span > 0.05 ? (v - lo) / span : v) * h2;
    let d = `M0,${h2} L0,${y(points[0]).toFixed(1)}`;
    for (let i = 1; i < n; i++) {
      const mx = ((x(i - 1) + x(i)) / 2).toFixed(1);
      d += ` C${mx},${y(points[i - 1]).toFixed(1)} ${mx},${y(points[i]).toFixed(1)} ${x(i).toFixed(1)},${y(points[i]).toFixed(1)}`;
    }
    return `${d} L${w},${h2} Z`;
  }
  function progressBarOf(el) {
    let best = null;
    for (let e = el; e && e !== document.body; e = e.parentElement) {
      if (e.id === "movie_player") break;
      const name = `${e.tagName} ${typeof e.className === "string" ? e.className : ""}`;
      if (/progress.?bar|scrubber|timebar|seek/i.test(name)) {
        const w = e.getBoundingClientRect().width;
        if (!best || w > best.w) best = { el: e, w };
      }
    }
    return best && best.w > 60 ? best.el : null;
  }
  function heatmapFor(id) {
    if (!maps.has(id)) collect(pageWindow.ytInitialData);
    return maps.get(id) || null;
  }
  var currentId = () => new URLSearchParams(location.search).get("v");
  function collect(json) {
    const h2 = extractHeatmap(json);
    if (!h2) return;
    const id = h2.id || currentId();
    if (!id) return;
    maps.set(id, h2.points);
    if (maps.size > 30) maps.delete(maps.keys().next().value);
  }
  var H4 = 40;
  var heatmap2 = {
    id: "heatmap",
    label: "Graph der meistgesehenen Stellen beim Spulen",
    description: "Zeigt beim Berühren der Zeitleiste über der Leiste, welche Stellen des Videos am häufigsten angesehen wurden. Die Werte kommen aus den Seitendaten von YouTube, nicht jedes Video hat welche",
    type: "toggle",
    default: true,
    start() {
      let lastInit = null;
      const readInit = () => {
        const init2 = pageWindow.ytInitialData;
        if (init2 && init2 !== lastInit) {
          lastInit = init2;
          collect(init2);
        }
      };
      readInit();
      const offData = onYtResponse(collect);
      let box2 = null;
      let hideTimer = 0;
      let showTimer = 0;
      const hide = () => {
        box2?.remove();
        box2 = null;
      };
      const show = (bar) => {
        readInit();
        const points = maps.get(currentId());
        let mp = bar.parentElement;
        while (mp && mp !== document.body && getComputedStyle(mp).position === "static") mp = mp.parentElement;
        if (!points || !mp) return;
        clearTimeout(hideTimer);
        hide();
        const b = bar.getBoundingClientRect();
        const p = mp.getBoundingClientRect();
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns, "svg");
        svg.setAttribute("data-ytx-own", "");
        svg.setAttribute("viewBox", `0 0 1000 ${H4}`);
        svg.setAttribute("preserveAspectRatio", "none");
        svg.style.cssText = `position:absolute !important;left:${b.left - p.left}px !important;top:${b.top - p.top - H4 - 2}px !important;width:${b.width}px !important;height:${H4}px !important;max-height:none !important;transform:none !important;z-index:70;pointer-events:none;opacity:.8;visibility:hidden;`;
        const path = document.createElementNS(ns, "path");
        path.setAttribute("d", heatmapPath(points, 1e3, H4));
        path.setAttribute("fill", "rgba(255,255,255,.55)");
        svg.append(path);
        mp.append(svg);
        box2 = svg;
        clearTimeout(showTimer);
        showTimer = setTimeout(() => {
          if (box2 !== svg) return;
          const own = [...document.querySelectorAll("yt-progress-bar-heatseeker")].some((e) => e.getBoundingClientRect().height > 4);
          if (own) hide();
          else svg.style.visibility = "visible";
        }, 220);
      };
      const offs = [
        listen(document, "touchstart", (e) => {
          if (e.touches.length !== 1 || pageFromUrl(location.href) !== "watch") return;
          const bar = progressBarOf(e.target);
          if (bar) show(bar);
        }, { passive: true, capture: true }),
        listen(document, "touchend", () => {
          if (box2) hideTimer = setTimeout(hide, 700);
        }, { passive: true, capture: true }),
        listen(document, "touchcancel", hide, { passive: true, capture: true })
      ];
      return () => {
        clearTimeout(hideTimer);
        clearTimeout(showTimer);
        hide();
        offData();
        offs.forEach((off) => off());
      };
    }
  };

  // src/behaviors/adWait.js
  var has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  function isLoader(o) {
    return !!o && typeof o === "object" && has(o, "loader") && has(o, "policy") && has(o, "audioTrack") && has(o, "videoTrack");
  }
  function watchDeadline(proto, onDeadline) {
    if (has(proto, "D")) return () => {
    };
    let on = true;
    const plain = (o, v) => {
      try {
        Object.defineProperty(o, "D", { value: v, writable: true, configurable: true, enumerable: true });
      } catch {
      }
    };
    Object.defineProperty(proto, "D", {
      configurable: true,
      get() {
        return void 0;
      },
      set(v) {
        if (!on || !isLoader(this)) return plain(this, v);
        let val = v;
        const report2 = (x) => {
          if (on && typeof x === "number") {
            try {
              onDeadline(x);
            } catch {
            }
          }
        };
        try {
          Object.defineProperty(this, "D", {
            configurable: true,
            enumerable: true,
            get: () => val,
            set: (x) => {
              val = x;
              report2(x);
            }
          });
        } catch {
        }
        report2(v);
      }
    });
    return () => {
      on = false;
      delete proto.D;
    };
  }
  function secondsLeft(deadline, now) {
    return Math.max(0, Math.ceil((deadline - now) / 1e3));
  }
  function premiumState({ loggedIn, logoType, backgroundable, label }) {
    if (loggedIn === false) return false;
    if (/PREMIUM/.test(logoType || "") || /premium/i.test(label || "")) return true;
    if (loggedIn === true && backgroundable === true) return true;
    return logoType || label ? false : null;
  }
  function logoTypeOf(data2) {
    try {
      return JSON.stringify(data2?.topbar || null).match(/"iconType":"(YOUTUBE_(?:[A-Z]+_)*LOGO)"/)?.[1] || "";
    } catch {
      return "";
    }
  }
  function readPremium() {
    let pr = null;
    try {
      pr = player()?.getPlayerResponse() || pageWindow.ytInitialPlayerResponse;
    } catch {
    }
    return premiumState({
      loggedIn: ytcfg("LOGGED_IN"),
      logoType: logoTypeOf(pageWindow.ytInitialData),
      backgroundable: pr?.playabilityStatus?.backgroundability?.backgroundabilityRenderer?.backgroundable,
      label: document.querySelector("ytm-home-logo [aria-label]")?.getAttribute("aria-label")
    });
  }
  var adWaitSeen = { count: 0, lastMs: null };
  var MIN_WAIT_MS = 1500;
  var CSS4 = `
.ytx-adwait{position:absolute;inset:0;z-index:60;display:grid;grid-template-rows:1fr 70px 1fr;justify-items:center;pointer-events:none;color:#fff;font:500 15px/1.3 Roboto,Arial,sans-serif;text-align:center;background:rgba(0,0,0,.55)}
.ytx-adwait>div{display:flex;flex-direction:column;align-items:center;gap:4px}
.ytx-adwait>div:first-child{grid-row:1;align-self:end}
.ytx-adwait>div:last-child{grid-row:3;align-self:start}
.ytx-adwait b{font-size:30px;font-weight:600;font-variant-numeric:tabular-nums}
.ytx-adwait small{opacity:.8;font-size:12px}
`;
  var adWait = {
    id: "adWait",
    label: "Countdown statt Schwarzbild bei geblockter Werbung",
    description: "Ohne Premium hält YouTube das Video nach geblockter Werbung einige Sekunden zurück. ytx zeigt in dieser Zeit an, wie lange es noch dauert. Mit Premium-Konto erscheint der Hinweis nie",
    type: "toggle",
    default: true,
    start() {
      const w = pageWindow;
      let deadline = 0;
      let box2 = null;
      let timer3 = 0;
      let premium = null;
      const style = document.createElement("style");
      style.textContent = CSS4;
      (document.head || document.documentElement).append(style);
      const hide = () => {
        clearInterval(timer3);
        timer3 = 0;
        box2?.remove();
        box2 = null;
      };
      const draw = () => {
        if (!box2) return;
        const s2 = secondsLeft(deadline, Date.now());
        box2.querySelector("b").textContent = s2 > 0 ? `${s2} s` : "gleich";
      };
      const mount2 = () => {
        const v = document.querySelector("#movie_player video, .html5-video-player video");
        const host2 = document.querySelector("#movie_player") || v?.closest(".html5-video-player");
        if (!host2 || v && v.readyState >= 2) return false;
        if (!box2) {
          box2 = document.createElement("div");
          box2.className = "ytx-adwait";
          box2.setAttribute("data-ytx-own", "");
          const top2 = document.createElement("div");
          const bottom = document.createElement("div");
          for (const [parent, tag2, text] of [[top2, "span", "Werbung geblockt"], [top2, "small", "YouTube hält das Video so lange zurück"], [bottom, "b", ""]]) {
            const el = document.createElement(tag2);
            el.textContent = text;
            parent.append(el);
          }
          box2.append(top2, bottom);
          host2.append(box2);
        }
        return true;
      };
      const tick2 = () => {
        if (pageFromUrl(location.href) !== "watch") return hide();
        if (premium !== true) premium = readPremium();
        if (premium) return hide();
        if (premium === null) return Date.now() > deadline ? hide() : void 0;
        if (box2 ? !box2.isConnected : !mount2()) return hide();
        draw();
      };
      const show = () => {
        clearInterval(timer3);
        timer3 = setInterval(tick2, 250);
        tick2();
      };
      let off = () => {
      };
      try {
        off = watchDeadline(w.Object.prototype, (d) => {
          adWaitSeen.count++;
          adWaitSeen.lastMs = d - Date.now();
          if (d - Date.now() < MIN_WAIT_MS) return;
          deadline = d;
          setTimeout(show, 0);
        });
      } catch {
      }
      const done2 = (e) => {
        if (e.target?.tagName === "VIDEO" && timer3) hide();
      };
      const offs = [
        listen(document, "playing", done2, true),
        listen(document, "loadeddata", done2, true),
        listen(document, "emptied", done2, true),
        listen(window, "yt-navigate-start", hide, true)
      ];
      return () => {
        hide();
        off();
        style.remove();
        offs.forEach((o) => o());
      };
    }
  };

  // src/behaviors/appCheck.js
  var KEY4 = "ytx.appCheck";
  try {
    if (/ytxcheck/.test(location.hash)) sessionStorage.setItem(KEY4, "1");
  } catch {
  }
  var round = (n) => Math.round(n * 10) / 10;
  function box(el) {
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    let shown = r.width > 0 && r.height > 0 && cs.display !== "none" && r.bottom > 0 && r.top < innerHeight;
    let hit = null;
    if (shown) {
      hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 20));
      shown = !!hit && (hit === el || el.contains(hit) || !!hit.closest?.("[data-ytx-own]"));
    }
    const out = { shown, y: Math.round(r.top), h: Math.round(r.height) };
    if (hit && !shown) out.cover = `${hit.localName}${hit.id ? "#" + hit.id : ""}.${String(hit.className?.baseVal ?? hit.className).split(" ")[0]}`;
    return out;
  }
  var PROMO = "ad-slot-renderer, ytm-promoted-video-renderer, ytm-promoted-sparkles-web-renderer, ytm-companion-ad-renderer, [data-ytx-mbgames], ytd-ad-slot-renderer, ytd-promoted-video-renderer, ytd-promoted-sparkles-web-renderer, ytd-banner-promo-renderer, #masthead-ad";
  function promo() {
    const shown = [];
    let hidden = 0;
    for (const el of document.querySelectorAll(PROMO)) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) shown.push(el.localName + (el.hasAttribute("data-ytx-mbgames") ? "[spiele]" : ""));
      else hidden++;
    }
    return { shown: [...new Set(shown)], hidden };
  }
  function media() {
    const v = document.querySelector("#movie_player video, ytmusic-player video, video");
    if (!v) return null;
    return { ready: v.readyState, paused: v.paused, t: round(v.currentTime), muted: v.muted };
  }
  function report() {
    const host2 = location.hostname;
    const r = {
      t: Date.now(),
      host: host2,
      path: location.pathname + location.search.slice(0, 20),
      size: `${innerWidth}x${innerHeight}`,
      version: pageWindow.__ytx?.version || null,
      media: media(),
      fullscreen: !!document.fullscreenElement
    };
    try {
      r.diag = summarize2(runChecks());
    } catch {
    }
    try {
      r.newTypes = newTypes().map((e) => e.name);
    } catch {
    }
    if (host2.startsWith("music.")) {
      const layout = document.querySelector("ytmusic-app-layout");
      r.ui = layout?.getAttribute("player-ui-state") || null;
      r.bar = box(document.querySelector("ytmusic-app-layout > ytmusic-miniplayer") || document.querySelector("ytmusic-app-layout > ytmusic-player-bar") || document.querySelector("ytmusic-player-bar"));
      r.nav = box(document.getElementById("ytx-mnav"));
      r.avToggle = box(document.querySelector("ytmusic-player-page ytmusic-av-toggle"));
      r.history = history.length;
      r.homeBelow = !!history.state?.ytxHome;
    } else {
      const id = new URLSearchParams(location.search).get("v");
      r.feed = document.querySelectorAll("ytm-rich-item-renderer, ytm-video-with-context-renderer, ytm-compact-video-renderer").length;
      r.player = box(document.getElementById("movie_player"));
      r.heatmap = id ? !!heatmapFor(id) : null;
      r.adWait = !!document.querySelector(".ytx-adwait");
      r.adWaitSeen = { ...adWaitSeen };
      r.promo = promo();
    }
    return r;
  }
  var appCheck = {
    id: "appCheck",
    label: "Prüfmodus für das Prüfskript (App)",
    description: "Nur für tools/phone-check.mjs: Ist eine Seite mit #ytxcheck geöffnet, meldet ytx ihren Zustand ins Android-Log. Sonst passiert nichts",
    type: "toggle",
    default: true,
    start() {
      pageWindow.__ytxReport = report;
      let on = false;
      try {
        on = sessionStorage.getItem(KEY4) === "1";
      } catch {
      }
      if (!window.__ytxNative || !on) return () => {
      };
      const send2 = () => {
        try {
          window.__ytxAppLog?.("YTXCHECK " + JSON.stringify(report()));
        } catch (e) {
          window.__ytxAppLog?.("YTXCHECK " + JSON.stringify({ t: Date.now(), error: e.message }));
        }
      };
      send2();
      const timer3 = setInterval(send2, 1500);
      return () => clearInterval(timer3);
    }
  };

  // src/behaviors/music.js
  function clickConfirm(dialog) {
    const btn2 = dialog.querySelector("yt-button-renderer#confirm-button button, #confirm-button button, yt-button-renderer button, button");
    if (!btn2) return false;
    btn2.click();
    return true;
  }
  var SWIPE_ZONE = "ytmusic-player-bar, ytmusic-player-page #song-image, ytmusic-player-page ytmusic-player, ytmusic-player-page #player";
  var SWIPE_SKIP = "tp-yt-paper-slider, #progress-bar, button, a, .middle-controls-buttons, .right-controls, .volume-slider";
  var NAV_ITEMS = [
    ["home", "Startseite", "M12 3 3 10.5V21h6v-6h6v6h6V10.5z"],
    ["explore", "Entdecken", "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm3.6 6.4-2 5.2-5.2 2 2-5.2z"],
    ["search", "Suchen", "M15.5 14h-.8l-.3-.3a6.5 6.5 0 1 0-.7.7l.3.3v.8l5 5 1.5-1.5zm-6 0a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9z"],
    ["library", "Mediathek", "M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"]
  ];
  var NAV_CSS = '/* quer zeigt music zusaetzlich seine schmale seitenleiste, die untere leiste ersetzt sie */\nhtml[data-ytx-mnav] ytmusic-app-layout > #mini-guide, html[data-ytx-mnav] #mini-guide-background { display: none !important; }\nhtml[data-ytx-mnav] ytmusic-app-layout { --ytmusic-guide-width: 0px !important; }\n#ytx-mnav { position: fixed; left: 0; right: 0; bottom: 0; z-index: 2100; display: flex; height: calc(56px + env(safe-area-inset-bottom, 0px)); padding-bottom: env(safe-area-inset-bottom, 0px); box-sizing: border-box; background: color-mix(in srgb, var(--ytx-tint, #212121) 55%, #000); }\n#ytx-mnav[hidden] { display: none; }\n#ytx-mnav button { all: unset; flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; color: var(--ytmusic-text-secondary, #aaa); font: 500 11px/1 Roboto, Arial, sans-serif; cursor: pointer; -webkit-tap-highlight-color: transparent; }\n#ytx-mnav button[aria-current] { color: var(--ytmusic-text-primary, #fff); }\n#ytx-mnav svg { width: 24px; height: 24px; fill: currentColor; }\nhtml[data-ytx-mnav] ytmusic-player-bar, html[data-ytx-mnav] #player-bar-background { position: fixed !important; left: 0 !important; right: 0 !important; bottom: calc(56px + env(safe-area-inset-bottom, 0px)) !important; top: auto !important; transform: none !important; }\nhtml[data-ytx-mnav] ytmusic-player#player { transform: translateY(-56px); }\n/* youtube zeigt das kleine cover am zustand, die leiste aber nur mit player-visible, fehlt das merkmal steht das cover allein da */\nhtml[data-ytx-mnav] ytmusic-app-layout[player-ui-state="PLAYER_BAR_ONLY"] > [slot="player-bar"], html[data-ytx-mnav] ytmusic-app-layout[player-ui-state="PLAYER_BAR_ONLY"] #player-bar-background { visibility: visible !important; }\n/* neuere handyansicht: statt der playerleiste ein eigener mini player unten am rand */\nhtml[data-ytx-mnav] ytmusic-app-layout > ytmusic-miniplayer { bottom: calc(56px + env(safe-area-inset-bottom, 0px)) !important; }\nhtml[data-ytx-mnav] ytmusic-app-layout #content, html[data-ytx-mnav] ytmusic-browse-response, html[data-ytx-mnav] ytmusic-search-page { padding-bottom: 56px; }';
  function navIcon(path) {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const p = document.createElementNS(ns, "path");
    p.setAttribute("d", path);
    svg.append(p);
    return svg;
  }
  function tapEl(el) {
    if (!el) return;
    el.dispatchEvent(new CustomEvent("tap", { bubbles: true, composed: true, detail: { x: 0, y: 0 } }));
    el.click();
  }
  function openNavTarget(key2) {
    if (key2 === "search") {
      const sb = document.querySelector("ytmusic-nav-bar yt-icon-button.search-button");
      tapEl(sb?.querySelector("button") || sb);
      const box2 = document.querySelector("ytmusic-nav-bar ytmusic-search-box");
      try {
        if (box2) box2.opened = true;
        if (box2?.polymerController) box2.polymerController.opened = true;
      } catch {
      }
      setTimeout(() => document.querySelector("ytmusic-search-box input#input, ytmusic-search-box input")?.focus(), 250);
      return;
    }
    const entries2 = () => Array.from(document.querySelectorAll(`ytmusic-guide-entry-renderer[data-ytx-mguide="${key2}"]`));
    const pick2 = () => {
      const list = entries2();
      const entry = list.find((e) => e.offsetParent !== null) || list[list.length - 1];
      const item = entry?.querySelector("tp-yt-paper-item") || entry;
      if (!item) return;
      item.dispatchEvent(new CustomEvent("tap", { bubbles: true, composed: true, detail: { x: 0, y: 0 } }));
      item.click();
    };
    if (entries2().some((e) => e.offsetParent !== null)) return pick2();
    const burger = document.querySelector("ytmusic-nav-bar #guide-button");
    (burger?.querySelector("button") || burger)?.click();
    setTimeout(pick2, 450);
  }
  var behaviors2 = [
    {
      id: "m.bottomNav",
      label: "Navigationsleiste unten (App)",
      description: "Startseite, Entdecken, Suchen und Mediathek unten wie in der YouTube-Music-App",
      type: "toggle",
      default: true,
      start() {
        if (!window.__ytxNative) return () => {
        };
        setCss("m.bottomNav", NAV_CSS);
        const buttons = NAV_ITEMS.map(([key2, label, path]) => {
          const b = h("button", { type: "button", "data-key": key2 }, navIcon(path), label);
          b.addEventListener("click", (e) => {
            e.preventDefault();
            openNavTarget(key2);
          });
          return b;
        });
        const nav2 = h("nav", { id: "ytx-mnav", "data-ytx-own": "" }, ...buttons);
        document.documentElement.append(nav2);
        const sync = () => {
          const layout = document.querySelector("ytmusic-app-layout");
          const state2 = layout?.getAttribute("player-ui-state") || "";
          const full2 = !!state2 && state2 !== "PLAYER_BAR_ONLY" && state2 !== "INACTIVE";
          nav2.hidden = !!full2;
          document.documentElement.toggleAttribute("data-ytx-mnav", !full2);
          const page = document.documentElement.getAttribute("data-ytx-page");
          for (const b of buttons) b.toggleAttribute("aria-current", b.dataset.key === page);
        };
        sync();
        const t = setInterval(sync, 400);
        return () => {
          clearInterval(t);
          nav2.remove();
          document.documentElement.removeAttribute("data-ytx-mnav");
          setCss("m.bottomNav", "");
        };
      }
    },
    {
      id: "m.keepPlaying",
      label: "Musik im Hintergrund weiterspielen (App)",
      description: "In der ytx-App meldet die Seite nicht mehr, dass sie im Hintergrund ist. Sonst entlädt YouTube Music den Player beim Verlassen der App und die Wiedergabe stoppt",
      type: "toggle",
      default: true,
      start() {
        if (!window.__ytxNative) return () => {
        };
        const d = document;
        const redefine = (key2, value) => {
          try {
            Object.defineProperty(d, key2, { configurable: true, get: () => value });
          } catch {
          }
        };
        redefine("hidden", false);
        redefine("webkitHidden", false);
        redefine("visibilityState", "visible");
        redefine("webkitVisibilityState", "visible");
        const block = (e) => e.stopImmediatePropagation();
        d.addEventListener("visibilitychange", block, true);
        window.addEventListener("visibilitychange", block, true);
        return () => {
          d.removeEventListener("visibilitychange", block, true);
          window.removeEventListener("visibilitychange", block, true);
          for (const k of ["hidden", "webkitHidden", "visibilityState", "webkitVisibilityState"]) delete d[k];
        };
      }
    },
    {
      id: "m.swipeSkip",
      label: "Cover und Playerleiste wischen: nächster oder vorheriger Titel",
      description: "Nach links wischen spielt den nächsten Titel, nach rechts den vorherigen, wie in der YouTube-Music-App",
      type: "toggle",
      default: true,
      start() {
        let t0 = null;
        const click = (sel) => document.querySelector(`ytmusic-player-bar ${sel}`)?.click();
        const offs = [
          listen(document, "touchstart", (e) => {
            t0 = null;
            if (e.touches.length !== 1 || !e.target.closest?.(SWIPE_ZONE) || e.target.closest?.(SWIPE_SKIP)) return;
            t0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now(), done: false };
          }, { passive: true, capture: true }),
          listen(document, "touchmove", (e) => {
            if (!t0 || t0.done || e.touches.length !== 1) return;
            const dx = e.touches[0].clientX - t0.x;
            const dy = e.touches[0].clientY - t0.y;
            if (Math.abs(dy) > 60 && Math.abs(dy) > Math.abs(dx)) t0 = null;
            else if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - t0.at < 1200) {
              t0.done = true;
              click(dx < 0 ? ".next-button" : ".previous-button");
            }
          }, { passive: true, capture: true })
        ];
        return () => offs.forEach((off) => off());
      }
    },
    {
      id: "m.stillThere",
      label: "„Noch da?“ automatisch bestätigen",
      description: "Die Wiedergabe pausiert nicht mehr nach längerer Zeit ohne Eingabe",
      type: "toggle",
      default: false,
      start(ctx) {
        let hits = 0;
        const off = ctx.onSweep(() => {
          for (const r of qsa("ytmusic-you-there-renderer")) {
            const dialog = r.closest("tp-yt-paper-dialog") || r;
            if (dialog.hidden || getComputedStyle(dialog).display === "none") continue;
            if (clickConfirm(r)) hits++;
          }
        });
        ctx.state.set("m.stillThere.hits", 0);
        return () => {
          off();
          ctx.state.set("m.stillThere.hits", hits);
        };
      },
      health: () => ({ status: "ok", detail: "beobachtet Dialoge" })
    },
    {
      id: "m.closePromoDialogs",
      label: "Premium-Dialoge schließen",
      description: "Schließt Upsell-Popups statt sie nur zu verstecken, damit die Seite bedienbar bleibt",
      type: "toggle",
      default: false,
      start(ctx) {
        const off = ctx.onSweep(() => {
          for (const r of qsa("ytmusic-mealbar-promo-renderer, ytmusic-upsell-dialog-renderer")) {
            const dismiss = r.querySelector("#dismiss-button button, .dismiss-button button, yt-button-renderer.dismiss-button button");
            if (dismiss && r.offsetParent !== null) dismiss.click();
          }
        });
        return off;
      }
    },
    {
      id: "m.homeRedirect",
      label: "Startseite umleiten",
      description: "Beim Öffnen von music.youtube.com direkt woanders landen",
      type: "select",
      options: [
        ["", "Aus"],
        ["/library", "Mediathek"],
        ["/explore", "Entdecken"],
        ["/playlist?list=LM", "Lieblingssongs"],
        ["/history", "Verlauf"]
      ],
      default: "",
      radical: true,
      start(ctx, target) {
        if (location.pathname === "/" && !location.search) location.replace(target);
        return () => {
        };
      }
    },
    audioFocus,
    shareClean,
    musicBack,
    musicByline,
    musicRows,
    musicTap,
    musicQueue,
    typeRadar,
    statsSync,
    appCheck
  ];
  var behaviorById2 = Object.fromEntries(behaviors2.map((b) => [b.id, b]));

  // src/features/music/logic/tracker.js
  var TRACKER_DEFAULTS = {
    completePct: 0.9,
    endSlackSec: 8,
    minSamples: 2,
    repeatWindowMs: 15 * 60 * 1e3,
    quickSkipSec: 10
  };
  function createTracker(options = {}) {
    const o = { ...TRACKER_DEFAULTS, ...options };
    let cur = null;
    let last3 = null;
    function start(s2) {
      cur = {
        videoId: s2.videoId,
        meta: s2.meta || null,
        startedAt: s2.ts,
        lastTs: s2.ts,
        lastPos: s2.pos || 0,
        maxPos: s2.pos || 0,
        listened: 0,
        duration: s2.dur || 0,
        samples: 1,
        liked: !!s2.liked,
        repeat: !!(last3 && last3.videoId === s2.videoId && s2.ts - last3.endedAt < o.repeatWindowMs),
        context: s2.context || null
      };
    }
    function finalize(reason, ts) {
      if (!cur) return null;
      const c = cur;
      cur = null;
      const dur = c.duration || c.meta?.durationSec || 0;
      if (c.samples < o.minSamples && c.listened < 1) return null;
      const pct3 = dur ? Math.min(1, c.listened / dur) : 0;
      const reachedEnd = dur ? c.maxPos >= dur - o.endSlackSec : false;
      const completed = pct3 >= o.completePct || reachedEnd && pct3 >= 0.5 || reason === "ended";
      const skipped = !completed && (reason === "change" || reason === "skip");
      const meta = c.meta || {};
      const rec = {
        id: `${c.startedAt}-${c.videoId}`,
        videoId: c.videoId,
        title: meta.title || "",
        artists: meta.artists || [],
        artistKeys: (meta.artists || []).map(artistKey).filter(Boolean),
        album: meta.album || null,
        year: meta.year ?? null,
        startedAt: c.startedAt,
        endedAt: ts,
        listenedSec: Math.round(c.listened * 10) / 10,
        durationSec: dur ? Math.round(dur) : null,
        percent: Math.round(pct3 * 1e3) / 1e3,
        completed,
        skipped,
        quickSkip: skipped && c.listened < o.quickSkipSec,
        skipAtSec: skipped ? Math.round(c.lastPos) : null,
        skipAtPct: skipped && dur ? Math.round(c.lastPos / dur * 1e3) / 1e3 : null,
        repeat: c.repeat,
        liked: c.liked,
        reason,
        context: c.context
      };
      last3 = { videoId: rec.videoId, endedAt: ts };
      return rec;
    }
    return {
      get current() {
        return cur;
      },
      // s = { ts, videoId, pos, dur, playing, ad, liked, rate, meta, context }
      sample(s2) {
        const out = [];
        if (!s2 || !s2.videoId || s2.ad) return out;
        if (cur && cur.videoId !== s2.videoId) {
          const r = finalize("change", s2.ts);
          if (r) out.push(r);
        }
        if (!cur) {
          start(s2);
          return out;
        }
        if (cur.duration && s2.pos < 3 && cur.maxPos >= cur.duration - o.endSlackSec && s2.playing) {
          const r = finalize("ended", s2.ts);
          if (r) out.push(r);
          last3 = { videoId: s2.videoId, endedAt: s2.ts };
          start(s2);
          return out;
        }
        const wall = Math.max(0, (s2.ts - cur.lastTs) / 1e3);
        const allowed = wall * (s2.rate || 1) + 2;
        const delta = s2.pos - cur.lastPos;
        if (s2.playing && delta > 0 && delta <= allowed) cur.listened += delta;
        cur.lastPos = s2.pos;
        cur.lastTs = s2.ts;
        cur.maxPos = Math.max(cur.maxPos, s2.pos);
        cur.samples++;
        if (s2.dur) cur.duration = s2.dur;
        if (s2.liked) cur.liked = true;
        if (s2.meta && (!cur.meta || !cur.meta.artists?.length)) cur.meta = s2.meta;
        return out;
      },
      // ende des songs laut player, seitenwechsel oder schliessen
      finish(reason, ts) {
        const r = finalize(reason, ts);
        return r ? [r] : [];
      }
    };
  }

  // src/features/music/history.js
  var autoSkipped = /* @__PURE__ */ new Map();
  var historyFeature = {
    id: "m.history",
    site: "music",
    label: "Hörverlauf & Geschmacksprofil",
    group: "Hören",
    description: "Merkt sich lokal, was du wie lange hörst, überspringst oder likest. Grundlage für Empfehlungen und Statistik. Pausieren, löschen und exportieren im Tab „Verlauf & Daten“",
    stability: "hoch",
    settings: {},
    setup(ctx) {
      const tracker = createTracker();
      const stats2 = { samples: 0, saved: 0, dropped: 0, lastSampleAt: 0, lastSaved: null, lastError: null, lastVideo: null };
      let pausedSince = 0;
      const save3 = async (records2) => {
        for (const rec of records2) {
          const auto = autoSkipped.get(rec.videoId);
          if (auto && Date.now() - auto < 10 * 60 * 1e3) {
            autoSkipped.delete(rec.videoId);
            stats2.dropped++;
            continue;
          }
          try {
            rec.device ||= deviceId();
            if (await music.history.add(rec)) {
              stats2.saved++;
              stats2.lastSaved = { title: rec.title, percent: rec.percent, skipped: rec.skipped, completed: rec.completed, at: rec.endedAt };
            } else {
              stats2.dropped++;
            }
          } catch (e) {
            stats2.lastError = e.message;
            ctx.log.warn("music history speichern", e);
          }
        }
      };
      const tick2 = () => {
        const t = currentTrack();
        const now = Date.now();
        if (!t) return;
        stats2.samples++;
        stats2.lastSampleAt = now;
        stats2.lastVideo = t.videoId;
        if (!t.playing) {
          pausedSince ||= now;
          if (now - pausedSince > 30 * 60 * 1e3 && tracker.current) save3(tracker.finish("pause", now));
        } else {
          pausedSince = 0;
        }
        const session = music.session();
        const meta = { title: t.title, artists: t.artists, album: t.album, year: t.year, durationSec: t.durationSec };
        const out = tracker.sample({ ts: now, videoId: t.videoId, pos: t.pos, dur: t.dur, playing: t.playing, ad: t.ad, liked: t.liked, rate: t.rate, meta, context: { page: ctx.nav.page, playlistId: ctx.nav.playlistId || null, session: session?.presetId || null, videoType: t.videoType } });
        if (out.length) save3(out);
      };
      const timer3 = setInterval(tick2, 1e3);
      const offHide = listen(window, "pagehide", () => save3(tracker.finish("close", Date.now())));
      scheduleRetention();
      const daily = setInterval(scheduleRetention, 6 * 3600 * 1e3);
      tick2();
      return {
        stats: stats2,
        tracker,
        dispose() {
          clearInterval(timer3);
          clearInterval(daily);
          offHide();
          save3(tracker.finish("close", Date.now()));
        },
        health() {
          const p = music.prefs();
          if (p.history.paused) return { status: "warn", detail: "Hörverlauf pausiert" };
          if (stats2.lastError) return { status: "fail", detail: `Speichern fehlgeschlagen: ${stats2.lastError}` };
          if (!stats2.lastVideo) return { status: "skip", detail: "Noch kein Titel erkannt" };
          const cur = tracker.current;
          return { status: "ok", detail: `${cur ? `läuft: ${cur.meta?.title || cur.videoId} · ${Math.round(cur.listened)} s gehört` : "bereit"} · ${stats2.saved} gespeichert in dieser Sitzung` };
        }
      };
    }
  };

  // src/core/pageData.js
  function createPageLoader({ extract, cache: cache5, minIntervalMs = 1800, maxAgeMs = 24 * 3600 * 1e3 }) {
    const stats2 = { requests: 0, cacheHits: 0, errors: 0, lastError: null, lastUrl: null, lastAt: 0, lastMs: 0, queued: 0, disabled: false };
    const inflight = /* @__PURE__ */ new Map();
    let chain = Promise.resolve();
    let nextAllowed = 0;
    let stopped = false;
    async function fetchParsed(path) {
      const wait = nextAllowed - Date.now();
      if (wait > 0) await sleep(wait);
      if (stopped) throw new Error("loader gestoppt");
      nextAllowed = Date.now() + minIntervalMs;
      const t0 = performance.now();
      stats2.requests++;
      stats2.lastUrl = path;
      const res = await fetch(path, { credentials: "include", headers: { accept: "text/html" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      const parsed = extract(html);
      stats2.lastMs = Math.round(performance.now() - t0);
      stats2.lastAt = Date.now();
      if (!parsed) throw new Error("keine seitendaten im html");
      return parsed;
    }
    async function load5(path, { maxAge = maxAgeMs, force = false, cacheOnly = false, transform = (x) => x } = {}) {
      const key2 = `page:${path}`;
      if (!force && cache5) {
        try {
          const hit = await cache5.get(key2);
          if (hit && (cacheOnly || Date.now() - hit.ts < maxAge)) {
            stats2.cacheHits++;
            return hit.value;
          }
        } catch {
        }
      }
      if (cacheOnly) throw new Error("nicht im cache");
      if (stats2.disabled) throw new Error("hintergrund laden deaktiviert");
      if (inflight.has(key2)) return inflight.get(key2);
      stats2.queued++;
      const p = chain = chain.then(async () => {
        try {
          const value = transform(await fetchParsed(path));
          if (cache5) await cache5.set(key2, value).catch(() => {
          });
          return value;
        } catch (e) {
          stats2.errors++;
          stats2.lastError = `${path}: ${e.message}`;
          log.warn("pageData", stats2.lastError);
          throw e;
        } finally {
          stats2.queued--;
          inflight.delete(key2);
        }
      });
      inflight.set(key2, p);
      chain = p.catch(() => {
      });
      return p;
    }
    return {
      stats: stats2,
      load: load5,
      stop() {
        stopped = true;
      }
    };
  }

  // src/features/music/data/catalog.js
  var HOUR = 3600 * 1e3;
  var cache3 = {
    async get(key2) {
      const r = await musicDb().get("cache", key2);
      return r ? { value: r.value, ts: r.ts } : null;
    },
    set(key2, value) {
      return musicDb().put("cache", { key: key2, value, ts: Date.now() });
    }
  };
  var loader = createPageLoader({ extract: mainData, cache: cache3, minIntervalMs: 2e3, maxAgeMs: 12 * HOUR });
  var catalog = {
    stats: loader.stats,
    artist(id, opts = {}) {
      return loader.load(`/channel/${encodeURIComponent(id)}`, { maxAge: 24 * HOUR, ...opts, transform: (m) => parseArtistPage(m.data, id) });
    },
    album(browseId, opts = {}) {
      return loader.load(`/browse/${encodeURIComponent(browseId)}`, { maxAge: 7 * 24 * HOUR, ...opts, transform: (m) => parseCollectionPage(m.data, { ...m.params, browseId }) });
    },
    playlist(id, opts = {}) {
      return loader.load(`/playlist?list=${encodeURIComponent(id)}`, { maxAge: 12 * HOUR, ...opts, transform: (m) => parseCollectionPage(m.data, { ...m.params, browseId: `VL${id}` }) });
    },
    search(query, opts = {}) {
      return loader.load(`/search?q=${encodeURIComponent(query)}`, { maxAge: 24 * HOUR, ...opts, transform: (m) => parseSearchPage(m.data) });
    },
    moods(opts = {}) {
      return loader.load("/moods_and_genres", { maxAge: 7 * 24 * HOUR, ...opts, transform: (m) => parseMoodsPage(m.data) });
    },
    async clearCache() {
      await musicDb().clear("cache");
    },
    async cacheInfo() {
      const db3 = musicDb();
      const count = await db3.count("cache").catch(() => 0);
      const newest = await db3.latest("cache", "ts", 1).catch(() => []);
      return { count, newest: newest[0]?.ts || 0 };
    }
  };

  // src/features/music/ytxQueue.js
  var KEY5 = "ytx.music.queue";
  var listeners2 = /* @__PURE__ */ new Set();
  var q = load3();
  var timer2 = null;
  var prev = null;
  var lastJumpAt = 0;
  function load3() {
    try {
      const v = JSON.parse(sessionStorage.getItem(KEY5) || "null");
      if (v && Array.isArray(v.items)) return v;
    } catch {
    }
    return { items: [], index: -1, active: false, title: "", note: "" };
  }
  function save() {
    try {
      sessionStorage.setItem(KEY5, JSON.stringify(q));
    } catch {
    }
    for (const fn of listeners2) {
      try {
        fn(q);
      } catch {
      }
    }
  }
  async function jump(i) {
    const rules2 = music.rules();
    while (i < q.items.length && blockReason(q.items[i], rules2)) i++;
    if (i >= q.items.length) {
      q.active = false;
      q.note = "Ende erreicht";
      save();
      stopTimer();
      return false;
    }
    q.index = i;
    q.note = "";
    lastJumpAt = Date.now();
    save();
    const want = q.items[i].videoId;
    const ok = await navigateEndpoint(endpoints.play(want));
    if (!ok) log.warn("ytx queue navigation fehlgeschlagen");
    setTimeout(() => {
      const p = playerApi();
      try {
        if (p && p.getVideoData?.().video_id === want && [-1, 5].includes(p.getPlayerState?.())) p.playVideo?.();
      } catch {
      }
    }, 3e3);
    return ok;
  }
  function tick() {
    if (!q.active) return stopTimer();
    const t = currentTrack();
    if (!t || t.ad) return;
    const want = q.items[q.index];
    const now = Date.now();
    if (!want) return;
    if (t.videoId === want.videoId || t.counterpartVideoId === want.videoId) {
      if (t.playing && t.dur > 5 && t.pos >= t.dur - 1.2 && now - lastJumpAt > 5e3) jump(q.index + 1);
    } else if (now - lastJumpAt > 8e3) {
      const next = q.items.findIndex((x, i) => i > q.index && (x.videoId === t.videoId || x.videoId === t.counterpartVideoId));
      if (next > 0) {
        q.index = next;
        save();
      } else if (prev && (prev.videoId === want.videoId || prev.counterpartVideoId === want.videoId) && prev.dur && prev.pos >= prev.dur - 6) {
        jump(q.index + 1);
      } else if (prev && prev.videoId !== t.videoId) {
        q.active = false;
        q.note = "Angehalten, weil du etwas anderes gewählt hast";
        save();
      }
    }
    prev = { videoId: t.videoId, counterpartVideoId: t.counterpartVideoId, pos: t.pos, dur: t.dur };
  }
  function startTimer() {
    if (!timer2) timer2 = setInterval(tick, 500);
  }
  function stopTimer() {
    clearInterval(timer2);
    timer2 = null;
  }
  var ytxQueue = {
    get state() {
      return q;
    },
    on(fn) {
      listeners2.add(fn);
      return () => listeners2.delete(fn);
    },
    async play(items, { start = 0, title: title2 = "" } = {}) {
      q = { items: items.map((x) => ({ videoId: x.videoId, title: x.title, artists: x.artists || [], album: x.album || null, durationSec: x.durationSec || null, thumbnail: x.thumbnail || "", reasons: x.reasons || [] })), index: -1, active: true, title: title2, note: "" };
      prev = null;
      startTimer();
      return jump(start);
    },
    jumpTo(i) {
      q.active = true;
      startTimer();
      return jump(i);
    },
    resume() {
      if (!q.items.length) return;
      q.active = true;
      q.note = "";
      save();
      startTimer();
    },
    stop() {
      q.active = false;
      q.note = "Gestoppt";
      save();
      stopTimer();
    },
    clear() {
      q = { items: [], index: -1, active: false, title: "", note: "" };
      save();
      stopTimer();
    },
    remaining() {
      return q.items.slice(q.index + 1).reduce((s2, x) => s2 + (x.durationSec || 0), 0);
    }
  };
  if (q.active) startTimer();
  onDispose(stopTimer);

  // src/features/music/ui.js
  var PAGE_CSS = `
.ytx-m-iconbtn { all: initial; visibility: inherit; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; min-width: 36px; height: 36px; padding: 0 8px; border-radius: 18px; cursor: pointer; user-select: none;
  font: 500 18px/1 Roboto, Arial, sans-serif; color: var(--ytmusic-text-primary, #fff); background: transparent; flex: none; }
.ytx-m-iconbtn:hover { color: var(--ytmusic-text-primary, #fff); background: rgba(255,255,255,.1); }
.ytx-m-iconbtn[aria-pressed="true"] { color: #ffc83d; }
.ytx-m-iconbtn .ytx-m-ico { display: inline-flex; }
.ytx-m-iconbtn .ytx-m-lbl { font-size: 13px; margin-left: 6px; }
.ytx-m-pill { all: initial; visibility: inherit; box-sizing: border-box; display: inline-flex; align-items: center; gap: 6px; height: 36px; padding: 0 14px; border-radius: 18px; cursor: pointer; user-select: none; white-space: nowrap;
  font: 500 14px/36px Roboto, Arial, sans-serif; color: var(--ytmusic-text-primary, #fff); background: rgba(255,255,255,.1); }
.ytx-m-pill:hover { background: rgba(255,255,255,.2); }
.ytx-m-pill[data-badge]:after { content: attr(data-badge); margin-left: 2px; min-width: 18px; height: 18px; padding: 0 5px; border-radius: 9px; box-sizing: border-box; font-size: 11px; line-height: 18px; text-align: center; color: #fff; background: #e53935; }
/* eigene regale stehen auf derselben inhaltsbreite wie youtubes regale */
.ytx-m-shelf { box-sizing: border-box; width: 100%; max-width: var(--ytmusic-content-width, 100%); margin-left: auto !important; margin-right: auto !important; }
.ytx-m-chips { display: flex; flex-wrap: wrap; gap: 8px; padding: 4px 0 14px; scrollbar-width: none; }
.ytx-m-chips::-webkit-scrollbar { display: none; }
.ytx-m-chip { all: initial; visibility: inherit; box-sizing: border-box; flex: none; height: 32px; padding: 0 12px; border-radius: 8px; cursor: pointer; user-select: none; white-space: nowrap;
  font: 500 14px/32px Roboto, Arial, sans-serif; color: var(--ytmusic-text-primary, #fff); background: rgba(255,255,255,.1); }
.ytx-m-chip:hover { background: rgba(255,255,255,.2); }
.ytx-m-chip[aria-pressed="true"] { color: #000; background: var(--ytmusic-text-primary, #fff); }
.ytx-m-chip.ghost { background: transparent; box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); }
/* mediathek reiter scrollen mit der seite weg statt oben ueber dem inhalt zu kleben */
html[data-ytx-page="library"] ytmusic-tabs { position: relative !important; top: auto !important; }
.ytx-m-pick { margin: -6px 0 8px; padding: 12px 12px 0; border-radius: 12px; background: rgba(255,255,255,.05); }
.ytx-m-pick .ytx-m-chips { align-items: center; padding-bottom: 12px; }
.ytx-m-pick-label { all: initial; visibility: inherit; flex: none; min-width: 96px; font: 400 13px/32px Roboto, Arial, sans-serif; color: var(--ytmusic-text-secondary, #aaa); }
.ytx-m-input { all: initial; visibility: inherit; box-sizing: border-box; flex: none; width: 200px; height: 32px; padding: 0 12px; border-radius: 8px; font: 400 14px/32px Roboto, Arial, sans-serif;
  color: var(--ytmusic-text-primary, #fff); background: rgba(255,255,255,.1); }
.ytx-m-input:focus { box-shadow: inset 0 0 0 1px var(--ytmusic-text-primary, #fff); }
.ytx-m-spin > span:first-child { display: inline-block; animation: ytx-m-spin 1s linear infinite; }
@keyframes ytx-m-spin { to { transform: rotate(360deg); } }
html[data-ytx-mchips-off][data-ytx-page="home"] ytmusic-browse-response:not([hidden]) ytmusic-section-list-renderer > #header ytmusic-chip-cloud-renderer { display: none !important; }
.ytx-m-info { all: initial; visibility: inherit; display: block; padding: 6px 16px; font: 400 12px/1.4 Roboto, Arial, sans-serif; color: var(--ytmusic-text-secondary, #aaa); }
.ytx-m-info b { font-weight: 500; color: var(--ytmusic-text-primary, #fff); }
/* markierung in der warteschlange: eine farbe fuer alle gruende, nur so breit wie der text, auch wenn youtube die zeile als raster baut */
.ytx-m-mark { all: initial; display: inline-block; width: max-content; max-width: 100%; justify-self: start; align-self: flex-start; flex: none; margin: 0 6px 0 0; padding: 0 5px; border-radius: 4px; visibility: inherit;
  font: 500 10px/13px Roboto, Arial, sans-serif; color: var(--ytmusic-text-secondary, #aaa); border: 1px solid currentColor; opacity: .8; vertical-align: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
ytmusic-player-queue-item[data-ytx-skip] { opacity: .55; }
ytmusic-player-queue-item[data-ytx-skip]:hover { opacity: 1; }
.ytx-m-bar-btns { display: inline-flex; align-items: center; gap: 2px; margin: 0 4px; }
/* handy player ansicht: knoepfe rechts neben titel und kuenstler */
ytmusic-player-controls .content-info-wrapper { position: relative; padding-right: 120px; box-sizing: border-box; }
ytmusic-player-controls .content-info-wrapper > [data-ytx-mount] { position: absolute; right: 0; top: 50%; transform: translateY(-50%); }
ytmusic-player-controls .content-info-wrapper > [data-ytx-mount="m.sleep.bar"] { right: 40px; }
/* der farbverlauf ist hoeher als sein bild, die wiederholung zeigte als dunklen balken den anfang nochmal */
.background-gradient { background-size: 100% 100% !important; background-repeat: no-repeat !important; }
/* mit dem ytx favorit knopf ist die knopfzeile breiter als die spalte, umbrechen statt links abschneiden */
ytmusic-responsive-header-renderer .action-buttons { flex-wrap: wrap !important; justify-content: center !important; row-gap: 8px; }
/* album und playlist kopf: youtube klebt ihn mit hoehe 0 fest, dadurch rutscht er am listenende mit nach unten */
/* erst ab 1150px stehen kopf und liste nebeneinander, darunter wuerde er die titel verdecken */
@media (min-width: 1150px) {
  ytmusic-two-column-browse-results-renderer > #primary { position: sticky !important; top: calc(var(--ytmusic-nav-bar-height, 64px) + 16px) !important; align-self: flex-start !important; height: auto !important; }
  ytmusic-two-column-browse-results-renderer > #primary ytmusic-responsive-header-renderer > :first-child { margin-top: 0 !important; }
}
/* quer ist das handy breiter als 600px, dort zaehlt die geringe hoehe */
@media (max-width: 600px), (pointer: coarse) and (max-height: 500px) {
  /* handy: das bunte titelbild oben laeuft sanft aus statt mit harter kante zu enden */
  ytmusic-fullbleed-thumbnail-renderer { display: none !important; }
  /* diese ebene deckt auf dem handy die titelbilder der karten komplett ab */
  .image-wrapper ytmusic-background-overlay-renderer { display: none !important; }
  /* playerleiste nimmt wie in der music app die farbe des titels an */
  ytmusic-app-layout #player-bar-background { background: transparent !important; }
  ytmusic-player-bar { background: color-mix(in srgb, var(--ytx-tint, #212121) 78%, #000) !important; }
  ytmusic-nav-bar a.app-install-link { display: none !important; }
  /* stern, mond und warteschlangen info gehoeren zum player, bei geschlossenem player nicht in die seite ragen lassen */
  ytmusic-app-layout:is([player-ui-state="PLAYER_BAR_ONLY"], [player-ui-state="INACTIVE"]) ytmusic-player-page [data-ytx-mount] { display: none !important; }
  ytmusic-nav-bar [data-ytx-mount="m.hub.button"] { display: none !important; }
  ytmusic-nav-bar [data-ytx-mount="top.ytx"] { margin: 0 2px !important; padding: 0 7px !important; }
  .ytx-m-shelf { max-width: none; padding-inline: 16px; }
  .ytx-m-chips { flex-wrap: nowrap; overflow-x: auto; }
}
`;
  var imgTries = /* @__PURE__ */ new WeakMap();
  function thumbUrl(img) {
    let el = img.closest("ytmusic-thumbnail-renderer, yt-img-shadow");
    for (let i = 0; el && i < 3; i++, el = el.parentElement) {
      const d = dataOf(el);
      const list = d?.thumbnail?.thumbnails || d?.thumbnails || d?.musicThumbnailRenderer?.thumbnail?.thumbnails;
      if (list?.length) return list[list.length - 1].url;
    }
    if (img.closest("ytmusic-player-bar")) {
      const art = navigator.mediaSession?.metadata?.artwork;
      if (art?.length) return art[art.length - 1].src;
    }
    return "";
  }
  function fixImages() {
    for (const img of document.querySelectorAll("ytmusic-app img")) {
      if (img.closest("[data-ytx-own]")) continue;
      const tries = imgTries.get(img) || 0;
      if (tries >= 3) continue;
      const src2 = img.getAttribute("src") || "";
      if (!src2 || src2.startsWith("data:")) {
        const r = img.getBoundingClientRect();
        const inBar = !!img.closest("ytmusic-player-bar");
        if (!inBar && (r.width < 8 || r.bottom < -200 || r.top > innerHeight + 400)) continue;
        const url = thumbUrl(img);
        if (!url) continue;
        imgTries.set(img, tries + 1);
        img.src = url;
      } else if (img.complete && img.naturalWidth === 0) {
        imgTries.set(img, tries + 1);
        img.removeAttribute("src");
        setTimeout(() => img.src = src2, 50);
      }
    }
  }
  function syncTint() {
    const g = document.querySelector(".background-gradient");
    if (!g) return;
    const all = getComputedStyle(g).backgroundImage.match(/rgba?\([^)]*\)/g);
    const c = all?.[all.length - 1];
    if (c && document.documentElement.style.getPropertyValue("--ytx-tint") !== c) document.documentElement.style.setProperty("--ytx-tint", c);
  }
  function initMusicUiCss() {
    setCss("music.ui", PAGE_CSS);
    const t = setInterval(syncTint, 1500);
    const ti = setInterval(fixImages, 2e3);
    onDispose(() => clearInterval(ti));
    onDispose(() => clearInterval(t));
  }
  function iconButton({ icon: icon2, label, title: title2, pressed, onClick }) {
    const b = h("button", { type: "button", class: "ytx-m-iconbtn", title: title2 || label || "", "aria-pressed": pressed == null ? void 0 : String(!!pressed) }, h("span", { class: "ytx-m-ico" }, hasIcon(icon2) ? icon(icon2, 22) : icon2), label && h("span", { class: "ytx-m-lbl", text: label }));
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick?.(e, b);
    });
    return b;
  }
  function pill({ label, title: title2, onClick }) {
    const b = h("button", { type: "button", class: "ytx-m-pill", title: title2 || label, text: label });
    b.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick?.(e, b);
    });
    return b;
  }
  var DRAWER_CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.wrap { position: fixed; z-index: 2200; top: 64px; right: 0; bottom: 72px; width: min(520px, 100vw); display: flex; flex-direction: column;
  font: 400 14px/1.4 Roboto, Arial, sans-serif; color: var(--ytmusic-text-primary, #fff); background: var(--ytx-m-bg, #121212); border-left: 1px solid rgba(255,255,255,.1); box-shadow: -8px 0 32px rgba(0,0,0,.45); }
.wrap[hidden] { display: none; }
header { display: flex; align-items: center; gap: 8px; padding: 14px 8px 8px 16px; }
header h2 { flex: 1; margin: 0; font-size: 20px; font-weight: 700; }
.tabs { flex: none; display: flex; gap: 8px; padding: 0 16px 10px; overflow-x: auto; scrollbar-width: none; }
.tab { flex: none; white-space: nowrap; }
.tab, .chip { border: 0; cursor: pointer; padding: 7px 12px; border-radius: 8px; font: 500 13px/1.3 inherit; font-family: inherit; color: var(--ytmusic-text-primary, #fff); background: rgba(255,255,255,.08); }
.tab:hover, .chip:hover { background: rgba(255,255,255,.16); }
.tab[aria-selected="true"], .chip[aria-pressed="true"] { color: #000; background: #fff; }
.tools { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 4px 14px 8px; border-bottom: 1px solid rgba(255,255,255,.08); }
.tools label { display: flex; align-items: center; gap: 6px; font-size: 12px; color: var(--ytmusic-text-secondary, #aaa); }
.tools input[type=range] { width: 130px; accent-color: #fff; }
.tools select, .tools input[type=search] { font: inherit; font-size: 12px; padding: 4px 8px; border-radius: 8px; border: 1px solid rgba(255,255,255,.15); color: inherit; background: rgba(255,255,255,.06); }
.tools select option, .tools select optgroup { color: #000; }
main { flex: 1; overflow: auto; padding: 6px 6px 16px; }
.status { padding: 8px 10px; font-size: 12px; color: var(--ytmusic-text-secondary, #aaa); }
.status.err { color: #ff8a80; }
.row { display: grid; grid-template-columns: 44px 1fr auto; gap: 10px; align-items: center; padding: 6px 8px; border-radius: 8px; }
.row:hover { background: rgba(255,255,255,.06); }
.row img, .row .ph { width: 44px; height: 44px; border-radius: 4px; object-fit: cover; background: rgba(255,255,255,.08); }
.row .t { min-width: 0; }
.row .title { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-weight: 500; }
.row .sub { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font-size: 12px; color: var(--ytmusic-text-secondary, #aaa); }
.reasons { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 3px; }
.reason { font-size: 11px; padding: 2px 7px; border-radius: 4px; color: var(--ytmusic-text-secondary, #bbb); background: rgba(255,255,255,.07); }
.acts { display: flex; gap: 2px; opacity: .55; }
.row:hover .acts { opacity: 1; }
@media (hover: none) { .acts { opacity: 1; } .ib { width: 38px; height: 38px; } .tab, .chip { padding: 8px 12px; font-size: 13px; } }
.ib { display: inline-flex; align-items: center; justify-content: center; padding: 0; border: 0; cursor: pointer; width: 30px; height: 30px; border-radius: 15px; font-size: 15px; color: inherit; background: transparent; }
.ib:hover { background: rgba(255,255,255,.12); }
.btn { border: 0; cursor: pointer; padding: 6px 12px; border-radius: 16px; font: 500 12px/1.3 inherit; font-family: inherit; color: #000; background: #fff; }
.btn.sec { color: inherit; background: rgba(255,255,255,.1); }
.btn:disabled { opacity: .5; cursor: default; }
.menu { position: fixed; z-index: 10; min-width: 200px; padding: 6px 0; border-radius: 10px; background: #282828; box-shadow: 0 6px 24px rgba(0,0,0,.5); }
.menu button { display: block; width: 100%; padding: 7px 14px; border: 0; text-align: left; font: inherit; color: inherit; background: none; cursor: pointer; }
.menu button:hover { background: rgba(255,255,255,.08); }
.section-title { padding: 16px 10px 6px; font-size: 16px; font-weight: 700; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 10px; padding: 4px 8px; }
.card { cursor: pointer; min-width: 0; }
.card img { width: 100%; aspect-ratio: 1; border-radius: 6px; object-fit: cover; background: rgba(255,255,255,.08); }
.card .title { font-size: 12px; font-weight: 500; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.card .sub { font-size: 11px; color: var(--ytmusic-text-secondary, #aaa); overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.new { color: #ffc83d; }
@media (max-width: 600px) {
  .wrap { z-index: 2350; left: 0; right: 0; top: 6vh; bottom: 0; width: auto; border: 0; border-radius: 24px 24px 0 0; box-shadow: 0 0 0 100vmax rgba(0,0,0,.6); }
  .ib { width: 44px !important; height: 44px !important; border-radius: 22px; }
  .row img, .row .ph { width: 48px; height: 48px; border-radius: 6px; }
}
`;
  function createDrawer({ title: title2, onClose }) {
    const host2 = h("ytx-music-drawer", { "data-ytx-own": "" });
    const shadow = host2.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = DRAWER_CSS;
    const heading = h("h2", { text: title2 });
    const close = h("button", { class: "ib", title: "Schließen", "aria-label": "Schließen" }, icon("close", 20));
    const tabs = h("div", { class: "tabs" });
    const tools = h("div", { class: "tools" });
    const main = h("main");
    const wrap = h("div", { class: "wrap", hidden: true }, h("header", null, heading, close), tabs, tools, main);
    shadow.append(style, wrap);
    close.addEventListener("click", () => api.close());
    for (const type of ["keydown", "keyup", "keypress"]) listen(shadow, type, (e) => {
      if (e.key === "Escape" && type === "keydown") api.close();
      e.stopPropagation();
    });
    let menu = null;
    const closeMenu2 = () => {
      menu?.remove();
      menu = null;
    };
    listen(shadow, "click", (e) => {
      if (menu && !menu.contains(e.composedPath()[0])) closeMenu2();
    });
    const api = {
      host: host2,
      shadow,
      tabs,
      tools,
      main,
      setTitle: (t) => heading.textContent = t,
      get isOpen() {
        return !wrap.hidden;
      },
      open() {
        if (!host2.isConnected) document.documentElement.append(host2);
        wrap.hidden = false;
      },
      close() {
        wrap.hidden = true;
        closeMenu2();
        onClose?.();
      },
      toggle() {
        wrap.hidden ? api.open() : api.close();
      },
      menu(anchor, items) {
        closeMenu2();
        const r = anchor.getBoundingClientRect();
        menu = h("div", { class: "menu" });
        for (const [label, fn] of items) {
          const b = h("button", { type: "button", text: label });
          b.addEventListener("click", (e) => {
            e.stopPropagation();
            closeMenu2();
            fn();
          });
          menu.append(b);
        }
        wrap.append(menu);
        const w = 220;
        menu.style.left = `${Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w))}px`;
        menu.style.top = `${Math.min(window.innerHeight - 260, r.bottom + 4)}px`;
      }
    };
    onDispose(() => host2.remove());
    return api;
  }
  function artistNames(t) {
    return (t.artists || []).map((a) => a.name).join(", ");
  }
  function trackRow(item, { explain = true, onPlay, onMenu, extra } = {}) {
    const img = item.thumbnail ? h("img", { src: item.thumbnail, loading: "lazy", alt: "" }) : h("div", { class: "ph" });
    const sub = [artistNames(item), item.album?.name, item.durationSec ? formatDuration(item.durationSec) : null].filter(Boolean).join(" · ");
    const reasons = explain && item.reasons?.length ? h("div", { class: "reasons" }, ...item.reasons.slice(0, 4).map((r) => h("span", { class: "reason", text: r }))) : null;
    const play = h("button", { class: "ib", title: "Abspielen" }, icon("play", 22));
    const more = h("button", { class: "ib", title: "Feedback und mehr" }, icon("more", 22));
    play.addEventListener("click", (e) => {
      e.stopPropagation();
      onPlay?.(item);
    });
    more.addEventListener("click", (e) => {
      e.stopPropagation();
      onMenu?.(item, more);
    });
    const row2 = h("div", { class: "row" }, img, h("div", { class: "t" }, h("div", { class: "title", text: item.title || item.videoId }), h("div", { class: "sub", text: sub }), reasons, extra), h("div", { class: "acts" }, play, more));
    row2.addEventListener("dblclick", () => onPlay?.(item));
    return row2;
  }

  // src/features/music/favorites.js
  function pageSubject() {
    const b = currentBrowse();
    if (!b) return null;
    const id = b.browseId;
    if (/^UC[\w-]{22}$/.test(id)) {
      const a = parseArtistPage(b.response, id);
      return a.name ? { type: "artist", id, name: a.name, thumbnail: a.thumbnail || "" } : null;
    }
    if (/^MPREb_/.test(id)) {
      const c = parseCollectionPage(b.response, { browseId: id });
      return c.title ? { type: "album", id, name: c.title, artists: c.artists } : null;
    }
    if (/^VL/.test(id)) {
      const c = parseCollectionPage(b.response, { browseId: id });
      return c.title ? { type: "playlist", id: id.replace(/^VL/, ""), name: c.title } : null;
    }
    return null;
  }
  var TYPE_LABEL = { song: "Song", artist: "Künstler", album: "Album", playlist: "Playlist" };
  var LIB_TYPES = [["all", "Alle"], ["artist", "Künstler"], ["song", "Songs"], ["album", "Alben"], ["playlist", "Playlists"]];
  var C4 = { primary: "var(--ytmusic-text-primary, #fff)", secondary: "var(--ytmusic-text-secondary, #aaa)" };
  function openFav(f) {
    if (f.type === "artist") navigateEndpoint(endpoints.browse(f.id, null, "ARTIST"));
    else if (f.type === "song") navigateEndpoint(endpoints.radio(f.id));
    else if (f.type === "album") navigateEndpoint(endpoints.browse(f.id, null, "ALBUM"));
    else if (f.type === "playlist") navigateEndpoint(endpoints.browse(`VL${f.id}`, null, "PLAYLIST"));
  }
  function favCard(f) {
    const round2 = f.type === "artist";
    const sub = f.type === "artist" ? "Künstler" : [TYPE_LABEL[f.type], (f.artists || []).map((a) => a.name).join(", ")].filter(Boolean).join(" · ");
    const img = f.thumbnail ? h("img", { src: f.thumbnail, loading: "lazy", alt: "", style: { width: "150px", height: "150px", borderRadius: round2 ? "50%" : "4px", objectFit: "cover", background: "rgba(255,255,255,.08)" } }) : h("div", { text: (f.name || "?").slice(0, 1).toUpperCase(), style: { width: "150px", height: "150px", borderRadius: round2 ? "50%" : "4px", background: "rgba(255,255,255,.08)", display: "flex", alignItems: "center", justifyContent: "center", font: "500 48px Roboto, Arial, sans-serif", color: C4.secondary } });
    const card = h(
      "div",
      { title: f.name, style: { flex: "none", width: "150px", cursor: "pointer", color: C4.primary, font: "400 13px/1.35 Roboto, Arial, sans-serif", textAlign: round2 ? "center" : "left" } },
      img,
      h("div", { text: `${(f.weight ?? 1) > 1 ? "★ " : ""}${f.name || f.id}`, style: { marginTop: "6px", fontWeight: "500", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } }),
      h("div", { text: sub, style: { color: C4.secondary, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } })
    );
    card.addEventListener("click", (e) => {
      e.preventDefault();
      openFav(f);
    });
    return card;
  }
  var triedImages = /* @__PURE__ */ new Set();
  async function fillArtistImages(list, node) {
    let fetched = 0;
    for (const f of list) {
      if (f.type !== "artist" || f.thumbnail || !f.id || triedImages.has(f.id)) continue;
      triedImages.add(f.id);
      let page = await catalog.artist(f.id, { cacheOnly: true }).catch(() => null);
      if (!page?.thumbnail && fetched < 8) {
        fetched++;
        page = await catalog.artist(f.id).catch(() => null);
      }
      if (!page?.thumbnail) continue;
      f.thumbnail = page.thumbnail;
      await music.db().put("favorites", { ...f }).catch(() => {
      });
      node.__dirty = true;
    }
  }
  async function drawLibrary(node, ctx) {
    if (node.__at && Date.now() - node.__at < 30 * 1e3) return;
    node.__at = Date.now();
    const all = (await music.favorites.all().catch(() => [])).sort((a, b) => (b.weight ?? 1) - (a.weight ?? 1) || (b.addedAt || 0) - (a.addedAt || 0));
    const type = ctx.state.get("m.fav.libType", "all");
    const list = all.filter((f) => type === "all" || f.type === type);
    const title2 = h("div", { style: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px", margin: "8px 0 12px" } }, h("div", { text: "Deine Favoriten (ytx)", style: { font: "700 24px/1.3 Roboto, Arial, sans-serif", color: C4.primary, marginRight: "8px" } }));
    const songs = all.filter((f) => f.type === "song");
    if (songs.length) title2.append(pill({ label: songs.length === 1 ? "▶ Lieblingssong abspielen" : `▶ ${songs.length} Lieblingssongs abspielen`, onClick: () => ytxQueue.play(songs.map((f) => ({ videoId: f.id, title: f.name, artists: f.artists || [], thumbnail: f.thumbnail || "" })), { title: "Lieblingssongs" }) }));
    title2.append(pill({ label: "Verwalten", title: "Gewichte ändern und Favoriten entfernen im ytx-Panel", onClick: () => {
      const panel = pageWindow.__ytx?.panel;
      panel?.open();
      panel?.select("music");
    } }));
    const chips2 = h("div", { class: "ytx-m-chips" }, ...LIB_TYPES.map(([id, label]) => {
      const n = id === "all" ? all.length : all.filter((f) => f.type === id).length;
      const c = h("button", { type: "button", class: "ytx-m-chip", "aria-pressed": String(type === id), text: `${label} ${n}` });
      c.addEventListener("click", (e) => {
        e.preventDefault();
        ctx.state.set("m.fav.libType", id);
        node.__at = 0;
        drawLibrary(node, ctx);
      });
      return c;
    }));
    if (!all.length) {
      node.replaceChildren(title2, h("div", { text: "Noch keine Favoriten. ★ in der Playerleiste oder auf Künstler-, Album- und Playlist-Seiten antippen, dann stehen sie hier.", style: { color: C4.secondary, font: "400 14px Roboto, Arial, sans-serif" } }));
      return;
    }
    const row2 = h("div", { style: { display: "flex", gap: "16px", overflowX: "auto", paddingBottom: "6px" } }, ...list.map(favCard));
    node.replaceChildren(title2, chips2, list.length ? row2 : h("div", { text: "Keine Favoriten dieser Art.", style: { color: C4.secondary, font: "400 14px Roboto, Arial, sans-serif" } }));
    if (list.some((f) => f.type === "artist" && !f.thumbnail && !triedImages.has(f.id))) {
      await fillArtistImages(list, node);
      if (node.__dirty) {
        node.__dirty = false;
        node.__at = 0;
        drawLibrary(node, ctx);
      }
    }
  }
  var favoritesFeature = {
    id: "m.favorites",
    site: "music",
    label: "Favoriten (★)",
    group: "Hören",
    description: "Stern in der Playerleiste und auf Künstler-, Album- und Playlist-Seiten. Favoriten zählen stärker als Likes und steuern „Für dich“ und Neuerscheinungen",
    stability: "mittel-hoch",
    anchors: ["m.bar.middleButtons", "m.header.buttons"],
    hotkeys: [["music.favorite", "Aktuellen Song favorisieren", "Alt+F"]],
    settings: {
      barButton: { type: "toggle", label: "Stern in der Playerleiste", default: true },
      pageButton: { type: "toggle", label: "Stern auf Künstler/Album/Playlist-Seiten", default: true },
      libraryShelf: { type: "toggle", label: "Regal „Deine Favoriten (ytx)“ in der Mediathek", default: true }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      const state2 = { bar: null, page: null };
      const refreshBar = async (node) => {
        const t = currentTrack();
        if (!t) return;
        const keys = [`song:${t.videoId}`, ...(t.artists || []).filter((a) => a.id).map((a) => `artist:${a.id}`)];
        const cacheKey = keys.join("|");
        if (node.__key === cacheKey && Date.now() - (node.__at || 0) < 4e3) return;
        node.__key = cacheKey;
        node.__at = Date.now();
        const on = await music.favorites.has("song", t.videoId);
        node.setAttribute("aria-pressed", String(on));
        node.title = on ? "Song ist Favorit – klicken für Optionen" : "Favorisieren";
      };
      const barMenu = async (btn2) => {
        const t = currentTrack();
        if (!t) return toast("Kein Titel erkannt");
        const items = [{ title: t.title }];
        const songOn = await music.favorites.has("song", t.videoId);
        items.push({ label: songOn ? "Song nicht mehr favorisieren" : "Song favorisieren", checked: songOn, run: () => toggle2({ type: "song", id: t.videoId, name: t.title, artists: t.artists, thumbnail: t.thumbnail }) });
        for (const a of (t.artists || []).filter((x) => x.id)) {
          const on = await music.favorites.has("artist", a.id);
          items.push({ label: on ? `${a.name} nicht mehr favorisieren` : `${a.name} favorisieren`, checked: on, run: () => toggle2({ type: "artist", id: a.id, name: a.name }) });
        }
        if (t.album?.id) {
          const on = await music.favorites.has("album", t.album.id);
          items.push({ label: on ? "Album nicht mehr favorisieren" : `Album „${t.album.name}“ favorisieren`, checked: on, run: () => toggle2({ type: "album", id: t.album.id, name: t.album.name, artists: t.artists }) });
        }
        items.push({ sep: true }, { label: "Mehr davon", run: () => act("more", t) }, { label: "Weniger davon", run: () => act("less", t) }, { label: "Song ignorieren", run: () => act("ignoreSong", t) });
        if (t.artists?.[0]) items.push({ label: `${t.artists[0].name} blockieren`, run: () => act("blockArtist", t) });
        showMenu(btn2, items);
      };
      const act = async (kind, t) => toast(await music.act(kind, t));
      const toggle2 = async (item) => {
        const on = await music.favorites.toggle(item);
        toast(`${TYPE_LABEL[item.type]} ${on ? "favorisiert" : "entfernt"}: ${item.name}`);
        if (state2.bar?.node) state2.bar.node.__at = 0;
        state2.bar?.refresh();
        state2.page?.refresh();
      };
      state2.bar = ctx.mount({
        id: "m.fav.bar",
        anchor: "m.bar.middleButtons",
        position: "prepend",
        when: () => s2.barButton,
        create: () => iconButton({ icon: "star", title: "Favorisieren", pressed: false, onClick: (e, b) => barMenu(b) }),
        update: (node) => refreshBar(node)
      });
      state2.page = ctx.mount({
        id: "m.fav.page",
        anchor: "m.header.buttons",
        position: "append",
        when: () => s2.pageButton && ["artist", "album", "playlist"].includes(ctx.nav.page),
        create: () => {
          const b = iconButton({
            icon: "star",
            label: "Favorit",
            pressed: false,
            onClick: async () => {
              const subj = pageSubject();
              if (!subj) return toast("Seite noch nicht erkannt");
              await toggle2(subj);
            }
          });
          b.style.marginLeft = "8px";
          return b;
        },
        update: async (node) => {
          const subj = pageSubject();
          if (!subj) return;
          const key2 = `${subj.type}:${subj.id}`;
          if (node.__key === key2 && Date.now() - (node.__at || 0) < 4e3) return;
          node.__key = key2;
          node.__at = Date.now();
          const on = await music.favorites.has(subj.type, subj.id);
          node.setAttribute("aria-pressed", String(on));
          node.querySelector(".ytx-m-lbl").textContent = on ? `${TYPE_LABEL[subj.type]}-Favorit` : "Favorit";
        }
      });
      state2.lib = ctx.mount({
        id: "m.fav.library",
        anchor: "m.browse.top",
        position: "prepend",
        when: () => s2.libraryShelf && ctx.nav.page === "library",
        create: () => h("div", { class: "ytx-m-shelf", style: { margin: "8px 0 28px" } }),
        update: (node) => drawLibrary(node, ctx)
      });
      const off = music.on("favorites", () => {
        if (state2.lib.node) state2.lib.node.__at = 0;
        state2.lib.refresh();
        if (state2.bar.node) state2.bar.node.__at = 0;
        if (state2.page.node) state2.page.node.__at = 0;
        state2.bar.refresh();
        state2.page.refresh();
      });
      ctx.action("music.favorite", async () => {
        const t = currentTrack();
        if (t) await toggle2({ type: "song", id: t.videoId, name: t.title, artists: t.artists, thumbnail: t.thumbnail });
      });
      return {
        update(next) {
          s2 = next;
          state2.bar.refresh();
          state2.page.refresh();
          state2.lib.refresh();
        },
        onVideo() {
          state2.bar.refresh();
        },
        onPage() {
          state2.page.refresh();
          state2.lib.refresh();
        },
        dispose() {
          off();
          state2.bar.destroy();
          state2.page.destroy();
          state2.lib.destroy();
        },
        health() {
          if (s2.barButton && !state2.bar.ok) return { status: currentTrack() ? "warn" : "skip", detail: currentTrack() ? "Playerleiste nicht gefunden" : "Kein Titel aktiv" };
          return { status: "ok", detail: `Stern ${state2.bar.ok ? "in der Playerleiste" : ""}${state2.page.ok ? " und auf der Seite" : ""}` };
        }
      };
    }
  };

  // src/features/music/logic/recommend.js
  var SOURCE_WEIGHTS = {
    seed: 1.1,
    favoriteArtist: 1,
    release: 0.9,
    topArtist: 0.8,
    similar: 0.65,
    history: 0.6,
    genre: 0.5,
    featured: 0.4,
    search: 0.35
  };
  function discoveryValue(mode) {
    if (typeof mode === "number") return Math.max(0, Math.min(1, mode));
    return { familiar: 0.1, balanced: 0.5, explore: 0.9 }[mode] ?? 0.5;
  }
  function reasonText(src2, ctx) {
    switch (src2.kind) {
      case "seed":
        return src2.via ? `Passend zu ${src2.via}` : "Passend zum Startpunkt";
      case "favoriteArtist":
        return "Favorisierter Künstler";
      case "release":
        return "Neu von einem Favoriten";
      case "topArtist":
        return "Oft von dir gehört";
      case "similar":
        return `Ähnlich zu ${src2.via}`;
      case "genre":
        return `Genre: ${src2.genre}`;
      case "featured":
        return src2.via ? `Von Fans von ${src2.via} gehört` : "Von Fans deiner Favoriten häufig gehört";
      case "history":
        return "Lange nicht gehört";
      case "search":
        return src2.via ? `Suche: ${src2.via}` : "Suchtreffer";
      default:
        return null;
    }
  }
  function mergeCandidates(list) {
    const byId = /* @__PURE__ */ new Map();
    for (const c of list) {
      if (!c?.videoId) continue;
      const prev2 = byId.get(c.videoId);
      if (prev2) {
        prev2.sources.push(...c.sources || []);
        if (!prev2.album && c.album) prev2.album = c.album;
        if (!prev2.durationSec && c.durationSec) prev2.durationSec = c.durationSec;
        if ((!prev2.artists?.length || prev2.artists.every((a) => !a.id)) && c.artists?.some((a) => a.id)) prev2.artists = c.artists;
      } else {
        byId.set(c.videoId, { ...c, sources: [...c.sources || []] });
      }
    }
    return [...byId.values()];
  }
  function scoreCandidate(c, profile, opts) {
    const d = opts.discovery;
    const now = opts.now;
    let rel = 0;
    let fit = 0;
    const reasons = [];
    const seen3 = /* @__PURE__ */ new Set();
    for (const s2 of c.sources) {
      const w = (SOURCE_WEIGHTS[s2.kind] ?? 0.3) * (s2.weight ?? 1);
      rel = Math.max(rel, w) + Math.min(w, rel) * 0.25;
      if (s2.viaKey) fit = Math.max(fit, profile.artistAffinity(s2.viaKey) * (s2.kind === "similar" ? 0.6 : 0.4));
      const txt = reasonText(s2);
      if (txt && !seen3.has(txt)) {
        seen3.add(txt);
        reasons.push(txt);
      }
    }
    const keys = (c.artists || []).map(artistKey);
    const aff = keys.length ? Math.max(...keys.map((k) => profile.artistAffinity(k))) : 0;
    const artistPlays = keys.length ? Math.max(...keys.map((k) => profile.artistPlays(k))) : 0;
    const songPlays = profile.songPlays(c.videoId);
    const knownArtist = Math.min(1, artistPlays / 8);
    const knownSong = Math.min(1, songPlays / 3);
    const fam = 0.6 * knownArtist + 0.4 * knownSong;
    const mix = (1 - d) * (0.3 + 0.7 * fam) + d * (0.3 + 0.7 * (1 - fam));
    let score = (rel + fit + 0.8 * Math.max(0, aff) * (1 - 0.7 * d) + 0.3 * Math.max(0, profile.songAffinity(c.videoId)) * (1 - d)) * mix;
    if (aff < 0) score += aff * 1.2;
    if (profile.isHighSkip(c.videoId)) {
      score -= 1;
      reasons.push("Oft übersprungen");
    }
    const last3 = profile.songs.get(c.videoId)?.lastPlayed || 0;
    if (last3 && now - last3 < (opts.recentHours ?? 3) * 3600 * 1e3 && !c.sources.some((s2) => s2.kind === "history")) score -= 0.6;
    const favoriteArtist = keys.some((k) => profile.artists.get(k)?.favorite);
    if (!songPlays && !artistPlays && !favoriteArtist) reasons.push("Noch nie gehört");
    if (last3 && now - last3 > (opts.longAgoDays ?? 45) * DAY && profile.songs.get(c.videoId)?.score > 0 && !reasons.includes("Lange nicht gehört")) reasons.push("Lange nicht gehört");
    return { score, reasons, familiarity: fam, affinity: aff };
  }
  function rank2(candidates, profile, options = {}) {
    const opts = {
      discovery: discoveryValue(options.discovery ?? 0.5),
      now: options.now ?? Date.now(),
      rules: options.rules || null,
      excluded: options.excluded || {},
      hideVersions: options.hideVersions || [],
      onlyKnownArtists: !!options.onlyKnownArtists,
      maxPerArtist: options.maxPerArtist ?? null,
      limit: options.limit ?? 50,
      recentHours: options.recentHours,
      longAgoDays: options.longAgoDays,
      excludeIds: options.excludeIds || /* @__PURE__ */ new Set()
    };
    const scored = [];
    for (const c of mergeCandidates(candidates)) {
      if (opts.excludeIds.has(c.videoId)) continue;
      if (profile.ignored?.has(c.videoId)) continue;
      if (opts.rules && blockReason(c, opts.rules)) continue;
      if (isExcluded(c, opts.excluded)) continue;
      if (opts.hideVersions.length && versionTags(c.title).some((t) => opts.hideVersions.includes(t))) continue;
      if (opts.onlyKnownArtists) {
        const known3 = (c.artists || []).some((a) => profile.artistPlays(artistKey(a)) >= 2 || profile.artists.get(artistKey(a))?.favorite);
        if (!known3) continue;
      }
      scored.push({ ...c, ...scoreCandidate(c, profile, opts) });
    }
    scored.sort((a, b) => b.score - a.score);
    const keys = /* @__PURE__ */ new Set();
    const perArtist = /* @__PURE__ */ new Map();
    const cap = opts.maxPerArtist ?? (opts.discovery > 0.7 ? 2 : opts.discovery < 0.3 ? 4 : 3);
    const out = [];
    for (const c of scored) {
      const k = trackKey(c);
      if (keys.has(k)) continue;
      const a = artistKey(c.artists?.[0]);
      const n = perArtist.get(a) || 0;
      if (a && n >= cap) continue;
      keys.add(k);
      perArtist.set(a, n + 1);
      out.push(c);
      if (out.length >= opts.limit) break;
    }
    return out;
  }

  // src/features/music/metadataProviders/local.js
  var localProvider = {
    id: "local",
    label: "Lokal (YouTube-Music-Seiten + eigener Verlauf)",
    external: false,
    note: "Ähnliche Künstler aus „Fans hören auch“ der Künstlerseite",
    available: () => true,
    async similarArtists(artist) {
      if (!artist?.id) return [];
      const page = await catalog.artist(artist.id);
      return (page.similar || []).map((a) => ({ id: a.id, name: a.name }));
    },
    async genresOf() {
      return [];
    }
  };

  // src/features/music/metadataProviders/musicbrainz.js
  var musicbrainzProvider = {
    id: "musicbrainz",
    label: "MusicBrainz (Genres)",
    external: true,
    note: "Schickt Künstlernamen an musicbrainz.org. Braucht Tampermonkey-Freigabe für die Domain",
    available: () => hasGmRequest(),
    async genresOf(artist) {
      if (!artist?.name) return [];
      const q2 = encodeURIComponent(`artist:"${artist.name}"`);
      const r = await gmJson(`https://musicbrainz.org/ws/2/artist/?query=${q2}&limit=1&fmt=json`, { headers: { accept: "application/json" } });
      const a = r?.artists?.[0];
      if (!a || (a.score ?? 0) < 90) return [];
      return (a.tags || []).sort((x, y) => (y.count || 0) - (x.count || 0)).slice(0, 5).map((t) => t.name);
    }
  };

  // src/features/music/metadataProviders/lastfm.js
  var lastfmProvider = {
    id: "lastfm",
    label: "Last.fm (ähnliche Künstler, Tags)",
    external: true,
    note: "Braucht einen eigenen API-Key. Schickt Künstlernamen an last.fm",
    available: (prefs) => hasGmRequest() && !!prefs?.providers?.lastfm?.apiKey,
    async similarArtists(artist, prefs) {
      const key2 = prefs.providers.lastfm.apiKey;
      const r = await gmJson(`https://ws.audioscrobbler.com/2.0/?method=artist.getsimilar&artist=${encodeURIComponent(artist.name)}&limit=15&api_key=${encodeURIComponent(key2)}&format=json`);
      return (r?.similarartists?.artist || []).map((a) => ({ id: null, name: a.name }));
    },
    async genresOf(artist, prefs) {
      const key2 = prefs.providers.lastfm.apiKey;
      const r = await gmJson(`https://ws.audioscrobbler.com/2.0/?method=artist.gettoptags&artist=${encodeURIComponent(artist.name)}&api_key=${encodeURIComponent(key2)}&format=json`);
      return (r?.toptags?.tag || []).slice(0, 5).map((t) => t.name);
    }
  };

  // src/features/music/metadataProviders/ollama.js
  var ollamaProvider = {
    id: "ollama",
    label: "Ollama (lokales Modell)",
    external: true,
    note: "Läuft auf deinem Rechner. Schätzt Genres, kann sich irren",
    available: (prefs) => hasGmRequest() && !!prefs?.providers?.ollama?.model,
    async genresOf(artist, prefs) {
      const { url, model } = prefs.providers.ollama;
      const prompt = `Nenne bis zu 3 Musikgenres für den Künstler "${artist.name}". Antworte nur mit einer JSON-Liste von Strings.`;
      const r = await gmJson(`${url.replace(/\/$/, "")}/api/generate`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ model, prompt, stream: false, format: "json" }), timeout: 3e4 });
      try {
        const v = JSON.parse(r?.response || "[]");
        const list = Array.isArray(v) ? v : Object.values(v).flat();
        return list.filter((x) => typeof x === "string").slice(0, 3);
      } catch {
        return [];
      }
    }
  };

  // src/features/music/metadataProviders/index.js
  var providers = [localProvider, musicbrainzProvider, lastfmProvider, ollamaProvider];
  function activeProviders(prefs) {
    return providers.filter((p) => prefs.providers?.[p.id]?.enabled && p.available(prefs));
  }
  async function collect2(prefs, method, ...args) {
    const out = [];
    for (const p of activeProviders(prefs)) {
      if (typeof p[method] !== "function") continue;
      try {
        const r = await p[method](...args, prefs);
        if (Array.isArray(r)) out.push(...r.map((x) => typeof x === "object" ? { ...x, source: x.source || p.id } : x));
      } catch (e) {
        p.lastError = e.message;
      }
    }
    return out;
  }
  var metadata = {
    similarArtists: (artist, prefs) => collect2(prefs, "similarArtists", artist),
    genresOf: async (artist, prefs) => [...new Set(await collect2(prefs, "genresOf", artist))],
    status(prefs) {
      return providers.map((p) => ({ id: p.id, label: p.label, external: p.external, enabled: !!prefs.providers?.[p.id]?.enabled, available: p.available(prefs), note: p.note, lastError: p.lastError || null }));
    }
  };

  // src/features/music/mixes.js
  var MIXES = [
    ["forYou", "Für dich"],
    ["releases", "Neu von deinen Künstlern"],
    ["genre", "Genre passend zu dir"],
    ["longAgo", "Lange nicht gehört"],
    ["neverHeard", "Noch nie gehört"],
    ["similar", "Ähnlich wie dieser Künstler"],
    ["moreFrom", "Mehr von diesem Künstler"],
    ["radio", "Smart Radio"]
  ];

  // src/features/music/engine.js
  function toCandidate(t, source) {
    if (!t?.videoId) return null;
    return { videoId: t.videoId, title: t.title, artists: t.artists || [], album: t.album || null, year: t.year ?? null, durationSec: t.durationSec || null, thumbnail: t.thumbnail || "", videoType: t.videoType || null, sources: [source] };
  }
  function budget(max, report2) {
    const start = loader.stats.requests;
    const errors = [];
    return {
      errors,
      get used() {
        return loader.stats.requests - start;
      },
      async get(fn) {
        const over = loader.stats.requests - start >= max;
        try {
          return await fn(over ? { cacheOnly: true } : {});
        } catch (e) {
          if (!/nicht im cache/.test(e.message)) errors.push(e.message);
          return null;
        } finally {
          report2?.(loader.stats.requests - start, max);
        }
      }
    };
  }
  function rankOptions(prefs, eff, overrides = {}) {
    return {
      discovery: overrides.discovery ?? eff.discovery,
      rules: music.rules(),
      excluded: prefs.excluded,
      hideVersions: prefs.hideVersions,
      onlyKnownArtists: overrides.onlyKnownArtists ?? eff.onlyKnownArtists,
      limit: overrides.limit ?? 40,
      maxPerArtist: overrides.maxPerArtist,
      excludeIds: overrides.excludeIds
    };
  }
  async function seedArtists(profile, max = 8, { fixed = 2 } = {}) {
    const favs = (await music.favorites.byType("artist")).sort((a, b) => (b.weight ?? 1) - (a.weight ?? 1));
    const out = [];
    const seen3 = /* @__PURE__ */ new Set();
    for (const f of favs) {
      if (!f.id || seen3.has(f.id)) continue;
      seen3.add(f.id);
      out.push({ id: f.id, name: f.name, key: f.id, kind: "favoriteArtist" });
    }
    for (const a of profile.topArtists(30)) {
      if (!a.id || seen3.has(a.id) || a.feedback < 0) continue;
      seen3.add(a.id);
      out.push({ id: a.id, name: a.name, key: a.key, kind: "topArtist" });
    }
    return [...out.slice(0, fixed), ...shuffled(out.slice(fixed))].slice(0, max);
  }
  async function releaseArtists(prefs = music.prefs()) {
    const favs = await music.favorites.byType("artist");
    const list = favs.filter((f) => f.id).map((f) => ({ id: f.id, name: f.name }));
    if (prefs.releases.includeTopArtists) {
      const profile = await music.profile();
      for (const a of profile.topArtists(prefs.releases.maxArtists * 2)) {
        if (list.length >= prefs.releases.maxArtists) break;
        if (!a.id || list.some((x) => x.id === a.id) || a.feedback < 0) continue;
        if (a.liked || a.completes >= 3) list.push({ id: a.id, name: a.name });
      }
    }
    return list.slice(0, prefs.releases.maxArtists);
  }
  async function followedReleases(limit = 60) {
    const ids = new Set((await releaseArtists()).map((a) => a.id));
    return (await music.releases.latest(limit * 2)).filter((r) => ids.has(r.artistId) && (r.fresh || r.recent)).slice(0, limit);
  }
  async function unseenReleaseCount() {
    const seen3 = await music.getMeta("releasesSeenAt", 0) || 0;
    return (await followedReleases(100)).filter((r) => r.fresh && r.firstSeen > seen3).length;
  }
  function shuffled(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  function recentIds(profile, hours) {
    const since = Date.now() - hours * 3600 * 1e3;
    return new Set([...profile.songs.values()].filter((s2) => s2.lastPlayed > since).map((s2) => s2.videoId));
  }
  async function forYou(ctx) {
    const { profile, b } = ctx;
    const cands = [];
    const genres = ctx.prefs.genres.inForYou ? shuffled(ctx.prefs.genres.favorites).slice(0, 2) : [];
    for (const genre of genres) {
      const res = await b.get((o) => catalog.search(genre, o));
      for (const t of res?.songs.slice(0, 15) || []) cands.push(toCandidate(t, { kind: "genre", genre }));
      const pl = shuffled((res?.playlists || []).filter((p) => p.editorial !== false).slice(0, 3))[0];
      const col = pl && await b.get((o) => catalog.playlist(pl.id, o));
      for (const t of col?.tracks.slice(0, 20) || []) cands.push(toCandidate(t, { kind: "genre", genre }));
    }
    const seeds = await seedArtists(profile, 8);
    const similarSeen = new Set(seeds.map((s2) => s2.id));
    let similarCount = 0;
    for (const seed of seeds) {
      const page = await b.get((o) => catalog.artist(seed.id, o));
      if (!page) continue;
      for (const t of page.topSongs.slice(0, 6)) cands.push(toCandidate(t, { kind: seed.kind, via: seed.name, viaKey: seed.key }));
      for (const sim of shuffled(page.similar.slice(0, 6)).slice(0, 3)) {
        if (similarCount >= 6 || similarSeen.has(sim.id)) continue;
        similarSeen.add(sim.id);
        similarCount++;
        const sp = await b.get((o) => catalog.artist(sim.id, o));
        for (const t of sp?.topSongs.slice(0, 4) || []) cands.push(toCandidate(t, { kind: "similar", via: seed.name, viaKey: seed.key }));
      }
    }
    for (const seed of shuffled(seeds).slice(0, 2)) {
      const page = await b.get((o) => catalog.artist(seed.id, o));
      const pl = shuffled(page?.featuredOn || [])[0];
      if (!pl) continue;
      const col = await b.get((o) => catalog.playlist(pl.id, o));
      for (const t of col?.tracks.slice(0, 12) || []) cands.push(toCandidate(t, { kind: "featured", via: seed.name, viaKey: seed.key }));
    }
    for (const s2 of await music.favorites.byType("song")) cands.push(toCandidate({ videoId: s2.id, title: s2.name, artists: s2.artists }, { kind: "seed", via: "deinen Lieblingssongs", weight: 0.9 }));
    const old = Date.now() - 45 * DAY;
    for (const s2 of profile.topSongs(40)) if (s2.lastPlayed && s2.lastPlayed < old) cands.push(toCandidate(s2, { kind: "history" }));
    return { candidates: cands.filter(Boolean), excludeIds: recentIds(profile, 2) };
  }
  async function releasesMix(ctx) {
    const { b } = ctx;
    const list = await followedReleases(60);
    const cands = [];
    for (const r of list.slice(0, 10)) {
      const col = await b.get((o) => catalog.album(r.id, o));
      for (const t of col?.tracks.slice(0, r.kind && /single|ep/i.test(r.kind) ? 3 : 4) || []) cands.push(toCandidate({ ...t, thumbnail: t.thumbnail || r.thumbnail || col.thumbnail }, { kind: "release", via: r.artistName, viaKey: r.artistId }));
    }
    return { candidates: cands.filter(Boolean), releases: list, overrides: { discovery: 0.5, maxPerArtist: 4 } };
  }
  async function genreMix(ctx, { genre }) {
    const { b, profile } = ctx;
    if (!genre) throw new Error("kein Genre gewählt");
    const cands = [];
    const res = await b.get((o) => catalog.search(genre, o));
    if (!res) return { candidates: [] };
    for (const t of res.songs.slice(0, 20)) cands.push(toCandidate(t, { kind: "genre", genre }));
    for (const pl of res.playlists.filter((p) => p.editorial !== false).slice(0, 2)) {
      const col = await b.get((o) => catalog.playlist(pl.id, o));
      for (const t of col?.tracks.slice(0, 25) || []) cands.push(toCandidate(t, { kind: "genre", genre }));
    }
    const artists = res.artists.slice(0, 6).sort((a, c) => profile.artistAffinity(artistKey(c)) - profile.artistAffinity(artistKey(a)));
    for (const a of artists.slice(0, 3)) {
      const page = await b.get((o) => catalog.artist(a.id, o));
      for (const t of page?.topSongs.slice(0, 4) || []) cands.push(toCandidate(t, { kind: "genre", genre, viaKey: a.id }));
    }
    return { candidates: cands.filter(Boolean) };
  }
  async function longAgo(ctx) {
    const old = Date.now() - 45 * DAY;
    const cands = ctx.profile.topSongs(300).filter((s2) => s2.lastPlayed && s2.lastPlayed < old && s2.completes > 0).map((s2) => toCandidate(s2, { kind: "history" }));
    return { candidates: cands.filter(Boolean), overrides: { discovery: 0.1, maxPerArtist: 3 } };
  }
  async function songMixes(ctx) {
    const p = ctx.profile;
    const cands = p.topSongs(250).filter((s2) => (s2.completes > 0 || s2.liked) && !p.isHighSkip(s2.videoId)).map((s2) => toCandidate(s2, { kind: "history" }));
    for (const s2 of await music.favorites.byType("song")) cands.push(toCandidate({ videoId: s2.id, title: s2.name, artists: s2.artists }, { kind: "seed", via: "deinen Lieblingssongs", weight: 1.2 }));
    const thumb = (c) => ({ ...c, thumbnail: c.thumbnail || `https://i.ytimg.com/vi/${c.videoId}/hq720.jpg` });
    return { candidates: cands.filter(Boolean).map(thumb), overrides: { discovery: 0, maxPerArtist: 3, limit: 200 } };
  }
  async function neverHeard(ctx) {
    const base2 = await forYou(ctx);
    const p = ctx.profile;
    const cands = base2.candidates.filter((c) => !p.songPlays(c.videoId) && !(c.artists || []).some((a) => p.artistPlays(artistKey(a)) > 0));
    return { candidates: cands, overrides: { discovery: 0.95 } };
  }
  async function similarMix(ctx, { artist }) {
    const { b } = ctx;
    if (!artist?.id) throw new Error("kein Künstler");
    const page = await b.get((o) => catalog.artist(artist.id, o));
    const cands = [];
    const similar = [...page?.similar || []];
    const prefs = music.prefs();
    for (const extra of await metadata.similarArtists(artist, prefs).catch(() => [])) {
      if (extra.source === "local" || similar.some((s2) => s2.name.toLowerCase() === extra.name.toLowerCase())) continue;
      similar.push({ id: extra.id, name: extra.name, external: extra.source });
    }
    for (const sim of similar.slice(0, 8)) {
      let id = sim.id;
      if (!id) {
        const r = await b.get((o) => catalog.search(sim.name, o));
        id = r?.artists?.find((a) => a.name.toLowerCase() === sim.name.toLowerCase())?.id;
      }
      if (!id) continue;
      const sp = await b.get((o) => catalog.artist(id, o));
      for (const t of sp?.topSongs.slice(0, 4) || []) cands.push(toCandidate(t, { kind: "similar", via: page?.name || artist.name, viaKey: artist.id }));
    }
    return { candidates: cands.filter(Boolean), overrides: { maxPerArtist: 3 } };
  }
  async function moreFrom(ctx, { artist }) {
    const { b, profile } = ctx;
    if (!artist?.id) throw new Error("kein Künstler");
    const page = await b.get((o) => catalog.artist(artist.id, o));
    if (!page) return { candidates: [] };
    const cands = page.topSongs.map((t) => toCandidate(t, { kind: "seed", via: page.name, viaKey: artist.id }));
    for (const r of page.releases.slice(0, 4)) {
      const col = await b.get((o) => catalog.album(r.id, o));
      for (const t of col?.tracks || []) cands.push(toCandidate(t, { kind: "seed", via: page.name, viaKey: artist.id, weight: 0.8 }));
    }
    return { candidates: cands.filter(Boolean), excludeIds: recentIds(profile, 3), overrides: { maxPerArtist: 50, discovery: 0.5 } };
  }
  async function moodMix(ctx, { presetId, mood }) {
    const { b } = ctx;
    let name = mood;
    if (!name && presetId) {
      const moods = await b.get((o) => catalog.moods(o));
      name = matchMood([...moods?.moods || [], ...moods?.genres || []], presetById2[presetId]?.moods)?.name;
    }
    if (!name) return { candidates: [] };
    const res = await b.get((o) => catalog.search(name, o));
    const cands = [];
    for (const pl of (res?.playlists || []).slice(0, 3)) {
      const col = await b.get((o) => catalog.playlist(pl.id, o));
      for (const t of col?.tracks.slice(0, 25) || []) cands.push(toCandidate(t, { kind: "genre", genre: name }));
    }
    return { candidates: cands.filter(Boolean) };
  }
  async function radio(ctx, { seed }) {
    if (!seed) throw new Error("kein Startpunkt");
    if (seed.type === "genre") return genreMix(ctx, { genre: seed.name });
    if (seed.type === "mood") return moodMix(ctx, { mood: seed.name, presetId: seed.presetId });
    const artist = seed.type === "artist" ? seed : seed.artists?.find((a) => a.id);
    const cands = [];
    if (artist) {
      const own = await moreFrom(ctx, { artist });
      for (const c of own.candidates.slice(0, 12)) cands.push({ ...c, sources: c.sources.map((s2) => ({ ...s2, weight: 0.7 })) });
      cands.push(...(await similarMix(ctx, { artist })).candidates);
    }
    if (seed.type === "song") cands.unshift(toCandidate(seed, { kind: "seed", via: seed.title, weight: 2 }));
    return { candidates: cands.filter(Boolean), overrides: { maxPerArtist: 3 }, interleave: true };
  }
  function spreadArtists(list) {
    const rest = list.slice();
    const out = [];
    let prev2 = null;
    while (rest.length) {
      let i = rest.findIndex((x2) => artistKey(x2.artists?.[0]) !== prev2);
      if (i < 0) i = 0;
      const [x] = rest.splice(i, 1);
      prev2 = artistKey(x.artists?.[0]);
      out.push(x);
    }
    return out;
  }
  var BUILDERS = { forYou, releases: releasesMix, genre: genreMix, longAgo, neverHeard, songMixes, similar: similarMix, moreFrom, radio, mood: moodMix };
  async function buildMix(kind, args = {}, { maxRequests = 12, onProgress, limit = 40 } = {}) {
    const fn = BUILDERS[kind];
    if (!fn) throw new Error(`unbekannter Mix ${kind}`);
    const t0 = Date.now();
    const profile = await music.profile();
    const prefs = music.prefs();
    const eff = music.effective();
    const b = budget(maxRequests, onProgress);
    let res;
    try {
      res = await fn({ profile, prefs, eff, b }, args);
    } catch (e) {
      log.warn(`mix ${kind}`, e);
      return { kind, items: [], error: e.message, errors: b.errors, requests: b.used, ms: Date.now() - t0 };
    }
    const opts = rankOptions(prefs, eff, { limit, ...res.overrides || {}, excludeIds: res.excludeIds, ...args.overrides || {} });
    if (args.discovery != null) opts.discovery = discoveryValue(args.discovery);
    const ranked = rank2(res.candidates, profile, opts);
    const items = res.interleave ? spreadArtists(ranked) : ranked;
    return { kind, items, releases: res.releases, candidates: res.candidates.length, errors: b.errors, requests: b.used, ms: Date.now() - t0, discovery: opts.discovery };
  }
  var checking = null;
  function releaseCheckRunning() {
    return !!checking;
  }
  async function checkReleases({ force = false, onProgress } = {}) {
    if (checking) return checking;
    checking = (async () => {
      const prefs = music.prefs();
      const db3 = music.db();
      const artists = await releaseArtists(prefs);
      const now = Date.now();
      const thisYear = new Date(now).getFullYear();
      const due = [];
      for (const a of artists) {
        const rec = await db3.get("artists", a.id);
        if (force || !rec || now - (rec.checkedAt || 0) > prefs.releases.intervalHours * 3600 * 1e3) due.push({ ...a, rec });
      }
      let fresh = 0;
      let checked = 0;
      const errors = [];
      for (const a of due) {
        try {
          const page = await catalog.artist(a.id, { maxAge: 3600 * 1e3 });
          const baseline = !a.rec;
          for (const r of page.releases) {
            const prev2 = await db3.get("releases", r.id);
            if (prev2) continue;
            const isFresh = !baseline;
            if (isFresh) fresh++;
            await db3.put("releases", { id: r.id, artistId: a.id, artistName: page.name || a.name, title: r.title, kind: r.kind || "Album", year: r.year || null, thumbnail: r.thumbnail || "", firstSeen: now, fresh: isFresh, recent: !!r.year && r.year >= thisYear });
          }
          await db3.put("artists", { id: a.id, name: page.name || a.name, checkedAt: Date.now(), releaseCount: page.releases.length, similar: page.similar.slice(0, 10) });
        } catch (e) {
          errors.push(`${a.name}: ${e.message}`);
        }
        checked++;
        onProgress?.(checked, due.length);
      }
      const maxAge = prefs.releases.maxAgeDays * DAY;
      for (const r of await music.releases.all()) {
        if (r.fresh && now - r.firstSeen > maxAge) await db3.put("releases", { ...r, fresh: false });
      }
      const result = { at: Date.now(), artists: artists.length, checked, fresh, errors };
      await music.setMeta("lastReleaseCheck", result);
      music.emit("releases", result);
      return result;
    })().finally(() => {
      checking = null;
    });
    return checking;
  }

  // src/features/music/releases.js
  var releasesFeature = {
    id: "m.releases",
    site: "music",
    label: "Neue Songs deiner Künstler",
    group: "Entdecken",
    description: "Schaut höchstens einmal pro Intervall auf die Künstlerseiten deiner Favoriten und meistgehörten Künstler. Neues erscheint im Mix-Fenster unter „Neu“ und als Zahl am Mix-Button",
    stability: "mittel",
    settings: {
      notify: { type: "toggle", label: "Hinweis bei neuen Veröffentlichungen", default: true }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      let last3 = null;
      let timer3 = null;
      let stopped = false;
      const run2 = async (force = false) => {
        const p = music.prefs();
        if (!p.releases.enabled && !force) return null;
        if (releaseCheckRunning()) return null;
        try {
          const res = await checkReleases({ force });
          last3 = res;
          if (res.fresh && s2.notify) toast(`${res.fresh} neue Veröffentlichung${res.fresh === 1 ? "" : "en"} deiner Künstler`);
          return res;
        } catch (e) {
          ctx.log.warn("music releases", e);
          last3 = { at: Date.now(), error: e.message };
          return last3;
        }
      };
      const first = setTimeout(() => !stopped && run2(false), 25 * 1e3);
      timer3 = setInterval(() => !stopped && !document.hidden && run2(false), 60 * 60 * 1e3);
      music.getMeta("lastReleaseCheck").then((v) => last3 ||= v).catch(() => {
      });
      return {
        run: run2,
        get last() {
          return last3;
        },
        update(next) {
          s2 = next;
        },
        dispose() {
          stopped = true;
          clearTimeout(first);
          clearInterval(timer3);
        },
        health() {
          const p = music.prefs();
          if (!p.releases.enabled) return { status: "skip", detail: "Hintergrundprüfung im Tab „Musik“ ausgeschaltet" };
          if (releaseCheckRunning()) return { status: "ok", detail: "prüft gerade …" };
          if (!last3) return { status: "skip", detail: "noch nicht geprüft (startet ~25 s nach dem Laden)" };
          if (last3.error) return { status: "warn", detail: last3.error };
          const when2 = new Date(last3.at).toLocaleString("de-DE");
          return { status: last3.errors?.length ? "warn" : "ok", detail: `zuletzt ${when2} · ${last3.checked}/${last3.artists} Künstler geprüft · ${last3.fresh} neu${last3.errors?.length ? ` · Fehler: ${last3.errors.slice(0, 2).join("; ")}` : ""}` };
        }
      };
    }
  };

  // src/features/music/hub.js
  var SHORT = { forYou: "Für dich", releases: "Neu", genre: "Genre", longAgo: "Lange nicht gehört", neverHeard: "Noch nie gehört", similar: "Ähnlich", moreFrom: "Mehr von", radio: "Smart Radio" };
  var TABS = [...MIXES.map(([id, label]) => [id, SHORT[id] || label, label]), ["queue", "Reihenfolge", "ytx-Reihenfolge"]];
  var cache4 = /* @__PURE__ */ new Map();
  function currentArtist() {
    const b = currentBrowse();
    if (b && /^UC[\w-]{22}$/.test(b.browseId)) {
      const a2 = parseArtistPage(b.response, b.browseId);
      if (a2.name) return { id: b.browseId, name: a2.name };
    }
    const t = currentTrack();
    const a = t?.artists?.find((x) => x.id);
    return a ? { id: a.id, name: a.name } : null;
  }
  var hubFeature = {
    id: "m.hub",
    site: "music",
    label: "Mix-Fenster (Für dich, Neu, Genre, Smart Radio)",
    group: "Entdecken",
    description: "Eigene Empfehlungen aus deinem lokalen Profil und YouTube-Music-Seiten, jeweils mit Begründung und Feedback-Knöpfen. Auf der Startseite über die Chips, das Mix-Fenster über ⋯ › Alle Mixe oder Alt+M",
    stability: "mittel",
    anchors: ["top.buttons", "m.browse.top"],
    hotkeys: [["music.hub", "Mix-Fenster öffnen/schließen", "Alt+M"]],
    settings: {
      forYouShelf: { type: "toggle", label: "Mix-Regal mit Chips auf der Startseite", default: true },
      hideYouTubeChips: { type: "toggle", label: "YouTubes Stimmungs-Chips (Entspannung, Party …) dafür ausblenden", default: true },
      homeShelf: { type: "toggle", label: "Regal „Neu von deinen Künstlern“ auf der Startseite", default: true },
      navButton: { type: "toggle", label: "Zusätzlich Knopf „Mix“ oben rechts", default: false },
      maxRequests: { type: "range", label: "Max. neue Seitenabrufe pro Mix", min: 2, max: 40, step: 1, default: 12 },
      explain: { type: "toggle", label: "Begründungen anzeigen", default: true }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      const ui = { tab: ctx.state.get("m.hub.tab", "forYou"), discovery: null, genre: ctx.state.get("m.hub.genre", ""), seed: null, result: null, loading: false };
      let badge2 = 0;
      let renderToken = 0;
      const drawer = createDrawer({ title: "ytx Mix" });
      const updateBadge = async () => {
        badge2 = await unseenReleaseCount().catch(() => 0);
        if (btn2.node) {
          if (badge2) btn2.node.setAttribute("data-badge", String(badge2));
          else btn2.node.removeAttribute("data-badge");
        }
        if (shelf?.node?.__forYou && !home.loading) drawForYou(shelf.node.__forYou, true);
      };
      const btn2 = ctx.mount({
        id: "m.hub.button",
        anchor: "top.buttons",
        position: "prepend",
        when: () => s2.navButton,
        create: () => {
          const b = pill({ label: "Mix", title: "ytx Mix (Alt+M)", onClick: () => toggle2() });
          b.style.margin = "0 8px";
          return b;
        }
      });
      function toggle2() {
        drawer.toggle();
        if (drawer.isOpen) render3();
      }
      ctx.action("music.hub", toggle2);
      function drawTabs() {
        drawer.tabs.replaceChildren(
          ...TABS.map(([id, label]) => {
            const b = h("button", { class: "tab", type: "button", "aria-selected": String(ui.tab === id), text: id === "releases" && badge2 ? `${label} (${badge2})` : label });
            b.addEventListener("click", () => {
              ui.tab = id;
              ctx.state.set("m.hub.tab", id);
              ui.result = null;
              render3();
            });
            return b;
          })
        );
      }
      function drawTools() {
        const prefs = music.prefs();
        const session = music.session();
        const t = drawer.tools;
        t.replaceChildren();
        if (ui.tab === "queue") return;
        const disc = ui.discovery ?? music.effective().discovery;
        const slider = h("input", { type: "range", min: 0, max: 100, step: 5, value: Math.round(disc * 100) });
        const val = h("span", { text: `${Math.round(disc * 100)}` });
        slider.addEventListener("input", () => val.textContent = slider.value);
        slider.addEventListener("change", () => {
          ui.discovery = Number(slider.value) / 100;
          load5(true);
        });
        t.append(h("label", { title: "Nur für diese Ansicht, Standard im ytx-Panel" }, "Bekannt", slider, "Entdecken"));
        const sel = h("select", { title: "Session-Preset, gilt nur in diesem Tab" }, h("option", { value: "", text: "Keine Session", selected: !session }), ...SESSION_PRESETS.map((p) => h("option", { value: p.id, text: p.label, selected: session?.presetId === p.id })));
        sel.addEventListener("change", () => {
          music.setSession(sel.value || null);
          ui.discovery = null;
          load5(true);
        });
        t.append(sel);
        if (ui.tab === "genre") {
          const input = h("input", { type: "search", placeholder: "Genre wählen oder eingeben", value: ui.genre, list: "ytx-genres", title: "Genre oder Stimmung, z. B. Hard Techno, Deutschrap, Chill" });
          const dl = h("datalist", { id: "ytx-genres" }, ...ALL_GENRES.map((g) => h("option", { value: g })));
          catalog.moods().then((m) => dl.replaceChildren(...[.../* @__PURE__ */ new Set([...ALL_GENRES, ...m.genres.map((g) => g.name), ...m.moods.map((g) => g.name)])].map((g) => h("option", { value: g })))).catch(() => {
          });
          input.addEventListener("change", () => {
            if (!input.value.trim()) return;
            ui.genre = input.value.trim();
            ctx.state.set("m.hub.genre", ui.genre);
            load5(true);
          });
          t.append(input, dl);
          const favs = prefs.genres.favorites;
          if (ui.genre) {
            const on = favs.includes(ui.genre);
            const star = h("button", { class: "chip", type: "button", "aria-pressed": String(on), text: on ? "★ Lieblingsgenre" : "☆ merken" });
            star.addEventListener("click", () => {
              music.updatePrefs((p) => {
                const set = new Set(p.genres.favorites);
                if (set.has(ui.genre)) set.delete(ui.genre);
                else set.add(ui.genre);
                p.genres.favorites = [...set];
              });
              drawTools();
            });
            t.append(star);
          }
          for (const g of favs) {
            const c = h("button", { class: "chip", type: "button", "aria-pressed": String(g === ui.genre), text: g });
            c.addEventListener("click", () => {
              ui.genre = g;
              ctx.state.set("m.hub.genre", g);
              load5(true);
            });
            t.append(c);
          }
        }
        if (ui.tab === "releases") {
          const run2 = h("button", { class: "btn sec", type: "button", text: releaseCheckRunning() ? "prüft …" : "Jetzt prüfen", disabled: releaseCheckRunning() });
          run2.addEventListener("click", async () => {
            run2.disabled = true;
            run2.textContent = "prüft …";
            const r = await checkReleases({ force: true, onProgress: (n, total) => run2.textContent = `prüft ${n}/${total}` }).catch((e) => ({ error: e.message }));
            toast(r.error ? `Prüfung fehlgeschlagen: ${r.error}` : `${r.checked} Künstler geprüft, ${r.fresh} neu`);
            load5(true);
          });
          t.append(run2);
        }
        if (ui.tab === "radio") {
          const tr = currentTrack();
          const a = currentArtist();
          const opts = [
            tr && ["song", `Song: ${tr.title}`],
            a && ["artist", `Künstler: ${a.name}`],
            ui.genre && ["genre", `Genre: ${ui.genre}`],
            ...SESSION_PRESETS.map((p) => [`mood:${p.id}`, `Stimmung: ${p.label}`])
          ].filter(Boolean);
          const cur = ui.seed?.key || opts[0]?.[0] || "";
          const seedSel = h("select", null, ...opts.map(([v, l]) => h("option", { value: v, text: l, selected: v === cur })));
          seedSel.addEventListener("change", () => {
            ui.seed = { key: seedSel.value };
            load5(true);
          });
          t.append(seedSel);
        }
        const reload = h("button", { class: "btn sec", type: "button", title: "Neu berechnen" }, icon("refresh", 18));
        reload.addEventListener("click", () => load5(true, true));
        t.append(reload);
        t.append(infoLine(prefs, session, disc));
      }
      function infoLine(prefs, session, disc) {
        const favs = prefs.genres.favorites;
        const a = currentArtist();
        const what = {
          forYou: `Deine ★-Künstler, meistgehörten Künstler, ähnliche Künstler und Lieblingssongs${prefs.genres.inForYou && favs.length ? `, dazu zwei deiner Lieblingsgenres (${favs.join(", ")})` : ""}`,
          releases: "Neue Alben und Singles deiner ★-Künstler und meistgehörten Künstler",
          genre: ui.genre ? `Nur das Genre „${ui.genre}“, deine bekannten Künstler daraus zuerst` : "Nur das gewählte Genre",
          longAgo: "Deine Songs, die du früher gern gehört hast und seit über 45 Tagen nicht mehr",
          neverHeard: "Wie „Für dich“, aber nur Songs und Künstler, die du noch nie gehört hast",
          similar: a ? `Künstler ähnlich wie ${a.name}` : "Künstler ähnlich wie der aktuelle Künstler",
          moreFrom: a ? `Hits und Alben von ${a.name}` : "Hits und Alben des aktuellen Künstlers",
          radio: "Startpunkt aus dem Auswahlfeld, eigene Songs davon plus ähnliche Künstler"
        }[ui.tab];
        const parts = [what, `Regler ${Math.round(disc * 100)} von 100`];
        if (session) parts.push(`Session ${SESSION_PRESETS.find((p) => p.id === session.presetId)?.label || session.presetId}: filtert ${(SESSION_PRESETS.find((p) => p.id === session.presetId)?.extraTerms || []).join(", ") || "nichts extra"}`);
        const box2 = h("div", { class: "info", style: { flexBasis: "100%", fontSize: "12px", opacity: ".75", lineHeight: "1.4" } }, `Berücksichtigt: ${parts.join(" · ")}`);
        if (ui.tab === "forYou" && favs.length) {
          const cb = h("input", { type: "checkbox", checked: prefs.genres.inForYou, style: { verticalAlign: "middle", margin: "0 4px 0 10px" } });
          cb.addEventListener("change", () => {
            music.updatePrefs((p) => p.genres.inForYou = cb.checked);
            load5(true, true);
          });
          box2.append(h("label", { style: { whiteSpace: "nowrap", cursor: "pointer" } }, cb, "Lieblingsgenres einbeziehen"));
        }
        return box2;
      }
      function mixArgs() {
        const disc = ui.discovery;
        const base2 = disc == null ? {} : { discovery: disc };
        if (ui.tab === "genre") return { ...base2, genre: ui.genre };
        if (ui.tab === "similar" || ui.tab === "moreFrom") return { ...base2, artist: currentArtist() };
        if (ui.tab === "radio") {
          const key2 = ui.seed?.key || (currentTrack() ? "song" : currentArtist() ? "artist" : "mood:explore");
          const tr = currentTrack();
          if (key2 === "song" && tr) return { ...base2, seed: { type: "song", ...tr } };
          if (key2 === "artist") return { ...base2, seed: { type: "artist", ...currentArtist() } };
          if (key2 === "genre") return { ...base2, seed: { type: "genre", name: ui.genre } };
          if (key2.startsWith("mood:")) return { ...base2, seed: { type: "mood", presetId: key2.slice(5) } };
        }
        return base2;
      }
      function cacheKey(args) {
        return JSON.stringify([ui.tab, args.genre, args.artist?.id, args.seed?.videoId || args.seed?.id || args.seed?.name || args.seed?.presetId, args.discovery, music.session()?.presetId]);
      }
      async function load5(redraw = false, force = false) {
        if (redraw) drawTools();
        const token = ++renderToken;
        const tab = ui.tab;
        if (tab === "queue") return render3();
        const args = mixArgs();
        const key2 = cacheKey(args);
        const hit = cache4.get(key2);
        if (!force && hit && Date.now() - hit.at < 10 * 60 * 1e3) {
          ui.result = hit.result;
          return drawBody();
        }
        if ((ui.tab === "similar" || ui.tab === "moreFrom") && !args.artist) {
          ui.result = { items: [], error: "Öffne eine Künstlerseite oder spiele einen Song, dann weiß ytx, um wen es geht." };
          return drawBody();
        }
        if (ui.tab === "genre" && !args.genre) {
          ui.result = { items: [], error: "Genre oder Stimmung oben eingeben, z. B. Deutschrap, Indie, Chill." };
          return drawBody();
        }
        ui.loading = true;
        ui.result = null;
        drawBody("lädt …");
        const res = await buildMix(ui.tab === "radio" ? "radio" : ui.tab, args, { maxRequests: s2.maxRequests, onProgress: (n, max) => token === renderToken && drawBody(`lädt Seiten … ${n}/${max}`) });
        if (token !== renderToken) return;
        ui.loading = false;
        ui.result = { ...res, tab };
        if (!res.error) cache4.set(key2, { at: Date.now(), result: res });
        drawBody();
        if (ui.tab === "releases") {
          music.releases.markSeen();
          updateBadge();
        }
      }
      function menuFor(item, anchor) {
        const first = item.artists?.[0];
        const act = async (kind) => {
          toast(await music.act(kind, item));
          cache4.clear();
        };
        drawer.menu(anchor, [
          ["▶ Abspielen mit Radio", () => navigateEndpoint(endpoints.radio(item.videoId))],
          ["Ab hier in ytx-Reihenfolge", () => playAll(ui.result.items.indexOf(item))],
          ["👍 Mehr davon", () => act("more")],
          ["👎 Weniger davon", () => act("less")],
          first && [`Künstler bevorzugen: ${first.name}`, () => act("preferArtist")],
          first && [`Künstler blockieren: ${first.name}`, () => act("blockArtist")],
          ["Song ignorieren", () => act("ignoreSong")],
          first?.id && [`★ ${first.name} favorisieren`, async () => toast(await music.favorites.toggle({ type: "artist", id: first.id, name: first.name }) ? "Favorisiert" : "Entfernt")],
          first?.id && [`Ähnlich wie ${first.name}`, () => openArtistTab("similar", first)],
          first?.id && [`Mehr von ${first.name}`, () => openArtistTab("moreFrom", first)],
          ["Aus Profil ausschließen", () => act("excludeSong")]
        ].filter(Boolean));
      }
      let artistOverride = null;
      function openArtistTab(tab, artist) {
        artistOverride = artist;
        ui.tab = tab;
        ui.result = null;
        render3();
      }
      function playAll(start = 0) {
        const items = ui.result?.items || [];
        if (!items.length) return;
        ytxQueue.play(items, { start: Math.max(0, start), title: TABS.find(([id]) => id === ui.tab)?.[1] || "Mix" });
        toast(`ytx-Reihenfolge: ${items.length} Titel`);
      }
      function drawBody(status) {
        const main = drawer.main;
        main.replaceChildren();
        if (status) return main.append(h("div", { class: "status", text: status }));
        const r = ui.result;
        if (!r || r.tab && r.tab !== ui.tab) return;
        if (r.error) return main.append(h("div", { class: "status err", text: r.error }));
        if (ui.tab === "releases" && r.releases?.length) {
          main.append(h("div", { class: "section-title", text: "Veröffentlichungen" }));
          const grid = h("div", { class: "grid" });
          for (const rel of r.releases.slice(0, 24)) {
            const card = h("div", { class: "card", title: `${rel.artistName} · ${rel.title}` }, rel.thumbnail ? h("img", { src: rel.thumbnail, loading: "lazy", alt: "" }) : h("img", { alt: "" }), h("div", { class: ["title", rel.fresh && "new"], text: `${rel.fresh ? "● " : ""}${rel.title}` }), h("div", { class: "sub", text: `${rel.artistName}${rel.year ? ` · ${rel.year}` : ""}${rel.kind ? ` · ${rel.kind}` : ""}` }));
            card.addEventListener("click", () => openAlbum(rel.id));
            grid.append(card);
          }
          main.append(grid);
        } else if (ui.tab === "releases") {
          main.append(h("div", { class: "status", text: "Noch keine Veröffentlichungen bekannt. Favorisiere Künstler (★) oder höre ein paar Songs, dann „Jetzt prüfen“." }));
        }
        const items = r.items || [];
        const head = h("div", { class: "status" }, `${items.length} Titel${items.length ? ` · ${formatDuration(items.reduce((a, x) => a + (x.durationSec || 0), 0))}` : ""} · ${r.requests || 0} Seitenabrufe · ${Math.round(r.ms || 0)} ms${r.errors?.length ? ` · ${r.errors.length} Fehler` : ""}`);
        if (items.length) {
          const all = h("button", { class: "btn", type: "button", text: "▶ Alles abspielen", style: { marginLeft: "8px" } });
          all.addEventListener("click", () => playAll(0));
          head.append(all);
        }
        main.append(head);
        if (!items.length && ui.tab !== "releases") main.append(h("div", { class: "status", text: emptyHint() }));
        for (const it of items) main.append(trackRow(it, { explain: s2.explain && music.prefs().explain, onPlay: (x) => navigateEndpoint(endpoints.radio(x.videoId)), onMenu: menuFor }));
      }
      function emptyHint() {
        if (ui.tab === "longAgo") return "Noch nichts: hier landen Songs, die du früher gern gehört hast und seit über 45 Tagen nicht mehr.";
        if (ui.tab === "forYou" || ui.tab === "neverHeard") return "Zu wenig Daten. Favorisiere ein paar Künstler (★ in der Playerleiste) oder höre ein paar Songs mit eingeschaltetem Hörverlauf.";
        return "Keine passenden Titel gefunden. Blocklisten im ytx-Panel prüfen oder den Regler Richtung „Entdecken“ schieben.";
      }
      function drawQueue() {
        const main = drawer.main;
        const st = ytxQueue.state;
        main.replaceChildren();
        if (!st.items.length) return main.append(h("div", { class: "status", text: "Keine ytx-Reihenfolge aktiv. In einem Mix „▶ Alles abspielen“ wählen." }));
        const ctl = h("div", { class: "status" }, `${st.title || "Mix"} · ${st.index + 1}/${st.items.length} · Rest ${formatDuration(ytxQueue.remaining())} · ${st.active ? "aktiv" : st.note || "pausiert"}`);
        const b = h("button", { class: "btn sec", type: "button", text: st.active ? "Stop" : "Fortsetzen", style: { marginLeft: "8px" } });
        b.addEventListener("click", () => st.active ? ytxQueue.stop() : ytxQueue.resume());
        const c = h("button", { class: "btn sec", type: "button", text: "Leeren", style: { marginLeft: "6px" } });
        c.addEventListener("click", () => ytxQueue.clear());
        ctl.append(b, c);
        main.append(ctl);
        st.items.forEach((it, i) => {
          const row2 = trackRow(it, { explain: false, onPlay: () => ytxQueue.jumpTo(i), onMenu: menuFor });
          if (i === st.index) row2.style.background = "rgba(255,255,255,.1)";
          if (i < st.index) row2.style.opacity = ".5";
          main.append(row2);
        });
      }
      function render3() {
        if (!drawer.isOpen) return;
        drawTabs();
        drawTools();
        if (ui.tab === "queue") {
          ++renderToken;
          return drawQueue();
        }
        if (artistOverride && (ui.tab === "similar" || ui.tab === "moreFrom")) {
          const a = artistOverride;
          artistOverride = null;
          const args = { artist: a, ...ui.discovery == null ? {} : { discovery: ui.discovery } };
          const token = ++renderToken;
          drawBody("lädt …");
          buildMix(ui.tab, args, { maxRequests: s2.maxRequests }).then((res) => {
            if (token !== renderToken) return;
            ui.result = res;
            drawBody();
          });
          return;
        }
        if (ui.result) drawBody();
        else load5();
      }
      const offQueue = ytxQueue.on(() => drawer.isOpen && ui.tab === "queue" && drawQueue());
      const T3 = { primary: "var(--ytmusic-text-primary, #fff)", secondary: "var(--ytmusic-text-secondary, #aaa)" };
      const shelfTitle = (text, ...buttons) => h("div", { style: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: "8px", margin: "8px 0 16px" } }, h("div", { text, style: { font: "700 24px/1.3 Roboto, Arial, sans-serif", color: T3.primary, marginRight: "8px" } }), ...buttons);
      const reacted = (check) => waitFor(check, { timeout: 6e3 });
      const openAlbum = async (id) => {
        const before = location.href;
        const ok = await navigateEndpoint(endpoints.browse(id, null, "ALBUM"));
        if (!ok || !await reacted(() => location.href !== before)) location.href = `https://music.youtube.com/browse/${id}`;
      };
      const shelfRow = () => h("div", { style: { display: "flex", gap: "16px", overflowX: "auto", paddingBottom: "6px" } });
      const shelfCard = ({ img, title: title2, sub, highlight, song, onClick }) => {
        const card = h(
          "div",
          { "data-ytx-card": song ? "song" : "page", style: { flex: "none", width: "150px", cursor: "pointer", color: T3.primary, font: "400 13px/1.35 Roboto, Arial, sans-serif" } },
          img ? h("img", { src: img, loading: "eager", decoding: "async", alt: "", style: { width: "150px", height: "150px", borderRadius: "4px", objectFit: "cover", background: "rgba(255,255,255,.08)" } }) : h("div", { style: { width: "150px", height: "150px", borderRadius: "4px", background: "rgba(255,255,255,.08)" } }),
          h("div", { text: title2, style: { marginTop: "6px", fontWeight: "500", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", color: highlight ? "#ffc83d" : "inherit" } }),
          h("div", { text: sub, title: sub, style: { color: T3.secondary, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } })
        );
        const im = card.querySelector("img");
        im?.addEventListener("error", () => {
          if (im.src.includes("/hq720.jpg")) im.src = im.src.replace("/hq720.jpg", "/mqdefault.jpg");
        }, { once: true });
        card.addEventListener("click", (e) => {
          e.preventDefault();
          setTimeout(onClick, 30);
        });
        return card;
      };
      const warmed = /* @__PURE__ */ new Set();
      function warmImages(items) {
        const urls = items.map((i) => i.thumbnail).filter((u) => u && !warmed.has(u)).slice(0, 48);
        urls.forEach((u, i) => setTimeout(() => {
          warmed.add(u);
          const im = new Image();
          im.decoding = "async";
          im.src = u;
        }, i * 150));
      }
      const SHOWN = "m.hub.shown";
      const home = { pool: null, poolAt: 0, step: 0, turns: 0, picked: [], loading: false, picking: false, note: "", mode: ctx.state.get("m.hub.homeMode", "forYou") };
      const HOME_MODES = [
        ["forYou", "Für dich", "Für dich"],
        ["songMixes", "Song-Mixe", "Deine Song-Mixe"],
        ["neverHeard", "Noch nie gehört", "Noch nie gehört"],
        ["longAgo", "Lange nicht gehört", "Lange nicht gehört"],
        ["releases", "Neu", "Neu von deinen Künstlern"]
      ];
      const homeModes = () => [...HOME_MODES, ...music.prefs().genres.favorites.map((g) => [`genre:${g}`, g, g])];
      const modeLabel = (id) => homeModes().find(([m]) => m === id)?.[2] || "Für dich";
      function pickFresh(items, n) {
        const shown = new Set(ctx.state.get(SHOWN, []));
        let pool = items.filter((i) => !shown.has(i.videoId));
        if (pool.length < n) {
          shown.clear();
          pool = items.slice();
        }
        const w = pool.map((_, i) => 1 / Math.sqrt(i + 4));
        const out = [];
        while (out.length < n && pool.length) {
          let r = Math.random() * w.reduce((a, b) => a + b, 0);
          let k = 0;
          while (k < w.length - 1 && (r -= w[k]) > 0) k++;
          out.push(pool.splice(k, 1)[0]);
          w.splice(k, 1);
        }
        ctx.state.set(SHOWN, [...shown, ...out.map((x) => x.videoId)].slice(-400));
        return out;
      }
      const isGenre = (x) => x.sources?.some((s3) => s3.kind === "genre");
      function pickMixed(items, n) {
        const favs = music.prefs().genres;
        if (home.mode !== "forYou" || !favs.inForYou || !favs.favorites.length) return pickFresh(items, n);
        const genre = pickFresh(items.filter(isGenre), Math.round(n / 3));
        const rest = pickFresh(items.filter((x) => !isGenre(x)), n - genre.length);
        const out = rest.slice();
        genre.forEach((g, i) => out.splice(Math.min(out.length, 1 + i * 3), 0, g));
        return out;
      }
      async function loadPool() {
        const base2 = music.effective().discovery;
        const discovery2 = Math.min(1, base2 + [0, 0.25, 0.5][home.step % 3]);
        const mode = homeModes().some(([m]) => m === home.mode) ? home.mode : "forYou";
        home.note = "";
        let res;
        if (mode === "songMixes") res = await buildMix("songMixes", {}, { maxRequests: 0, limit: 200 });
        else if (mode.startsWith("genre:")) res = await buildMix("genre", { genre: mode.slice(6), discovery: discovery2 }, { maxRequests: 8, limit: 60 });
        else res = await buildMix(mode, { discovery: discovery2 }, { maxRequests: 8, limit: 120 });
        if (res.error) home.note = res.error;
        home.poolMode = home.mode;
        if (!res.items?.length && mode === "forYou") {
          const favs = music.prefs().genres.favorites;
          if (favs.length) {
            const genre = favs[Math.floor(Math.random() * favs.length)];
            res = await buildMix("genre", { genre, discovery: discovery2 }, { maxRequests: 6, limit: 60 });
            home.note = `Aus deinem Lieblingsgenre ${genre}`;
          }
        }
        home.pool = res.items || [];
        warmImages(home.pool);
        home.poolAt = Date.now();
      }
      async function shuffle(target, rebuild = false) {
        if (home.loading) return;
        home.loading = true;
        drawForYou(target, true);
        try {
          const shownCount = ctx.state.get(SHOWN, []).length;
          home.turns++;
          if (rebuild || !home.pool || home.poolMode !== home.mode || home.turns % 3 === 0 || Date.now() - home.poolAt > 30 * 60 * 1e3 || home.pool.length && shownCount >= home.pool.length * 0.6) {
            if (rebuild) home.step++;
            await Promise.race([loadPool(), new Promise((_, rej) => setTimeout(() => rej(new Error("Zeitüberschreitung, Netz zu langsam")), 25e3))]);
          }
          home.picked = pickMixed(home.pool, 12);
        } catch (e) {
          home.note = `Fehler: ${e.message}`;
        } finally {
          home.loading = false;
          drawForYou(target, true);
        }
      }
      function openInDrawer(mode) {
        if (mode?.startsWith("genre:")) {
          ui.tab = "genre";
          ui.genre = mode.slice(6);
          ctx.state.set("m.hub.genre", ui.genre);
        } else if (mode) ui.tab = mode;
        ctx.state.set("m.hub.tab", ui.tab);
        ui.result = null;
        drawer.open();
        render3();
      }
      function chipBar(target) {
        const bar = h("div", { class: "ytx-m-chips" });
        for (const [id, label] of homeModes()) {
          const on = home.mode === id;
          const text = id === "releases" && badge2 ? `${label} · ${badge2}` : label;
          const c = h("button", { type: "button", class: "ytx-m-chip", "aria-pressed": String(on), text, title: on ? "Nochmal tippen mischt neu" : "" });
          c.addEventListener("click", (e) => {
            e.preventDefault();
            home.mode = id;
            ctx.state.set("m.hub.homeMode", id);
            shuffle(target);
            drawReleases(shelf.node?.__rel);
          });
          bar.append(c);
        }
        const add2 = h("button", { type: "button", class: "ytx-m-chip ghost", "aria-expanded": String(home.picking), title: "Genres als Chips hinzufügen oder entfernen", text: home.picking ? "✓ Fertig" : "+ Genre" });
        add2.addEventListener("click", (e) => {
          e.preventDefault();
          home.picking = !home.picking;
          drawForYou(target, true);
        });
        bar.append(add2);
        return bar;
      }
      function genrePicker(target) {
        const favs = music.prefs().genres.favorites;
        const setFavs = (fn) => music.updatePrefs((p) => p.genres.favorites = fn(p.genres.favorites));
        const add2 = (g) => {
          g = g.trim();
          if (!g || favs.some((x) => x.toLowerCase() === g.toLowerCase())) return;
          setFavs((list) => [...list, g]);
          reload();
        };
        const reload = () => {
          home.pool = null;
          shuffle(target);
        };
        const remove2 = (g) => {
          setFavs((list) => list.filter((x) => x !== g));
          if (home.mode === `genre:${g}`) {
            home.mode = "forYou";
            ctx.state.set("m.hub.homeMode", "forYou");
          }
          reload();
        };
        const chip = (text, title2, run2, ghost = false) => {
          const c = h("button", { type: "button", class: ghost ? "ytx-m-chip ghost" : "ytx-m-chip", text, title: title2 });
          c.addEventListener("click", (e) => {
            e.preventDefault();
            run2();
          });
          return c;
        };
        const input = h("input", { type: "search", class: "ytx-m-input", placeholder: "Anderes Genre eingeben", list: "ytx-genres-home" });
        const dl = h("datalist", { id: "ytx-genres-home" }, ...ALL_GENRES.map((g) => h("option", { value: g })));
        catalog.moods().then((m) => dl.replaceChildren(...[.../* @__PURE__ */ new Set([...ALL_GENRES, ...m.genres.map((g) => g.name)])].map((g) => h("option", { value: g })))).catch(() => {
        });
        input.addEventListener("change", () => add2(input.value));
        const label = (text) => h("span", { class: "ytx-m-pick-label", text });
        const last3 = ctx.state.get("m.hub.genre", "");
        return h(
          "div",
          { class: "ytx-m-pick" },
          favs.length ? h("div", { class: "ytx-m-chips" }, label("Deine Genres"), ...favs.map((g) => chip(`${g} ×`, "Entfernen", () => remove2(g)))) : null,
          h("div", { class: "ytx-m-chips" }, label("Vorschläge"), ...suggestGenres(favs, { extra: last3 ? [last3] : [] }).map((g) => chip(`+ ${g}`, "Als Chip hinzufügen", () => add2(g), true)), input, dl)
        );
      }
      function moreMenu(anchor, target) {
        showMenu(anchor, [
          { label: "Mehr Neues", run: () => shuffle(target, true) },
          { label: "Ganze Liste im Mix-Fenster", run: () => openInDrawer(home.mode) },
          { label: "Einstellungen", run: () => {
            const panel = pageWindow.__ytx?.panel;
            panel?.open();
            panel?.select("features");
          } }
        ]);
      }
      function drawForYou(target, force = false) {
        if (!target) return;
        if (!s2.forYouShelf) {
          target.replaceChildren();
          return;
        }
        if (!force && target.__drawn) return;
        target.__drawn = true;
        if (!home.picked.length && !home.loading && !home.pool) {
          shuffle(target);
          return;
        }
        const mix = iconButton({ icon: "refresh", title: home.loading ? "Mischt …" : "Neu mischen", onClick: () => shuffle(target) });
        mix.classList.toggle("ytx-m-spin", home.loading);
        const play = iconButton({ icon: "play", title: "Alle abspielen", onClick: () => home.picked.length && ytxQueue.play(home.picked, { title: modeLabel(home.mode) }) });
        const more = iconButton({ icon: "more", title: "Mehr", onClick: (e, b) => moreMenu(b, target) });
        const head = h(
          "div",
          { style: { display: "flex", alignItems: "center", gap: "4px", margin: "4px 0 12px" } },
          h("div", { text: modeLabel(home.mode), style: { flex: "1", minWidth: "0", font: "700 24px/1.3 Roboto, Arial, sans-serif", color: T3.primary, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" } }),
          mix,
          play,
          more
        );
        const row2 = shelfRow();
        for (const it of home.picked) {
          row2.append(shelfCard({ song: true, img: it.thumbnail, title: it.title, sub: home.mode === "songMixes" ? `Mix · ${it.artists.map((a) => a.name).join(", ")}` : `${it.artists.map((a) => a.name).join(", ")}${it.reasons?.[0] ? ` · ${it.reasons[0]}` : ""}`, onClick: async () => {
            const before = location.href;
            const playing = () => playerApi()?.getVideoData?.()?.video_id;
            const was = playing();
            const ok = await navigateEndpoint(endpoints.radio(it.videoId));
            if (!ok || !await reacted(() => location.href !== before || playing() === it.videoId || playing() !== was)) location.href = `https://music.youtube.com/watch?v=${it.videoId}&list=RDAMVM${it.videoId}`;
          } }));
        }
        const children = [chipBar(target), home.picking ? genrePicker(target) : null, head].filter(Boolean);
        const hint = (text) => h("div", { text, style: { color: T3.secondary, font: "400 14px Roboto, Arial, sans-serif", margin: "0 0 16px" } });
        if (home.note) children.push(hint(home.note));
        if (home.picked.length) children.push(row2);
        else if (!home.loading && home.mode !== "forYou") children.push(hint("Für diesen Mix gibt es gerade keine Titel. Probier einen anderen Chip."));
        else if (!home.loading) children.push(hint("Noch zu wenig Daten. Favorisiere ein paar Künstler (★ in der Playerleiste), merke dir Genres oder hör ein paar Songs, dann erscheinen hier Vorschläge."));
        target.replaceChildren(...children);
      }
      async function drawReleases(node) {
        if (!node) return;
        if (!s2.homeShelf || s2.forYouShelf && home.mode === "releases") {
          node.replaceChildren();
          node.__at = 0;
          return;
        }
        if (node.__at && Date.now() - node.__at < 60 * 1e3) return;
        node.__at = Date.now();
        const list = await followedReleases(12).catch(() => []);
        if (!list.length) {
          node.replaceChildren();
          return;
        }
        const row2 = shelfRow();
        for (const r of list) row2.append(shelfCard({ img: r.thumbnail, title: `${r.fresh ? "● " : ""}${r.title}`, sub: `${r.artistName}${r.kind ? ` · ${r.kind}` : ""}`, highlight: r.fresh, onClick: () => openAlbum(r.id) }));
        node.replaceChildren(shelfTitle("Neu von deinen Künstlern"), row2);
      }
      const shelf = ctx.mount({
        id: "m.hub.homeShelf",
        anchor: "m.browse.top",
        position: "prepend",
        when: () => (s2.homeShelf || s2.forYouShelf) && ctx.nav.page === "home",
        create: () => {
          const forYou2 = h("div", { class: "ytx-m-shelf-foryou" });
          const rel = h("div", { class: "ytx-m-shelf-releases" });
          const node = h("div", { class: "ytx-m-shelf", style: { margin: "0 0 24px" } }, forYou2, rel);
          node.__forYou = forYou2;
          node.__rel = rel;
          return node;
        },
        update: (node) => {
          drawForYou(node.__forYou);
          drawReleases(node.__rel);
        }
      });
      const offs = [
        music.on("releases", () => {
          updateBadge();
          if (shelf.node?.__rel) shelf.node.__rel.__at = 0;
          shelf.refresh();
          cache4.clear();
        }),
        music.on("favorites", () => cache4.clear()),
        music.on("prefs", () => {
          cache4.clear();
          if (shelf.node?.__forYou && !home.loading) drawForYou(shelf.node.__forYou, true);
        }),
        music.on("session", () => drawer.isOpen && drawTools())
      ];
      updateBadge();
      const chipsAttr = () => document.documentElement.toggleAttribute("data-ytx-mchips-off", !!(s2.forYouShelf && s2.hideYouTubeChips));
      chipsAttr();
      return {
        drawer,
        open: () => {
          drawer.open();
          render3();
        },
        update(next) {
          s2 = next;
          chipsAttr();
          btn2.refresh();
          if (shelf.node?.__forYou) drawForYou(shelf.node.__forYou, true);
          shelf.refresh();
          render3();
        },
        onPage() {
          shelf.refresh();
        },
        dispose() {
          offQueue();
          for (const off of offs) off();
          btn2.destroy();
          document.documentElement.removeAttribute("data-ytx-mchips-off");
          shelf.destroy();
          drawer.host.remove();
        },
        health() {
          if (s2.navButton && !btn2.ok) return { status: "warn", detail: "Kopfzeile für den Mix-Button nicht gefunden" };
          const r = ui.result;
          return { status: r?.errors?.length ? "warn" : "ok", detail: `Button da${badge2 ? ` · ${badge2} neue Veröffentlichungen` : ""}${r ? ` · letzter Mix ${r.items?.length || 0} Titel, ${r.requests} Abrufe${r.errors?.length ? `, Fehler: ${r.errors[0]}` : ""}` : ""}` };
        }
      };
    }
  };

  // src/core/clipboard.js
  var clipboardState = { last: null, method: null };
  async function copyText(text) {
    clipboardState.last = text;
    if (typeof GM_setClipboard === "function") {
      try {
        GM_setClipboard(text, "text");
        clipboardState.method = "gm";
        return true;
      } catch (e) {
        log.warn("GM_setClipboard", e);
      }
    }
    try {
      await navigator.clipboard.writeText(text);
      clipboardState.method = "navigator";
      return true;
    } catch {
    }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
      document.body.append(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      if (ok) {
        clipboardState.method = "execCommand";
        return true;
      }
    } catch {
    }
    clipboardState.method = "failed";
    log.warn("clipboard: kopieren fehlgeschlagen");
    return false;
  }

  // src/features/music/logic/recap.js
  function weekStart(ts) {
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - (d.getDay() + 6) % 7);
    return d.getTime();
  }
  var lastWeekStart = (now) => weekStart(weekStart(now) - DAY);
  var MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  function weekLabel(start) {
    const a = new Date(start);
    const b = new Date(start);
    b.setDate(b.getDate() + 6);
    const same2 = a.getMonth() === b.getMonth();
    const year = a.getFullYear() === b.getFullYear() ? "" : ` ${a.getFullYear()}`;
    return `${a.getDate()}.${same2 ? "" : ` ${MONTHS[a.getMonth()]}${year}`} bis ${b.getDate()}. ${MONTHS[b.getMonth()]} ${b.getFullYear()}`;
  }
  function weeklyRecap(plays, start, { limit = 5 } = {}) {
    const end = start + 7 * DAY;
    const firstSeen = /* @__PURE__ */ new Map();
    for (const p of plays) {
      for (const a of p.artists || []) {
        const k = artistKey(a);
        if (!k) continue;
        const prev2 = firstSeen.get(k);
        if (prev2 == null || p.startedAt < prev2) firstSeen.set(k, p.startedAt);
      }
    }
    const week = plays.filter((p) => p.startedAt >= start && p.startedAt < end);
    if (!week.length) return null;
    const artists = /* @__PURE__ */ new Map();
    const songs = /* @__PURE__ */ new Map();
    const days = Array(7).fill(0);
    let listenedSec = 0;
    let skips = 0;
    for (const p of week) {
      listenedSec += p.listenedSec || 0;
      days[(new Date(p.startedAt).getDay() + 6) % 7] += p.listenedSec || 0;
      if (p.skipped) skips++;
      const s2 = songs.get(p.videoId) || { videoId: p.videoId, title: p.title, artists: p.artists || [], plays: 0, listenedSec: 0 };
      s2.plays++;
      s2.listenedSec += p.listenedSec || 0;
      songs.set(p.videoId, s2);
      const seen3 = /* @__PURE__ */ new Set();
      for (const a of p.artists || []) {
        const k = artistKey(a);
        if (!k || seen3.has(k)) continue;
        seen3.add(k);
        const v = artists.get(k) || { key: k, id: a.id || null, name: a.name, plays: 0, listenedSec: 0, isNew: firstSeen.get(k) >= start };
        v.plays++;
        v.listenedSec += p.listenedSec || 0;
        artists.set(k, v);
      }
    }
    const byTime = (a, b) => b.listenedSec - a.listenedSec || b.plays - a.plays;
    const byPlays = (a, b) => b.plays - a.plays || b.listenedSec - a.listenedSec;
    const all = [...artists.values()].sort(byTime);
    return {
      start,
      end,
      label: weekLabel(start),
      plays: week.length,
      listenedSec,
      days,
      skipRate: week.length ? skips / week.length : 0,
      songCount: songs.size,
      artistCount: artists.size,
      topArtists: all.slice(0, limit),
      topSongs: [...songs.values()].sort(byPlays).slice(0, limit),
      newArtists: all.filter((a) => a.isNew).slice(0, 8),
      newArtistCount: all.filter((a) => a.isNew).length
    };
  }
  function recapText(r, fmt) {
    const names = (list) => list.map((a) => a.name).join(", ");
    return [
      `Meine Musikwoche ${r.label}`,
      `${fmt(r.listenedSec)} gehört · ${r.plays} Wiedergaben · ${r.songCount} Songs · ${r.artistCount} Künstler`,
      "",
      "Top-Künstler",
      ...r.topArtists.map((a, i) => `${i + 1}. ${a.name} (${fmt(a.listenedSec)})`),
      "",
      "Top-Songs",
      ...r.topSongs.map((s2, i) => `${i + 1}. ${s2.title}, ${names(s2.artists)} (${s2.plays}×)`),
      ...r.newArtists.length ? ["", `Neu entdeckt (${r.newArtistCount})`, names(r.newArtists)] : []
    ].join("\n");
  }

  // src/features/music/weekly.js
  var SEEN = "weeklySeen";
  var DAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
  var CSS5 = `
.ytx-rc-sum { font-size: 16px; }
.ytx-rc-sum b { font-weight: 700; }
.ytx-rc-days { display: grid; grid-template-columns: repeat(7, 1fr); gap: 8px; margin: 16px 0 0; }
.ytx-rc-day { display: flex; flex-direction: column; align-items: center; gap: 6px; font-size: 12px; line-height: 16px; color: var(--yx-fg2); }
.ytx-rc-day i { display: flex; align-items: flex-end; width: 100%; height: 56px; border-radius: 6px; overflow: hidden; background: var(--yx-tone); }
.ytx-rc-day i::after { content: ''; width: 100%; height: var(--v); background: color-mix(in srgb, var(--yx-fg) 45%, transparent); }
.ytx-rc-day[data-top] { color: var(--yx-fg); font-weight: 500; }
.ytx-rc-day[data-top] i::after { background: var(--yx-fg); }
.ytx-rc h4 { margin: 28px 0 8px; font: 700 16px/1.3 Roboto, Arial, sans-serif; color: var(--yx-fg); }
.ytx-rc-artist { padding: 7px 0; }
.ytx-rc-artist > div { display: flex; gap: 12px; }
.ytx-rc-name { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.ytx-rc-num { flex: none; color: var(--yx-fg2); font-variant-numeric: tabular-nums; }
.ytx-rc-artist > i { display: block; height: 4px; margin-top: 6px; border-radius: 2px; background: linear-gradient(var(--yx-fg), var(--yx-fg)) 0 0 / var(--v) 100% no-repeat var(--yx-tone); }
.ytx-rc-song { display: flex; align-items: center; gap: 12px; padding: 6px 0; }
.ytx-rc-song img { flex: none; width: 48px; height: 48px; border-radius: 6px; object-fit: cover; background: var(--yx-tone); }
.ytx-rc-song > div:not(.ytx-rc-num) { flex: 1; min-width: 0; }
.ytx-rc-song .ytx-rc-name + .ytx-rc-name { font-size: 13px; color: var(--yx-fg2); }
.ytx-rc-new { display: flex; flex-wrap: wrap; gap: 8px; }
.ytx-rc-new > * { all: unset; box-sizing: border-box; max-width: 100%; height: 36px; padding: 0 14px; border-radius: 18px; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font: 500 14px/36px Roboto, Arial, sans-serif; color: var(--yx-fg); background: var(--yx-tone); }
.ytx-rc-new > button { cursor: pointer; }
.ytx-rc-new > button:hover, .ytx-rc-new > button:active { background: var(--yx-tone2); }
.ytx-rc-new > button:focus-visible { outline: 2px solid var(--yx-fg); }
.ytx-rc-new > span { padding: 0 4px; color: var(--yx-fg2); background: none; }
.ytx-rc-empty { color: var(--yx-fg2); }
`;
  var closeRecap = () => closeSheet();
  var pct2 = (v, max) => `${max ? Math.max(v ? 4 : 0, Math.round(v / max * 100)) : 0}%`;
  function recapBody(r) {
    const line = (cls, text) => h("div", { class: cls, text });
    const withVar = (el, v) => {
      el.style.setProperty("--v", v);
      return el;
    };
    const maxDay = Math.max(...r.days);
    const maxArtist = r.topArtists[0]?.listenedSec || 0;
    const more = r.newArtistCount - r.newArtists.length;
    return h(
      "div",
      { class: "ytx-rc" },
      h("div", { class: "ytx-rc-sum" }, h("b", { text: formatDuration(r.listenedSec) }), ` gehört, ${r.songCount} Titel von ${r.artistCount} Künstlern`),
      h("div", { class: "ytx-rc-days" }, ...r.days.map((sec, i) => withVar(h("div", { class: "ytx-rc-day", "data-top": maxDay > 0 && sec === maxDay, title: formatDuration(sec) }, h("i"), DAYS[i]), pct2(sec, maxDay)))),
      h("h4", { text: "Am längsten gehört" }),
      ...r.topArtists.map((a) => withVar(h("div", { class: "ytx-rc-artist" }, h("div", null, line("ytx-rc-name", a.name), line("ytx-rc-num", formatDuration(a.listenedSec))), h("i")), pct2(a.listenedSec, maxArtist))),
      h("h4", { text: "Am häufigsten gespielt" }),
      ...r.topSongs.map((s2) => h(
        "div",
        { class: "ytx-rc-song" },
        h("img", { src: `https://i.ytimg.com/vi/${encodeURIComponent(s2.videoId)}/mqdefault.jpg`, alt: "", loading: "lazy" }),
        h("div", null, line("ytx-rc-name", s2.title), line("ytx-rc-name", s2.artists.map((a) => a.name).join(", "))),
        line("ytx-rc-num", `${s2.plays}×`)
      )),
      h("h4", { text: "Neu entdeckt" }),
      r.newArtists.length ? h(
        "div",
        { class: "ytx-rc-new" },
        ...r.newArtists.map((a) => a.id ? h("button", { type: "button", text: a.name, onclick: () => {
          closeSheet();
          navigateEndpoint(endpoints.browse(a.id, null, "ARTIST"));
        } }) : h("div", { text: a.name })),
        more > 0 && h("span", { text: `und ${more} weitere` })
      ) : line("ytx-rc-empty", "Diese Woche war kein neuer Künstler dabei.")
    );
  }
  function render2(r) {
    openSheet({
      title: "Deine Musikwoche",
      sub: r.label,
      css: CSS5,
      body: recapBody(r),
      actions: [{ icon: "copy", label: "Als Text kopieren", run: async () => toast(await copyText(recapText(r, formatDuration)) ? "Rückblick kopiert" : "Kopieren fehlgeschlagen") }]
    });
  }
  async function showRecap(start = lastWeekStart(Date.now())) {
    const plays = await music.history.list({ from: 0 });
    const r = weeklyRecap(plays, start);
    if (!r) return false;
    render2(r);
    return true;
  }
  var weeklyFeature = {
    id: "m.weekly",
    site: "music",
    label: "Wochenrückblick",
    group: "Hören",
    description: "Ab Montag einmal pro Woche eine kleine Karte: Hörzeit, Top-Künstler, Top-Songs und neu entdeckte Künstler der letzten Woche. Jederzeit auch im Tab „Statistik“",
    stability: "hoch",
    settings: {},
    setup(ctx) {
      let last3 = null;
      const check = async () => {
        try {
          const start = lastWeekStart(Date.now());
          if (await music.getMeta(SEEN) === start) return;
          const shown = await showRecap(start);
          await music.setMeta(SEEN, start);
          last3 = { at: Date.now(), start, shown };
        } catch (e) {
          ctx.log.warn("music weekly", e);
          last3 = { at: Date.now(), error: e.message };
        }
      };
      const t = setTimeout(check, 6e3);
      return {
        check,
        dispose() {
          clearTimeout(t);
          closeRecap();
        },
        health() {
          if (!last3) return { status: "skip", detail: "prüft kurz nach dem Laden" };
          if (last3.error) return { status: "warn", detail: last3.error };
          return { status: "ok", detail: last3.shown ? "Rückblick dieser Woche gezeigt" : "keine Hördaten letzte Woche" };
        }
      };
    }
  };

  // src/features/music/sleepTimer.js
  var OPTIONS = [[15, "15 Minuten"], [30, "30 Minuten"], [45, "45 Minuten"], [60, "60 Minuten"], [0, "Ende des Titels"]];
  var video = () => document.querySelector("video");
  function pause() {
    const p = document.getElementById("movie_player");
    if (typeof p?.pauseVideo === "function") p.pauseVideo();
    else video()?.pause();
  }
  var sleepTimerFeature = {
    id: "m.sleepTimer",
    site: "music",
    label: "Sleep-Timer",
    group: "Hören",
    description: "Mond-Knopf in der Playerleiste: Die Wiedergabe pausiert nach 15 bis 60 Minuten oder am Ende des Titels",
    stability: "hoch",
    anchors: ["m.bar.middleButtons"],
    settings: {
      button: { type: "toggle", label: "Knopf in der Playerleiste", default: true }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      const st = { until: 0, endOfTrack: false, timer: 0 };
      const active = () => !!st.until || st.endOfTrack;
      const label = () => {
        if (st.endOfTrack) return "Ende";
        if (!st.until) return "";
        return `${Math.max(1, Math.ceil((st.until - Date.now()) / 6e4))}m`;
      };
      const stop = () => {
        clearInterval(st.timer);
        st.timer = 0;
        st.until = 0;
        st.endOfTrack = false;
        bar.refresh();
      };
      const tick2 = () => {
        if (st.until && Date.now() >= st.until) {
          pause();
          toast("Sleep-Timer: Wiedergabe pausiert");
          return stop();
        }
        const v = video();
        if (st.endOfTrack && v && isFinite(v.duration) && v.duration - v.currentTime < 1.2) {
          pause();
          toast("Sleep-Timer: Titel zu Ende, pausiert");
          return stop();
        }
        bar.refresh();
      };
      const start = (minutes) => {
        stop();
        if (minutes) st.until = Date.now() + minutes * 6e4;
        else st.endOfTrack = true;
        st.timer = setInterval(tick2, 1e3);
        toast(minutes ? `Sleep-Timer: ${minutes} Minuten` : "Sleep-Timer: bis zum Ende des Titels");
        bar.refresh();
      };
      const menu = (btn2) => {
        const items = OPTIONS.map(([m, l]) => ({ label: l, checked: m ? void 0 : st.endOfTrack, run: () => start(m) }));
        if (active()) items.push({ sep: true }, { label: "Timer ausschalten", run: stop });
        showMenu(btn2, items);
      };
      const bar = ctx.mount({
        id: "m.sleep.bar",
        anchor: "m.bar.middleButtons",
        position: "prepend",
        when: () => s2.button,
        create: () => iconButton({ icon: "moon", title: "Sleep-Timer", pressed: false, onClick: (e, b) => menu(b) }),
        update: (node) => {
          node.setAttribute("aria-pressed", String(active()));
          const l = label();
          node.querySelector(".ytx-m-lbl")?.remove();
          if (l) node.append(Object.assign(document.createElement("span"), { className: "ytx-m-lbl", textContent: l }));
        }
      });
      return {
        update(next) {
          s2 = next;
          bar.refresh();
        },
        onVideo() {
          bar.refresh();
        },
        dispose() {
          stop();
          bar.destroy();
        },
        health() {
          return s2.button && !bar.ok ? { status: "warn", detail: "Playerleiste nicht gefunden" } : { status: "ok", detail: active() ? `läuft: ${label()}` : "bereit" };
        }
      };
    }
  };

  // src/features/music/logic/queue.js
  function skipDecision(track, ctx) {
    if (!track?.videoId) return null;
    const { rules: rules2, profile, settings = {}, recentKeys, recentIds: recentIds2, now = Date.now() } = ctx;
    const blocked = rules2 && blockReason(track, rules2);
    if (blocked) return blocked;
    if (settings.onlyKnownArtists && profile) {
      const known3 = (track.artists || []).some((a) => profile.artistPlays(artistKey(a)) >= 2 || profile.artists.get(artistKey(a))?.favorite);
      if (!known3) return { kind: "unknown", label: "Unbekannter Künstler (Session „Nur bekannte Musik“)" };
    }
    if (settings.skipHighSkip && profile?.isHighSkip(track.videoId)) return { kind: "highSkip", label: "Oft übersprungen" };
    if (settings.skipDuplicates !== false && recentKeys) {
      const k = trackKey(track);
      const seen3 = recentKeys.get(k);
      if (seen3 && seen3.videoId !== track.videoId && now - seen3.ts < 3 * 3600 * 1e3) return { kind: "duplicate", label: "Andere Fassung schon gespielt" };
    }
    if (settings.skipRecentlyPlayed && recentIds2) {
      const ts = recentIds2.get(track.videoId);
      if (ts && now - ts < 2 * 3600 * 1e3) return { kind: "recent", label: "Kürzlich gespielt" };
    }
    return null;
  }
  function queueTotals(items, selectedIndex2, positionSec = 0) {
    let total = 0;
    let remaining = 0;
    let unknown = 0;
    items.forEach((it, i) => {
      if (!it.durationSec) {
        unknown++;
        return;
      }
      total += it.durationSec;
      if (i > selectedIndex2) remaining += it.durationSec;
      else if (i === selectedIndex2) remaining += Math.max(0, it.durationSec - positionSec);
    });
    return { total, remaining, unknown, count: items.length, after: Math.max(0, items.length - selectedIndex2 - 1) };
  }

  // src/features/music/logic/lyrics.js
  var LYRICS_FORMATS = [
    ["plain", "Nur Text"],
    ["header", "Mit Titel und Künstler"],
    ["timestamps", "Mit Zeitstempeln"],
    ["lrc", "LRC-Datei"]
  ];
  function stamp(ms, lrc) {
    const total = Math.max(0, Math.floor(ms / 10));
    const cs = total % 100;
    const s2 = Math.floor(total / 100) % 60;
    const m = Math.floor(total / 6e3);
    return lrc ? `${String(m).padStart(2, "0")}:${String(s2).padStart(2, "0")}.${String(cs).padStart(2, "0")}` : `${m}:${String(s2).padStart(2, "0")}`;
  }
  function formatLyrics(data2, { mode = "plain", meta = {} } = {}) {
    if (!data2?.available || !data2.lines?.length) return "";
    const lines2 = data2.lines.map((l) => ({ text: String(l.text ?? "").replace(/\s+$/, ""), startMs: l.startMs }));
    const who = (meta.artists || []).map((a) => a.name).join(", ");
    if (mode === "lrc") {
      const head = [meta.title && `[ti:${meta.title}]`, who && `[ar:${who}]`, meta.album?.name && `[al:${meta.album.name}]`].filter(Boolean);
      const body = data2.timed ? lines2.map((l) => `[${stamp(l.startMs || 0, true)}]${l.text}`) : lines2.map((l) => l.text);
      return [...head, ...body].join("\n");
    }
    if (mode === "timestamps" && data2.timed) return lines2.map((l) => `[${stamp(l.startMs || 0, false)}] ${l.text}`).join("\n");
    const text = lines2.map((l) => l.text).join("\n").replace(/\n{3,}/g, "\n\n").trim();
    if (mode === "header") return [`${meta.title || ""}${who ? ` – ${who}` : ""}`.trim(), "", text, data2.source ? `
${data2.source}` : ""].join("\n").trim();
    return text;
  }

  // src/features/music/player.js
  function queueItemOf(raw) {
    if (!raw) return null;
    return parseQueueItem(raw) || parseQueueItem({ playlistPanelVideoRenderer: raw });
  }
  var SKIP_SETTING = { term: "skipBlocked", artist: "skipBlocked", song: "skipBlocked", highSkip: "skipHighSkip", duplicate: "skipDuplicates", recent: "skipRecentlyPlayed", unknown: null };
  var smartQueueFeature = {
    id: "m.smartQueue",
    site: "music",
    label: "Smart Queue (Auto-Skip & Markierungen)",
    group: "Warteschlange",
    description: "Markiert in YouTubes Warteschlange blockierte, oft übersprungene und doppelte Titel und überspringt sie auf Wunsch automatisch. Die Warteschlange selbst wird nicht umgebaut. Regeln im Tab „Musik“",
    stability: "mittel",
    settings: {
      marks: { type: "toggle", label: "Markierungen in der Warteschlange", default: true },
      notify: { type: "toggle", label: "Hinweis beim automatischen Überspringen", default: true }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      let profile = null;
      const recentKeys = /* @__PURE__ */ new Map();
      const recentIds2 = /* @__PURE__ */ new Map();
      const stats2 = { skipped: 0, last: null, marked: 0 };
      let lastVideo = null;
      let decidedFor = null;
      let userPicked = { videoId: null, at: 0 };
      let burst = [];
      const loadProfile = debounce(async () => {
        try {
          profile = await music.profile();
          for (const p of (profile.playsList || []).slice(-300)) {
            recentIds2.set(p.videoId, Math.max(recentIds2.get(p.videoId) || 0, p.startedAt));
            recentKeys.set(trackKey(p), { videoId: p.videoId, ts: p.startedAt });
          }
        } catch (e) {
          ctx.log.warn("smart queue profil", e);
        }
      }, 800);
      loadProfile();
      const offs = [music.on("plays", loadProfile), music.on("favorites", loadProfile), music.on("feedback", loadProfile), music.on("prefs", loadProfile)];
      offs.push(
        listen(document, "click", (e) => {
          const item = e.target?.closest?.("ytmusic-player-queue-item");
          const d = item && dataOf(item);
          const vid = queueItemOf(d)?.videoId;
          if (vid) userPicked = { videoId: vid, at: Date.now() };
        }, true)
      );
      const decide = (track, withHistory = true) => {
        const prefs = music.prefs();
        const eff = music.effective();
        const settings = { ...prefs.smartQueue, skipHighSkip: eff.skipHighSkip, skipRecentlyPlayed: eff.skipRecentlyPlayed, onlyKnownArtists: eff.onlyKnownArtists };
        return skipDecision(track, { rules: music.rules(), profile, settings, recentKeys: withHistory ? recentKeys : null, recentIds: withHistory ? recentIds2 : null });
      };
      const tick2 = () => {
        const t = currentTrack();
        if (!t || t.ad) return;
        const now = Date.now();
        if (t.videoId !== lastVideo) {
          lastVideo = t.videoId;
          decidedFor = null;
        }
        if (decidedFor === t.videoId || !t.title) return;
        decidedFor = t.videoId;
        const prefs = music.prefs();
        const d = decide(t);
        recentIds2.set(t.videoId, now);
        if (!recentKeys.has(trackKey(t)) || recentKeys.get(trackKey(t)).videoId === t.videoId) recentKeys.set(trackKey(t), { videoId: t.videoId, ts: now });
        if (!d) return;
        stats2.last = { title: t.title, reason: d.label, at: now, skipped: false };
        const key2 = SKIP_SETTING[d.kind];
        const allowed = d.kind === "unknown" ? true : !!prefs.smartQueue[key2] || d.kind === "highSkip" && music.effective().skipHighSkip;
        if (!prefs.smartQueue.autoSkip || prefs.smartQueue.markOnly || !allowed) return;
        if (userPicked.videoId === t.videoId && now - userPicked.at < 15e3) return;
        if (ytxQueue.state.active && ytxQueue.state.items[ytxQueue.state.index]?.videoId === t.videoId) return;
        burst = burst.filter((x) => now - x < 3e4);
        if (burst.length >= 6) {
          stats2.last.reason += " (Schutz: zu viele Sprünge, pausiert)";
          return;
        }
        burst.push(now);
        autoSkipped.set(t.videoId, now);
        stats2.skipped++;
        stats2.last.skipped = true;
        if (s2.notify) toast(`Übersprungen: ${t.title} – ${d.label}`);
        nextVideo();
      };
      const marks = () => {
        if (!s2.marks) return;
        const items = qsa("ytmusic-player-page ytmusic-player-queue-item, ytmusic-player-queue ytmusic-player-queue-item");
        const seenKeys = /* @__PURE__ */ new Map();
        let n = 0;
        for (const el of items) {
          const raw = dataOf(el);
          const p = queueItemOf(raw);
          const old = el.querySelector(":scope .ytx-m-mark");
          if (!p?.videoId) continue;
          const k = trackKey(p);
          let d = decide(p, false);
          if (!d && seenKeys.has(k) && seenKeys.get(k) !== p.videoId) d = { kind: "duplicate", label: "Doppelt" };
          seenKeys.set(k, p.videoId);
          const label = d ? d.kind === "term" ? d.label.replace("Titelbegriff: ", "") : d.kind === "highSkip" ? "oft übersprungen" : d.kind === "duplicate" ? "doppelt" : d.kind === "artist" ? "Künstler blockiert" : d.kind === "song" ? "blockiert" : d.label : null;
          if (!label) {
            old?.remove();
            el.removeAttribute("data-ytx-skip");
            continue;
          }
          n++;
          el.setAttribute("data-ytx-skip", d.kind);
          if (old && old.textContent === label) continue;
          old?.remove();
          const mark = h("span", { class: "ytx-m-mark", "data-kind": d.kind, "data-ytx-own": "", title: d.label, text: label });
          const byline = el.querySelector(".song-info .byline");
          if (byline) byline.prepend(mark);
          else (el.querySelector(".song-info, .title-wrapper, .song-title") || el).append(mark);
        }
        stats2.marked = n;
      };
      const timer3 = setInterval(tick2, 700);
      const offSweep = ctx.onSweep(marks);
      return {
        stats: stats2,
        update(next) {
          s2 = next;
          if (!s2.marks) for (const m of qsa(".ytx-m-mark")) m.remove();
          marks();
        },
        dispose() {
          clearInterval(timer3);
          offSweep();
          for (const off of offs) off();
          for (const m of qsa(".ytx-m-mark")) m.remove();
          for (const el of qsa("[data-ytx-skip]")) el.removeAttribute("data-ytx-skip");
        },
        health() {
          const prefs = music.prefs();
          const q2 = queueItems();
          const mode = prefs.smartQueue.autoSkip ? prefs.smartQueue.markOnly ? "nur markieren" : "Auto-Skip an" : "Auto-Skip aus";
          if (!appState()) return { status: "fail", detail: "App-Zustand nicht lesbar" };
          return { status: "ok", detail: `${mode} · Warteschlange ${q2.length} Titel erkannt · ${stats2.marked} markiert · ${stats2.skipped} übersprungen${stats2.last ? ` · zuletzt: ${stats2.last.title} (${stats2.last.reason})` : ""}${profile ? "" : " · Profil lädt"}` };
        }
      };
    }
  };
  var queueInfoFeature = {
    id: "m.queueInfo",
    site: "music",
    label: "Warteschlange: Gesamt- und Restdauer",
    group: "Warteschlange",
    description: "„32 Titel · 1:54 h · noch 1:31 h · endet 23:10“ über der Warteschlange",
    stability: "hoch",
    anchors: ["m.queue.top"],
    settings: {
      endTime: { type: "toggle", label: "Uhrzeit des Endes anzeigen", default: true },
      automix: { type: "toggle", label: "Automix-Titel mitzählen", default: false }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      let text = "";
      const m = ctx.mount({
        id: "m.queueInfo",
        anchor: "m.queue.top",
        position: "prepend",
        create: () => h("div", { class: "ytx-m-info" }),
        update: (node) => {
          const all = queueItems().filter((x) => s2.automix || !x.automix);
          if (!all.length) {
            node.textContent = text = "";
            return;
          }
          const t = currentTrack();
          const sel = Math.max(0, all.findIndex((x) => x.index === selectedIndex()));
          const tot = queueTotals(all, sel, t?.pos || 0);
          const rate = t?.rate || 1;
          const parts = [`${tot.count} Titel`, formatDuration(tot.total), `noch ${formatDuration(tot.remaining / rate)}`];
          if (s2.endTime && tot.remaining) parts.push(`endet ${formatTimeOfDay(new Date(Date.now() + tot.remaining / rate * 1e3))}`);
          if (tot.unknown) parts.push(`${tot.unknown} ohne Dauer`);
          const next = parts.join(" · ");
          if (next !== text) node.textContent = text = next;
        }
      });
      const timer3 = setInterval(() => m.refresh(), 5e3);
      return {
        update(next) {
          s2 = next;
          m.refresh();
        },
        dispose() {
          clearInterval(timer3);
          m.destroy();
        },
        health: () => m.ok ? { status: text ? "ok" : "skip", detail: text || "Warteschlange leer" } : { status: "skip", detail: "Warteschlange nicht sichtbar (Player-Seite öffnen)" }
      };
    }
  };
  async function ensureLyrics(timeout = 5e3) {
    let d = lyricsData();
    if (d) return d;
    const idx = lyricsTabIndex();
    if (idx < 0) return null;
    const tab = document.querySelectorAll("ytmusic-player-page tp-yt-paper-tab")[idx];
    tab?.click();
    const end = Date.now() + timeout;
    while (Date.now() < end) {
      await new Promise((r) => setTimeout(r, 150));
      d = lyricsData();
      if (d) return d;
    }
    return null;
  }
  var lyricsFeature = {
    id: "m.lyrics",
    site: "music",
    label: "Songtext kopieren",
    group: "Player",
    description: "Button über dem Songtext: nur Text, mit Titel, mit Zeitstempeln (nur wenn YouTube Music zeitgestempelte Texte liefert) oder als LRC. Erscheint nur, wenn es einen Songtext gibt",
    stability: "mittel-hoch",
    anchors: ["m.lyrics"],
    hotkeys: [["music.lyricsCopy", "Songtext kopieren", "Alt+L"]],
    settings: {
      format: { type: "select", label: "Standardformat", options: LYRICS_FORMATS, default: "plain" }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      let last3 = null;
      const copy = async (mode) => {
        const d = await ensureLyrics();
        if (!d) return toast("Songtext noch nicht geladen");
        if (!d.available) return toast(`Kein Songtext: ${d.reason}`);
        const t = currentTrack();
        const useMode = mode === "timestamps" && !d.timed ? "plain" : mode;
        const text = formatLyrics(d, { mode: useMode, meta: t || {} });
        last3 = { at: Date.now(), mode: useMode, lines: d.lines.length, timed: d.timed };
        if (await ctx.copyText(text)) toast(`Songtext kopiert${mode === "timestamps" && !d.timed ? " (ohne Zeitstempel, keine vorhanden)" : ""}`);
        else textDialog("Songtext", text);
      };
      const m = ctx.mount({
        id: "m.lyrics.copy",
        anchor: "m.lyrics",
        position: "before",
        when: () => !!lyricsData()?.available,
        create: () => {
          const main = h("button", { type: "button", class: "ytx-m-pill", title: "Songtext kopieren" }, icon("copy", 18), "Songtext kopieren");
          const more = h("button", { type: "button", class: "ytx-m-pill", title: "Format wählen" }, icon("down", 20));
          main.addEventListener("click", (e) => {
            e.stopPropagation();
            copy(s2.format);
          });
          more.addEventListener("click", (e) => {
            e.stopPropagation();
            const d = lyricsData();
            showMenu(more, [{ title: "Kopieren als" }, ...LYRICS_FORMATS.map(([id, label]) => ({ label, checked: id === s2.format, disabled: id === "timestamps" && !d?.timed, sub: id === "timestamps" && !d?.timed ? "nicht verfügbar" : "", run: () => copy(id) }))]);
          });
          return h("div", { style: { display: "flex", gap: "6px", margin: "8px 0 12px" } }, main, more);
        }
      });
      ctx.action("music.lyricsCopy", () => copy(s2.format));
      const timer3 = setInterval(() => m.refresh(), 1500);
      return {
        update(next) {
          s2 = next;
        },
        onVideo() {
          m.refresh();
        },
        dispose() {
          clearInterval(timer3);
          m.destroy();
        },
        health() {
          const d = lyricsData();
          if (!d) return { status: "skip", detail: "Songtext-Tab noch nicht geöffnet" };
          if (!d.available) return { status: "skip", detail: `kein Songtext für diesen Titel (${d.reason})` };
          return { status: m.ok ? "ok" : "warn", detail: `${d.lines.length} Zeilen · ${d.timed ? "mit Zeitstempeln" : "ohne Zeitstempel"}${m.ok ? "" : " · Button-Anker fehlt"}${last3 ? ` · zuletzt kopiert ${new Date(last3.at).toLocaleTimeString("de-DE")}` : ""}` };
        }
      };
    }
  };
  var EQ_BANDS = [60, 230, 910, 3600, 14e3];
  var EQ_PRESETS = {
    flat: [0, 0, 0, 0, 0],
    bass: [6, 3, 0, 0, 0],
    vocal: [-2, 0, 3, 3, 0],
    treble: [0, 0, 0, 3, 5],
    loudness: [5, 2, 0, 2, 4],
    night: [-4, -1, 1, 1, -2]
  };
  var audioFeature = {
    id: "m.audio",
    site: "music",
    label: "Audio statt Video & Equalizer",
    group: "Player",
    description: "Schaltet Musikvideos automatisch auf die Audiofassung um, wenn es eine gibt. Equalizer ist experimentell: er leitet den Ton durch Web Audio, bei Problemen einfach ausschalten und die Seite neu laden",
    stability: "experimentell",
    settings: {
      preferAudio: { type: "toggle", label: "Immer Audiofassung (Titel statt Video)", default: true },
      eq: { type: "select", label: "Equalizer (experimentell)", options: [["", "Aus"], ["flat", "Neutral"], ["bass", "Bass+"], ["vocal", "Stimme"], ["treble", "Höhen+"], ["loudness", "Loudness"], ["night", "Nacht (leise Bässe)"]], default: "" },
      preamp: { type: "range", label: "Vorverstärkung (dB)", min: -12, max: 6, step: 1, default: 0 }
    },
    setup(ctx) {
      let s2 = ctx.settings;
      const stats2 = { switched: 0, lastSwitch: null, eq: "aus", eqError: null };
      let lastTry = { videoId: null, at: 0 };
      let graph = null;
      const switchAudio = () => {
        if (!s2.preferAudio) return;
        const t = currentTrack();
        const toggle2 = document.querySelector("ytmusic-player-page ytmusic-av-toggle");
        if (!toggle2 || !t) return;
        if (!toggle2.hasAttribute("audio-only-playback-available")) return;
        if (toggle2.getAttribute("is-video-playback-mode-selected") !== "true") return;
        if (lastTry.videoId === t.videoId && Date.now() - lastTry.at < 1e4) return;
        lastTry = { videoId: t.videoId, at: Date.now() };
        const btn2 = toggle2.querySelector('.song-button, [class*="song-button"], button:first-of-type');
        if (btn2) {
          btn2.click();
          stats2.switched++;
          stats2.lastSwitch = t.title;
        }
      };
      const ensureGraph = () => {
        if (!s2.eq) return applyEq();
        const el = mediaEl();
        if (!el) return;
        try {
          if (!graph || graph.el !== el) {
            const ac = graph?.ac || new AudioContext();
            const src2 = ac.createMediaElementSource(el);
            const pre = ac.createGain();
            const filters = EQ_BANDS.map((f, i) => {
              const b = ac.createBiquadFilter();
              b.type = i === 0 ? "lowshelf" : i === EQ_BANDS.length - 1 ? "highshelf" : "peaking";
              b.frequency.value = f;
              b.Q.value = 1;
              return b;
            });
            src2.connect(pre);
            let node = pre;
            for (const f of filters) {
              node.connect(f);
              node = f;
            }
            node.connect(ac.destination);
            graph = { ac, el, src: src2, pre, filters };
          }
          if (graph.ac.state === "suspended") graph.ac.resume().catch(() => {
          });
          applyEq();
        } catch (e) {
          stats2.eqError = e.message;
        }
      };
      const applyEq = () => {
        if (!graph) return;
        const gains = EQ_PRESETS[s2.eq] || EQ_PRESETS.flat;
        graph.filters.forEach((f, i) => f.gain.value = s2.eq ? gains[i] : 0);
        graph.pre.gain.value = s2.eq ? Math.pow(10, (s2.preamp || 0) / 20) : 1;
        stats2.eq = s2.eq || "aus (neutral durchgeleitet)";
      };
      const resume = () => graph?.ac.state === "suspended" && graph.ac.resume().catch(() => {
      });
      const offs = [listen(document, "pointerdown", resume, true), listen(document, "keydown", resume, true)];
      const timer3 = setInterval(() => {
        switchAudio();
        if (s2.eq || graph) ensureGraph();
      }, 1500);
      return {
        stats: stats2,
        update(next) {
          s2 = next;
          ensureGraph();
        },
        onVideo() {
          setTimeout(switchAudio, 800);
        },
        dispose() {
          clearInterval(timer3);
          for (const off of offs) off();
          if (graph) {
            graph.filters.forEach((f) => f.gain.value = 0);
            graph.pre.gain.value = 1;
          }
        },
        health() {
          const toggle2 = document.querySelector("ytmusic-player-page ytmusic-av-toggle");
          const parts = [`${stats2.switched} Mal auf Audio umgeschaltet`];
          if (!toggle2) parts.push("kein Titel/Video-Umschalter sichtbar");
          if (s2.eq || graph) parts.push(`EQ ${stats2.eq}${graph ? ` · AudioContext ${graph.ac.state}` : ""}`);
          if (stats2.eqError) return { status: "warn", detail: `EQ-Fehler: ${stats2.eqError}` };
          return { status: "ok", detail: parts.join(" · ") };
        }
      };
    }
  };

  // src/features/music/index.js
  var featureManifests2 = [historyFeature, favoritesFeature, hubFeature, releasesFeature, weeklyFeature, smartQueueFeature, queueInfoFeature, lyricsFeature, audioFeature, sleepTimerFeature];

  // src/core/observer.js
  var subs2 = /* @__PURE__ */ new Map();
  var running = false;
  var sweepStats = { runs: 0, lastMs: 0, lastAt: 0 };
  function onSweep(id, fn) {
    subs2.set(id, fn);
    return () => subs2.delete(id);
  }
  function sweep() {
    const t0 = performance.now();
    for (const [id, fn] of subs2) {
      try {
        fn();
      } catch (e) {
        log.error(`sweep ${id}`, e);
      }
    }
    sweepStats.runs++;
    sweepStats.lastMs = Math.round((performance.now() - t0) * 10) / 10;
    sweepStats.lastAt = Date.now();
  }
  var requestSweep = debounce(sweep, 120, 600);
  function sweepNow() {
    requestSweep.cancel();
    sweep();
  }
  function startObserver() {
    if (running) return;
    running = true;
    const mo = new MutationObserver((records2) => {
      for (const r of records2) {
        const t = r.target;
        if (t.nodeType === 1 && t.closest && t.closest("[data-ytx-own]")) continue;
        let own = true;
        for (const n of r.addedNodes) if (!(n.nodeType === 1 && n.hasAttribute && n.hasAttribute("data-ytx-own"))) own = false;
        for (const n of r.removedNodes) if (!(n.nodeType === 1 && n.hasAttribute && n.hasAttribute("data-ytx-own"))) own = false;
        if (!own) return requestSweep();
      }
    });
    mo.observe(document.documentElement, { childList: true, subtree: true });
    const iv = setInterval(requestSweep, 2e3);
    onDispose(() => {
      mo.disconnect();
      clearInterval(iv);
      requestSweep.cancel();
      running = false;
    });
  }

  // src/core/mount.js
  var mounts = /* @__PURE__ */ new Map();
  var anchorStatus = /* @__PURE__ */ new Map();
  function resolveAnchor(id, root = document) {
    const a = site2.anchors[id];
    if (!a) {
      log.warn(`anker unbekannt ${id}`);
      return null;
    }
    let fallback = null;
    for (const sel of a.sel) {
      for (const el of qsa(sel, root)) {
        if (isVisible(el)) {
          anchorStatus.set(id, { ok: true, sel, at: Date.now() });
          return el;
        }
        fallback ||= el;
      }
    }
    anchorStatus.set(id, { ok: !!fallback, sel: fallback ? "unsichtbar" : null, at: Date.now() });
    return a.visibleOnly ? null : fallback;
  }
  function getAnchorStatus() {
    return anchorStatus;
  }
  function mount({ id, anchor, position = "append", create, update, when: when2 }) {
    const m = { id, anchor, position, create, update, when: when2, node: null, host: null, ok: false };
    mounts.set(id, m);
    place(m);
    requestSweep();
    return {
      get node() {
        return m.node;
      },
      get ok() {
        return m.ok;
      },
      refresh: () => place(m),
      destroy: () => {
        m.node?.remove();
        mounts.delete(id);
      }
    };
  }
  function place(m) {
    try {
      if (m.when && !m.when()) {
        if (m.node?.isConnected) m.node.remove();
        m.ok = false;
        return;
      }
      const list = Array.isArray(m.anchor) ? m.anchor : [m.anchor];
      let host2 = null;
      for (const a of list) {
        host2 = resolveAnchor(a);
        if (host2) break;
      }
      if (!host2) {
        m.ok = false;
        return;
      }
      if (!m.node) {
        m.node = m.create();
        m.node.setAttribute("data-ytx-own", "");
        m.node.setAttribute("data-ytx-mount", m.id);
      }
      const placed = m.node.isConnected && m.host === host2 && isPlaced(m.node, host2, m.position);
      if (!placed) {
        if (m.position === "append") host2.append(m.node);
        else if (m.position === "prepend") host2.prepend(m.node);
        else if (m.position === "before") host2.before(m.node);
        else host2.after(m.node);
        m.host = host2;
      }
      m.ok = true;
      m.update?.(m.node, host2);
    } catch (e) {
      m.ok = false;
      log.error(`mount ${m.id}`, e);
    }
  }
  function isPlaced(node, host2, position) {
    if (position === "append" || position === "prepend") return node.parentElement === host2;
    const step = position === "after" ? "nextElementSibling" : "previousElementSibling";
    let cur = host2[step];
    while (cur) {
      if (cur === node) return true;
      if (!cur.hasAttribute("data-ytx-mount")) return false;
      cur = cur[step];
    }
    return false;
  }
  function mountStatus() {
    return Array.from(mounts.values()).map((m) => ({ id: m.id, anchor: m.anchor, ok: m.ok }));
  }
  onSweep("mount", () => {
    for (const m of mounts.values()) place(m);
  });
  onDispose(() => {
    for (const m of mounts.values()) m.node?.remove();
    mounts.clear();
  });

  // src/features/music/diagnose.js
  var info = { at: 0, sizes: null, lastPlay: null, lastCheck: null, error: null };
  function refreshAsync() {
    if (Date.now() - info.at < 8e3) return;
    info.at = Date.now();
    const db3 = musicDb();
    Promise.all([db3.sizes(), db3.latest("plays", "startedAt", 1), music.getMeta("lastReleaseCheck")]).then(([sizes, last3, check]) => {
      info.sizes = sizes;
      info.lastPlay = last3[0] || null;
      info.lastCheck = check;
      info.error = null;
    }).catch((e) => info.error = e.message);
  }
  var ago = (ts) => {
    if (!ts) return "nie";
    const s2 = Math.round((Date.now() - ts) / 1e3);
    return s2 < 90 ? `vor ${s2} s` : s2 < 5400 ? `vor ${Math.round(s2 / 60)} min` : s2 < 172800 ? `vor ${Math.round(s2 / 3600)} h` : `vor ${Math.round(s2 / 86400)} Tagen`;
  };
  function registerMusicChecks() {
    registerCheck("music.page", "Music", "Seite & Konto", () => {
      const b = currentBrowse();
      return [
        { id: "music.page", label: "Seitentyp", status: nav.page === "other" ? "warn" : "ok", detail: `${nav.page}${b ? ` · browseId ${b.browseId}` : ""}${isPlayerPageOpen() ? " · Player-Seite offen" : ""}` },
        { id: "music.login", label: "Anmeldung", status: "ok", detail: isLoggedIn() ? "eingeloggt" : "nicht eingeloggt (Mediathek, Likes, Verlauf von YouTube fehlen)" }
      ];
    });
    registerCheck("music.sources", "Music", "Datenquellen", () => {
      const st = appState();
      const q2 = queueRaw();
      const raw = (q2?.items?.length || 0) + (q2?.automixItems?.length || 0);
      const parsed = queueItems().length;
      return [
        { id: "music.store", label: "App-Zustand (Redux Store)", status: st ? "ok" : "fail", detail: st ? `Bereiche: ${Object.keys(st).slice(0, 12).join(", ")}` : "ytmusic-app.polymerController.store nicht erreichbar" },
        { id: "music.playerApi", label: "Player-API", status: playerApi() ? "ok" : "skip", detail: playerApi() ? "getVideoData, getCurrentTime, nextVideo verfügbar" : "noch kein Player" },
        { id: "music.browseData", label: "Seitendaten der aktuellen Seite", status: currentBrowse() ? "ok" : ["watch", "search", "other"].includes(nav.page) ? "skip" : "warn", detail: currentBrowse() ? "navigation.mainContent.response vorhanden" : "keine Browse-Daten im Store" },
        { id: "music.queue", label: "Warteschlange erkannt", status: raw ? parsed === raw ? "ok" : "warn" : "skip", detail: raw ? `${parsed}/${raw} Einträge gelesen · ausgewählt #${selectedIndex()}${ytxQueue.state.active ? ` · ytx-Reihenfolge aktiv ${ytxQueue.state.index + 1}/${ytxQueue.state.items.length}` : ""}` : "leer" },
        { id: "music.loader", label: "Hintergrund-Seitenabrufe", status: loader.stats.errors ? "warn" : "ok", detail: `${loader.stats.requests} Abrufe · ${loader.stats.cacheHits} aus Cache · ${loader.stats.errors} Fehler${loader.stats.lastError ? ` (${loader.stats.lastError})` : ""}${loader.stats.lastUrl ? ` · zuletzt ${loader.stats.lastUrl} in ${loader.stats.lastMs} ms` : ""}` }
      ];
    });
    registerCheck("music.track", "Music", "Aktueller Song", () => {
      const t = currentTrack();
      if (!t) return { id: "music.track", label: "Aktueller Song", status: "skip", detail: "nichts geladen" };
      const who = t.artists.map((a) => `${a.name}${a.id ? "" : " (ohne ID)"}`).join(", ");
      return [
        { id: "music.track", label: "Aktueller Song", status: t.title && t.artists.length ? "ok" : "warn", detail: `${t.title || "?"} – ${who || "?"}${t.album ? ` · ${t.album.name}` : ""} · ${Math.round(t.pos)}/${Math.round(t.dur)} s · ${t.playing ? "spielt" : "pausiert"}${t.ad ? " · Werbung" : ""} · ${t.videoType || "Typ ?"}${t.liked ? " · ♥" : ""}` },
        (() => {
          const d = lyricsData();
          return { id: "music.lyrics", label: "Songtext-Erkennung", status: d ? "ok" : "skip", detail: !d ? "Songtext-Tab noch nicht geladen" : d.available ? `${d.lines.length} Zeilen, ${d.timed ? "mit" : "ohne"} Zeitstempel` : `kein Songtext (${d.reason})` };
        })()
      ];
    });
    registerCheck(
      "music.anchors",
      "Music",
      "Music-Anker",
      () => Object.entries(anchors2).map(([id, a]) => {
        const el = resolveAnchor(id);
        return { id: `music.anchor.${id}`, label: `${a.label} (${id})`, status: el ? "ok" : "skip", detail: el ? "gefunden" : "nicht auf dieser Seite / nicht sichtbar" };
      })
    );
    registerCheck("music.data", "Music", "Lokale Daten", () => {
      refreshAsync();
      const db3 = musicDb().status;
      const p = music.prefs();
      const res = [
        { id: "music.idb", label: "IndexedDB", status: db3.error || info.error ? "fail" : db3.open ? "ok" : "skip", detail: db3.error || info.error || `${db3.name} v${db3.version}${db3.open ? " offen" : " noch nicht geöffnet"}${db3.blocked ? " · von anderem Tab blockiert" : ""}${info.sizes ? ` · ${Object.entries(info.sizes).map(([k, v]) => `${k} ${v}`).join(", ")}` : ""}` },
        { id: "music.history", label: "Hörverlauf", status: p.history.paused ? "warn" : info.lastPlay ? "ok" : "skip", detail: `${p.history.paused ? "pausiert · " : ""}letzter Eintrag ${ago(info.lastPlay?.endedAt)}${info.lastPlay ? ` (${info.lastPlay.title}, ${Math.round((info.lastPlay.percent || 0) * 100)} %${info.lastPlay.skipped ? ", übersprungen" : ""})` : ""}${p.history.retentionDays ? ` · Aufbewahrung ${p.history.retentionDays} Tage` : ""}` },
        { id: "music.releaseCheck", label: "Letzter Künstler-Check", status: info.lastCheck?.errors?.length ? "warn" : info.lastCheck ? "ok" : "skip", detail: info.lastCheck ? `${ago(info.lastCheck.at)} · ${info.lastCheck.checked}/${info.lastCheck.artists} Künstler · ${info.lastCheck.fresh} neu${info.lastCheck.errors?.length ? ` · ${info.lastCheck.errors[0]}` : ""}` : "noch keiner" },
        { id: "music.session", label: "Session-Preset", status: "ok", detail: music.session()?.presetId || "keins" }
      ];
      const errs = log.entries().filter((e) => e.level === "error" && /music|feature m\.|mix|pageData/.test(e.msg));
      res.push({ id: "music.errors", label: "Feature-Fehler", status: errs.length ? "fail" : "ok", detail: errs.length ? errs.slice(-3).map((e) => `${e.msg}${e.n > 1 ? ` ×${e.n}` : ""}`).join(" · ") : "keine" });
      return res;
    });
  }

  // src/sites/music.js
  var musicSite = {
    id: "music",
    label: "YouTube Music",
    appHost: "ytmusic-app",
    // alben oeffnen unter /playlist?list=OLAK..., die browse id im app zustand verraet den echten typ
    pageFromUrl(href) {
      const page = pageFromUrl2(href);
      if (page !== "playlist" || href !== location.href) return page;
      const id = currentBrowse()?.browseId || "";
      return id.startsWith("MPREb_") ? "album" : page;
    },
    videoIdFromUrl: videoIdFromUrl2,
    // der player laeuft seitenuebergreifend, der titel kommt nicht aus der url
    currentVideoId(page, href) {
      try {
        const id = playerApi()?.getVideoData?.()?.video_id;
        if (id) return id;
      } catch {
      }
      return appState()?.player?.playerResponse?.videoDetails?.videoId || videoIdFromUrl2(href);
    },
    PAGE_LABELS: PAGE_LABELS2,
    targets: targets2,
    GROUPS: GROUPS2,
    targetById: targetById2,
    anchors: anchors2,
    tagRules: tagRules2,
    tagAttrs: TAG_ATTRS,
    look: { colorControls: colorControls2, controls: controls2, themes: themes2, LOOK_GROUPS: LOOK_GROUPS2, controlById: controlById2, tokenScope: TOKEN_SCOPE2, extraCss: extraCss2 },
    presets: { layoutPresets: layoutPresets2, presetById: presetById3, LAYOUT_PAGES: LAYOUT_PAGES2, orderGroups: orderGroups2, topbarModes: topbarModes2, topbarCss: topbarCss2 },
    behaviors: behaviors2,
    behaviorById: behaviorById2,
    features: featureManifests2,
    filters: null,
    // fuer diagnose in der konsole ueber __ytx.debug
    get debug() {
      return { music, catalog, buildMix, checkReleases, ytxQueue };
    },
    panelTabs: ["display", "look", "layout", "behavior", "features", "music", "musicData", "musicStats", "stats", "profiles", "diagnose"],
    boot() {
      initMusicUiCss();
      registerMusicChecks();
    }
  };

  // src/registry/mobile/targets.js
  var GROUPS3 = ["Navigation", "Startseite", "Videoseite", "Suche", "Kanal", "Abo-Feed", "Werbung"];
  var targets3 = [
    // navigation unten
    {
      id: "mb.pivot.shorts",
      label: "Shorts-Knopf in der Leiste unten",
      group: "Navigation",
      modes: SH,
      sel: ['ytm-pivot-bar-item-renderer[data-ytx-mbpivot="shorts"]']
    },
    {
      id: "mb.pivot.create",
      label: "Erstellen-Button (+) unten",
      group: "Navigation",
      modes: SH,
      sel: ['ytm-pivot-bar-item-renderer[data-ytx-mbpivot="create"]']
    },
    {
      id: "mb.pivot.all",
      label: "Untere Leiste komplett",
      group: "Navigation",
      radical: true,
      modes: SH,
      sel: ["ytm-pivot-bar-renderer"],
      note: "Navigation dann über Logo, Suche und Zurück"
    },
    {
      id: "mb.top.openApp",
      label: "„Open App“ oben (abgemeldet)",
      group: "Navigation",
      modes: SH,
      sel: ['ytm-mobile-topbar-renderer ytm-button-renderer:has(> a[href^="intent:"])', "ytm-mobile-topbar-renderer ytm-button-renderer.icon-avatar_logged_out", "ytm-mobile-topbar-renderer .mobile-topbar-header-sign-in-button"],
      note: "Anmelden geht weiter über den Tab „Mein YouTube“"
    },
    {
      id: "mb.top.cast",
      label: "Cast-Button oben",
      group: "Navigation",
      modes: SH,
      sel: ["ytm-mobile-topbar-renderer .topbar-cast-button", 'ytm-mobile-topbar-renderer [class*="cast"]']
    },
    // startseite
    {
      id: "mb.home.chips",
      label: "Filter-Chips",
      group: "Startseite",
      pages: ["home"],
      modes: SH,
      sel: ["ytm-browse ytm-feed-filter-chip-bar-renderer", "ytm-browse ytm-chip-cloud-renderer"]
    },
    {
      id: "mb.home.shorts",
      label: "Shorts-Regale",
      group: "Startseite",
      pages: ["home"],
      modes: SDCH,
      sel: ["ytm-browse ytm-reel-shelf-renderer", "ytm-browse ytm-rich-section-renderer:has(ytm-shorts-lockup-view-model)", "ytm-browse grid-shelf-view-model:has(ytm-shorts-lockup-view-model)"]
    },
    {
      id: "mb.games",
      label: "Spiele-Regale (Playables)",
      group: "Startseite",
      modes: SDCH,
      sel: ["ytm-rich-section-renderer[data-ytx-mbgames]", "ytm-rich-item-renderer[data-ytx-mbgames]", "ytm-item-section-renderer[data-ytx-mbgames]", "ytm-shelf-renderer[data-ytx-mbgames]"]
    },
    {
      id: "mb.home.sections",
      label: "Themen-Regale (Neu, Nachrichten …)",
      group: "Startseite",
      pages: ["home"],
      modes: SDCH,
      sel: ["ytm-browse ytm-rich-section-renderer:not(:has(ytm-shorts-lockup-view-model))"]
    },
    {
      id: "mb.home.posts",
      label: "Community-Beiträge im Feed",
      group: "Startseite",
      pages: ["home", "subscriptions"],
      modes: SDCH,
      sel: ["ytm-rich-section-renderer:has(ytm-backstage-post-thread-renderer)", "ytm-rich-item-renderer:has(ytm-backstage-post-thread-renderer)", "ytm-rich-section-renderer:has(ytm-post-renderer)"]
    },
    {
      id: "mb.home.nudge",
      label: "Hinweis-Boxen (Anmelden, Verlauf …)",
      group: "Startseite",
      modes: SH,
      sel: ["ytm-feed-nudge-renderer"]
    },
    {
      id: "mb.home.feed",
      label: "Empfehlungen komplett",
      group: "Startseite",
      pages: ["home"],
      radical: true,
      modes: SH,
      sel: ["ytm-browse ytm-rich-grid-renderer"],
      note: "Startseite bleibt leer, tipp auf Abos"
    },
    // videoseite
    {
      id: "mb.watch.related",
      label: "Empfohlene Videos",
      group: "Videoseite",
      pages: ["watch"],
      modes: SDCH,
      sel: ['ytm-watch ytm-item-section-renderer[section-identifier="related-items"]', "ytm-watch .related-items-container"]
    },
    {
      id: "mb.watch.comments",
      label: "Kommentar-Vorschau",
      group: "Videoseite",
      pages: ["watch"],
      modes: SDCH,
      sel: ["ytm-watch ytm-item-section-renderer:has(yt-comment-teaser-carousel-item-view-model)", "ytm-watch ytm-comments-entry-point-header-renderer", 'ytm-watch ytm-item-section-renderer[section-identifier="comments-entry-point"]']
    },
    {
      id: "mb.watch.shorts",
      label: "Shorts bei den Empfehlungen",
      group: "Videoseite",
      pages: ["watch"],
      modes: SH,
      sel: ["ytm-watch ytm-reel-shelf-renderer", "ytm-watch grid-shelf-view-model:has(ytm-shorts-lockup-view-model)", "ytm-watch ytm-shorts-lockup-view-model"]
    },
    {
      id: "mb.watch.carousel",
      label: "Info-Karussell unter dem Titel",
      group: "Videoseite",
      pages: ["watch"],
      modes: SH,
      // das karussell mit der kommentar vorschau gehoert zu den kommentaren und wird dort geregelt
      sel: ["ytm-watch yt-video-metadata-carousel-view-model:not(:has(yt-comment-teaser-carousel-item-view-model))"]
    },
    {
      id: "mb.watch.endscreen",
      label: "Endbildschirm im Player",
      group: "Videoseite",
      modes: SH,
      sel: ["#player-endscreen-container", "#movie_player .ytp-ce-element", "#movie_player .ytp-endscreen-content"]
    },
    // suche
    {
      id: "mb.search.shorts",
      label: "Shorts in der Suche",
      group: "Suche",
      pages: ["search"],
      modes: SDCH,
      // shorts regale mit ueberschrift ganz ausblenden, nicht nur die kacheln
      sel: ["ytm-search ytm-reel-shelf-renderer", "ytm-search grid-shelf-view-model:has(ytm-shorts-lockup-view-model)", "ytm-search ytm-shorts-lockup-view-model", 'ytm-search ytm-video-with-context-renderer:has(a[href^="/shorts/"])']
    },
    {
      id: "mb.search.shelves",
      label: "Zusatz-Regale („Andere Nutzer sahen …“)",
      group: "Suche",
      pages: ["search"],
      modes: SDCH,
      sel: ["ytm-search ytm-horizontal-card-list-renderer", "ytm-search ytm-shelf-renderer"]
    },
    // kanal
    {
      id: "mb.channel.shortsTab",
      label: "Shorts-Tab",
      group: "Kanal",
      pages: ["channel"],
      modes: SH,
      sel: ['ytm-browse yt-tab-shape[data-ytx-mbtab="shorts"]']
    },
    {
      id: "mb.channel.shorts",
      label: "Shorts-Regal",
      group: "Kanal",
      pages: ["channel"],
      modes: SDCH,
      sel: ["ytm-browse ytm-reel-shelf-renderer"]
    },
    // abos
    {
      id: "mb.subs.shorts",
      label: "Shorts im Abo-Feed",
      group: "Abo-Feed",
      pages: ["subscriptions"],
      modes: SDCH,
      sel: ["ytm-browse ytm-reel-shelf-renderer", "ytm-browse ytm-rich-section-renderer:has(ytm-shorts-lockup-view-model)", "ytm-browse grid-shelf-view-model:has(ytm-shorts-lockup-view-model)"]
    },
    // youtube hinweise
    {
      id: "mb.infoPanel",
      label: "Info-Hinweise (z. B. „Weitere Informationen zu diesen Ergebnissen“)",
      group: "Suche",
      modes: SH,
      sel: ["ytm-info-panel-container-renderer"]
    },
    // werbung
    {
      id: "mb.ads",
      label: "Werbe-Kacheln und Banner",
      group: "Werbung",
      modes: SH,
      sel: ["ytm-companion-slot", "ytm-companion-ad-renderer", "ad-slot-renderer", "ytm-promoted-sparkles-web-renderer", "ytm-promoted-video-renderer", "ytm-rich-item-renderer:has(ad-slot-renderer)", "ytm-statement-banner-renderer"]
    },
    {
      id: "mb.premiumPromo",
      label: "Premium-Hinweise",
      group: "Werbung",
      modes: SH,
      sel: ["ytm-mealbar-promo-renderer", "ytm-premium-promo-renderer", "ytm-upsell-dialog-renderer"]
    }
  ];
  var targetById3 = Object.fromEntries(targets3.map((t) => [t.id, t]));

  // src/registry/mobile/anchors.js
  var anchors3 = {
    "top.buttons": {
      label: "Kopfzeile rechts",
      sel: ["ytm-mobile-topbar-renderer .mobile-topbar-header-content", "ytm-mobile-topbar-renderer header"]
    },
    // die aktionsleiste der handy seite hat keinen platz, ytx bekommt eine eigene zeile darunter
    "watch.actions": {
      label: "ytx-Leiste unter dem Video",
      sel: [".ytx-watch-row > .ytx-row-end"]
    },
    "watch.titleRow": {
      label: "Unter dem Videotitel",
      sel: ["ytm-slim-video-information-renderer"]
    },
    "player.timeDisplay": {
      label: "Zeitanzeige im Player",
      // die steuerung liegt auf dem handy neben dem player, nicht darin
      sel: [".ytwPlayerTimeDisplayTimeChunks > div[dir]", ".ytwPlayerTimeDisplayTimeChunks", ".ytwPlayerTimeDisplayHost"]
    },
    "playlist.header": {
      label: "Playlist-Kopf Statistik",
      sel: ["ytm-browse ytm-playlist-header-renderer-v2", "ytm-browse yt-page-header-view-model yt-content-metadata-view-model", "ytm-browse yt-page-header-view-model"]
    },
    "watch.playlistHeader": {
      label: "Playlist-Panel Kopf",
      visibleOnly: true,
      sel: ["ytm-playlist-engagement-panel-header"]
    },
    "watch.playlistInfo": {
      label: "Playlist unter dem Video",
      sel: ["ytm-playlist-panel-entry-point .playlist-panel-data", "ytm-playlist-engagement-panel-header"]
    },
    "transcript.panelHeader": {
      label: "Kopf des Transkript-Panels",
      visibleOnly: true,
      sel: ['ytm-engagement-panel-section-list-renderer[panel-target-id*="transcript"] ytm-engagement-panel-title-header-renderer']
    },
    "subs.feedTop": {
      label: "Abo-Feed oben",
      visibleOnly: true,
      sel: ["ytm-browse ytm-rich-grid-renderer", "ytm-browse ytm-section-list-renderer", "ytm-browse ytm-single-column-browse-results-renderer"]
    },
    "channel.headerButtons": {
      label: "Kanal-Kopf Buttons",
      visibleOnly: true,
      sel: ["ytm-browse yt-page-header-view-model yt-flexible-actions-view-model", "ytm-browse yt-page-header-renderer yt-flexible-actions-view-model"]
    }
  };

  // src/registry/mobile/tags.js
  var TAG_ATTRS2 = ["data-ytx-mbpivot", "data-ytx-mbtab", "data-ytx-mbgames"];
  var GAME_HINT = 'a[href*="/playables"], [class*="mini-game"], [class*="minigame"], [class*="playables"]';
  var GAME_HOLDER = "ytm-rich-section-renderer, ytm-rich-item-renderer, ytm-item-section-renderer, ytm-shelf-renderer";
  var PIVOT = [
    [/\b(w2w|pivot-w2w|home)\b/, "home"],
    [/\b(shorts|pivot-shorts)\b/, "shorts"],
    [/\b(subs|pivot-subs|subscriptions)\b/, "subs"],
    [/\b(library|pivot-library|you)\b/, "you"],
    [/\b(create|upload|pivot-create)\b/, "create"]
  ];
  var tagRules3 = [
    {
      id: "mb.pivot",
      label: "Untere Leiste",
      run() {
        let n = 0;
        for (const el of qsa("ytm-pivot-bar-item-renderer")) {
          const cls = [...el.querySelectorAll('.pivot-bar-item-tab, [class*="pivot"]')].map((x) => x.className).join(" ") + " " + el.className;
          const hit = PIVOT.find(([re]) => re.test(cls));
          if (!hit) continue;
          if (el.getAttribute("data-ytx-mbpivot") !== hit[1]) el.setAttribute("data-ytx-mbpivot", hit[1]);
          n++;
        }
        return n;
      }
    },
    {
      id: "mb.games",
      label: "Spiele-Regale (Playables)",
      pages: ["home", "subscriptions", "search", "watch"],
      run() {
        let n = 0;
        for (const hit of qsa(GAME_HINT)) {
          const holder = hit.closest(GAME_HOLDER);
          if (!holder) continue;
          if (!holder.hasAttribute("data-ytx-mbgames")) holder.setAttribute("data-ytx-mbgames", "");
          n++;
        }
        return n;
      }
    },
    {
      id: "mb.channelTabs",
      label: "Kanal-Tabs",
      pages: ["channel"],
      run() {
        let n = 0;
        for (const el of qsa("ytm-browse yt-tab-shape")) {
          const t = (el.getAttribute("tab-title") || el.textContent || "").trim();
          if (/^shorts$/i.test(t)) {
            el.setAttribute("data-ytx-mbtab", "shorts");
            n++;
          }
        }
        return n;
      }
    }
  ];

  // src/registry/mobile/look.js
  var TOKEN_SCOPE3 = "html:root:root";
  var LOOK_GROUPS3 = ["Farben", "Kacheln", "Allgemein"];
  var COLOR_ROLES = ["bg", "raised", "menu", "text", "textSecondary", "accent"];
  var colorControls3 = [
    {
      id: "bg",
      label: "Hintergrund",
      tokens: [],
      extra: (v) => `html, body, ytm-mobile-topbar-renderer, ytm-mobile-topbar-renderer header, ytm-app .page-container { background-color: ${v} !important; }
ytm-pivot-bar-renderer { background: color-mix(in srgb, ${v} 88%, transparent) !important; }`
    },
    { id: "raised", label: "Flächen & Karten", tokens: [] },
    { id: "menu", label: "Menüs & Dialoge", tokens: [], extra: (v) => `bottom-sheet-container .ytSpecBottomSheetLayoutHost, .ytmBottomSheetRendererContainer, ytm-menu-popup-renderer, #menu.menu-container .menu-content { background-color: ${v} !important; }` },
    { id: "text", label: "Text", tokens: [], extra: (v) => `ytm-app, .media-item-headline, ytm-app h1, ytm-app h2, ytm-app h3 { color: ${v} !important; }` },
    { id: "textSecondary", label: "Text gedimmt", tokens: [], extra: (v) => `.ytmBadgeAndBylineRendererItemByline, ytm-badge-and-byline-renderer { color: ${v} !important; }` },
    { id: "accent", label: "Akzent & Links", tokens: [] },
    {
      id: "progress",
      label: "Fortschrittsbalken",
      tokens: [],
      extra: (v) => `#movie_player .ytp-play-progress, .ytProgressBarLineProgressBarPlayed, .ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment, #movie_player .ytp-swatch-background-color, ytm-thumbnail-overlay-resume-playback-renderer [style*="width"], [class*="ResumePlayback"] [style*="width"] { background: ${v} !important; }`
    }
  ];
  var themes3 = themes;
  var controls3 = [
    {
      id: "titleSize",
      label: "Titelgröße",
      group: "Kacheln",
      type: "range",
      min: 11,
      max: 22,
      step: 1,
      unit: "px",
      placeholder: 14,
      css: (v) => `.media-item-headline, .media-item-headline span { font-size: ${v}px !important; line-height: 1.3 !important; }`
    },
    {
      id: "thumbSize",
      label: "Vorschaubilder",
      group: "Kacheln",
      type: "select",
      options: [["", "Groß (YouTube)"], ["compact", "Kompakt (Liste)"]],
      css: () => `ytm-video-with-context-renderer ytm-media-item { display: flex !important; gap: 10px !important; align-items: flex-start !important; }
ytm-video-with-context-renderer .media-item-thumbnail-container { width: 42% !important; flex: none !important; }
ytm-video-with-context-renderer .media-item-details { flex: 1 !important; min-width: 0 !important; margin-top: 0 !important; }
ytm-video-with-context-renderer .media-channel { display: none !important; }`
    },
    {
      id: "radius",
      label: "Ecken-Rundung",
      group: "Kacheln",
      type: "range",
      min: 0,
      max: 24,
      step: 1,
      unit: "px",
      placeholder: 12,
      css: (v) => `ytm-thumbnail-cover, ytm-thumbnail-cover img, .video-thumbnail-img { border-radius: ${v}px !important; }`
    },
    {
      id: "font",
      label: "Schrift",
      group: "Allgemein",
      type: "select",
      options: [
        ["", "YouTube (Roboto)"],
        ['system-ui, -apple-system, "Segoe UI", sans-serif', "System"],
        ['Georgia, "Times New Roman", serif', "Serif"],
        ['ui-monospace, "JetBrains Mono", Consolas, monospace', "Monospace"]
      ],
      css: (v) => `ytm-app, ytm-app *:not(svg):not(path):not(c3-icon) { font-family: ${v} !important; }`
    },
    {
      id: "dimOpacity",
      label: "Stärke von „Dimmen“",
      group: "Allgemein",
      type: "range",
      min: 5,
      max: 80,
      step: 5,
      unit: "%",
      placeholder: 30,
      css: (v) => `:root { --ytx-dim-opacity: ${v / 100}; }`
    }
  ];
  var controlById3 = Object.fromEntries([...controls3, ...colorControls3.map((c) => ({ ...c, type: "color", group: "Farben" }))].map((c) => [c.id, c]));
  function extraCss3(colors) {
    const decl = hashTokenDecls(colors, COLOR_ROLES);
    const map = { bg: "base-background", raised: "raised-background", menu: "menu-background", text: "text-primary", textSecondary: "text-secondary", accent: "call-to-action" };
    for (const [k, t] of Object.entries(map)) if (colors[k]) decl.push(`--yt-sys-color-baseline--${t}: ${colors[k]};`);
    return decl.length ? `html:root:root { ${decl.join(" ")} }` : "";
  }

  // src/behaviors/relatedDates.js
  var dates = /* @__PURE__ */ new Map();
  var textOf2 = (t) => t?.runs ? t.runs.map((r) => r.text).join("") : t?.simpleText || t?.content || "";
  function collectDates(o, d = 0) {
    if (!o || typeof o !== "object" || d > 60) return;
    if (typeof o.videoId === "string" && o.publishedTimeText) {
      const t = textOf2(o.publishedTimeText);
      if (t) dates.set(o.videoId, t);
    }
    if (Array.isArray(o)) for (const x of o) collectDates(x, d + 1);
    else for (const k in o) collectDates(o[k], d + 1);
  }
  var CARDS2 = "ytm-watch ytm-video-with-context-renderer, ytm-watch ytm-compact-video-renderer";
  var relatedDates = {
    id: "relatedDates",
    label: "Datum bei den Videos unter dem Video",
    description: "Ergänzt „vor 3 Tagen“ in der Zeile mit Kanal und Aufrufen, wie auf der Startseite. Das Datum kommt aus den Seitendaten von YouTube",
    type: "toggle",
    default: true,
    start() {
      const offData = onYtResponse((j) => collectDates(j));
      collectDates(pageWindow.ytInitialData);
      let lastInit = pageWindow.ytInitialData;
      const run2 = () => {
        if (pageWindow.ytInitialData !== lastInit) {
          lastInit = pageWindow.ytInitialData;
          collectDates(lastInit);
        }
        if (pageFromUrl(location.href) !== "watch") return;
        for (const card of document.querySelectorAll(CARDS2)) {
          if (card.querySelector(".ytx-rdate")) continue;
          const id = card.querySelector('a[href*="watch?v="]')?.getAttribute("href")?.match(/v=([\w-]{11})/)?.[1];
          const t = id && dates.get(id);
          if (!t) continue;
          const by = card.querySelector("ytm-badge-and-byline-renderer");
          if (!by || by.textContent.includes(t)) continue;
          const sep = document.createElement("span");
          sep.className = "ytmBadgeAndBylineRendererSeparator ytx-rdate";
          sep.setAttribute("data-ytx-own", "");
          sep.textContent = "•";
          const item = document.createElement("span");
          item.className = "ytmBadgeAndBylineRendererItemByline ytx-rdate";
          item.setAttribute("data-ytx-own", "");
          item.textContent = t;
          by.append(sep, item);
        }
      };
      const off = onSweep("relatedDates", run2);
      run2();
      return () => {
        off();
        offData();
        document.querySelectorAll(".ytx-rdate").forEach((e) => e.remove());
      };
    }
  };

  // src/core/innertube.js
  var hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
  async function authHeader() {
    const sid = document.cookie.match(/(?:^|;\s*)(?:SAPISID|__Secure-3PAPISID)=([^;]+)/)?.[1];
    if (!sid) return null;
    const ts = Math.floor(Date.now() / 1e3);
    const h2 = hex(await crypto.subtle.digest("SHA-1", new TextEncoder().encode(`${ts} ${sid} ${location.origin}`)));
    return `SAPISIDHASH ${ts}_${h2}`;
  }
  async function innertubePost(path, body) {
    const auth = await authHeader();
    const key2 = ytcfg("INNERTUBE_API_KEY");
    const context = ytcfg("INNERTUBE_CONTEXT");
    if (!auth || !key2 || !context) return false;
    const r = await fetch(`/youtubei/v1/${path}?key=${key2}&prettyPrint=false`, {
      method: "POST",
      credentials: "include",
      headers: { "content-type": "application/json", authorization: auth, "x-origin": location.origin, "x-goog-authuser": "0" },
      body: JSON.stringify({ context, ...body })
    });
    return r.ok ? r.json().catch(() => null) : false;
  }

  // src/behaviors/playlistRemove.js
  var PANEL_ITEM = "ytm-playlist-panel-video-renderer";
  var PAGE_ITEM = "ytm-playlist-video-renderer";
  var ITEM = `${PANEL_ITEM}, ${PAGE_ITEM}`;
  var post = innertubePost;
  async function removeFromPlaylist(listId2, videoId) {
    const j = await post("browse/edit_playlist", { playlistId: listId2, actions: [{ action: "ACTION_REMOVE_VIDEO_BY_VIDEO_ID", removedVideoId: videoId }] });
    return j?.status === "STATUS_SUCCEEDED";
  }
  var listId = () => new URL(location.href).searchParams.get("list");
  var videoOf = (el) => el.querySelector('a[href*="/watch?"]')?.getAttribute("href")?.match(/[?&]v=([\w-]{11})/)?.[1];
  async function remove(el) {
    const id = videoOf(el);
    const list = listId();
    if (!id || !list) return;
    el.style.transition = "opacity .2s";
    el.style.opacity = "0.4";
    let ok = false;
    try {
      ok = await removeFromPlaylist(list, id);
    } catch {
    }
    if (ok) {
      el.style.display = "none";
      toast("Aus Playlist entfernt");
    } else {
      el.style.opacity = "";
      toast("Entfernen nicht möglich (nur eigene Playlists)", "warn");
    }
  }
  function openMenu2(btn2, el) {
    document.querySelector(".ytx-plmenu")?.remove();
    const m = document.createElement("div");
    m.className = "ytx-plmenu";
    m.setAttribute("data-ytx-own", "");
    const add2 = (label, fn) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.addEventListener("click", () => {
        gone();
        fn();
      });
      m.append(b);
    };
    const id = videoOf(el);
    add2("Gefällt mir", async () => {
      const j = await post("like/like", { target: { videoId: id } }).catch(() => false);
      toast(j ? "Gefällt mir gesetzt" : "Gefällt mir nicht möglich", j ? "info" : "warn");
    });
    add2("Link kopieren", async () => {
      try {
        await navigator.clipboard.writeText(`https://youtu.be/${id}`);
        toast("Link kopiert");
      } catch {
        toast("Kopieren nicht möglich", "warn");
      }
    });
    add2("Aus Playlist entfernen", () => remove(el));
    const r = btn2.getBoundingClientRect();
    m.style.top = `${Math.min(r.bottom, innerHeight - 190)}px`;
    document.body.append(m);
    const close = (e) => {
      if (m.contains(e.target)) return;
      gone();
    };
    const gone = () => {
      m.remove();
      document.removeEventListener("click", close, true);
      document.removeEventListener("scroll", gone, true);
      document.removeEventListener("touchmove", gone, true);
    };
    setTimeout(() => {
      document.addEventListener("click", close, true);
      document.addEventListener("scroll", gone, { capture: true, passive: true });
      document.addEventListener("touchmove", gone, { capture: true, passive: true });
    }, 0);
  }
  var CSS6 = `
${PANEL_ITEM} { position: relative; }
${PANEL_ITEM} .ytx-plmore { position: absolute; right: 2px; top: 50%; transform: translateY(-50%); width: 40px; height: 40px; border: 0; background: none; color: inherit; font-size: 22px; line-height: 1; z-index: 2; }
${PANEL_ITEM} .YtmCompactMediaItemMetadata { padding-right: 36px; box-sizing: border-box; }
.ytx-plmenu { position: fixed; right: 14px; z-index: 2147483000; background: var(--ytx-menu, #2a2a2a); border-radius: 12px; box-shadow: 0 4px 18px #0008; }
.ytx-plmenu { display: flex; flex-direction: column; }
.ytx-plmenu button { text-align: left; border: 0; background: none; color: var(--ytx-accent, #fff); font-size: 16px; padding: 14px 18px; }
${PANEL_ITEM}[data-ytx-swipe], ${PAGE_ITEM}[data-ytx-swipe] { will-change: transform; }`;
  var playlistRemove = {
    id: "playlistRemove",
    label: "Playlist: Eintrag wischen oder Menü zum Entfernen",
    description: "In der Liste unter dem Video: Eintrag nach links wischen oder ⋮ antippen entfernt das Video aus der Playlist (eigene Playlists)",
    type: "toggle",
    default: true,
    start() {
      const style = document.createElement("style");
      style.setAttribute("data-ytx-own", "");
      style.textContent = CSS6;
      (document.head || document.documentElement).append(style);
      const bound = /* @__PURE__ */ new WeakSet();
      const off = onSweep("playlistRemove", () => {
        if (!listId()) return;
        for (const el of document.querySelectorAll(ITEM)) {
          if (bound.has(el)) continue;
          bound.add(el);
          el.addEventListener("touchmove", onMove, { passive: false });
        }
        for (const el of document.querySelectorAll(PANEL_ITEM)) {
          if (el.querySelector(".ytx-plmore")) continue;
          const b = document.createElement("button");
          b.className = "ytx-plmore";
          b.setAttribute("data-ytx-own", "");
          b.setAttribute("aria-label", "Menü");
          b.textContent = "⋮";
          b.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            openMenu2(b, el);
          });
          el.append(b);
        }
      });
      let t = null;
      const onStart = (e) => {
        const el = e.target?.closest?.(ITEM);
        if (!el || e.target.closest(".ytx-plmore") || e.touches.length !== 1) return;
        t = { el, x: e.touches[0].clientX, y: e.touches[0].clientY, mode: null, w: el.getBoundingClientRect().width };
      };
      const onMove = (e) => {
        if (!t) return;
        const dx = e.touches[0].clientX - t.x;
        const dy = e.touches[0].clientY - t.y;
        if (!t.mode) {
          if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
          t.mode = Math.abs(dx) > Math.abs(dy) * 1.5 && dx < 0 ? "swipe" : "scroll";
          if (t.mode === "swipe") t.el.setAttribute("data-ytx-swipe", "");
        }
        if (t.mode !== "swipe") return;
        e.preventDefault();
        const d = Math.min(0, dx);
        t.el.style.transform = `translateX(${d}px)`;
        t.el.style.opacity = String(Math.max(0.3, 1 + d / t.w));
      };
      const onEnd = () => {
        if (!t) return;
        const { el, mode, w } = t;
        t = null;
        if (mode !== "swipe") return;
        const moved = Number((el.style.transform.match(/-?[\d.]+/) || [0])[0]);
        el.removeAttribute("data-ytx-swipe");
        el.style.transform = "";
        el.style.opacity = "";
        if (-moved > w * 0.45) remove(el);
      };
      document.addEventListener("touchstart", onStart, { capture: true, passive: true });
      document.addEventListener("touchend", onEnd, { capture: true, passive: true });
      document.addEventListener("touchcancel", onEnd, { capture: true, passive: true });
      return () => {
        off();
        style.remove();
        document.removeEventListener("touchstart", onStart, true);
        for (const el of document.querySelectorAll(ITEM)) el.removeEventListener("touchmove", onMove);
        document.removeEventListener("touchend", onEnd, true);
        document.removeEventListener("touchcancel", onEnd, true);
        document.querySelectorAll(".ytx-plmore, .ytx-plmenu").forEach((e) => e.remove());
      };
    }
  };

  // src/behaviors/notInterested.js
  var KIND = { HIDE: "hide", REMOVE: "channel" };
  var LABEL = { hide: "Kein Interesse", channel: "Kanal nicht empfehlen" };
  function findKey(o, key2, depth = 0) {
    if (!o || typeof o !== "object" || depth > 40) return null;
    if (key2 in o) return o[key2];
    for (const k in o) {
      const r = findKey(o[k], key2, depth + 1);
      if (r) return r;
    }
    return null;
  }
  var imageName = (o) => JSON.stringify(o).match(/"imageName":"([A-Z_]+)"/)?.[1] || null;
  var idOfShort = (s2) => s2.onTap?.innertubeCommand?.reelWatchEndpoint?.videoId || String(s2.entityId || "").match(/([\w-]{11})$/)?.[1] || null;
  function extractFeedback(json, out = /* @__PURE__ */ new Map(), id = null, depth = 0) {
    if (!json || typeof json !== "object" || depth > 90) return out;
    if (Array.isArray(json)) {
      for (const x of json) extractFeedback(x, out, id, depth + 1);
      return out;
    }
    if (json.lockupViewModel?.contentId) id = json.lockupViewModel.contentId;
    else if (json.shortsLockupViewModel) id = idOfShort(json.shortsLockupViewModel) || id;
    if (json.listItemViewModel && id) {
      const kind = KIND[imageName(json.listItemViewModel)];
      const fb = kind && findKey(json.listItemViewModel, "feedbackEndpoint");
      if (fb?.feedbackToken) {
        const e = out.get(id) || {};
        e[kind] ||= { token: fb.feedbackToken, undo: findKey(fb, "undoFeedbackEndpoint")?.undoToken || null };
        out.set(id, e);
      }
      return out;
    }
    for (const k in json) extractFeedback(json[k], out, id, depth + 1);
    return out;
  }
  var CARD = "ytm-rich-item-renderer, ytm-video-with-context-renderer, ytm-compact-video-renderer";
  function idOfCard(el) {
    const c = el.querySelector('[class*="content-id-"]')?.className.match(/content-id-([\w-]{11})/)?.[1];
    if (c) return c;
    const href = el.querySelector('a[href*="/watch?"], a[href^="/shorts/"]')?.getAttribute("href") || "";
    return href.match(/[?&]v=([\w-]{11})/)?.[1] || href.match(/\/shorts\/([\w-]{11})/)?.[1] || null;
  }
  var send = (token) => innertubePost("feedback", { feedbackTokens: [token], isFeedbackTokenUnencrypted: false, shouldMerge: false });
  var CSS7 = `
/* ohne z-index und ohne eigene ebene je kachel, isolation machte das scrollen am handy sehr langsam */
:is(${CARD}) { position: relative; }
.ytx-ni { position: absolute; left: 8px; top: 8px; width: 30px; height: 30px; border: 0; border-radius: 50%; padding: 0;
  background: rgba(0,0,0,.55); color: #fff; font: 16px/30px Roboto, Arial, sans-serif; text-align: center; }
.ytx-nimenu { position: fixed; left: 14px; z-index: 2147483000; display: flex; flex-direction: column; background: var(--ytx-menu, #2a2a2a); border-radius: 12px; box-shadow: 0 4px 18px #0008; }
.ytx-nimenu button { text-align: left; border: 0; background: none; color: var(--ytx-accent, #fff); font-size: 16px; padding: 14px 18px; }
[data-ytx-ni] > :not(.ytx-nibar) { display: none !important; }
.ytx-nibar { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 6px 12px; padding: 10px 14px; border-radius: 10px;
  font: 14px/1.3 Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-secondary, #aaa); background: var(--yt-sys-color-baseline--additive-background, rgba(255,255,255,.08)); }
.ytx-nibar button { border: 0; background: none; color: var(--ytx-accent, #3ea6ff); font: 500 14px Roboto, Arial, sans-serif; padding: 4px 0; }`;
  var notInterested = {
    id: "notInterested",
    label: "Knopf „weg damit“ an Kacheln",
    description: "Ein ✕ oben links an jedem Video: Kein Interesse oder Kanal nicht empfehlen. Nutzt YouTubes eigene Rückmeldung, damit ändern sich auch die Empfehlungen. Rückgängig direkt an der Stelle",
    type: "toggle",
    default: true,
    start() {
      const map = /* @__PURE__ */ new Map();
      let init2 = null;
      const readInit = () => {
        const d = pageWindow.ytInitialData;
        if (d && d !== init2) {
          init2 = d;
          extractFeedback(d, map);
        }
      };
      const offResp = onYtResponse((j) => extractFeedback(j, map));
      const style = document.createElement("style");
      style.setAttribute("data-ytx-own", "");
      style.textContent = CSS7;
      (document.head || document.documentElement).append(style);
      const hide = async (el, id, kind) => {
        const t = map.get(id)?.[kind];
        if (!t) return;
        el.setAttribute("data-ytx-ni", kind);
        const bar = document.createElement("div");
        bar.className = "ytx-nibar";
        bar.setAttribute("data-ytx-own", "");
        bar.textContent = `Ausgeblendet: ${LABEL[kind]}`;
        el.append(bar);
        let ok = false;
        try {
          ok = await send(t.token);
        } catch {
        }
        if (!ok) {
          bar.remove();
          el.removeAttribute("data-ytx-ni");
          toast("YouTube hat die Rückmeldung nicht angenommen", "warn");
          return;
        }
        if (!t.undo) return;
        const undo = document.createElement("button");
        undo.textContent = "Rückgängig";
        undo.addEventListener("click", async (e) => {
          e.preventDefault();
          e.stopPropagation();
          let back = false;
          try {
            back = await send(t.undo);
          } catch {
          }
          if (!back) return toast("Rückgängig nicht möglich", "warn");
          bar.remove();
          el.removeAttribute("data-ytx-ni");
        });
        bar.append(undo);
      };
      const openMenu3 = (btn2, el, id) => {
        document.querySelector(".ytx-nimenu")?.remove();
        const m = document.createElement("div");
        m.className = "ytx-nimenu";
        m.setAttribute("data-ytx-own", "");
        const gone = () => {
          m.remove();
          document.removeEventListener("click", close, true);
          document.removeEventListener("scroll", gone, true);
        };
        const close = (e) => !m.contains(e.target) && gone();
        for (const kind of ["hide", "channel"]) {
          if (!map.get(id)?.[kind]) continue;
          const b = document.createElement("button");
          b.textContent = LABEL[kind];
          b.addEventListener("click", (e) => {
            e.stopPropagation();
            gone();
            hide(el, id, kind);
          });
          m.append(b);
        }
        const r = btn2.getBoundingClientRect();
        m.style.top = `${Math.min(r.bottom + 4, innerHeight - 130)}px`;
        document.body.append(m);
        setTimeout(() => {
          document.addEventListener("click", close, true);
          document.addEventListener("scroll", gone, { capture: true, passive: true });
        }, 0);
      };
      const off = onSweep("notInterested", () => {
        readInit();
        for (const el of document.querySelectorAll(CARD)) {
          if (el.querySelector(":scope > .ytx-ni") || el.parentElement?.closest(CARD)) continue;
          const id = idOfCard(el);
          if (!id || !map.get(id)) continue;
          const b = document.createElement("button");
          b.className = "ytx-ni";
          b.setAttribute("data-ytx-own", "");
          b.setAttribute("aria-label", "Weg damit");
          b.textContent = "✕";
          b.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            openMenu3(b, el, id);
          });
          el.append(b);
        }
      });
      return () => {
        off();
        offResp();
        style.remove();
        document.querySelectorAll(".ytx-ni, .ytx-nimenu, .ytx-nibar").forEach((e) => e.remove());
        document.querySelectorAll("[data-ytx-ni]").forEach((e) => e.removeAttribute("data-ytx-ni"));
      };
    },
    health() {
      return { status: "ok", detail: `${document.querySelectorAll(".ytx-ni").length} Knöpfe auf dieser Seite` };
    }
  };

  // src/behaviors/mobile.js
  var SHARED = ["shortsRedirect", "homeRedirect", "autoplayOff", "forceQuality", "speedMemory", "pauseOnBlur", "channelTrailerPause", "shareClean", "dislikeCount", "likeCount"];
  var noGlass = {
    id: "noGlass",
    label: "Flüssiges Scrollen ohne Glaseffekt",
    description: "YouTube zeichnet hinter die untere Leiste und die Player-Knöpfe einen Weichzeichner. Der kostet auf dem Handy so viel Grafikleistung, dass das Scrollen ruckelt. Die Leiste bekommt stattdessen einen festen Hintergrund",
    type: "toggle",
    default: true,
    start() {
      const style = document.createElement("style");
      style.setAttribute("data-ytx-own", "");
      style.textContent = `*, *::before, *::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
ytm-pivot-bar-renderer, .frosted-glass { background-color: var(--yt-sys-color-baseline--base-background, var(--yt-spec-base-background, #0f0f0f)) !important; }`;
      (document.head || document.documentElement).append(style);
      return () => style.remove();
    }
  };
  var channelUrl = (el) => {
    if (!el?.closest?.("yt-channel-bar-header-view-model")) return null;
    const vm = el.closest("yt-compact-channel-bar-view-model");
    return vm?.data?.channelBarHeader?.channelBarHeaderViewModel?.onTap?.innertubeCommand?.commandMetadata?.webCommandMetadata?.url || null;
  };
  var miniOnLeave = {
    id: "miniOnLeave",
    label: "Video klein weiterspielen beim Seitenwechsel (App)",
    description: "Tippst du auf der Videoseite auf den Kanal oder einen anderen YouTube-Link oder gehst zurück, läuft das Video wie in der YouTube-App klein unten rechts weiter. Nur solange das Video läuft oder pausiert ist, nicht nach dem Ende",
    type: "toggle",
    default: true,
    start() {
      if (!window.__ytxNative) return () => {
      };
      const active = () => [1, 2, 3].includes(document.getElementById("movie_player")?.getPlayerState?.());
      const openPanel = () => [...document.querySelectorAll("ytm-engagement-panel-section-list-renderer")].find((x) => x.getBoundingClientRect().height > 40);
      const closePanel = (p) => (p.querySelector(".ytWebScrimHiddenButton") || p.querySelector("ytm-button-renderer button"))?.click();
      let sent = null;
      const report2 = () => {
        if (innerWidth < 320) return;
        const watch4 = pageFromUrl(location.href) === "watch";
        const ok = watch4 && openPanel() ? 2 : watch4 && active() && !document.fullscreenElement ? 1 : 0;
        if (ok === sent) return;
        sent = ok;
        window.__ytxNative({ a: "backMini:" + ok });
      };
      const timer3 = setInterval(report2, 400);
      const offSize = listen(window, "resize", () => {
        sent = null;
        report2();
      });
      const offKey = listen(window, "keydown", (e) => {
        const p = e.key === "Escape" && openPanel();
        if (!p) return;
        closePanel(p);
        report2();
      }, { capture: true });
      const off = listen(document, "click", (e) => {
        if (pageFromUrl(location.href) !== "watch" || e.defaultPrevented) return;
        const a = e.target?.closest?.("a[href]");
        if (a && (a.closest("[data-ytx-own]") || a.target === "_blank")) return;
        const href = a ? a.getAttribute("href") : channelUrl(e.target);
        if (!href) return;
        let u;
        try {
          u = new URL(href, location.href);
        } catch {
          return;
        }
        if (u.origin !== location.origin || u.pathname === "/watch" || u.pathname.startsWith("/shorts/") || u.pathname.startsWith("/redirect")) return;
        if (!active()) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        window.__ytxNative({ a: "miniTo:" + u.href });
      }, { capture: true });
      return () => {
        clearInterval(timer3);
        off();
        offSize();
        offKey();
        window.__ytxNative({ a: "backMini:0" });
      };
    }
  };
  var swipeDownBack = {
    id: "swipeDownBack",
    label: "Video nach unten wischen, um zu verkleinern",
    description: "Wie in der YouTube-App: Das Video nach unten ziehen bringt dich zur vorherigen Seite zurück. In der ytx-App läuft das Video dabei klein unten rechts weiter, antippen holt es zurück. Nicht im Vollbild und nicht an der Zeitleiste",
    type: "toggle",
    default: true,
    start() {
      let t0 = null;
      const inPlayer = (el) => !!el?.closest?.("#movie_player, ytm-custom-control, #player-container-id, .player-container");
      const full2 = () => !!document.fullscreenElement || document.body?.getAttribute("faux-fullscreen") === "true";
      const offs = [
        listen(document, "touchstart", (e) => {
          t0 = null;
          if (e.touches.length !== 1 || pageFromUrl(location.href) !== "watch" || full2() || !inPlayer(e.target)) return;
          const box2 = (e.target.closest("#movie_player, ytm-custom-control") || e.target).getBoundingClientRect();
          const y = e.touches[0].clientY;
          if (box2.height && y > box2.bottom - 40) return;
          t0 = { x: e.touches[0].clientX, y, at: Date.now(), done: false };
        }, { passive: true, capture: true }),
        listen(document, "touchmove", (e) => {
          if (!t0 || t0.done || e.touches.length !== 1) return;
          const dx = e.touches[0].clientX - t0.x;
          const dy = e.touches[0].clientY - t0.y;
          if (Math.abs(dx) > 90 && Math.abs(dx) > Math.abs(dy) * 1.5) t0 = null;
          else if (dy > 55 && dy > Math.abs(dx) * 1.1 && Date.now() - t0.at < 1500) {
            t0.done = true;
            if (window.__ytxNative) window.__ytxNative({ a: "minimize" });
            else history.back();
          } else if (dy < -70 && -dy > Math.abs(dx) * 1.2 && Date.now() - t0.at < 1500) {
            t0.done = true;
            document.querySelector("#movie_player")?.toggleFullscreen?.();
          }
        }, { passive: true, capture: true })
      ];
      return () => offs.forEach((off) => off());
    }
  };
  var EMBED = "https://www.youtube.com";
  var HOLD_KEEP_MS = 1500;
  var TAP_MS = 350;
  var AUTO_WAIT_MS = 1e3;
  var thumbPreview = {
    id: "thumbPreview",
    label: "Video-Vorschau auf Thumbnails",
    description: "Stumme Vorschau mit Untertiteln direkt im Bild, wie in der YouTube-App. Gedrückt halten startet sie, nach 1,5 Sekunden läuft sie auch ohne Finger weiter. Nach links oder rechts ziehen spult. „Beim Verweilen“ startet sie von selbst, wenn ein Video in Ruhe mitten im Bild liegt. Ein kurzer Tipp öffnet das Video wie immer",
    type: "select",
    options: [["", "Aus"], ["press", "Gedrückt halten"], ["both", "Gedrückt halten und beim Verweilen"]],
    default: "both",
    start(ctx, mode) {
      const auto = mode === "both";
      let timer3 = 0;
      let press = null;
      let drag = null;
      let suppressUntil = 0;
      let scrollAt = Date.now();
      let checkedAt = 0;
      let dwell = { link: null, since: 0 };
      let live = null;
      const idOf2 = (a) => (a?.getAttribute("href") || "").match(/[?&]v=([A-Za-z0-9_-]{11})/)?.[1] || "";
      const thumbLink = (el) => {
        const a = el?.closest?.('a[href*="/watch?v="]');
        if (!a || !a.querySelector("img")) return null;
        const r = a.getBoundingClientRect();
        return r.width > 80 && r.height > 40 ? a : null;
      };
      const holderOf = (a) => {
        const img = a.querySelector("img");
        let el = img?.parentElement;
        while (el && el !== a && el.getBoundingClientRect().height < 40) el = el.parentElement;
        return el || a;
      };
      const cmd = (func, ...args) => {
        try {
          live?.frame?.contentWindow?.postMessage(JSON.stringify({ event: "command", func, args }), EMBED);
        } catch {
        }
      };
      const blockMove = (e) => {
        if (live && (live.how === "press" || drag?.moved)) e.preventDefault();
      };
      const stopLive = () => {
        clearTimeout(timer3);
        if (live) {
          live.holder?.removeEventListener("touchmove", blockMove);
          clearTimeout(live.hello);
          clearInterval(live.slideTimer);
          live.box.remove();
          live = null;
        }
        press = null;
        drag = null;
      };
      const reveal = () => {
        if (!live) return;
        if (live.vidOk && live.state === 1 && live.dur > 0 && live.cur > 0.15) live.shown = true;
        live.frame.style.opacity = live.shown ? "1" : "0";
        if (live.shown && live.slideTimer) {
          clearInterval(live.slideTimer);
          live.slideTimer = 0;
          live.slide.style.opacity = "0";
        }
      };
      const begin = (link, how) => {
        const id = idOf2(link);
        if (!id) return;
        const t0 = press ? press.t0 : Date.now();
        stopLive();
        const holder = holderOf(link);
        if (getComputedStyle(holder).position === "static") holder.style.position = "relative";
        holder.style.isolation = "isolate";
        const box2 = document.createElement("div");
        box2.setAttribute("data-ytx-own", "");
        box2.className = "ytx-preview";
        box2.style.cssText = "position:absolute;inset:0;z-index:1;overflow:hidden;border-radius:inherit;pointer-events:none;background:transparent";
        const slide = document.createElement("img");
        slide.style.cssText = "position:absolute;inset:0;width:100%;height:100%;object-fit:cover;opacity:1";
        slide.src = `https://i.ytimg.com/vi/${id}/hq1.jpg`;
        const frame = document.createElement("iframe");
        frame.setAttribute("allow", "autoplay; encrypted-media");
        frame.style.cssText = "position:absolute;inset:0;width:100%;height:100%;border:0;transform:scale(1.25);transform-origin:50% 100%;opacity:0;transition:opacity .12s";
        frame.src = `${EMBED}/embed/${id}?autoplay=1&mute=1&controls=0&playsinline=1&rel=0&modestbranding=1&disablekb=1&fs=0&start=0&vq=small&iv_load_policy=3&cc_load_policy=1&cc_lang_pref=de&hl=de&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`;
        const track = document.createElement("div");
        track.style.cssText = "position:absolute;left:0;right:0;bottom:0;height:4px;background:rgba(255,255,255,.3)";
        const bar = document.createElement("div");
        bar.style.cssText = "height:100%;width:0;background:#ff0033";
        track.append(bar);
        box2.append(slide, frame, track);
        holder.append(box2);
        let n = 1;
        holder.addEventListener("touchmove", blockMove, { passive: false });
        live = { link, id, how, t0, box: box2, frame, bar, slide, holder, dur: 0, state: -1, cur: 0, vidOk: false, shown: false, target: -1, lastSeek: 0, seeking: false, loadedAt: Date.now() };
        live.slideTimer = setInterval(() => {
          n = n % 3 + 1;
          slide.src = `https://i.ytimg.com/vi/${id}/hq${n}.jpg`;
        }, 700);
        const me = live;
        const hello = () => {
          if (live !== me) return;
          try {
            frame.contentWindow.postMessage(JSON.stringify({ event: "listening", id: "ytx", channel: "widget" }), EMBED);
          } catch {
          }
          me.hello = setTimeout(hello, me.ready ? 3e3 : 250);
        };
        frame.addEventListener("load", hello, { once: true });
      };
      const onMsg = (e) => {
        if (!live || e.source !== live.frame.contentWindow) return;
        let d;
        try {
          d = JSON.parse(e.data);
        } catch {
          return;
        }
        if (!live.ready) {
          live.ready = true;
          cmd("mute");
          cmd("playVideo");
        }
        if (d.event === "onError") return stopLive();
        const state2 = d.event === "onStateChange" ? d.info : d.info?.playerState;
        if (typeof state2 === "number") {
          live.state = state2;
          if (state2 === 0 && !live.seeking) {
            cmd("seekTo", 0, true);
            cmd("playVideo");
          }
        }
        const info2 = d.info;
        const vid = info2?.videoData?.video_id;
        if (vid) live.vidOk = vid === live.id;
        else if (!live.vidOk && live.state === 1 && Date.now() - live.loadedAt > 2500) live.vidOk = true;
        if (!live.dur && info2?.duration > 0) live.dur = info2.duration;
        const cur = info2?.currentTime;
        if (typeof cur === "number") live.cur = cur;
        if (!live.seeking && live.dur && cur >= 0) live.bar.style.width = `${Math.min(100, cur / live.dur * 100)}%`;
        reveal();
      };
      window.addEventListener("message", onMsg);
      const seekTo = (x) => {
        if (!live || !live.dur) return;
        live.seeking = true;
        const r = live.box.getBoundingClientRect();
        const f = Math.min(1, Math.max(0, (x - r.left) / r.width));
        live.bar.style.width = `${f * 100}%`;
        live.target = f * live.dur;
        const now = Date.now();
        if (now - live.lastSeek < 300) return;
        live.lastSeek = now;
        cmd("seekTo", live.target, true);
      };
      const settleSeek = () => {
        if (!live) return;
        if (live.target >= 0) {
          cmd("seekTo", live.target, true);
          cmd("playVideo");
          live.target = -1;
        }
        live.seeking = false;
        reveal();
      };
      const pickDwell = () => {
        const vh = innerHeight;
        let best = null;
        for (const a of document.querySelectorAll('a[href*="/watch?v="]')) {
          const r = a.getBoundingClientRect();
          if (r.width < 150 || r.height < 80 || r.top < vh * 0.12 || r.bottom > vh * 0.92) continue;
          const d = Math.abs(r.top + r.height / 2 - vh * 0.45);
          if (d < vh * 0.22 && thumbLink(a) && (!best || d < best.d)) best = { a, d };
        }
        return best?.a || null;
      };
      const overlayOpen = () => !!document.querySelector("ytm-search[open], .ytm-search-suggestions, bottom-sheet-container:not([hidden]) .ytSpecBottomSheetLayoutHost, ytm-menu-popup-renderer, .ytx-panel-open, html[data-ytx-panel]");
      const poll = setInterval(() => {
        if (document.hidden || document.fullscreenElement || press || drag) return;
        if (pageFromUrl(location.href) === "watch" || navigator.connection?.saveData) return live && stopLive();
        if (live) {
          const r = live.link.getBoundingClientRect();
          const mid = r.top + r.height / 2;
          if (!live.link.isConnected || mid < innerHeight * 0.1 || mid > innerHeight * 0.92 || overlayOpen()) return stopLive();
        }
        const now = Date.now();
        if (!auto || now - scrollAt < AUTO_WAIT_MS) return;
        if (overlayOpen()) return;
        if (checkedAt < scrollAt) {
          checkedAt = now;
          dwell = { link: pickDwell(), since: now };
          return;
        }
        const c = dwell.link;
        if (c && (!live || live.how === "auto" && live.link !== c) && now - dwell.since > 120) begin(c, "auto");
      }, 200);
      const onScroll = (e) => {
        const t = e.target;
        if (t !== document && t !== document.documentElement && t !== document.body) return;
        scrollAt = Date.now();
      };
      const inLive = (t) => {
        if (!live) return false;
        const r = live.box.getBoundingClientRect();
        return t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom;
      };
      const offs = [
        listen(window, "scroll", onScroll, { passive: true, capture: true }),
        listen(document, "touchstart", (e) => {
          if (e.touches.length !== 1) return stopLive();
          const t = e.touches[0];
          if (live && live.how === "auto" && inLive(t)) {
            drag = { x: t.clientX, y: t.clientY, moved: false, t0: Date.now() };
            return;
          }
          press = null;
          drag = null;
          clearTimeout(timer3);
          if (!(live && live.how === "auto")) stopLive();
          const link = thumbLink(e.target);
          if (!link) return;
          press = { x: t.clientX, y: t.clientY, link, t0: Date.now() };
          timer3 = setTimeout(() => {
            if (press) begin(press.link, "press");
          }, TAP_MS);
        }, { passive: true, capture: true }),
        listen(document, "touchmove", (e) => {
          const t = e.touches[0];
          if (live && live.how === "press") {
            if (Math.abs(t.clientX - (press?.x ?? t.clientX)) > 8) live.moved = true;
            seekTo(t.clientX);
          } else if (live && drag) {
            const dx = t.clientX - drag.x;
            const dy = t.clientY - drag.y;
            if (!drag.moved && Math.abs(dy) > 14 && Math.abs(dy) > Math.abs(dx)) {
              drag = null;
            } else if (drag.moved || Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              drag.moved = true;
              seekTo(t.clientX);
            }
          } else if (press && (Math.abs(t.clientX - press.x) > 12 || Math.abs(t.clientY - press.y) > 12)) {
            clearTimeout(timer3);
            press = null;
          }
        }, { passive: true, capture: true }),
        listen(document, "touchend", () => {
          clearTimeout(timer3);
          if (live && live.how === "press") {
            const held = Date.now() - live.t0;
            settleSeek();
            if (held >= HOLD_KEEP_MS) live.how = "auto";
            else stopLive();
            suppressUntil = Date.now() + 500;
          } else if (drag?.moved) {
            settleSeek();
            suppressUntil = Date.now() + 500;
          }
          press = null;
          drag = null;
        }, { passive: true, capture: true }),
        listen(document, "touchcancel", () => {
          press = null;
          drag = null;
          if (live && live.how === "press") stopLive();
        }, { passive: true, capture: true }),
        listen(document, "contextmenu", (e) => {
          if (live || press) e.preventDefault();
        }, { capture: true }),
        // der klick nach dem spulen oder halten soll das video nicht oeffnen, ein normaler tipp oeffnet es wie immer
        listen(document, "click", (e) => {
          if (Date.now() < suppressUntil) {
            e.stopPropagation();
            e.preventDefault();
          } else if (live) stopLive();
        }, { capture: true })
      ];
      return () => {
        clearInterval(poll);
        window.removeEventListener("message", onMsg);
        offs.forEach((off) => off());
        stopLive();
      };
    }
  };
  var pullRefresh = {
    id: "pullRefresh",
    label: "Startseite durch Herunterziehen neu laden",
    description: "Ist die Startseite ganz oben, laedt Herunterziehen und Loslassen neue Videos, wie in der YouTube-App",
    type: "toggle",
    default: true,
    start() {
      if (new URLSearchParams(location.search).has("ytxr")) {
        const u = new URL(location.href);
        u.searchParams.delete("ytxr");
        history.replaceState(history.state, "", u.pathname + (u.search || "") + u.hash);
      }
      const TRIGGER = 130;
      let t0 = null;
      let dot = null;
      const atTop = () => (document.scrollingElement?.scrollTop || window.scrollY || 0) <= 1;
      const mk = () => {
        if (dot) return dot;
        dot = document.createElement("div");
        dot.setAttribute("data-ytx-own", "");
        dot.style.cssText = "position:fixed;left:50%;top:70px;z-index:2147483000;width:40px;height:40px;margin-left:-20px;border-radius:50%;background:var(--yt-spec-raised-background,#2a2a2a);box-shadow:0 2px 10px rgba(0,0,0,.5);color:var(--yt-spec-text-primary,#fff);font:700 22px/40px sans-serif;text-align:center;opacity:0;pointer-events:none;transform:translateY(-40px)";
        dot.textContent = "↻";
        document.documentElement.append(dot);
        return dot;
      };
      const hide = () => {
        if (!dot) return;
        dot.style.transition = "opacity .15s, transform .15s";
        dot.style.opacity = "0";
        dot.style.transform = "translateY(-40px)";
      };
      const offs = [
        listen(document, "touchstart", (e) => {
          t0 = null;
          if (e.touches.length !== 1 || pageFromUrl(location.href) !== "home" || !atTop()) return;
          if (e.target.closest?.('ytm-mobile-topbar-renderer, ytm-pivot-bar-renderer, bottom-sheet-container, ytm-chip-cloud-renderer, [role="dialog"]')) return;
          t0 = { x: e.touches[0].clientX, y: e.touches[0].clientY, active: false };
        }, { passive: true, capture: true }),
        listen(document, "touchmove", (e) => {
          if (!t0) return;
          const dy = e.touches[0].clientY - t0.y;
          const dx = e.touches[0].clientX - t0.x;
          if (!atTop() || dy < 0 || Math.abs(dx) > dy) {
            t0 = null;
            hide();
            return;
          }
          if (dy > 20) {
            t0.active = true;
            const d = mk();
            d.style.transition = "none";
            const k = Math.min(1, dy / TRIGGER);
            d.style.opacity = String(k);
            d.style.transform = `translateY(${-40 + k * 60}px) rotate(${k * 270}deg)`;
          }
        }, { passive: true, capture: true }),
        listen(document, "touchend", () => {
          const s2 = t0;
          t0 = null;
          if (!s2?.active) return hide();
          const d = mk();
          const done2 = parseFloat(d.style.opacity) >= 1;
          if (!done2) return hide();
          d.style.transition = "transform 1s linear";
          d.style.transform = "translateY(20px) rotate(1080deg)";
          const u = new URL(location.href);
          u.searchParams.set("ytxr", String(Date.now()));
          location.replace(u.href);
        }, { passive: true, capture: true })
      ];
      return () => {
        offs.forEach((off) => off());
        dot?.remove();
      };
    }
  };
  var tapSeek = {
    id: "tapSeek",
    label: "Zeitleiste antippen springt zur Stelle",
    description: "Ein kurzer Tipp auf die Zeitleiste springt im Video dorthin. Gedrückt halten und ziehen zeigt wie gewohnt die Vorschau",
    type: "toggle",
    default: true,
    start() {
      let t0 = null;
      const offs = [
        listen(document, "touchstart", (e) => {
          t0 = null;
          if (e.touches.length !== 1 || pageFromUrl(location.href) !== "watch") return;
          const bar = progressBarOf(e.target);
          if (bar) t0 = { bar, x: e.touches[0].clientX, y: e.touches[0].clientY, at: Date.now() };
        }, { passive: true, capture: true }),
        listen(document, "touchend", (e) => {
          const s2 = t0;
          t0 = null;
          const t = e.changedTouches[0];
          if (!s2 || !t || Date.now() - s2.at > 600 || Math.abs(t.clientX - s2.x) > 24 || Math.abs(t.clientY - s2.y) > 24) return;
          const r = s2.bar.getBoundingClientRect();
          const frac = Math.min(1, Math.max(0, (s2.x - r.left) / r.width));
          const p = document.getElementById("movie_player");
          const dur = p?.getDuration?.() || document.querySelector("#movie_player video")?.duration;
          if (!dur) return;
          const target = frac * dur;
          const go = () => {
            if (p?.seekTo) p.seekTo(target, true);
            else document.querySelector("#movie_player video").currentTime = target;
          };
          setTimeout(go, 80);
          setTimeout(() => {
            const now = p?.getCurrentTime?.();
            if (now != null && Math.abs(now - target) > 2) go();
          }, 500);
        }, { passive: true, capture: true })
      ];
      return () => offs.forEach((off) => off());
    }
  };
  var pipKeepPlaying = {
    id: "pipKeepPlaying",
    label: "Im kleinen Fenster und bei ausgeschaltetem Bildschirm weiterspielen (App)",
    description: "Beim Verlassen der ytx-App oder bei ausgeschaltetem Bildschirm läuft das Video weiter. Ohne diese Einstellung pausiert oder entlädt YouTube es, wenn kein Premium-Konto angemeldet ist",
    type: "toggle",
    default: true,
    start() {
      if (!window.__ytxNative) return () => {
      };
      const w = pageWindow;
      const old = {};
      for (const [key2, dim] of [["outerWidth", "width"], ["outerHeight", "height"]]) {
        try {
          old[key2] = Object.getOwnPropertyDescriptor(w, key2);
          Object.defineProperty(w, key2, { configurable: true, get: () => w.screen[dim] });
        } catch {
        }
      }
      const d = w.document;
      const playingNow = () => [...document.querySelectorAll("video")].some((v) => !v.paused && !v.ended);
      const vis = { hidden: false, webkitHidden: false, visibilityState: "visible", webkitVisibilityState: "visible" };
      for (const key2 in vis) {
        try {
          const real = Object.getOwnPropertyDescriptor(w.Document.prototype, key2)?.get;
          Object.defineProperty(d, key2, {
            configurable: true,
            get: () => {
              if (!real) return vis[key2];
              const r = real.call(d);
              return r === vis[key2] || !playingNow() ? r : vis[key2];
            }
          });
        } catch {
        }
      }
      const block = (e) => {
        if (playingNow()) e.stopImmediatePropagation();
      };
      w.addEventListener("visibilitychange", block, true);
      return () => {
        w.removeEventListener("visibilitychange", block, true);
        for (const key2 in vis) {
          try {
            delete d[key2];
          } catch {
          }
        }
        for (const key2 in old) {
          try {
            if (old[key2]) Object.defineProperty(w, key2, old[key2]);
            else delete w[key2];
          } catch {
          }
        }
      };
    }
  };
  var appSound = {
    id: "appSound",
    label: "Videos gleich mit Ton starten (App)",
    description: "Öffnest du ein Video über einen Link, startet es sonst stumm. Schaltest du es selbst stumm, bleibt es stumm",
    type: "toggle",
    default: true,
    start() {
      if (!window.__ytxNative) return () => {
      };
      let done2 = "";
      return listen(document, "playing", (e) => {
        const p = document.getElementById("movie_player");
        if (pageFromUrl(location.href) !== "watch" || !p?.contains(e.target)) return;
        const vid = new URLSearchParams(location.search).get("v") || "";
        if (vid === done2) return;
        done2 = vid;
        if (p.isMuted?.()) p.unMute?.();
      }, true);
    }
  };
  var appFullscreen = {
    id: "appFullscreen",
    label: "Echtes Vollbild beim Kippen (App)",
    description: "In der ytx-App blendet das Vollbild von YouTube auch Status- und Navigationsleiste aus, wie in der YouTube-App",
    type: "toggle",
    default: true,
    start() {
      if (!window.__ytxNative) return () => {
      };
      let last3 = false;
      let wasLand = innerWidth > innerHeight && innerHeight >= 250;
      let autoFor = "";
      let exitedFor = "";
      let wasFull = false;
      let badTicks = 0;
      let heals = 0;
      let lastWatchVid = "";
      const playerBox = () => document.getElementById("player-container-id") || document.getElementById("movie_player");
      const playerGone = () => {
        const box2 = playerBox();
        if (!box2) return false;
        const scrolled = scrollY > 0 || (document.scrollingElement?.scrollTop || 0) > 0;
        return scrolled && box2.getBoundingClientRect().bottom < innerHeight * 0.1;
      };
      let pinned = null;
      const pinPlayer = () => {
        const box2 = playerBox();
        if (!box2) return;
        if (pinned !== box2) {
          const top2 = Math.round(box2.getBoundingClientRect().top + scrollY);
          document.documentElement.style.setProperty("--ytx-pin-top", top2 + "px");
        }
        box2.setAttribute("data-ytx-pin", "");
        document.documentElement.toggleAttribute("data-ytx-pinned", true);
        pinned = box2;
      };
      const unpinPlayer = () => {
        pinned?.removeAttribute("data-ytx-pin");
        document.documentElement.removeAttribute("data-ytx-pinned");
        pinned = null;
      };
      const healLayout = () => {
        heals++;
        if (heals > 6) return pinPlayer();
        const box2 = playerBox();
        const info2 = [];
        for (let e = box2, i = 0; e && i < 4; e = e.parentElement, i++) {
          const cs = getComputedStyle(e);
          const r = e.getBoundingClientRect();
          info2.push(`${e.localName}#${e.id || ""} pos=${cs.position} top=${Math.round(r.top)} h=${Math.round(r.height)}`);
        }
        log.warn(`Videoseite: Player nicht mehr oben (${innerWidth}x${innerHeight}, scrollY ${Math.round(scrollY)}) ${info2.join(" < ")}`);
        pinPlayer();
      };
      let faux = false;
      const setFaux = (on) => {
        if (faux === on) return;
        faux = on;
        document.documentElement.toggleAttribute("data-ytx-faux", on);
        setTimeout(() => window.dispatchEvent(new Event("resize")), 50);
      };
      const leave = () => {
        const p = document.getElementById("movie_player");
        exitedFor = autoFor = new URLSearchParams(location.search).get("v") || "";
        if (faux) setFaux(false);
        else p?.toggleFullscreen?.();
        verifyExit();
      };
      const verifyExit = () => {
        setTimeout(() => {
          if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => {
          });
          scrollTo(0, 0);
        }, 800);
      };
      let fillBtn = null;
      let fillOn = false;
      const fillScale = () => {
        const v = document.querySelector("#movie_player video");
        if (!v || !v.videoWidth || !v.videoHeight) return;
        const a = v.videoWidth / v.videoHeight;
        const b = innerWidth / innerHeight;
        v.style.setProperty("scale", String(Math.max(a / b, b / a)), "important");
      };
      const setFill = (on) => {
        fillOn = on;
        document.documentElement.toggleAttribute("data-ytx-fill", on);
        fillBtn?.classList.toggle("on", on);
        if (on) fillScale();
        else document.querySelector("#movie_player video")?.style.removeProperty("scale");
      };
      const ensureBtn = () => {
        const host2 = document.querySelector(".player-controls-bottom-right");
        if (!host2) return;
        if (!fillBtn) {
          fillBtn = document.createElement("button");
          fillBtn.type = "button";
          fillBtn.id = "ytx-fill-btn";
          fillBtn.setAttribute("data-ytx-own", "");
          fillBtn.setAttribute("aria-label", "Bild füllen");
          const ns = "http://www.w3.org/2000/svg";
          const svg = document.createElementNS(ns, "svg");
          svg.setAttribute("viewBox", "0 0 24 24");
          const path = document.createElementNS(ns, "path");
          path.setAttribute("d", "M4 4h6v2H6v4H4V4zm10 0h6v6h-2V6h-4V4zM4 14h2v4h4v2H4v-6zm14 0h2v6h-6v-2h4v-4z");
          svg.append(path);
          fillBtn.append(svg);
          fillBtn.classList.toggle("on", fillOn);
          fillBtn.addEventListener("click", (e) => {
            e.stopPropagation();
            setFill(!fillOn);
          });
        }
        if (fillBtn.parentElement !== host2) host2.append(fillBtn);
      };
      const mirror = setInterval(() => {
        if (!fillBtn || !fillBtn.parentElement) return;
        const host2 = fillBtn.parentElement;
        const ref = host2.querySelector(".fullscreen-icon");
        if (!ref) return;
        let op = 1;
        let vis = true;
        for (let e = ref; e && e !== host2; e = e.parentElement) {
          const cs = getComputedStyle(e);
          op *= Number(cs.opacity);
          if (cs.visibility === "hidden" || cs.display === "none") vis = false;
        }
        fillBtn.style.opacity = String(op);
        fillBtn.style.visibility = vis ? "visible" : "hidden";
        fillBtn.style.pointerEvents = vis && op > 0.2 ? "auto" : "none";
      }, 100);
      const offUpgrade = listen(document, "click", () => {
        if (!faux || document.fullscreenElement) return;
        const box2 = document.getElementById("player-container-id");
        allowEnter = true;
        setTimeout(() => allowEnter = false, 600);
        box2?.requestFullscreen?.().then(() => setFaux(false)).catch(() => {
        });
      }, { capture: true });
      let accSet = false;
      const applyAccent = () => {
        if (accSet) return;
        const cs = getComputedStyle(document.documentElement);
        const custom = (role) => {
          const name2 = discovered()[role]?.[0]?.name;
          if (!name2) return null;
          const c = normColor(cs.getPropertyValue(name2));
          return c && c !== normColor(DARK_REFS[role]) && c !== normColor(LIGHT_REFS[role]) ? name2 : null;
        };
        const name = custom("accent") || discovered().text?.[0]?.name;
        if (!name) return;
        accSet = true;
        document.documentElement.style.setProperty("--ytx-accent", `var(${name})`);
        const menu = discovered().menu?.[0]?.name;
        if (menu) document.documentElement.style.setProperty("--ytx-menu", `var(${menu})`);
        document.documentElement.setAttribute("data-ytx-acc", "");
      };
      const offClick = listen(document, "click", (e) => {
        if (isFull() && e.target?.closest?.(".fullscreen-icon")) {
          e.stopPropagation();
          e.preventDefault();
          leave();
        }
      }, { capture: true });
      const origRequest = Element.prototype.requestFullscreen;
      let allowEnter = false;
      if (origRequest) {
        Element.prototype.requestFullscreen = function(...a) {
          const vid = new URLSearchParams(location.search).get("v") || "";
          const click = window.event && window.event.type === "click";
          if (!allowEnter && !click && exitedFor && exitedFor === vid) return Promise.reject(new Error("ytx: vollbild nach dem Beenden gesperrt"));
          return origRequest.apply(this, a);
        };
      }
      const enterFs = (p) => {
        const go = () => {
          const box2 = document.getElementById("player-container-id");
          allowEnter = true;
          setTimeout(() => allowEnter = false, 600);
          if (box2?.requestFullscreen) box2.requestFullscreen().catch(() => p.toggleFullscreen?.());
          else p.toggleFullscreen?.();
        };
        if (scrollY > 0 || document.scrollingElement && document.scrollingElement.scrollTop > 0) {
          scrollTo(0, 0);
          if (document.scrollingElement) document.scrollingElement.scrollTop = 0;
          setTimeout(go, 300);
        } else go();
        setTimeout(() => {
          if (innerWidth > innerHeight && innerHeight >= 250 && !isFull() && !document.hidden) setFaux(true);
        }, 900);
      };
      const isFull = () => faux || !!document.fullscreenElement || document.body?.getAttribute("faux-fullscreen") === "true";
      const t = setInterval(() => {
        const land = innerWidth > innerHeight && innerHeight >= 250;
        const p = document.getElementById("movie_player");
        const watching = pageFromUrl(location.href) === "watch" && p;
        const vid = watching ? new URLSearchParams(location.search).get("v") || "" : "";
        if (land !== wasLand && watching) {
          wasLand = land;
          if (land && !isFull()) enterFs(p);
          if (!land && isFull()) {
            if (faux) setFaux(false);
            else if (document.fullscreenElement) document.exitFullscreen?.().catch?.(() => p.toggleFullscreen?.());
            else p.toggleFullscreen?.();
            setTimeout(() => window.dispatchEvent(new Event("resize")), 300);
          }
          autoFor = land ? vid : "";
          exitedFor = "";
        } else if (land && watching && vid && vid !== autoFor && vid !== exitedFor && p.getPlayerState?.() === 1 && !isFull()) {
          autoFor = vid;
          enterFs(p);
        } else wasLand = land;
        if (wasFull && !isFull() && land) exitedFor = autoFor = vid;
        if (wasFull && !isFull()) {
          setFill(false);
          for (const ms of [200, 700, 1500]) setTimeout(() => window.dispatchEvent(new Event("resize")), ms);
        }
        wasFull = isFull();
        if (faux && (!watching || !land)) setFaux(false);
        applyAccent();
        if (watching && !land && !isFull()) {
          if (vid !== lastWatchVid) {
            lastWatchVid = vid;
            heals = 0;
          }
          badTicks = playerGone() ? badTicks + 1 : 0;
          if (badTicks >= 3 && (pinned !== playerBox() || !pinned.hasAttribute("data-ytx-pin"))) healLayout();
          else if (pinned && playerBox() === pinned) pinned.setAttribute("data-ytx-pin", "");
        } else {
          badTicks = 0;
          if (pinned && (!watching || land || isFull())) unpinPlayer();
        }
        if (isFull()) ensureBtn();
        if (fillOn && (!isFull() || !land)) setFill(false);
        else if (fillOn) fillScale();
        const on = isFull() && land;
        document.documentElement.toggleAttribute("data-ytx-fs", on);
        if (on === last3) return;
        last3 = on;
        window.__ytxNative({ a: on ? "fsOn" : "fsOff" });
      }, 250);
      return () => {
        clearInterval(t);
        clearInterval(mirror);
        unpinPlayer();
        offUpgrade();
        offClick();
        fillBtn?.remove();
        setFill(false);
        if (origRequest) Element.prototype.requestFullscreen = origRequest;
        if (last3) window.__ytxNative({ a: "fsOff" });
      };
    }
  };
  var behaviors3 = [...behaviors.filter((b) => SHARED.includes(b.id)), swipeDownBack, miniOnLeave, noGlass, tapSeek, thumbPreview, pullRefresh, appFullscreen, audioFocus, pipKeepPlaying, appSound, adWait, heatmap2, relatedDates, playlistRemove, notInterested, typeRadar, statsSync, appCheck];
  var behaviorById3 = Object.fromEntries(behaviors3.map((b) => [b.id, b]));

  // src/sites/miniMode.js
  var CSS8 = `html[data-ytx-mini], html[data-ytx-mini] body { overflow: hidden !important; background: #000 !important; }
html[data-ytx-mini] ytm-mobile-topbar-renderer, html[data-ytx-mini] .mobile-topbar-header-background, html[data-ytx-mini] ytm-pivot-bar-renderer,
html[data-ytx-mini] .watch-below-the-player, html[data-ytx-mini] ytm-consent-bump-v2-renderer, html[data-ytx-mini] [data-ytx-mount], html[data-ytx-mini] .ytx-watch-row { display: none !important; }
html[data-ytx-mini] #player-container-id { position: fixed !important; top: 0 !important; left: 0 !important; width: 100vw !important; height: 100vh !important; z-index: 2147483000 !important; }
html[data-ytx-mini] #player, html[data-ytx-mini] #movie_player { width: 100% !important; height: 100% !important; padding: 0 !important; margin: 0 !important; }
html[data-ytx-mini] .player-controls-top, html[data-ytx-mini] .player-controls-bottom, html[data-ytx-mini] yt-progress-bar, html[data-ytx-mini] .ytmA11yStylesHiddenButton { display: none !important; }
html[data-ytx-mini] #movie_player .html5-video-container, html[data-ytx-mini] #movie_player video { width: 100% !important; height: 100% !important; left: 0 !important; top: 0 !important; }
.ytx-mini-btn { all: initial; visibility: inherit; position: fixed; top: 6px; z-index: 2147483600; display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 18px; background: rgba(0,0,0,.6); color: var(--ytx-accent, #fff); cursor: pointer; }
/* youtubes grosser knopf ton einschalten lag ueber dem vergroessern knopf, hier nur das symbol unten links */
html[data-ytx-mini] .ytp-unmute { top: auto !important; left: 6px !important; right: auto !important; bottom: 6px !important; width: 36px !important; height: 36px !important; min-width: 0 !important; margin: 0 !important; padding: 0 !important; }
html[data-ytx-mini] .ytp-unmute-inner { width: 36px !important; height: 36px !important; min-width: 0 !important; padding: 0 !important; border-radius: 18px !important; background: rgba(0,0,0,.6) !important; overflow: hidden !important; }
html[data-ytx-mini] .ytp-unmute-text, html[data-ytx-mini] .ytp-unmute-box { display: none !important; }
#ytx-mini-ui { right: 6px; }
#ytx-mini-expand { left: 6px; }`;
  var native = (a) => window.__ytxNative?.({ a });
  function initMiniMode() {
    let ui = null;
    let timer3 = null;
    const isMini = () => innerWidth <= 480 && innerHeight <= 300;
    function build() {
      const box2 = h("div", { "data-ytx-own": "" });
      const close = h("button", { id: "ytx-mini-ui", class: "ytx-mini-btn", type: "button", "aria-label": "Schließen" }, icon("close", 20));
      const expand = h("button", { id: "ytx-mini-expand", class: "ytx-mini-btn", type: "button", "aria-label": "Vergrößern" }, icon("expand", 18));
      close.addEventListener("click", (e) => {
        e.stopPropagation();
        native("close");
      });
      expand.addEventListener("click", (e) => {
        e.stopPropagation();
        native("expand");
      });
      box2.append(expand, close);
      return box2;
    }
    function tick2() {
      const on = isMini() && pageFromUrl(location.href) === "watch";
      const html = document.documentElement;
      if (on === html.hasAttribute("data-ytx-mini")) {
        return;
      }
      html.toggleAttribute("data-ytx-mini", on);
      if (on) {
        setCss("mobile.mini", CSS8);
        ui = build();
        (document.body || html).append(ui);
      } else {
        removeCss("mobile.mini");
        ui?.remove();
        ui = null;
      }
    }
    timer3 = setInterval(tick2, 400);
    addEventListener("resize", tick2);
    tick2();
    return () => clearInterval(timer3);
  }

  // src/features/youtube/downloads.js
  var BUCKET = "downloads";
  var normalize2 = (b) => {
    const items = Array.isArray(b?.items) ? b.items : [];
    return { items: items.filter((i) => i && /^[\w-]{11}$/.test(i.id)).map((i) => ({ id: i.id, title: String(i.title || i.id), at: Number(i.at) || 0 })).slice(0, 500) };
  };
  var downloadList = () => store.bucket(BUCKET, normalize2).items;
  function addDownload(id, title2) {
    store.updateBucket(BUCKET, (d) => {
      d.items = d.items.filter((i) => i.id !== id);
      d.items.unshift({ id, title: String(title2 || id).slice(0, 200), at: Date.now() });
    }, normalize2);
  }
  function removeDownload(id) {
    store.updateBucket(BUCKET, (d) => d.items = d.items.filter((i) => i.id !== id), normalize2);
  }
  function openInYoutubeApp(id) {
    window.__ytxNative?.({ a: `openyt:${id}` });
  }

  // src/sites/mobile.js
  var BASE_TOKENS = `html {
  --yt-sys-color-baseline--base-background: #fff; --yt-sys-color-baseline--raised-background: #fff; --yt-sys-color-baseline--menu-background: #fff;
  --yt-sys-color-baseline--text-primary: #0f0f0f; --yt-sys-color-baseline--text-secondary: #606060; --yt-sys-color-baseline--call-to-action: #065fd4;
  --yt-sys-color-baseline--tonal-background: rgba(0,0,0,.05); --yt-sys-color-baseline--mono-tonal-hover: rgba(0,0,0,.1); --yt-sys-color-baseline--outline: rgba(0,0,0,.1);
  --yt-sys-color-baseline--additive-background: rgba(0,0,0,.05); --yt-sys-color-baseline--text-primary-inverse: #fff;
}
html[data-ytx-dark] {
  --yt-sys-color-baseline--base-background: #0f0f0f; --yt-sys-color-baseline--raised-background: #212121; --yt-sys-color-baseline--menu-background: #282828;
  --yt-sys-color-baseline--text-primary: #f1f1f1; --yt-sys-color-baseline--text-secondary: #aaa; --yt-sys-color-baseline--call-to-action: #3ea6ff;
  --yt-sys-color-baseline--tonal-background: rgba(255,255,255,.1); --yt-sys-color-baseline--mono-tonal-hover: rgba(255,255,255,.2); --yt-sys-color-baseline--outline: rgba(255,255,255,.2);
  --yt-sys-color-baseline--additive-background: rgba(255,255,255,.1); --yt-sys-color-baseline--text-primary-inverse: #0f0f0f;
}
/* die kopfleiste ist auf der videoseite auch im hellen modus dunkel, knoepfe folgen ihrer schriftfarbe und schrumpfen nicht */
ytm-mobile-topbar-renderer [data-ytx-mount] { flex: none !important; }
ytm-mobile-topbar-renderer .ytx-btn { color: inherit !important; background: color-mix(in srgb, currentColor 12%, transparent) !important; }
/* eigene ytx zeile unter dem video, leer unsichtbar */
.ytx-watch-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; padding: 4px 12px 12px; }
.ytx-watch-row:not(:has(> :not(.ytx-row-end))) { display: none; }
.ytx-watch-row .ytx-btn { margin: 0 !important; }
ytm-slim-video-information-renderer > .ytx-note { padding: 0 12px; }
/* playlist panel: dauer und suche als eigene zeilen unter dem kopf */
ytm-playlist-engagement-panel-header > [data-ytx-mount] { margin: 0 12px 8px !important; }
ytm-playlist-engagement-panel-header > [data-ytx-mount] input { flex: 1; }
ytm-browse [data-ytx-mount] { margin-left: 12px !important; margin-right: 12px !important; }`;
  var FILTER_PAGES2 = [
    ["home", "Startseite"],
    ["subscriptions", "Abos"],
    ["search", "Suche"],
    ["watch", "Empfehlungen auf Videoseite"],
    ["channel", "Kanal"]
  ];
  var OPEN_YT_CSS = `
/* echtes vollbild in der app: nur das video, ohne leisten und einblendungen */
html[data-ytx-fs] ytm-mobile-topbar-renderer, html[data-ytx-fs] .mobile-topbar-header-background, html[data-ytx-fs] ytm-pivot-bar-renderer, html[data-ytx-fs] [class*="paid-content-overlay"], html[data-ytx-fs] ytm-paid-content-overlay-renderer, html[data-ytx-fs] ytm-custom-control .ytp-paid-content-overlay, html[data-ytx-fs] #movie_player .ytp-paid-content-overlay, html[data-ytx-fs] .ytp-title-channel-logo, html[data-ytx-fs] .ytm-autonav-bar { display: none !important; }
/* Player Leiste im Vollbild in der Akzentfarbe des Looks, Fortschritt, Punkt, Symbole und Zeit */
html[data-ytx-acc] .ytChapteredProgressBarChapteredPlayerBarFill { background: var(--ytx-accent) !important; }
html[data-ytx-acc] .ytProgressBarPlayheadProgressBarPlayheadDot { background: var(--ytx-accent) !important; }
html[data-ytx-acc] ytm-custom-control svg path:not([fill="none"]), html[data-ytx-acc] .player-controls-content svg path:not([fill="none"]), html[data-ytx-acc] #movie_player svg path:not([fill="none"]) { fill: var(--ytx-accent) !important; }
html[data-ytx-acc] ytm-custom-control, html[data-ytx-acc] .player-controls-content, html[data-ytx-acc] .player-controls-content * { color: var(--ytx-accent) !important; }
/* Knopf Bild fuellen im Vollbild */
#ytx-fill-btn { all: initial; visibility: inherit; box-sizing: border-box; position: absolute; right: 48px; top: 0; width: 44px; height: 44px; border-radius: 22px; background: rgba(0,0,0,.45); color: var(--ytx-accent, #fff); display: none; align-items: center; justify-content: center; pointer-events: auto; -webkit-tap-highlight-color: transparent; }
.player-controls-bottom-right #ytx-fill-btn { display: flex; }
#ytx-fill-btn.on { background: rgba(255,255,255,.25); }
#ytx-fill-btn svg { width: 24px; height: 24px; fill: currentColor; }
/* Player wieder oben festgesetzt, wenn YouTube ihn nach dem Vollbild mitscrollen laesst */
html[data-ytx-pinned] [data-ytx-pin] { position: fixed !important; top: var(--ytx-pin-top, 48px) !important; left: 0 !important; width: 100% !important; z-index: 4 !important; }
/* kein echtes Vollbild erlaubt: der player fuellt die ganze Seite selbst */
html[data-ytx-faux] { overflow: hidden !important; }
html[data-ytx-faux] #player-container-id, html[data-ytx-faux] #player, html[data-ytx-faux] .player-container { position: fixed !important; top: 0 !important; left: 0 !important; width: 100vw !important; height: 100vh !important; max-height: none !important; z-index: 2147483000 !important; background: #000 !important; }
html[data-ytx-faux] #movie_player, html[data-ytx-faux] .html5-video-container, html[data-ytx-faux] .html5-video-player { position: absolute !important; top: 0 !important; left: 0 !important; width: 100vw !important; height: 100vh !important; }
html[data-ytx-faux] #movie_player video { position: absolute !important; top: 0 !important; left: 0 !important; width: 100vw !important; height: 100vh !important; object-fit: contain !important; transform: none !important; }
html[data-ytx-faux] ytm-mobile-topbar-renderer, html[data-ytx-faux] .mobile-topbar-header-background, html[data-ytx-faux] ytm-pivot-bar-renderer { display: none !important; }
/* hinweisbalken wie „Weitere Informationen zu diesen Ergebnissen“ immer weg */
ytm-info-panel-container-renderer { display: none !important; }
/* filter shorts an: ganze shorts regale samt ueberschrift weg */
html[data-ytx-noshorts] ytm-reel-shelf-renderer, html[data-ytx-noshorts] grid-shelf-view-model:has(ytm-shorts-lockup-view-model), html[data-ytx-noshorts] ytm-rich-section-renderer:has(ytm-shorts-lockup-view-model), html[data-ytx-noshorts] ytm-shorts-lockup-view-model, html[data-ytx-noshorts] ytm-video-with-context-renderer:has(a[href^="/shorts/"]), html[data-ytx-noshorts] ytm-compact-video-renderer:has(a[href^="/shorts/"]), html[data-ytx-noshorts] ytm-pivot-bar-item-renderer[data-ytx-mbpivot="shorts"], html[data-ytx-noshorts] yt-tab-shape[data-ytx-mbtab="shorts"] { display: none !important; }
/* suchvorschlaege wie in der app: kein hellerer streifen hinter den pfeilen */
.ytSuggestionComponentQueryBuilderButton { background: transparent !important; }
/* das animierte Like Symbol zeichnet mit fester weisser Farbe, es soll die Farbe des Knopfes nehmen */
.ytLottieComponentHost, .ytLottieComponentHost svg, .ytLottieComponentHost svg path, animated-like-icon, animated-like-icon svg, animated-like-icon svg path { color: inherit !important; fill: currentColor !important; stroke: currentColor !important; }
.ytLottieComponentHost svg path[fill="none"], animated-like-icon svg path[fill="none"] { fill: none !important; }
/* beim suchen braucht das suchfeld den platz */
ytm-mobile-topbar-renderer:has(yt-searchbox) [data-ytx-mount="top.watchtime"] { display: none !important; }
ytm-mobile-topbar-renderer:has(yt-searchbox) [data-ytx-mount="top.ytx"] { margin: 0 2px 0 8px !important; padding: 0 6px !important; }
/* die leiste dient nur als anker fuer ytx knoepfe, transkript steht im menue des videos */
.ytx-watch-row { display: none !important; }
.ytx-dl-icon { all: unset; box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px; flex: none; cursor: pointer; -webkit-tap-highlight-color: transparent; }
.ytx-dl-icon svg { width: 24px; height: 24px; fill: currentColor; }`;
  function ensureDownloadIcon(bar) {
    if (!window.__ytxNative || bar.querySelector(".ytx-dl-icon")) return;
    const buttons = [...bar.querySelectorAll("button")].filter((b) => !b.closest("[data-ytx-own]"));
    const last3 = buttons[buttons.length - 1];
    if (!last3) return;
    let slot = last3;
    while (slot.parentElement && slot.parentElement !== bar && slot.parentElement.children.length < 3) slot = slot.parentElement;
    const NS3 = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(NS3, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const path = document.createElementNS(NS3, "path");
    path.setAttribute("d", "M5 20h14v-2H5v2zM19 9h-4V3H9v6H5l7 7 7-7z");
    svg.append(path);
    const icon2 = h("button", { class: "ytx-dl-icon", type: "button", title: "In der YouTube-App herunterladen", "aria-label": "In der YouTube-App herunterladen", "data-ytx-own": "" }, svg);
    icon2.addEventListener("click", (e) => {
      e.stopPropagation();
      const id = videoIdFromUrl(location.href);
      if (!id) return;
      document.getElementById("movie_player")?.pauseVideo?.();
      addDownload(id, document.title.replace(/ - YouTube$/, ""));
      openInYoutubeApp(id);
    });
    slot.after(icon2);
  }
  function ensureWatchRow() {
    if (pageFromUrl(location.href) !== "watch") return;
    const bar = qs("ytm-slim-video-metadata-section-renderer ytm-slim-video-action-bar-renderer");
    if (bar) ensureDownloadIcon(bar);
    if (!bar || bar.nextElementSibling?.classList.contains("ytx-watch-row")) return;
    const row2 = h("div", { class: "ytx-watch-row", "data-ytx-own": "" }, h("span", { class: "ytx-row-end" }));
    bar.after(row2);
  }
  function luma(c) {
    const m = String(c).match(/[\d.]+/g);
    if (!m || m.length < 3) return null;
    const [r, g, b, a = 1] = m.map(Number);
    if (a === 0) return null;
    return 0.299 * r + 0.587 * g + 0.114 * b;
  }
  function pageIsDark(doc = document) {
    for (const el of [doc.body, doc.documentElement]) {
      if (!el) continue;
      const l2 = luma(getComputedStyle(el).backgroundColor);
      if (l2 != null) return l2 < 128;
    }
    const l = luma(getComputedStyle(doc.documentElement).color);
    return l == null ? true : l > 128;
  }
  var mobileSite = {
    id: "mobile",
    label: "YouTube mobil",
    appHost: "ytm-app",
    pageFromUrl,
    videoIdFromUrl,
    PAGE_LABELS,
    targets: targets3,
    GROUPS: GROUPS3,
    targetById: targetById3,
    anchors: anchors3,
    tagRules: tagRules3,
    tagAttrs: TAG_ATTRS2,
    look: { colorControls: colorControls3, controls: controls3, themes: themes3, LOOK_GROUPS: LOOK_GROUPS3, controlById: controlById3, tokenScope: TOKEN_SCOPE3, extraCss: extraCss3 },
    presets: { layoutPresets: [], presetById: {}, LAYOUT_PAGES: [], orderGroups: {}, topbarModes: [["", "Fixiert (YouTube)"]], topbarCss: {} },
    behaviors: behaviors3,
    behaviorById: behaviorById3,
    // buttons spiegeln braucht die aktionsleiste vom rechner
    features: featureManifests.filter((m) => m.id !== "ui.proxyButtons"),
    filters: { pages: FILTER_PAGES2, CARD_SELECTORS: CARD_SELECTORS2, CARD_PARENT: CARD_PARENT2, readCard: readCard3, activePageRoots: activePageRoots2 },
    channels: { channelRefOf, channelPageInfo: channelPageInfo3, subscribedChannels: subscribedChannels3 },
    playback: { activePlayback: activePlayback2, pauseActive: pauseActive2, playActive: playActive2 },
    panelTabs: ["display", "look", "behavior", "filters", "features", "subGroups", "watchStats", "stats", "downloads", "profiles", "diagnose"],
    boot() {
      const noOpen = window.__ytxNative ? '\nytm-mobile-topbar-renderer ytm-button-renderer:has(> a[href^="intent:"]) { display: none !important; }' : "";
      setCss("mobile.baseTokens", BASE_TOKENS + OPEN_YT_CSS + noOpen);
      initTimedtextCapture();
      initMiniMode();
      onSweep("mobile.watchRow", ensureWatchRow);
      bootHashTokens(pageIsDark, "mobil", (dark) => document.documentElement.toggleAttribute("data-ytx-dark", dark));
    }
  };

  // src/sites/index.js
  var sites = { youtube: youtubeSite, music: musicSite, mobile: mobileSite };
  var site2 = sites[SITE_ID];

  // src/core/nav.js
  var handlers2 = { page: /* @__PURE__ */ new Set(), video: /* @__PURE__ */ new Set(), start: /* @__PURE__ */ new Set() };
  var nav = {
    page: "other",
    url: "",
    videoId: null,
    playlistId: null,
    eventsSeen: /* @__PURE__ */ new Set(),
    lastCheck: 0,
    on(type, fn) {
      handlers2[type].add(fn);
      return () => handlers2[type].delete(fn);
    }
  };
  function emit3(type, ...args) {
    for (const fn of handlers2[type]) {
      try {
        fn(...args);
      } catch (e) {
        log.error(`nav ${type}`, e);
      }
    }
  }
  function checkNav() {
    const href = location.href;
    const page = site2.pageFromUrl(href);
    let videoId = null;
    try {
      videoId = site2.currentVideoId ? site2.currentVideoId(page, href) : site2.videoIdFromUrl(href);
    } catch {
    }
    let playlistId = null;
    try {
      playlistId = new URL(href).searchParams.get("list");
    } catch {
    }
    const pageChanged = page !== nav.page || href !== nav.url;
    const videoChanged = videoId !== nav.videoId;
    nav.url = href;
    nav.playlistId = playlistId;
    nav.lastCheck = Date.now();
    if (page !== nav.page) {
      nav.page = page;
      document.documentElement.setAttribute("data-ytx-page", page);
    }
    if (videoChanged) nav.videoId = videoId;
    if (pageChanged) emit3("page", page);
    if (videoChanged) emit3("video", videoId);
  }
  function initNav() {
    nav.page = site2.pageFromUrl(location.href);
    document.documentElement.setAttribute("data-ytx-page", nav.page);
    document.documentElement.setAttribute("data-ytx-site", site2.id);
    const seen3 = (e) => nav.eventsSeen.add(e.type);
    listen(document, "yt-navigate-start", (e) => {
      seen3(e);
      const url = e.detail?.url;
      emit3("start", url ? site2.pageFromUrl(url) : null, url);
    });
    for (const type of ["yt-navigate-finish", "yt-page-data-updated", "yt-player-updated"]) {
      listen(document, type, (e) => {
        seen3(e);
        checkNav();
      });
    }
    listen(window, "popstate", () => checkNav());
    for (const fn of ["pushState", "replaceState"]) {
      const orig = history[fn];
      if (orig.__ytx) continue;
      const wrapped = function(...args) {
        const r = orig.apply(this, args);
        setTimeout(checkNav, 0);
        return r;
      };
      wrapped.__ytx = true;
      wrapped.__orig = orig;
      history[fn] = wrapped;
    }
    onDispose(disposeNavHooks);
    checkNav();
  }
  function disposeNavHooks() {
    for (const fn of ["pushState", "replaceState"]) if (history[fn]?.__orig) history[fn] = history[fn].__orig;
  }

  // src/core/hotkeys.js
  var actions = /* @__PURE__ */ new Map();
  var bindings = {};
  function registerAction(id, label, run2, defaultKey = "") {
    actions.set(id, { id, label, run: run2, defaultKey });
    return () => actions.delete(id);
  }
  function listActions() {
    return Array.from(actions.values());
  }
  function setBindings(map) {
    bindings = map || {};
  }
  function keyFor(id) {
    const a = actions.get(id);
    return bindings[id] ?? a?.defaultKey ?? "";
  }
  function comboFromEvent(e) {
    const parts = [];
    if (e.ctrlKey) parts.push("Ctrl");
    if (e.altKey) parts.push("Alt");
    if (e.shiftKey) parts.push("Shift");
    if (e.metaKey) parts.push("Meta");
    const k = e.key;
    if (["Control", "Alt", "Shift", "Meta"].includes(k)) return parts.join("+");
    const key2 = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3) : /^Digit\d$/.test(e.code) ? e.code.slice(5) : k.length === 1 ? k.toUpperCase() : k;
    parts.push(key2);
    return parts.join("+");
  }
  function isTyping(e) {
    const path = e.composedPath ? e.composedPath() : [e.target];
    for (const el of path) {
      if (!el || el.nodeType !== 1) continue;
      const tag2 = el.tagName;
      if (tag2 === "INPUT" || tag2 === "TEXTAREA" || tag2 === "SELECT" || el.isContentEditable) return true;
    }
    return false;
  }
  function initHotkeys() {
    listen(
      window,
      "keydown",
      (e) => {
        if (e.repeat) return;
        const combo = comboFromEvent(e);
        if (!combo.includes("+") && isTyping(e)) return;
        if (isTyping(e) && !e.altKey && !e.ctrlKey) return;
        for (const a of actions.values()) {
          const key2 = keyFor(a.id);
          if (key2 && key2 === combo) {
            e.preventDefault();
            e.stopPropagation();
            try {
              a.run();
            } catch (err) {
              log.error(`hotkey ${a.id}`, err);
            }
            return;
          }
        }
      },
      true
    );
  }

  // src/appliers/display.js
  var invalid = /* @__PURE__ */ new Map();
  function scopes(t, mode) {
    const attr = `[${attrName(t.id)}="${mode}"]`;
    return t.pages ? t.pages.map((p) => `html[data-ytx-page="${p}"]${attr}`) : [`html${attr}`];
  }
  function buildDisplayCss() {
    const out = [];
    for (const t of site2.targets) {
      const good = t.sel.filter((s2) => {
        const ok = validSelector(s2);
        if (!ok) invalid.set(`${t.id} ${s2}`, true);
        return ok;
      });
      for (const mode of t.modes) {
        if (mode === "show") continue;
        for (const scope of scopes(t, mode)) {
          for (const sel of good) {
            const full2 = `${scope} ${sel}`;
            if (mode === "hide") out.push(`${full2} { display: none !important; }`);
            else if (mode === "collapse") out.push(`${full2}:not([data-ytx-open]):not([data-ytx-open] *) { display: none !important; }`);
            else if (mode === "dim") {
              if (t.dim === "grayscale") {
                out.push(`${full2} { filter: grayscale(1) contrast(.9) !important; opacity: .75 !important; transition: filter .2s ease, opacity .2s ease !important; }`);
                out.push(`${full2}:hover { filter: none !important; opacity: 1 !important; }`);
              } else {
                out.push(`${full2} { opacity: var(--ytx-dim-opacity, .3) !important; transition: opacity .15s ease !important; }`);
                out.push(`${full2}:hover, ${full2}:focus-within { opacity: 1 !important; }`);
              }
            }
          }
          if (t.css?.[mode]) out.push(t.css[mode](scope));
        }
      }
    }
    out.push(`
.ytx-collapse-bar { all: initial; visibility: inherit; display: flex; align-items: center; gap: 8px; box-sizing: border-box; width: 100%; margin: 8px 0; padding: 8px 12px; border-radius: 10px; cursor: pointer; user-select: none;
  font: 500 13px/1.3 Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-secondary, #aaa); background: var(--yt-sys-color-baseline--additive-background, rgba(255,255,255,.08)); }
.ytx-collapse-bar:hover { color: var(--yt-sys-color-baseline--text-primary, #fff); background: var(--yt-sys-color-baseline--tonal-background, rgba(255,255,255,.12)); }
.ytx-collapse-bar .ytx-arrow { display: inline-block; transition: transform .15s ease; }
.ytx-collapse-bar[data-open] .ytx-arrow { transform: rotate(90deg); }
.ytx-collapse-bar .ytx-hint { margin-left: auto; opacity: .7; font-weight: 400; }`);
    return out.join("\n");
  }
  var current2 = {};
  function applyDisplay(cfg) {
    current2 = cfg.display;
    const root = document.documentElement;
    root.toggleAttribute("data-ytx-noshorts", !!(cfg.filters && cfg.filters.shorts));
    for (const t of site2.targets) {
      const name = attrName(t.id);
      const mode = cfg.display[t.id];
      if (mode && mode !== "show") {
        if (root.getAttribute(name) !== mode) root.setAttribute(name, mode);
      } else if (root.hasAttribute(name)) {
        root.removeAttribute(name);
      }
    }
    syncCollapse();
  }
  var bars = /* @__PURE__ */ new WeakMap();
  function onPage(t) {
    return !t.pages || t.pages.includes(nav.page);
  }
  function syncCollapse() {
    for (const t of site2.targets) {
      const active = current2[t.id] === "collapse" && onPage(t);
      if (!active) {
        for (const bar of qsa(`.ytx-collapse-bar[data-ytx-bar="${t.id}"]`)) bar.remove();
        continue;
      }
      const selList = t.sel.filter(validSelector).join(", ");
      for (const el of qsa(selList)) {
        if (el.parentElement?.closest(selList)) continue;
        let bar = bars.get(el);
        if (bar && bar.isConnected && bar.nextElementSibling === el) continue;
        bar?.remove();
        bar = makeBar(t, el);
        bars.set(el, bar);
        el.before(bar);
      }
    }
  }
  function makeBar(t, el) {
    const arrow = h("span", { class: "ytx-arrow", text: "▸" });
    const hint = h("span", { class: "ytx-hint", text: "aufklappen" });
    const bar = h("div", { class: "ytx-collapse-bar", "data-ytx-own": "", "data-ytx-bar": t.id, role: "button", tabindex: "0" }, arrow, h("span", { text: t.label }), hint);
    const toggle2 = () => {
      const open2 = !el.hasAttribute("data-ytx-open");
      if (open2) {
        el.setAttribute("data-ytx-open", "");
        bar.setAttribute("data-open", "");
      } else {
        el.removeAttribute("data-ytx-open");
        bar.removeAttribute("data-open");
      }
      hint.textContent = open2 ? "zuklappen" : "aufklappen";
      const nudge = () => {
        window.dispatchEvent(new Event("resize"));
        window.dispatchEvent(new Event("scroll"));
        document.documentElement.dispatchEvent(new Event("scroll"));
      };
      nudge();
      if (open2) for (const ms of [60, 250, 700, 1500]) setTimeout(nudge, ms);
    };
    bar.addEventListener("click", toggle2);
    bar.addEventListener("keydown", (e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), toggle2()));
    if (el.hasAttribute("data-ytx-open")) {
      bar.setAttribute("data-open", "");
      hint.textContent = "zuklappen";
    }
    return bar;
  }
  function initDisplay() {
    setCss("display", buildDisplayCss());
    onSweep("display.collapse", syncCollapse);
    onDispose(() => {
      for (const bar of qsa(".ytx-collapse-bar")) bar.remove();
      for (const el of qsa("[data-ytx-open]")) el.removeAttribute("data-ytx-open");
      for (const t of site2.targets) document.documentElement.removeAttribute(attrName(t.id));
    });
    registerCheck("display", "Anzeige", "Targets auf dieser Seite", () => {
      const results = [];
      if (invalid.size) results.push({ id: "display.invalid", label: "Ungültige Selektoren", status: "fail", detail: Array.from(invalid.keys()).join(" · ") });
      for (const t of site2.targets) {
        if (t.pages && !t.pages.includes(nav.page)) continue;
        const n = t.sel.filter(validSelector).reduce((sum, s2) => sum + qsa(s2).length, 0);
        const mode = current2[t.id] || "show";
        const ready = !t.core || nav.page !== "watch" || document.querySelector("ytd-watch-metadata #actions ytd-menu-renderer");
        results.push({
          id: `display.${t.id}`,
          label: `${t.group} › ${t.label}`,
          status: n ? "ok" : t.core && ready ? "warn" : "skip",
          detail: `${n} Treffer · Modus ${MODE_LABELS[mode]}${n ? "" : t.core ? ` · sollte immer vorhanden sein – Selektor in registry/${site2.id}/targets.js prüfen` : " · auf dieser Seite nicht vorhanden"}`
        });
      }
      return results;
    });
  }
  function countMatches(id) {
    const t = site2.targetById[id];
    if (!t) return 0;
    return t.sel.filter(validSelector).reduce((sum, s2) => sum + qsa(s2).length, 0);
  }

  // src/appliers/layout.js
  var P = () => site2.presets;
  var presetAttr = (page) => `data-ytx-l-${page}`;
  function buildPresetCss() {
    const out = [];
    for (const p of P().layoutPresets) {
      for (const page of p.pages) out.push(p.css(`html[data-ytx-page="${page}"][${presetAttr(page)}="${p.id}"]`));
    }
    return out.join("\n");
  }
  var last2 = "";
  var scrollOff = null;
  function applyLayout(cfg) {
    const root = document.documentElement;
    const pages = new Set(P().layoutPresets.flatMap((p) => p.pages));
    let needResize = false;
    for (const page of pages) {
      const id = cfg.layout.presets[page];
      const name = presetAttr(page);
      if (id) {
        if (root.getAttribute(name) !== id) {
          root.setAttribute(name, id);
          needResize ||= !!P().presetById[id]?.resize;
        }
      } else if (root.hasAttribute(name)) {
        needResize ||= !!P().presetById[root.getAttribute(name)]?.resize;
        root.removeAttribute(name);
      }
    }
    const dyn = [];
    for (const [gid, list] of Object.entries(cfg.layout.order)) {
      const g = P().orderGroups[gid];
      if (!g || !list.length) continue;
      dyn.push(g.container);
      list.forEach((id, i) => dyn.push(g.item(id, i + 1)));
    }
    const tb = P().topbarCss || {};
    if (cfg.layout.topbar && tb[cfg.layout.topbar]) dyn.push(tb[cfg.layout.topbar]);
    const text = dyn.join("\n");
    if (text !== last2) {
      setCss("layout.dynamic", text);
      last2 = text;
    }
    if (cfg.layout.topbar === "autohide" && !scrollOff) {
      let y = window.scrollY;
      scrollOff = listen(window, "scroll", () => {
        const ny = window.scrollY;
        if (Math.abs(ny - y) < 8) return;
        if (ny > y && ny > 120) root.setAttribute("data-ytx-scrolled-down", "");
        else root.removeAttribute("data-ytx-scrolled-down");
        y = ny;
      }, { passive: true });
    } else if (cfg.layout.topbar !== "autohide" && scrollOff) {
      scrollOff();
      scrollOff = null;
      root.removeAttribute("data-ytx-scrolled-down");
    }
    if (needResize) setTimeout(() => window.dispatchEvent(new Event("resize")), 50);
  }
  function initLayout(getConfig) {
    setCss("layout.presets", buildPresetCss());
    onDispose(() => {
      for (const a of Array.from(document.documentElement.attributes)) if (a.name.startsWith("data-ytx-l-") || a.name === "data-ytx-scrolled-down") document.documentElement.removeAttribute(a.name);
    });
    registerCheck("layout", "Layout", "Layout", () => {
      const cfg = getConfig();
      const res = [];
      const id = cfg.layout.presets[nav.page];
      res.push({ id: "layout.preset", label: `Preset auf dieser Seite (${nav.page})`, status: id ? "ok" : "skip", detail: id ? P().presetById[id]?.label : "keins" });
      if (cfg.layout.order["watch.actions"] && nav.page === "watch") {
        const ok = !!qs("ytd-watch-metadata #actions ytd-menu-renderer [data-ytx-btn]");
        res.push({ id: "layout.order", label: "Reihenfolge Aktionsleiste", status: ok ? "ok" : "warn", detail: ok ? "Buttons getaggt, Reihenfolge aktiv" : "Keine getaggten Buttons gefunden" });
      }
      if (nav.page === "watch" && id && P().presetById[id]?.resize) {
        const video2 = qs("#movie_player video");
        const primary = qs("ytd-watch-flexy #primary");
        if (video2 && primary) {
          const vw = video2.getBoundingClientRect().width;
          const pw = primary.getBoundingClientRect().width;
          res.push({ id: "layout.player", label: "Playergröße passt zum Layout", status: vw > 0 && vw <= pw + 40 ? "ok" : "warn", detail: `Video ${Math.round(vw)} px · Spalte ${Math.round(pw)} px` });
        }
      }
      return res;
    });
  }

  // src/appliers/behavior.js
  var running2 = /* @__PURE__ */ new Map();
  var ctxBase = null;
  function initBehavior(ctx) {
    ctxBase = ctx;
    onDispose(() => {
      for (const r of running2.values()) safeStop(r);
      running2.clear();
    });
    registerCheck(
      "behavior",
      "Verhalten",
      "Verhalten",
      () => site2.behaviors.filter((b) => running2.has(b.id)).map((b) => {
        const r = running2.get(b.id);
        const h2 = b.health ? b.health(ctxBase, r.value) : { status: "ok", detail: "aktiv" };
        return { id: `behavior.${b.id}`, label: b.label, ...h2 };
      })
    );
  }
  function safeStop(r) {
    try {
      r.stop?.();
    } catch (e) {
      log.error("behavior stop", e);
    }
  }
  function applyBehavior(cfg) {
    for (const b of site2.behaviors) {
      const value = cfg.behavior[b.id] ?? b.default;
      const active = b.type === "toggle" ? !!value : !!value;
      const r = running2.get(b.id);
      if (r && (!active || r.value !== value)) {
        safeStop(r);
        running2.delete(b.id);
      }
      if (active && !running2.has(b.id)) {
        try {
          const stop = b.start(ctxBase, value);
          running2.set(b.id, { stop, value });
        } catch (e) {
          log.error(`behavior ${b.id}`, e);
        }
      }
    }
  }

  // src/appliers/tagger.js
  var lastCount = /* @__PURE__ */ new Map();
  function run() {
    for (const r of site2.tagRules) {
      if (r.pages && !r.pages.includes(nav.page)) continue;
      lastCount.set(r.id, r.run());
    }
  }
  function initTagger() {
    onSweep("tagger", run);
    run();
    onDispose(() => {
      for (const attr of ["data-ytx-btn", "data-ytx-guide", "data-ytx-guide-section", "data-ytx-top", "data-ytx-tab", "data-ytx-live", ...site2.tagAttrs || []]) {
        for (const el of qsa(`[${attr}]`)) el.removeAttribute(attr);
      }
    });
    registerCheck(
      "tagger",
      "Grundlagen",
      "Tagging",
      () => site2.tagRules.filter((r) => !r.pages || r.pages.includes(nav.page)).map((r) => {
        const n = lastCount.get(r.id) ?? 0;
        const extra = r.id === "watch.buttons" ? ` · ${qsa("ytd-watch-metadata [data-ytx-btn]").map((e) => e.getAttribute("data-ytx-btn")).join(", ")}` : "";
        return { id: `tag.${r.id}`, label: r.label, status: n ? "ok" : r.core ? "warn" : "skip", detail: `${n} Elemente getaggt${extra}` };
      })
    );
  }

  // src/appliers/filterLogic.js
  var REASONS = {
    allowOnly: "nicht auf Positivliste",
    channel: "Kanal",
    keyword: "Stichwort",
    regex: "Muster",
    short: "Short",
    live: "Live",
    tooShort: "zu kurz",
    tooLong: "zu lang",
    old: "zu alt",
    watched: "gesehen"
  };
  var norm2 = (s2) => String(s2 || "").trim().toLowerCase();
  function channelMatches(entry, meta) {
    const e = norm2(entry);
    if (!e) return false;
    if (e.startsWith("uc") && e.length > 20) return norm2(meta.channelId) === e || norm2(meta.channelUrl).includes(e);
    if (e.startsWith("@")) return norm2(meta.channelUrl).replace(/^\//, "") === e || norm2(meta.channelUrl).endsWith(`/${e}`);
    return norm2(meta.channel) === e;
  }
  function compileRules2(f) {
    const flags = f.title.caseSensitive ? "" : "i";
    const regex = [];
    const errors = [];
    for (const r of f.title.regex) {
      try {
        regex.push(new RegExp(r, flags));
      } catch (e) {
        errors.push(`${r}: ${e.message}`);
      }
    }
    const keywords = f.title.caseSensitive ? f.title.keywords : f.title.keywords.map(norm2);
    return { f, regex, keywords, errors };
  }
  function evaluate(meta, rules2) {
    const { f } = rules2;
    if (!meta) return null;
    const isVideo = meta.kind === "video";
    if (f.channels.allowOnly.length && (meta.channel || meta.channelUrl)) {
      if (!f.channels.allowOnly.some((c) => channelMatches(c, meta))) return REASONS.allowOnly;
    }
    if (f.channels.block.some((c) => channelMatches(c, meta))) return REASONS.channel;
    const title2 = f.title.caseSensitive ? meta.title : norm2(meta.title);
    if (title2) {
      if (rules2.keywords.some((k) => k && title2.includes(k))) return REASONS.keyword;
      if (rules2.regex.some((re) => re.test(meta.title))) return REASONS.regex;
    }
    if (!isVideo) return null;
    if (f.shorts && meta.isShort) return REASONS.short;
    if (f.live && meta.live) return REASONS.live;
    if (meta.durationSec != null) {
      if (f.duration.minSec != null && meta.durationSec < f.duration.minSec) return REASONS.tooShort;
      if (f.duration.maxSec != null && meta.durationSec > f.duration.maxSec) return REASONS.tooLong;
    }
    if (f.age.maxDays != null && meta.ageDays != null && meta.ageDays > f.age.maxDays) return REASONS.old;
    if (f.watched.hide && meta.percent != null && meta.percent >= f.watched.minPercent) return REASONS.watched;
    return null;
  }

  // src/appliers/filters.js
  var F = () => site2.filters;
  var ATTR4 = "data-ytx-f";
  var seen2 = /* @__PURE__ */ new WeakMap();
  var rules = null;
  var version = 0;
  var filterStats = { page: "", checked: 0, hits: 0, reasons: {}, unreadable: 0 };
  var CSS9 = `
[${ATTR4}="hide"] { display: none !important; }
[${ATTR4}="dim"]:not([data-ytx-f-open]) { opacity: var(--ytx-dim-opacity, .3) !important; transition: opacity .15s ease !important; }
[${ATTR4}="dim"]:not([data-ytx-f-open]):hover { opacity: 1 !important; }
[${ATTR4}="collapse"]:not([data-ytx-f-open]) > :not(.ytx-fbar) { display: none !important; }
[${ATTR4}="collapse"]:not([data-ytx-f-open]) { min-height: 0 !important; height: auto !important; }
.ytx-fbar { all: initial; visibility: inherit; display: none; box-sizing: border-box; width: 100%; padding: 6px 10px; margin: 2px 0 6px; border-radius: 8px; cursor: pointer;
  font: 12px/1.3 Roboto, Arial, sans-serif; color: var(--yt-sys-color-baseline--text-secondary, #aaa); background: var(--yt-sys-color-baseline--additive-background, rgba(255,255,255,.06)); }
[${ATTR4}="collapse"] > .ytx-fbar { display: block; }
[${ATTR4}="collapse"][data-ytx-f-open] > .ytx-fbar { opacity: .6; }
[${ATTR4}] [${ATTR4}] { opacity: 1 !important; }
`;
  function outermostCards() {
    const out = [];
    for (const root of F().activePageRoots()) {
      for (const el of qsa(F().CARD_SELECTORS.join(", "), root)) {
        const parent = el.parentElement?.closest(F().CARD_PARENT);
        if (parent) continue;
        out.push(el);
      }
    }
    return out;
  }
  function clearCard(el) {
    el.removeAttribute(ATTR4);
    el.removeAttribute("data-ytx-f-reason");
    el.removeAttribute("data-ytx-f-open");
    el.querySelector(":scope > .ytx-fbar")?.remove();
  }
  function sweep2() {
    if (!rules) return;
    const f = rules.f;
    const active = f.enabled && f.pages.includes(nav.page);
    if (filterStats.page !== nav.url) Object.assign(filterStats, { page: nav.url, checked: 0, hits: 0, reasons: {}, unreadable: 0 });
    if (!active) {
      for (const el of qsa(`[${ATTR4}]`)) clearCard(el);
      return;
    }
    for (const el of outermostCards()) {
      const a = el.querySelector("a[href]");
      const sig = `${version}|${a?.getAttribute("href") || ""}|${el.querySelector("h3, #video-title")?.textContent || ""}`;
      if (seen2.get(el) === sig) continue;
      seen2.set(el, sig);
      let meta = null;
      try {
        meta = F().readCard(el);
      } catch (e) {
        log.warn("filter readCard", e);
      }
      filterStats.checked++;
      if (!meta || !meta.title && !meta.videoId) {
        filterStats.unreadable++;
        if (el.hasAttribute(ATTR4)) clearCard(el);
        continue;
      }
      const reason = evaluate(meta, rules);
      if (!reason) {
        if (el.hasAttribute(ATTR4)) clearCard(el);
        continue;
      }
      filterStats.hits++;
      filterStats.reasons[reason] = (filterStats.reasons[reason] || 0) + 1;
      el.setAttribute(ATTR4, f.mode);
      el.setAttribute("data-ytx-f-reason", reason);
      let bar = el.querySelector(":scope > .ytx-fbar");
      if (f.mode === "collapse") {
        if (!bar) {
          bar = h("div", { class: "ytx-fbar", "data-ytx-own": "", title: meta.title });
          bar.addEventListener("click", (e) => {
            e.preventDefault();
            e.stopPropagation();
            el.toggleAttribute("data-ytx-f-open");
          });
          el.prepend(bar);
        }
        bar.textContent = `Gefiltert (${reason}) · ${meta.channel || ""} – anzeigen`;
      } else {
        bar?.remove();
      }
    }
  }
  function applyFilters(cfg) {
    rules = compileRules2(cfg.filters);
    version++;
    sweep2();
  }
  function initFilters() {
    setCss("filters", CSS9);
    onSweep("filters", sweep2);
    onDispose(() => {
      for (const el of qsa(`[${ATTR4}]`)) clearCard(el);
    });
    registerCheck("filters", "Filter", "Filter", () => {
      if (!rules) return { status: "skip" };
      const f = rules.f;
      const res = [];
      if (!f.enabled) return { id: "filters.off", label: "Filter", status: "skip", detail: "ausgeschaltet" };
      if (rules.errors.length) res.push({ id: "filters.regex", label: "Ungültige Muster", status: "fail", detail: rules.errors.join(" · ") });
      const onPage3 = f.pages.includes(nav.page);
      const reasons = Object.entries(filterStats.reasons).map(([k, v]) => `${k} ${v}`).join(", ");
      res.push({
        id: "filters.stats",
        label: "Kacheln auf dieser Seite",
        status: !onPage3 ? "skip" : filterStats.checked && filterStats.unreadable / filterStats.checked > 0.5 ? "warn" : "ok",
        detail: onPage3 ? `${filterStats.checked} geprüft · ${filterStats.hits} gefiltert${reasons ? ` (${reasons})` : ""} · ${filterStats.unreadable} nicht lesbar` : "Filter für diese Seite aus"
      });
      return res;
    });
  }

  // src/appliers/features.js
  var running3 = /* @__PURE__ */ new Map();
  var manifests = [];
  var makeCtx = null;
  function onPage2(m) {
    return !m.pages || m.pages.includes(nav.page);
  }
  function call(inst, hook3, ...args) {
    if (!inst?.[hook3]) return;
    try {
      inst[hook3](...args);
    } catch (e) {
      log.error(`feature ${inst.__id} ${hook3}`, e);
    }
  }
  function initFeatures(list, ctxFactory) {
    manifests = list;
    makeCtx = ctxFactory;
    nav.on("page", (page) => {
      for (const [id, r] of running3) {
        const m = manifests.find((x) => x.id === id);
        call(r.inst, onPage2(m) ? "onPage" : "onLeave", page);
      }
    });
    nav.on("video", (videoId) => {
      for (const [id, r] of running3) {
        const m = manifests.find((x) => x.id === id);
        if (onPage2(m)) call(r.inst, "onVideo", videoId);
      }
    });
    onSweep("features", () => {
      for (const [id, r] of running3) {
        const m = manifests.find((x) => x.id === id);
        if (onPage2(m)) call(r.inst, "onSweep");
      }
    });
    onDispose(() => {
      for (const r of running3.values()) {
        call(r.inst, "dispose");
        r.ctx.cleanup?.();
      }
      running3.clear();
    });
    registerCheck("features", "Features", "Features", () => {
      const out = [];
      for (const m of manifests) {
        const r = running3.get(m.id);
        if (!r) continue;
        let h2 = { status: "ok", detail: "läuft" };
        if (!onPage2(m)) h2 = { status: "skip", detail: `nur auf: ${m.pages.join(", ")}` };
        else if (r.inst.health) {
          try {
            h2 = r.inst.health() || h2;
          } catch (e) {
            h2 = { status: "fail", detail: e.message };
          }
        }
        out.push({ id: `feature.${m.id}`, label: m.label, ...h2 });
      }
      return out;
    });
  }
  function applyFeatures(cfg) {
    for (const m of manifests) {
      const settings = cfg.features[m.id] || { enabled: false };
      const r = running3.get(m.id);
      const json = JSON.stringify(settings);
      if (r && (!settings.enabled || r.json !== json)) {
        if (settings.enabled && r.inst.update) {
          r.json = json;
          r.ctx.settings = settings;
          call(r.inst, "update", settings);
          continue;
        }
        call(r.inst, "dispose");
        r.ctx.cleanup?.();
        running3.delete(m.id);
      }
      if (settings.enabled && !running3.has(m.id)) {
        try {
          const ctx = makeCtx(m, settings);
          const inst = m.setup(ctx) || {};
          inst.__id = m.id;
          running3.set(m.id, { inst, json, ctx });
          if (onPage2(m)) {
            call(inst, "onPage", nav.page);
            if (nav.videoId) call(inst, "onVideo", nav.videoId);
          }
        } catch (e) {
          log.error(`feature ${m.id} setup`, e);
        }
      }
    }
  }
  function featureInstance(id) {
    return running3.get(id)?.inst || null;
  }

  // src/core/radarLogic.js
  var BASELINE_MS = 3 * 24 * 3600 * 1e3;
  var MAX3 = 4e3;
  var emptyState = () => ({ since: 0, tags: {}, flags: {}, fresh: [] });
  function isInteresting(tag2) {
    return /^(ytm?d?-|ytmusic-|yt-)/.test(tag2) || /-(view-model|renderer)$/.test(tag2);
  }
  function applyScan(state2, { tags, flags, page, now }) {
    if (!state2.since) state2.since = now;
    const settling = now - state2.since < BASELINE_MS;
    let changed = false;
    const seen3 = (kind, names) => {
      const known3 = state2[kind];
      for (const n of names) {
        if (n in known3) continue;
        if (Object.keys(known3).length >= MAX3) break;
        known3[n] = now;
        changed = true;
        if (!settling) state2.fresh.push({ kind, name: n, at: now, page });
      }
    };
    seen3("tags", tags);
    seen3("flags", flags);
    if (state2.fresh.length > 300) state2.fresh.splice(0, state2.fresh.length - 300);
    return changed;
  }
  function acknowledge(state2) {
    const n = state2.fresh.length;
    state2.fresh = [];
    return n;
  }
  function describeFresh(state2, locale = "de-DE") {
    return state2.fresh.map((f) => `${new Date(f.at).toLocaleDateString(locale)}  ${f.kind === "tags" ? "Element" : "Schalter"}  ${f.name}  (${f.page || "?"})`);
  }

  // src/core/radar.js
  var KEY6 = `ytx.radar.${location.host}`;
  var EVERY2 = 45e3;
  var state = emptyState();
  var lastScan = 0;
  var load4 = () => {
    try {
      return { ...emptyState(), ...JSON.parse(localStorage.getItem(KEY6) || "{}") };
    } catch {
      return emptyState();
    }
  };
  var save2 = () => {
    try {
      localStorage.setItem(KEY6, JSON.stringify(state));
    } catch {
    }
  };
  function scan(page) {
    const tags = /* @__PURE__ */ new Set();
    for (const el of document.getElementsByTagName("*")) {
      const n = el.localName;
      if (n.includes("-") && isInteresting(n)) tags.add(n);
    }
    const flags = [];
    try {
      const f = pageWindow.ytcfg?.get?.("EXPERIMENT_FLAGS") || {};
      for (const k of Object.keys(f)) if (f[k] === true || f[k] === "true") flags.push(k);
    } catch {
    }
    if (applyScan(state, { tags: [...tags], flags, page, now: Date.now() })) save2();
  }
  function initRadar(getPage) {
    state = load4();
    return onSweep("radar", () => {
      const now = Date.now();
      if (now - lastScan < EVERY2) return;
      lastScan = now;
      scan(getPage?.());
    });
  }
  var radarFresh = () => state.fresh;
  var radarText = () => describeFresh(state).join("\n");
  function radarAck() {
    const n = acknowledge(state);
    save2();
    return n;
  }
  var radarInfo = () => ({ tags: Object.keys(state.tags).length, flags: Object.keys(state.flags).length, since: state.since });

  // src/panel/controls.js
  function row(label, control, { note, badges = [], stack = false } = {}) {
    const words = note && !badges.length && typeof label === "string" ? label.split(" ") : null;
    const last3 = words && h("span", { class: "keep", text: words.pop() });
    const box2 = words ? h("div", { class: "label" }, words.length ? `${words.join(" ")} ` : "", last3) : h("div", { class: "label" }, label, ...badges);
    if (note) {
      const small = h("small", { text: note, hidden: true });
      const i = h("button", { type: "button", class: "why", title: note, "aria-label": "Erklärung", "aria-expanded": "false" }, icon("info", 16));
      i.addEventListener("click", () => {
        small.hidden = !small.hidden;
        i.setAttribute("aria-expanded", String(!small.hidden));
      });
      (last3 || box2).append(i);
      box2.append(small);
    }
    return h("div", { class: ["row", stack && "stack"] }, box2, control);
  }
  function badge(text, cls = "") {
    return h("span", { class: `badge ${cls}`, text });
  }
  function segmented(options, value, onChange) {
    const wrap = h("div", { class: "seg", role: "group" });
    for (const [val, label] of options) {
      const b = h("button", { type: "button", "data-mode": val, "aria-pressed": String(val === value), text: label });
      b.addEventListener("click", () => {
        for (const x of wrap.children) x.setAttribute("aria-pressed", String(x === b));
        onChange(val);
      });
      wrap.append(b);
    }
    return wrap;
  }
  function toggle(checked, onChange) {
    const b = h("button", { type: "button", class: "switch", role: "switch", "aria-checked": String(!!checked) });
    b.addEventListener("click", () => {
      const next = b.getAttribute("aria-checked") !== "true";
      b.setAttribute("aria-checked", String(next));
      onChange(next);
    });
    return b;
  }
  function select(options, value, onChange) {
    const s2 = h("select", null, options.map(([v, l]) => h("option", { value: v, text: l, selected: v === value })));
    s2.addEventListener("change", () => onChange(s2.value));
    return s2;
  }
  function range({ min, max, step = 1, unit = "", placeholder }, value, onChange) {
    const set = value !== void 0 && value !== null && value !== "";
    const input = h("input", { type: "range", min, max, step, value: set ? value : placeholder ?? min });
    const val = h("span", { class: ["val", set && "set"], text: set ? `${value}${unit}` : "auto" });
    const reset = h("button", { type: "button", class: ["reset", set && "on"], title: "Zurücksetzen", "aria-label": "Zurücksetzen" }, icon("undo", 18));
    const push2 = debounce(() => onChange(Number(input.value)), 30, 120);
    input.addEventListener("input", () => {
      val.textContent = `${input.value}${unit}`;
      val.classList.add("set");
      reset.classList.add("on");
      push2();
    });
    reset.addEventListener("click", () => {
      input.value = placeholder ?? min;
      val.textContent = "auto";
      val.classList.remove("set");
      reset.classList.remove("on");
      onChange(null);
    });
    return h("div", { style: { display: "flex", alignItems: "center", gap: "6px" } }, input, val, reset);
  }
  function color(value, fallback, onChange) {
    const input = h("input", { type: "color", value: value || fallback || "#000000" });
    const reset = h("button", { type: "button", class: ["reset", value && "on"], title: "Zurücksetzen", "aria-label": "Zurücksetzen" }, icon("undo", 18));
    const push2 = debounce(() => onChange(input.value), 40, 150);
    input.addEventListener("input", () => {
      reset.classList.add("on");
      push2();
    });
    reset.addEventListener("click", () => {
      reset.classList.remove("on");
      input.value = fallback || "#000000";
      onChange(null);
    });
    return h("div", { style: { display: "flex", alignItems: "center", gap: "6px" } }, input, reset);
  }
  function number(value, onChange, { min, max, step = 1, placeholder = "" } = {}) {
    const input = h("input", { type: "number", min, max, step, placeholder, value: value ?? "" });
    const push2 = debounce(() => onChange(input.value === "" ? null : Number(input.value)), 300);
    input.addEventListener("input", push2);
    return input;
  }
  function lines(values, onChange, placeholder = "") {
    const ta = h("textarea", { placeholder, spellcheck: "false" });
    ta.value = (values || []).join("\n");
    const push2 = debounce(() => onChange(ta.value.split("\n").map((s2) => s2.trim()).filter(Boolean)), 500);
    ta.addEventListener("input", push2);
    ta.addEventListener("blur", () => push2.flush());
    return ta;
  }
  function textarea(value, onChange, placeholder = "") {
    const ta = h("textarea", { placeholder, spellcheck: "false" });
    ta.value = value || "";
    const push2 = debounce(() => onChange(ta.value), 500);
    ta.addEventListener("input", push2);
    ta.addEventListener("blur", () => push2.flush());
    return ta;
  }
  function chips(options, values, onChange) {
    const cur = new Set(values);
    const wrap = h("div", { class: "chips" });
    for (const [v, l] of options) {
      const b = h("button", { type: "button", class: "chip", "aria-pressed": String(cur.has(v)), text: l });
      b.addEventListener("click", () => {
        if (cur.has(v)) cur.delete(v);
        else cur.add(v);
        b.setAttribute("aria-pressed", String(cur.has(v)));
        onChange(options.map(([x]) => x).filter((x) => cur.has(x)));
      });
      wrap.append(b);
    }
    return wrap;
  }
  var GLYPHS = { "✕": ["close", "Entfernen"], "↑": ["up", "Nach oben"], "↓": ["down", "Nach unten"], "↗": ["out", "Öffnen"], "⋯": ["more", "Mehr"] };
  function btn(label, onClick, cls = "") {
    const g = GLYPHS[label];
    const b = g ? h("button", { type: "button", class: "iconbtn", title: g[1], "aria-label": g[1] }, icon(g[0], 20)) : h("button", { type: "button", class: `btn ${cls}`, text: label });
    b.addEventListener("click", onClick);
    return b;
  }
  function settingControl(def, value, onChange) {
    switch (def.type) {
      case "toggle":
        return toggle(value, onChange);
      case "select":
        return select(def.options, value, onChange);
      case "multi":
        return chips(def.options, value, onChange);
      case "range":
        return range({ ...def, placeholder: def.default }, value, (v) => onChange(v ?? def.default));
      case "text":
        return textarea(value, onChange);
      default:
        return h("span", { class: "muted", text: String(value) });
    }
  }

  // src/panel/tabs.js
  var PAGE_LABEL = site2.PAGE_LABELS;
  function displayTab(app) {
    const cfg = app.store.config;
    const root = h("div");
    const search = h("input", { type: "search", placeholder: "Suchen …", value: app.ui.displaySearch || "" });
    const onlyPage = toggle(app.ui.displayOnlyPage ?? false, (v) => {
      app.ui.displayOnlyPage = v;
      render3();
    });
    const list = h("div");
    root.append(
      h("div", { class: "row", style: { borderTop: 0 } }, search),
      row(`Nur ${PAGE_LABEL[app.nav.page] || app.nav.page}`, onlyPage),
      list
    );
    search.addEventListener("input", () => {
      app.ui.displaySearch = search.value;
      render3();
    });
    function render3() {
      list.replaceChildren();
      const q2 = search.value.trim().toLowerCase();
      for (const group of site2.GROUPS) {
        const items = site2.targets.filter((t) => t.group === group).filter((t) => !q2 || `${t.label} ${t.id} ${t.note || ""}`.toLowerCase().includes(q2)).filter((t) => !app.ui.displayOnlyPage || !t.pages || t.pages.includes(app.nav.page));
        if (!items.length) continue;
        const active = items.filter((t) => cfg.display[t.id]).length;
        const det = h("details", { open: q2 || app.ui.openGroups?.has(group) }, h("summary", null, group, h("span", { class: "count", text: active ? `${active} aktiv` : "" })));
        det.addEventListener("toggle", () => {
          app.ui.openGroups ||= /* @__PURE__ */ new Set();
          if (det.open) app.ui.openGroups.add(group);
          else app.ui.openGroups.delete(group);
        });
        const body = h("div", { class: "body" });
        for (const t of items) {
          const relevant = !t.pages || t.pages.includes(app.nav.page);
          const hits = relevant ? countMatches(t.id) : null;
          const badges = [];
          if (t.radical) badges.push(badge("radikal", "radical"));
          if (hits) badges.push(badge(String(hits), "hits"));
          const seg = segmented(
            t.modes.map((m) => [m, MODE_LABELS[m]]),
            cfg.display[t.id] || "show",
            (mode) => app.store.update((c) => {
              if (mode === "show") delete c.display[t.id];
              else c.display[t.id] = mode;
            }, "panel")
          );
          body.append(row(t.label, seg, { note: t.note, badges }));
        }
        det.append(body);
        list.append(det);
      }
    }
    render3();
    root.refreshCounts = render3;
    return root;
  }
  var ownLook = (app) => app.store.bucket("look")?.own || null;
  function designCard(label, v, on, pick2) {
    const line = (w, c) => h("i", { style: { width: w, background: c } });
    const b = h(
      "button",
      { type: "button", class: "design", "aria-pressed": String(on) },
      h(
        "span",
        { class: "mini", style: { background: v.bg || "#0f0f0f" } },
        h("i", { class: "pic", style: { background: v.raised || "#272727", borderRadius: `${Math.min(10, Math.round((v.radius ?? 12) / 2))}px` } }, h("i", { class: "bar", style: { background: v.progress || "#ff0033" } })),
        line("78%", v.text || "#f1f1f1"),
        line("52%", v.textSecondary || v.text || "#aaaaaa"),
        h("i", { class: "pill", style: { background: v.accent || v.text || "#f1f1f1" } })
      ),
      h("span", { class: "name" }, on && icon("check", 16), label)
    );
    b.addEventListener("click", pick2);
    return b;
  }
  function currentDesign(app) {
    const { themes: themes4, colorControls: colorControls4 } = site2.look;
    const vars = app.store.config.vars;
    if (colorControls4.some((c) => vars[c.id])) return { own: true, label: "Eigenes" };
    return themes4.find((t) => t.id === vars.theme) || themes4[0];
  }
  function lookTab(app) {
    const cfg = app.store.config;
    const root = h("div");
    const update = (fn) => app.store.update(fn, "panel");
    const { themes: themes4, colorControls: colorControls4, controls: controls4, LOOK_GROUPS: LOOK_GROUPS4 } = site2.look;
    const theme = themes4.find((t) => t.id === cfg.vars.theme) || themes4[0];
    const now = currentDesign(app);
    const others = app.store.otherLooks();
    const use = (vars, radius) => {
      if (now.own) app.store.updateBucket("look", (d) => d.own = { ...cfg.vars });
      update((c) => {
        for (const x of colorControls4) delete c.vars[x.id];
        const free = c.vars.radius === void 0 || c.vars.radius === now.radius;
        if (free) delete c.vars.radius;
        Object.assign(c.vars, vars);
        if (free && radius) c.vars.radius = radius;
      });
      app.rerender();
    };
    const card = (t) => designCard(t.label, { ...t.values, radius: t.radius }, now === t, () => {
      if (now !== t) use({ theme: t.id }, t.radius);
    });
    const own = now.own ? cfg.vars : ownLook(app);
    const main = themes4.filter((t) => !t.id || t.design);
    const rest = themes4.filter((t) => t.id && !t.design);
    root.append(h(
      "div",
      { class: "designs" },
      own && designCard("Eigenes", { ...themes4.find((t) => t.id === own.theme)?.values, ...own }, !!now.own, () => !now.own && use(own)),
      ...main.map(card),
      ...app.ui.allDesigns || rest.includes(now) ? rest.map(card) : []
    ));
    if (!app.ui.allDesigns && !rest.includes(now)) root.append(h("div", { class: "btns" }, btn("Weitere zeigen", () => {
      app.ui.allDesigns = true;
      app.rerender();
    })));
    if (others.length) {
      root.append(
        row("Auf allen Seiten gleich", toggle(app.store.linkLook, (v) => {
          app.store.setLinkLook(v);
          app.rerender();
        }), { note: `Gilt dann auch für ${others.map((o) => o.label).join(" und ")}. Beim Einschalten wird dieses Design übernommen` })
      );
    }
    root.append(h("h3", { text: "Farben" }));
    for (const c of colorControls4) {
      root.append(row(c.label, color(cfg.vars[c.id], theme.values[c.id] || "#000000", (v) => update((x) => v ? x.vars[c.id] = v : delete x.vars[c.id]))));
    }
    for (const group of LOOK_GROUPS4.filter((g) => g !== "Farben")) {
      const items = controls4.filter((c) => c.group === group);
      if (!items.length) continue;
      root.append(h("h3", { text: group }));
      for (const c of items) {
        let ctl;
        const set = (v) => update((x) => v === null || v === "" ? delete x.vars[c.id] : x.vars[c.id] = v);
        if (c.type === "range") ctl = range(c, cfg.vars[c.id], set);
        else if (c.type === "select") ctl = select(c.options, cfg.vars[c.id] ?? "", set);
        root.append(row(c.label, ctl));
      }
    }
    return root;
  }
  function layoutTab(app) {
    const cfg = app.store.config;
    const root = h("div");
    const update = (fn) => app.store.update(fn, "panel");
    const { layoutPresets: layoutPresets3, LAYOUT_PAGES: LAYOUT_PAGES3, orderGroups: orderGroups3, topbarModes: topbarModes3 } = site2.presets;
    root.append(h("h3", { text: "Presets pro Seite" }));
    for (const [page, label] of LAYOUT_PAGES3) {
      const opts = [["", "Standard"], ...layoutPresets3.filter((p) => p.pages.includes(page)).map((p) => [p.id, p.label])];
      root.append(row(label, select(opts, cfg.layout.presets[page] || "", (v) => update((c) => v ? c.layout.presets[page] = v : delete c.layout.presets[page]))));
    }
    root.append(h("h3", { text: "Kopfzeile" }));
    root.append(row("Verhalten beim Scrollen", select(topbarModes3, cfg.layout.topbar, (v) => update((c) => c.layout.topbar = v))));
    for (const [gid, g] of Object.entries(orderGroups3)) {
      root.append(h("h3", { text: `Reihenfolge: ${g.label}` }));
      const current3 = cfg.layout.order[gid] || [];
      const enabled = current3.length > 0;
      let list = enabled ? current3.slice() : g.items.map(([id]) => id);
      const labels = Object.fromEntries(g.items);
      for (const [id] of g.items) if (!list.includes(id)) list.push(id);
      const box2 = h("div", { class: "orderlist" });
      const save3 = () => update((c) => c.layout.order[gid] = list.slice());
      const draw = () => {
        box2.replaceChildren();
        list.forEach((id, i) => {
          const up2 = btn("↑", () => {
            if (i === 0) return;
            [list[i - 1], list[i]] = [list[i], list[i - 1]];
            save3();
            draw();
          }, "tiny");
          const down = btn("↓", () => {
            if (i === list.length - 1) return;
            [list[i + 1], list[i]] = [list[i], list[i + 1]];
            save3();
            draw();
          }, "tiny");
          box2.append(h("div", { class: "item" }, h("span", { text: labels[id] || id }), up2, down));
        });
      };
      draw();
      root.append(
        row("Eigene Reihenfolge", toggle(enabled, (v) => {
          update((c) => v ? c.layout.order[gid] = list.slice() : delete c.layout.order[gid]);
          app.rerender();
        }), { note: "Buttons, die YouTube ins ⋯-Menü schiebt, erscheinen nicht" }),
        enabled ? box2 : h("div")
      );
    }
    return root;
  }
  var TECHNICAL = ["noGlass", "pipKeepPlaying", "appSound", "appFullscreen", "adWait", "typeRadar", "experimentalFlags", "appCheck", "m.keepPlaying", "m.lazyQueue", "m.tapFeedback", "m.rowTap"];
  var NOT_CHROME = ["appAudioFocus", "adWait"];
  var visible = (b) => window.__ytxNative ? !(window.__ytxEngine === "chrome" && NOT_CHROME.includes(b.id)) : !b.label.endsWith("(App)");
  function behaviorTab(app) {
    const cfg = app.store.config;
    const root = h("div");
    const update = (fn) => app.store.update(fn, "panel");
    const line = (b) => {
      const value = cfg.behavior[b.id] ?? b.default;
      const set = (v) => update((c) => c.behavior[b.id] = v);
      const opts = { note: b.description, badges: b.radical ? [badge("radikal", "radical")] : [] };
      const label = b.label.replace(/ \(App\)$/, "");
      if (b.type === "toggle") return row(label, toggle(value, set), opts);
      if (b.type === "select") return row(label, select(b.options, value, set), opts);
      return row(label, textarea(value, set, "kevlar_example_flag=true"), { ...opts, stack: true });
    };
    const list = site2.behaviors.filter(visible);
    root.append(...list.filter((b) => !TECHNICAL.includes(b.id)).map(line));
    const tech = list.filter((b) => TECHNICAL.includes(b.id));
    if (tech.length) root.append(h("details", null, h("summary", null, "Technisches"), h("div", { class: "body" }, ...tech.map(line))));
    return root;
  }
  function filterTab(app) {
    const cfg = app.store.config;
    const f = cfg.filters;
    const root = h("div");
    const update = (fn) => app.store.update(fn, "panel");
    root.append(
      row("Filter aktiv", toggle(f.enabled, (v) => update((c) => c.filters.enabled = v))),
      row("Darstellung", segmented([["dim", "Dimmen"], ["collapse", "Einklappen"], ["hide", "Ausblenden"]], f.mode, (v) => update((c) => c.filters.mode = v)), { note: "Tipp: neue Regeln erst dimmen, dann ausblenden" }),
      row("Seiten", chips(site2.filters.pages, f.pages, (v) => update((c) => c.filters.pages = v)), { stack: true })
    );
    const onPage3 = f.enabled && f.pages.includes(app.nav.page);
    const reasons = Object.entries(filterStats.reasons).map(([k, v]) => `${k}: ${v}`).join(", ");
    root.append(h("p", { class: "hint", text: onPage3 ? `${filterStats.hits} von ${filterStats.checked} hier gefiltert${reasons ? ` (${reasons})` : ""}` : "Auf dieser Seite nicht aktiv" }));
    root.append(h("h3", { text: "Typen" }));
    root.append(
      row("Shorts", toggle(f.shorts, (v) => update((c) => c.filters.shorts = v))),
      row("Livestreams", toggle(f.live, (v) => update((c) => c.filters.live = v)))
    );
    root.append(h("h3", { text: "Kanäle" }));
    root.append(
      row("Blockieren", lines(f.channels.block, (v) => update((c) => c.filters.channels.block = v), "@handle\nUCxxxxxxxxxxxxxxxxxxxxxx\nKanalname"), { stack: true, note: "Eine Zeile pro Kanal: @handle, Kanal-ID oder exakter Name" }),
      row("Nur diese erlauben", lines(f.channels.allowOnly, (v) => update((c) => c.filters.channels.allowOnly = v), "leer = aus"), { stack: true, note: "Positivliste: alles andere wird gefiltert" })
    );
    root.append(h("h3", { text: "Titel" }));
    const regexErr = h("div", { class: "err" });
    const showErr = (list) => {
      const errs = compileRules2({ ...f, title: { ...f.title, regex: list } }).errors;
      regexErr.textContent = errs.join(" · ");
    };
    root.append(
      row("Stichwörter", lines(f.title.keywords, (v) => update((c) => c.filters.title.keywords = v), "reaction\ngone wrong"), { stack: true, note: "Enthält-Suche, eine Zeile pro Stichwort" }),
      row("Reguläre Ausdrücke", h("div", null, lines(f.title.regex, (v) => {
        showErr(v);
        update((c) => c.filters.title.regex = v);
      }, "^\\[?(SHOCKING|INSANE)"), regexErr), { stack: true }),
      row("Groß/klein beachten", toggle(f.title.caseSensitive, (v) => update((c) => c.filters.title.caseSensitive = v)))
    );
    showErr(f.title.regex);
    root.append(h("h3", { text: "Dauer, Alter, Gesehen" }));
    root.append(
      row("Kürzer als (Sekunden)", number(f.duration.minSec, (v) => update((c) => c.filters.duration.minSec = v), { min: 0, placeholder: "aus" }), { note: "61 filtert alles bis 1 Minute" }),
      row("Länger als (Minuten)", number(f.duration.maxSec != null ? f.duration.maxSec / 60 : null, (v) => update((c) => c.filters.duration.maxSec = v == null ? null : v * 60), { min: 0, placeholder: "aus" })),
      row("Älter als (Tage)", number(f.age.maxDays, (v) => update((c) => c.filters.age.maxDays = v), { min: 0, placeholder: "aus" }), { note: "Liest „vor 3 Jahren“, nur auf Deutsch und Englisch" }),
      row("Gesehene filtern", toggle(f.watched.hide, (v) => update((c) => c.filters.watched.hide = v)), { note: "Braucht Anmeldung" }),
      row("Gilt als gesehen ab %", number(f.watched.minPercent, (v) => update((c) => c.filters.watched.minPercent = v ?? 90), { min: 1, max: 100 }))
    );
    return root;
  }
  function featuresTab(app) {
    const root = h("div");
    const results = runChecks().filter((r) => r.id.startsWith("feature."));
    for (const m of app.features) root.append(featureCard(app, m, results.find((r) => r.id === `feature.${m.id}`)));
    return root;
  }
  function featureCard(app, m, health = null, { title: title2 } = {}) {
    if (typeof m === "string") m = app.features.find((x) => x.id === m);
    if (!m) return h("div");
    const st = app.store.config.features[m.id];
    const settings = h("div", { class: "settings" });
    const draw = () => {
      settings.replaceChildren();
      if (!app.store.config.features[m.id].enabled) return;
      for (const [key2, def] of Object.entries(m.settings || {})) {
        const value = app.store.config.features[m.id][key2];
        settings.append(row(def.label, settingControl(def, value, (v) => app.store.update((c) => c.features[m.id][key2] = v, "panel")), { stack: def.type === "multi" }));
      }
    };
    const bad = health && (health.status === "warn" || health.status === "fail");
    const open2 = !!title2 || app.ui.openCards?.has(m.id);
    const more = h("div", { class: "more", hidden: !open2 }, h("p", { class: "desc", text: m.description }), bad && h("div", { class: "status" }, h("span", { class: `dot ${health.status}` }), h("div", { class: "txt", text: health.detail })), settings);
    const name = h("button", { type: "button", class: "title", "aria-expanded": String(open2) }, title2 || m.label, bad && h("span", { class: `dot ${health.status}` }));
    name.addEventListener("click", () => {
      app.ui.openCards ||= /* @__PURE__ */ new Set();
      more.hidden = !more.hidden;
      if (more.hidden) app.ui.openCards.delete(m.id);
      else app.ui.openCards.add(m.id);
      name.setAttribute("aria-expanded", String(!more.hidden));
    });
    const head = h("div", { class: "head" }, name, toggle(st.enabled, (v) => {
      app.store.update((c) => c.features[m.id].enabled = v, "panel");
      draw();
    }));
    const card = h("div", { class: "card" }, head, more);
    draw();
    return card;
  }
  function profilesTab(app) {
    const root = h("div", { class: "profiles" });
    const st = app.store;
    root.append(h("h3", { text: "Profile" }));
    for (const p of st.profiles()) {
      const t = templateById2[p.template];
      const pick2 = h("button", { type: "button", class: "pick", "aria-pressed": String(!!p.active) }, h("span", { class: "mark" }, p.active && icon("check", 16)), h("b", { text: p.name }));
      pick2.addEventListener("click", () => !p.active && st.setActive(p.id));
      const actions2 = h(
        "div",
        { class: "btns", hidden: true },
        btn("Umbenennen", () => {
          const input = h("input", { type: "text", value: p.name });
          pick2.replaceWith(input);
          input.focus();
          input.select();
          const done2 = () => {
            st.renameProfile(p.id, input.value);
            app.rerender();
          };
          input.addEventListener("keydown", (e) => e.key === "Enter" && done2());
          input.addEventListener("blur", done2);
        }, "tiny"),
        t && btn("Zurücksetzen", () => confirmInline(actions2, `${site2.label}-Teil des Profils auf die Vorlage zurücksetzen?`, () => st.resetProfile(p.id)), "tiny"),
        btn("Löschen", () => confirmInline(actions2, `„${p.name}“ löschen?`, () => {
          if (!st.deleteProfile(p.id)) app.flash("Das letzte Profil kann nicht gelöscht werden");
          app.rerender();
        }), "tiny danger")
      );
      root.append(h("div", { class: "prow" }, pick2, btn("⋯", () => actions2.hidden = !actions2.hidden)), actions2);
    }
    const nameInput = h("input", { type: "text", placeholder: "Neues Profil" });
    root.append(
      h("div", { class: "row", style: { gap: "6px" } }, nameInput, btn("Anlegen", () => {
        st.createProfile(nameInput.value || `${st.data.profiles[st.activeId].name} Kopie`);
        app.rerender();
      }))
    );
    if (!window.__ytxNative) root.append(h("h3", { text: "Tastenkürzel" }));
    for (const a of window.__ytxNative ? [] : listActions()) {
      const b = btn(keyFor(a.id) || "keins", () => {
        b.textContent = "Taste drücken …";
        b.classList.add("rec");
        const onKey = (e) => {
          e.preventDefault();
          e.stopPropagation();
          const combo = comboFromEvent(e);
          if (["Ctrl", "Alt", "Shift", "Meta"].includes(combo)) return;
          window.removeEventListener("keydown", onKey, true);
          b.classList.remove("rec");
          const value = e.key === "Escape" ? "" : e.key === "Backspace" ? "" : combo;
          st.updateSettings((s2) => {
            s2.hotkeys ||= {};
            s2.hotkeys[a.id] = value;
          });
          app.applyHotkeys();
          b.textContent = value || "keins";
        };
        window.addEventListener("keydown", onKey, true);
      }, "kbd");
      root.append(row(a.label, b, { note: a.id === "panel.toggle" ? "Esc/Backspace entfernt ein Kürzel" : void 0 }));
    }
    root.append(row("ytx-Button in der Kopfzeile", toggle(st.settings.panelButton !== false, (v) => st.updateSettings((s2) => s2.panelButton = v))));
    root.append(h("h3", { text: "Nextcloud-Abgleich" }));
    const cc = cloudConfig();
    const fields = {};
    const field = (key2, ph, type = "text") => {
      const i = h("input", { type, placeholder: ph, value: cc[key2] || "", autocomplete: "off", spellcheck: "false" });
      i.addEventListener("change", () => st.updateSettings((s2) => (s2.cloud ||= {})[key2] = i.value.trim()));
      fields[key2] = i;
      return i;
    };
    const cloudStatus = h("div", { class: "muted", style: { padding: "6px 0", fontWeight: "500" } });
    const sync = (fn, doing) => async () => {
      const say = (text) => {
        cloudStatus.textContent = text;
        app.flash(text);
      };
      st.updateSettings((s2) => {
        s2.cloud ||= {};
        for (const [k, el] of Object.entries(fields)) s2.cloud[k] = el.value.trim();
      });
      if (!cloudReady()) return say("Zuerst Adresse, Benutzer und App-Passwort eintragen");
      say(doing);
      try {
        say(await fn());
      } catch (e) {
        say(`Fehlgeschlagen: ${e.message}`);
      }
    };
    root.append(
      row("Server", field("url", "http://pi.tail5f332e.ts.net:8181"), { note: "Auf dem Handy muss Tailscale an sein. Herunterladen überschreibt Profile mit gleichem Namen", stack: true }),
      row("Benutzer", field("user", "Nextcloud-Benutzer"), { stack: true }),
      row("App-Passwort", field("pass", "In Nextcloud unter Sicherheit erzeugen", "password"), { note: "Bleibt auf diesem Gerät und steht nie im Export", stack: true }),
      h("div", { class: "btns" }, btn("Hochladen", sync(cloudPush, "Lade hoch …"), "primary"), btn("Herunterladen", sync(cloudPull, "Lade herunter …"))),
      cloudStatus
    );
    root.append(h("h3", { text: "Export / Import" }));
    const out = h("textarea", { readonly: true, style: { minHeight: "90px" } });
    let all = false;
    const fill = () => out.value = st.exportJson(all);
    fill();
    const inp = h("textarea", { placeholder: "JSON hier einfügen", style: { minHeight: "70px" } });
    root.append(
      row("Alle Profile exportieren", toggle(false, (v) => {
        all = v;
        fill();
      })),
      out,
      h("div", { class: "btns" }, btn("Export kopieren", async () => app.flash(await app.copyText(out.value) ? "Kopiert" : "Kopieren fehlgeschlagen"))),
      inp,
      h(
        "div",
        { class: "btns" },
        btn("Importieren", () => {
          try {
            app.flash(st.importJson(inp.value));
            app.rerender();
          } catch (e) {
            app.flash(`Import fehlgeschlagen: ${e.message}`);
          }
        }, "primary"),
        btn("Alles zurücksetzen", () => confirmInline(root.lastChild, "Alle Profile und Einstellungen löschen?", () => {
          st.resetAll();
          app.rerender();
        }), "danger")
      )
    );
    return root;
  }
  function confirmInline(container, text, yes) {
    const box2 = h("div", { class: "btns", style: { width: "100%" } }, h("span", { class: "muted", text }), btn("Ja", () => {
      box2.remove();
      yes();
    }, "tiny danger"), btn("Nein", () => box2.remove(), "tiny"));
    container.after(box2);
  }
  function diagnoseTab(app) {
    const root = h("div");
    const body = h("div");
    let onlyProblems = app.ui.onlyProblems ?? true;
    const draw = () => {
      body.replaceChildren();
      const results = runChecks();
      const sum = summarize2(results);
      body.append(h("div", { class: "summary" }, ...["ok", "warn", "fail", "skip"].map((k) => h("span", null, h("span", { class: `dot ${k}`, style: { display: "inline-block", marginRight: "4px" } }), h("b", { text: String(sum[k] || 0) }), { ok: "ok", warn: "Warnung", fail: "Fehler", skip: "n/a" }[k]))));
      let group = null;
      let box2 = null;
      for (const r of results) {
        if (onlyProblems && (r.status === "ok" || r.status === "skip")) continue;
        if (r.group !== group) {
          group = r.group;
          box2 = h("div");
          body.append(h("h3", { text: group }), box2);
        }
        box2.append(h("div", { class: "status" }, h("span", { class: `dot ${r.status}` }), h("div", { class: "txt" }, r.label, h("small", { text: r.detail }))));
      }
      if (onlyProblems && !sum.warn && !sum.fail) body.append(h("p", { class: "muted", text: "Keine Probleme auf dieser Seite." }));
      const errs = log.entries().filter((e) => e.level !== "info");
      if (errs.length) {
        body.append(h("h3", { text: "Log" }), h("div", { class: "log", text: errs.slice(-25).map((e) => `${new Date(e.t).toLocaleTimeString("de-DE")} ${e.level} ${e.msg}${e.n > 1 ? ` ×${e.n}` : ""}`).join("\n") }));
      }
    };
    const meta = () => ({ version: app.version, site: site2.id, seite: app.nav.page, url: location.href, profil: app.store.activeId, ...capabilities(), sweeps: `${sweepStats.runs} (${sweepStats.lastMs} ms)`, css: JSON.stringify(cssStats()), events: Array.from(app.nav.eventsSeen).join(",") });
    root.append(
      h(
        "div",
        { class: "btns" },
        btn("Neu prüfen", draw, "primary"),
        btn("Bericht kopieren", async () => app.flash(await app.copyText(reportText(runChecks(), meta())) ? "Bericht kopiert" : "Kopieren fehlgeschlagen")),
        btn("Radar bestätigen", () => {
          const n = radarAck();
          app.flash(n ? `${n} Neuerungen als bekannt markiert` : "Nichts Neues");
          draw();
        }),
        btn("Radar kopieren", async () => app.flash(await app.copyText(radarText() || "Nichts Neues") ? "Radar kopiert" : "Kopieren fehlgeschlagen"))
      ),
      row("Nur Probleme zeigen", toggle(onlyProblems, (v) => {
        onlyProblems = app.ui.onlyProblems = v;
        draw();
      })),
      body
    );
    draw();
    root.refreshCounts = draw;
    return root;
  }
  function registerCoreChecks(registerCheck2, app) {
    initRadar(() => app.nav.page);
    registerCheck2("radar", "Neu bei YouTube", "Feature-Radar", () => {
      const fresh = radarFresh();
      const info2 = radarInfo();
      if (!fresh.length) return { status: "skip", detail: `${info2.tags} Elemente und ${info2.flags} Schalter bekannt, nichts Neues` };
      return fresh.slice(-40).map((f) => ({ id: `radar.${f.kind}.${f.name}`, label: `${f.kind === "tags" ? "Neues Element" : "Neuer Schalter"}: ${f.name}`, status: "warn", detail: `zuerst am ${new Date(f.at).toLocaleDateString("de-DE")} auf Seite „${f.page || "?"}“. Meist eine neue YouTube-Funktion, nach dem Ansehen „Radar bestätigen“` }));
    });
    registerCheck2("core", "Grundlagen", "Grundlagen", () => {
      const c = capabilities();
      return [
        { id: "core.polymer", label: `Polymer-Daten lesbar (${site2.appHost})`, status: site2.id === "mobile" ? "skip" : c.appFound ? c.polymerData ? "ok" : "fail" : "skip", detail: c.polymerData ? "ok" : "Script läuft vermutlich in isolierter Welt, @sandbox / @inject-into prüfen" },
        { id: "core.player", label: "Player-API", status: document.querySelector("#movie_player") ? c.playerApi ? "ok" : "fail" : "skip", detail: c.playerApi ? "getPlayerResponse verfügbar" : "Kein Player auf dieser Seite" },
        { id: "core.storage", label: "Speicher", status: c.gmStorage ? "ok" : "warn", detail: c.gmStorage ? `GM_setValue · Abgleich zwischen Tabs: ${app.store.syncMode === "gm" ? "live (YouTube und Music)" : "nur gleiche Seite"}` : "localStorage (Fallback): YouTube und Music speichern getrennt, Profile werden nicht geteilt" },
        { id: "core.nav", label: "Navigations-Events", status: app.nav.eventsSeen.size ? "ok" : "skip", detail: app.nav.eventsSeen.size ? Array.from(app.nav.eventsSeen).join(", ") : "Noch keine yt-navigate Events gesehen (normal direkt nach dem Laden)" },
        { id: "core.sweep", label: "Observer", status: sweepStats.lastMs > 80 ? "warn" : "ok", detail: `${sweepStats.runs} Durchläufe · letzter ${sweepStats.lastMs} ms` }
      ];
    });
    registerCheck2(
      "anchors",
      "Anker",
      "Anker",
      () => mountStatus().map((m) => {
        const a = [].concat(m.anchor).map((id) => getAnchorStatus().get(id)).find(Boolean);
        return { id: `mount.${m.id}`, label: `${m.id} → ${[].concat(m.anchor).join(" | ")}`, status: m.ok ? "ok" : "skip", detail: m.ok ? `eingefügt (${a?.sel || ""})` : "nicht eingefügt (Anker fehlt oder auf dieser Seite nicht nötig)" };
      })
    );
  }

  // src/features/music/logic/stats.js
  var pad2 = (n) => String(n).padStart(2, "0");
  function weekKey(ts) {
    const d = new Date(ts);
    const day = (d.getDay() + 6) % 7;
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - day + 3);
    const jan4 = new Date(d.getFullYear(), 0, 4);
    const week = 1 + Math.round(((d - jan4) / 864e5 - 3 + (jan4.getDay() + 6) % 7) / 7);
    return `${d.getFullYear()}-W${pad2(week)}`;
  }
  var monthKey2 = (ts) => {
    const d = new Date(ts);
    return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;
  };
  function top(map, n) {
    return [...map.values()].sort((a, b) => b.listenedSec - a.listenedSec || b.plays - a.plays).slice(0, n);
  }
  function computeStats(plays = [], { from = 0, to = Infinity, groupBy = "week", limit = 10 } = {}) {
    const list = plays.filter((p) => p.startedAt >= from && p.startedAt <= to);
    const songs = /* @__PURE__ */ new Map();
    const artists = /* @__PURE__ */ new Map();
    const albums = /* @__PURE__ */ new Map();
    const series = /* @__PURE__ */ new Map();
    const byHour = Array.from({ length: 24 }, () => ({ plays: 0, listenedSec: 0 }));
    const byWeekday = Array.from({ length: 7 }, () => ({ plays: 0, listenedSec: 0 }));
    const totals = { plays: 0, listenedSec: 0, completes: 0, skips: 0, quickSkips: 0, liked: 0, songs: 0, artists: 0 };
    const add2 = (map, key2, init2, p) => {
      let v = map.get(key2);
      if (!v) {
        v = { ...init2, plays: 0, listenedSec: 0, skips: 0, completes: 0 };
        map.set(key2, v);
      }
      v.plays++;
      v.listenedSec += p.listenedSec || 0;
      if (p.skipped) v.skips++;
      if (p.completed) v.completes++;
      return v;
    };
    for (const p of list) {
      totals.plays++;
      totals.listenedSec += p.listenedSec || 0;
      if (p.completed) totals.completes++;
      if (p.skipped) totals.skips++;
      if (p.quickSkip) totals.quickSkips++;
      if (p.liked) totals.liked++;
      add2(songs, p.videoId, { videoId: p.videoId, title: p.title, artists: p.artists || [] }, p);
      const a = p.artists?.[0];
      if (a) add2(artists, artistKey(a), { key: artistKey(a), id: a.id || null, name: a.name }, p);
      if (p.album?.id) add2(albums, p.album.id, { id: p.album.id, name: p.album.name, artists: p.artists || [] }, p);
      const k = groupBy === "month" ? monthKey2(p.startedAt) : weekKey(p.startedAt);
      add2(series, k, { period: k }, p);
      const d = new Date(p.startedAt);
      byHour[d.getHours()].plays++;
      byHour[d.getHours()].listenedSec += p.listenedSec || 0;
      byWeekday[(d.getDay() + 6) % 7].plays++;
      byWeekday[(d.getDay() + 6) % 7].listenedSec += p.listenedSec || 0;
    }
    totals.songs = songs.size;
    totals.artists = artists.size;
    totals.skipRate = totals.plays ? totals.skips / totals.plays : 0;
    const seriesList = [...series.values()].sort((a, b) => a.period < b.period ? -1 : 1).map((s2) => ({ ...s2, skipRate: s2.plays ? s2.skips / s2.plays : 0 }));
    return {
      totals,
      topSongs: top(songs, limit),
      topArtists: top(artists, limit),
      topAlbums: top(albums, limit),
      series: seriesList,
      byHour,
      byWeekday,
      highSkip: [...songs.values()].filter((s2) => s2.skips >= 3 && s2.skips / s2.plays >= 0.6).sort((a, b) => b.skips - a.skips).slice(0, limit)
    };
  }

  // src/panel/musicTabs.js
  var up = (fn) => music.updatePrefs(fn);
  function async(root, fn) {
    const box2 = h("div", null, h("p", { class: "muted", text: "lädt …" }));
    root.append(box2);
    Promise.resolve().then(fn).then((node) => box2.replaceChildren(...[].concat(node || []))).catch((e) => box2.replaceChildren(h("p", { class: "err", text: `Fehler: ${e.message}` })));
    return box2;
  }
  function when(ts) {
    return ts ? new Date(ts).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" }) : "nie";
  }
  function listItem(label, sub, ...actions2) {
    return h("div", { class: "row" }, h("div", { class: "label" }, label, sub && h("small", { text: sub })), ...actions2);
  }
  function musicTab(app) {
    const p = music.prefs();
    const root = h("div");
    const session = music.session();
    root.append(h("div", { class: "btns" }, btn("Mix-Fenster öffnen", () => {
      const hub = pageWindow.__ytx?.feature?.("m.hub");
      if (!hub) return app.flash("Feature „Mix-Fenster“ ist aus");
      pageWindow.__ytx.panel?.close();
      hub.open();
    }, "primary")));
    root.append(h("h3", { text: "Entdecken" }));
    root.append(
      row("Neues entdecken", range({ min: 0, max: 100, step: 5, unit: "", placeholder: 50 }, Math.round(p.discovery * 100), (v) => up((x) => x.discovery = v == null ? 0.5 : v / 100)), { note: "0 = fast nur Bekanntes, 100 = passende, aber neue Künstler" }),
      row("Begründungen zeigen", toggle(p.explain, (v) => up((x) => x.explain = v)), { note: "„Ähnlich zu …“, „Genre: …“, „Lange nicht gehört“" }),
      row(
        "Session (nur dieser Tab)",
        select([["", "Keine"], ...SESSION_PRESETS.map((s2) => [s2.id, s2.label])], session?.presetId || "", (v) => {
          music.setSession(v || null);
          app.rerender();
        }),
        { note: session ? SESSION_PRESETS.find((s2) => s2.id === session.presetId)?.description : "Überschreibt Entdecken-Regler und Filter vorübergehend, das Profil bleibt unverändert" }
      )
    );
    root.append(h("h3", { text: "Blocklisten" }));
    root.append(
      row("Titelbegriffe", lines(p.blocklist.terms, (v) => up((x) => x.blocklist.terms = v), DEFAULT_TERMS.join("\n")), { stack: true, note: "Ganze Wörter, Groß/klein egal. Gilt für Empfehlungen und Auto-Skip" }),
      h("div", { class: "btns" }, btn("Standardbegriffe", () => {
        up((x) => x.blocklist.terms = [.../* @__PURE__ */ new Set([...x.blocklist.terms, ...DEFAULT_TERMS])]);
        app.rerender();
      }, "tiny"))
    );
    const artistBox = h("div");
    const drawArtists = () => {
      const cur = music.prefs().blocklist.artists;
      artistBox.replaceChildren(
        ...cur.map((a) => listItem(a.name, a.id || "nur Name", btn("✕", () => {
          up((x) => x.blocklist.artists = x.blocklist.artists.filter((y) => artistKey(y) !== artistKey(a)));
          drawArtists();
        }, "tiny")))
      );
      if (!cur.length) artistBox.append(h("p", { class: "muted", text: "Keine Künstler blockiert." }));
    };
    drawArtists();
    const addArtist = h("input", { type: "text", placeholder: "Künstlername" });
    root.append(
      h("div", { class: "label", style: { marginTop: "8px" } }, "Künstler"),
      artistBox,
      h("div", { class: "btns" }, addArtist, btn("Blockieren", () => {
        const name = addArtist.value.trim();
        if (!name) return;
        up((x) => x.blocklist.artists.push({ id: null, name }));
        addArtist.value = "";
        drawArtists();
      }, "tiny"))
    );
    const songs = music.prefs().blocklist.songs;
    if (songs.length) {
      root.append(h("div", { class: "label", style: { marginTop: "8px" } }, "Songs"));
      for (const s2 of songs) root.append(listItem(s2.title || s2.videoId, s2.artists?.map((a) => a.name).join(", "), btn("✕", () => {
        up((x) => x.blocklist.songs = x.blocklist.songs.filter((y) => y.videoId !== s2.videoId));
        app.rerender();
      }, "tiny")));
    }
    root.append(row("Fassungen in Empfehlungen ausblenden", chips(VERSION_TAGS.map(([id, , label]) => [id, label]), p.hideVersions, (v) => up((x) => x.hideVersions = v)), { stack: true }));
    root.append(h("h3", { text: "Smart Queue" }));
    const sq = p.smartQueue;
    const sqRow = (key2, label, note) => row(label, toggle(sq[key2], (v) => up((x) => x.smartQueue[key2] = v)), { note });
    root.append(
      sqRow("autoSkip", "Automatisch überspringen", "Feature „Smart Queue“ muss an sein. Titel, die du selbst in der Warteschlange anklickst, werden nie übersprungen"),
      sqRow("markOnly", "Nur markieren, nie springen"),
      sqRow("skipBlocked", "Blockierte Künstler, Songs, Titelbegriffe"),
      sqRow("skipHighSkip", "Titel mit hoher Skip-Quote", "Mindestens 3 Skips und 60 % aller Wiedergaben"),
      sqRow("skipDuplicates", "Andere Fassung eines gerade gehörten Songs"),
      sqRow("skipRecentlyPlayed", "In den letzten 2 Stunden gespielt")
    );
    root.append(h("h3", { text: "Neuerscheinungen" }));
    const rl = p.releases;
    const status = h("span", { class: "muted" });
    music.getMeta("lastReleaseCheck").then((r) => status.textContent = r ? `Zuletzt ${when(r.at)}: ${r.checked}/${r.artists} geprüft, ${r.fresh} neu` : "Noch nie geprüft").catch(() => {
    });
    root.append(
      row("Im Hintergrund prüfen", toggle(rl.enabled, (v) => up((x) => x.releases.enabled = v))),
      row("Höchstens alle (Stunden)", number(rl.intervalHours, (v) => up((x) => x.releases.intervalHours = v ?? 24), { min: 6, max: 336 }), { note: "Pro Künstler eine normale Seitenabfrage, mit 2 s Abstand" }),
      row("Max. Künstler pro Durchlauf", number(rl.maxArtists, (v) => up((x) => x.releases.maxArtists = v ?? 25), { min: 1, max: 100 })),
      row("Meistgehörte Künstler mitprüfen", toggle(rl.includeTopArtists, (v) => up((x) => x.releases.includeTopArtists = v)), { note: "Sonst nur favorisierte" }),
      row("Gilt als neu (Tage)", number(rl.maxAgeDays, (v) => up((x) => x.releases.maxAgeDays = v ?? 60), { min: 7, max: 730 })),
      h("div", { class: "btns" }, btn(releaseCheckRunning() ? "prüft …" : "Jetzt prüfen", async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        const r = await checkReleases({ force: true, onProgress: (n, t) => b.textContent = `prüft ${n}/${t}` }).catch((err) => ({ error: err.message }));
        b.disabled = false;
        b.textContent = "Jetzt prüfen";
        status.textContent = r.error ? `Fehler: ${r.error}` : `${r.checked} geprüft, ${r.fresh} neu${r.errors?.length ? `, ${r.errors.length} Fehler` : ""}`;
      }, "tiny"), status)
    );
    root.append(h("h3", { text: "Favoriten" }));
    async(root, async () => {
      const favs = await music.favorites.all();
      if (!favs.length) return h("p", { class: "muted", text: "Noch keine Favoriten." });
      const label = { artist: "Künstler", song: "Song", album: "Album", playlist: "Playlist" };
      return favs.sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name)).map((f) => {
        const w = select([["0.5", "½×"], ["1", "1×"], ["1.5", "1½×"], ["2", "2×"], ["3", "3×"]], String(f.weight ?? 1), (v) => music.favorites.setWeight(f.key, Number(v)));
        const open2 = f.type === "artist" ? btn("↗", () => navigateEndpoint(endpoints.browse(f.id, null, "ARTIST")), "tiny") : null;
        return listItem(h("span", null, badge(label[f.type]), " ", f.name), f.artists?.map((a) => a.name).join(", "), open2, w, btn("✕", async () => {
          await music.favorites.remove(f.key);
          app.rerender();
        }, "tiny"));
      });
    });
    root.append(h("h3", { text: "Feedback" }));
    async(root, async () => {
      const fb = (await music.feedback.all()).sort((a, b) => (b.ts || 0) - (a.ts || 0));
      if (!fb.length) return h("p", { class: "muted", text: "Noch kein Feedback." });
      return fb.slice(0, 60).map(
        (f) => listItem(`${f.type === "artist" ? "Künstler" : "Song"}: ${f.name || f.id}`, `${f.value > 0 ? "+" : ""}${f.value}${f.ignore ? " · ignoriert" : ""}`, btn("✕", async () => {
          await music.feedback.remove(f.key);
          app.rerender();
        }, "tiny"))
      );
    });
    root.append(h("h3", { text: "Gewichtung" }));
    const labels = { complete: "Komplett gehört", repeat: "Wiederholt", like: "Like", partial: "Teilweise gehört", skip: "Übersprungen (früh zählt voll)", favoriteArtist: "Favorisierter Künstler", favoriteSong: "Favorisierter Song", favoriteAlbum: "Favorisiertes Album", favoritePlaylist: "Favorisierte Playlist", feedback: "Feedback pro Stufe" };
    for (const k of Object.keys(DEFAULT_WEIGHTS)) root.append(row(labels[k] || k, number(p.weights[k], (v) => up((x) => x.weights[k] = v ?? DEFAULT_WEIGHTS[k]), { step: 0.1, min: -10, max: 10 })));
    root.append(
      row("Halbwertszeit (Tage)", number(p.halfLifeDays, (v) => up((x) => x.halfLifeDays = v ?? 120), { min: 7, max: 3650 }), { note: "Wie schnell alte Wiedergaben an Gewicht verlieren" }),
      h("div", { class: "btns" }, btn("Gewichte zurücksetzen", () => {
        up((x) => {
          x.weights = { ...DEFAULT_WEIGHTS };
          x.halfLifeDays = defaultPrefs().halfLifeDays;
        });
        app.rerender();
      }, "tiny"))
    );
    root.append(h("h3", { text: "Metadaten-Quellen" }));
    root.append(h("p", { class: "hint", text: "Externe Quellen bekommen Künstlernamen." }));
    for (const st of metadata.status(p)) {
      const ctl = toggle(st.enabled, (v) => {
        up((x) => x.providers[st.id].enabled = v);
        app.rerender();
      });
      root.append(row(h("span", null, st.label, st.external ? badge("extern") : badge("lokal")), ctl, { note: `${st.note}${st.enabled && !st.available ? " · nicht verfügbar (Schlüssel/Modell fehlt oder kein GM_xmlhttpRequest)" : ""}${st.lastError ? ` · Fehler: ${st.lastError}` : ""}` }));
      if (st.id === "lastfm" && st.enabled) root.append(row("Last.fm API-Key", textarea(p.providers.lastfm.apiKey, (v) => up((x) => x.providers.lastfm.apiKey = v.trim()))));
      if (st.id === "ollama" && st.enabled) {
        root.append(
          row("Ollama URL", textarea(p.providers.ollama.url, (v) => up((x) => x.providers.ollama.url = v.trim()))),
          row("Modell", textarea(p.providers.ollama.model, (v) => up((x) => x.providers.ollama.model = v.trim()), "z. B. llama3.2"))
        );
      }
    }
    return root;
  }
  function musicDataTab(app) {
    const p = music.prefs();
    const root = h("div");
    root.append(h("h3", { text: "Hörverlauf" }));
    root.append(
      row("Hörverlauf pausieren", toggle(p.history.paused, (v) => up((x) => x.history.paused = v)), { note: "Während der Pause wird nichts gespeichert, das Profil bleibt" }),
      row("Erst speichern ab (Sekunden)", number(p.history.minListenSec, (v) => up((x) => x.history.minListenSec = v ?? 5), { min: 0, max: 120 })),
      row("Kontext speichern", toggle(p.history.recordContext, (v) => up((x) => x.history.recordContext = v)), { note: "Seite, Playlist und Session, aus der gehört wurde" }),
      row("Aufbewahren (Tage)", number(p.history.retentionDays, (v) => up((x) => x.history.retentionDays = v), { min: 1, max: 3650, placeholder: "unbegrenzt" }), { note: "Ältere Einträge werden täglich gelöscht" }),
      h("div", { class: "btns" }, btn("Aufbewahrung jetzt anwenden", async () => app.flash(`${await music.history.applyRetention()} Einträge gelöscht`), "tiny"))
    );
    root.append(h("h3", { text: "Einträge" }));
    const search = h("input", { type: "search", placeholder: "Titel oder Künstler filtern" });
    const listBox = h("div");
    let limit = 60;
    const draw = async () => {
      const all = await music.history.recent(2e3);
      const q2 = search.value.trim().toLowerCase();
      const hits = q2 ? all.filter((r) => `${r.title} ${(r.artists || []).map((a) => a.name).join(" ")}`.toLowerCase().includes(q2)) : all;
      listBox.replaceChildren(h("p", { class: "muted", text: `${all.length}${all.length >= 2e3 ? "+" : ""} Einträge${q2 ? ` · ${hits.length} Treffer` : ""}` }));
      for (const r of hits.slice(0, limit)) {
        const flags = [r.completed ? "✓ komplett" : r.skipped ? `⏭ bei ${formatDuration(r.skipAtSec || 0)}${r.quickSkip ? " (früh)" : ""}` : `${Math.round((r.percent || 0) * 100)} %`, r.repeat && "↻", r.liked && "♥"].filter(Boolean).join(" · ");
        const sub = `${when(r.startedAt)} · ${(r.artists || []).map((a) => a.name).join(", ")} · ${formatDuration(r.listenedSec || 0)} gehört · ${flags}`;
        const menu = btn("⋯", () => {
          const box2 = h(
            "div",
            { class: "btns", style: { width: "100%" } },
            btn("Song nicht ins Profil", async () => app.flash(await music.act("excludeSong", r)), "tiny"),
            r.artists?.[0] && btn(`${r.artists[0].name} nicht ins Profil`, async () => app.flash(await music.act("excludeArtist", r)), "tiny"),
            btn("Eintrag löschen", async () => {
              await music.history.remove(r.id);
              draw();
            }, "tiny danger")
          );
          item.after(box2);
        }, "tiny");
        const item = listItem(r.title || r.videoId, sub, btn("✕", async () => {
          await music.history.remove(r.id);
          draw();
        }, "tiny"), menu);
        listBox.append(item);
      }
      if (hits.length > limit) listBox.append(h("div", { class: "btns" }, btn("Mehr zeigen", () => {
        limit += 100;
        draw();
      }, "tiny")));
    };
    search.addEventListener("input", () => draw());
    root.append(search, listBox);
    draw().catch((e) => listBox.replaceChildren(h("p", { class: "err", text: e.message })));
    root.append(h("div", { class: "btns" }, btn("Gesamten Verlauf löschen", (e) => {
      const box2 = h("div", { class: "btns" }, h("span", { class: "muted", text: "Wirklich alle Hör-Einträge löschen? Favoriten und Feedback bleiben." }), btn("Ja, löschen", async () => {
        await music.history.clear();
        app.flash("Verlauf gelöscht");
        app.rerender();
      }, "tiny danger"), btn("Nein", () => box2.remove(), "tiny"));
      e.currentTarget.parentElement.after(box2);
    }, "danger")));
    root.append(h("h3", { text: "Vom Profil ausgeschlossen" }));
    const ex = p.excluded;
    if (!ex.artists.length && !ex.songs.length) root.append(h("p", { class: "muted", text: "Nichts ausgeschlossen." }));
    for (const a of ex.artists) root.append(listItem(`Künstler: ${a.name}`, null, btn("✕", () => {
      up((x) => x.excluded.artists = x.excluded.artists.filter((y) => artistKey(y) !== artistKey(a)));
      app.rerender();
    }, "tiny")));
    for (const s2 of ex.songs) root.append(listItem(`Song: ${s2.title || s2.videoId}`, s2.artists?.map((a) => a.name).join(", "), btn("✕", () => {
      up((x) => x.excluded.songs = x.excluded.songs.filter((y) => y.videoId !== s2.videoId));
      app.rerender();
    }, "tiny")));
    const exName = h("input", { type: "text", placeholder: "Künstlername ausschließen" });
    root.append(h("div", { class: "btns" }, exName, btn("Ausschließen", () => {
      const name = exName.value.trim();
      if (!name) return;
      up((x) => x.excluded.artists.push({ id: null, name }));
      app.rerender();
    }, "tiny")));
    root.append(h("h3", { text: "Export / Import" }));
    const out = h("textarea", { readonly: true, style: { minHeight: "70px" }, placeholder: "Export erscheint hier" });
    const replace = { v: false };
    const inp = h("textarea", { placeholder: "Sicherung (JSON) hier einfügen", style: { minHeight: "70px" } });
    const file = h("input", { type: "file", accept: "application/json,.json" });
    file.addEventListener("change", async () => {
      const f = file.files?.[0];
      if (f) inp.value = await f.text();
    });
    root.append(
      h(
        "div",
        { class: "btns" },
        btn("Exportieren", async () => {
          const dump = await music.exportData();
          out.value = JSON.stringify(dump);
          app.flash(await app.copyText(out.value) ? `Export kopiert (${Math.round(out.value.length / 1024)} KB)` : "Export unten markieren und kopieren");
        }, "primary"),
        btn("Als Datei speichern", async () => {
          const dump = await music.exportData();
          const blob = new Blob([JSON.stringify(dump, null, 1)], { type: "application/json" });
          const a = h("a", { href: URL.createObjectURL(blob), download: `ytx-music-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json` });
          document.body.append(a);
          a.click();
          setTimeout(() => {
            URL.revokeObjectURL(a.href);
            a.remove();
          }, 1e3);
        })
      ),
      out,
      file,
      inp,
      row("Vorhandene Daten ersetzen", toggle(false, (v) => replace.v = v), { note: "Aus: zusammenführen" }),
      h("div", { class: "btns" }, btn("Importieren", async () => {
        try {
          const names = await music.importData(JSON.parse(inp.value), { replace: replace.v });
          app.flash(`Importiert: ${names.join(", ")}`);
          app.rerender();
        } catch (e) {
          app.flash(`Import fehlgeschlagen: ${e.message}`);
        }
      }, "primary"))
    );
    root.append(h("h3", { text: "Speicher" }));
    async(root, async () => {
      const db3 = music.db();
      const sizes = await db3.sizes();
      const cache5 = await catalog.cacheInfo();
      return [
        listItem("IndexedDB", `${db3.status.name} v${db3.status.version} · ${db3.status.open ? "offen" : "geschlossen"}${db3.status.upgradedFrom != null ? ` · migriert von v${db3.status.upgradedFrom}` : ""}`),
        listItem("Einträge", Object.entries(sizes).map(([k, v]) => `${k}: ${v}`).join(" · ")),
        listItem("Seiten-Cache", `${cache5.count} Seiten · neuester ${when(cache5.newest)} · ${catalog.stats.requests} Abrufe in dieser Sitzung`, btn("Cache leeren", async () => {
          await catalog.clearCache();
          app.rerender();
        }, "tiny"))
      ];
    });
    return root;
  }
  function musicStatsTab(app) {
    const root = h("div");
    const ranges = [
      ["7", "Letzte 7 Tage"],
      ["30", "Letzte 30 Tage"],
      ["month", "Dieser Monat"],
      ["year", "Dieses Jahr"],
      ["all", "Alles"]
    ];
    app.ui.statsRange ||= "30";
    const body = h("div");
    root.append(
      h("div", { class: "btns" }, btn("Wochenrückblick (letzte Woche)", async () => {
        if (!await showRecap()) app.flash("Letzte Woche keine Hördaten");
      }, "primary")),
      row("Zeitraum", select(ranges, app.ui.statsRange, (v) => {
        app.ui.statsRange = v;
        draw();
      })),
      body
    );
    const bars3 = (list, labelFn, valueFn) => {
      const max = Math.max(1, ...list.map(valueFn));
      return h(
        "div",
        { style: { display: "flex", alignItems: "flex-end", gap: "2px", height: "70px", margin: "6px 0 2px" } },
        ...list.map((x, i) => h("div", { title: `${labelFn(x, i)}: ${Math.round(valueFn(x) / 60)} min`, style: { flex: "1", minWidth: "3px", height: `${Math.max(2, valueFn(x) / max * 70)}px`, background: "var(--accent)", borderRadius: "2px 2px 0 0", opacity: valueFn(x) ? "1" : ".25" } }))
      );
    };
    async function draw() {
      body.replaceChildren(h("p", { class: "muted", text: "rechnet …" }));
      const now = /* @__PURE__ */ new Date();
      const r = app.ui.statsRange;
      const from = r === "all" ? 0 : r === "month" ? new Date(now.getFullYear(), now.getMonth(), 1).getTime() : r === "year" ? new Date(now.getFullYear(), 0, 1).getTime() : Date.now() - Number(r) * 864e5;
      const plays = await music.history.list({ from });
      const st = computeStats(plays, { from, groupBy: r === "year" || r === "all" ? "month" : "week", limit: 10 });
      const t = st.totals;
      body.replaceChildren();
      if (!t.plays) return body.append(h("p", { class: "muted", text: "Noch keine Hör-Einträge in diesem Zeitraum. Feature „Hörverlauf“ muss an sein." }));
      body.append(
        h(
          "div",
          { class: "summary", style: { flexWrap: "wrap" } },
          h("span", null, h("b", { text: formatDuration(t.listenedSec) }), "gehört"),
          h("span", null, h("b", { text: String(t.plays) }), "Wiedergaben"),
          h("span", null, h("b", { text: String(t.songs) }), "Songs"),
          h("span", null, h("b", { text: String(t.artists) }), "Künstler"),
          h("span", null, h("b", { text: `${Math.round(t.skipRate * 100)} %` }), "Skip-Quote")
        )
      );
      const top2 = (title2, list, fmt) => {
        body.append(h("h3", { text: title2 }));
        list.forEach((x, i) => body.append(listItem(`${i + 1}. ${fmt(x)}`, `${x.plays}× · ${formatDuration(x.listenedSec)}${x.skips ? ` · ${x.skips} Skips` : ""}`)));
      };
      top2("Top-Songs", st.topSongs, (x) => `${x.title}, ${(x.artists || []).map((a) => a.name).join(", ")}`);
      top2("Top-Künstler", st.topArtists, (x) => x.name);
      if (st.topAlbums.length) top2("Top-Alben", st.topAlbums, (x) => x.name);
      body.append(h("h3", { text: "Verlauf" }), bars3(st.series, (x) => x.period, (x) => x.listenedSec), h("div", { class: "hint", text: `${st.series[0]?.period || ""} … ${st.series.at(-1)?.period || ""}` }));
      body.append(h("h3", { text: "Tageszeit" }), bars3(st.byHour, (x, i) => `${i} Uhr`, (x) => x.listenedSec), h("div", { class: "hint", text: "0 Uhr … 23 Uhr" }));
      const days = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
      body.append(h("h3", { text: "Wochentag" }), bars3(st.byWeekday, (x, i) => days[i], (x) => x.listenedSec), h("div", { class: "hint", text: days.join(" · ") }));
      if (st.highSkip.length) top2("Oft übersprungen", st.highSkip, (x) => `${x.title}, ${(x.artists || []).map((a) => a.name).join(", ")}`);
      body.append(h("div", { class: "btns" }, btn("Als Text kopieren", async () => {
        const label = ranges.find(([v]) => v === r)?.[1];
        const text = [
          `Mein ytx Music Rückblick · ${label}`,
          `${formatDuration(t.listenedSec)} gehört · ${t.plays} Wiedergaben · ${t.songs} Songs · ${t.artists} Künstler · Skip-Quote ${Math.round(t.skipRate * 100)} %`,
          "",
          "Top-Songs",
          ...st.topSongs.map((x, i) => `${i + 1}. ${x.title}, ${(x.artists || []).map((a) => a.name).join(", ")} (${x.plays}×)`),
          "",
          "Top-Künstler",
          ...st.topArtists.map((x, i) => `${i + 1}. ${x.name} (${formatDuration(x.listenedSec)})`)
        ].join("\n");
        app.flash(await app.copyText(text) ? "Rückblick kopiert" : "Kopieren fehlgeschlagen");
      })));
    }
    draw().catch((e) => body.replaceChildren(h("p", { class: "err", text: e.message })));
    return root;
  }

  // src/panel/youtubeTabs.js
  function subGroupsTab(app) {
    const root = h("div");
    const data2 = groupsData();
    const enabled = app.store.config.features["subs.groups"]?.enabled;
    root.append(featureCard(app, "subs.groups", null, { title: "Abo-Gruppen benutzen" }));
    if (!enabled) return root;
    root.append(h("h3", { text: "Gruppen" }));
    for (const g of data2.groups) {
      const name = h("input", { type: "text", value: g.name });
      name.addEventListener("change", () => updateGroups((d) => {
        const x = d.groups.find((y) => y.id === g.id);
        if (x && name.value.trim()) x.name = name.value.trim();
      }));
      const up2 = btn("↑", () => {
        updateGroups((d) => {
          const i = d.groups.findIndex((y) => y.id === g.id);
          if (i > 0) [d.groups[i - 1], d.groups[i]] = [d.groups[i], d.groups[i - 1]];
        });
        app.rerender();
      }, "tiny");
      const del = btn("Löschen", () => {
        const box2 = h("div", { class: "btns" }, h("span", { class: "muted", text: `„${g.name}“ löschen? Die Kanäle bleiben abonniert.` }), btn("Ja", () => {
          updateGroups((d) => d.groups = d.groups.filter((y) => y.id !== g.id));
          app.rerender();
        }, "tiny danger"), btn("Nein", () => box2.remove(), "tiny"));
        rowEl.after(box2);
      }, "tiny danger");
      const rowEl = h("div", { class: "row" }, name, h("span", { class: "muted", text: `${g.channels.length} Kanäle` }), up2, del);
      root.append(rowEl);
    }
    const newName = h("input", { type: "text", placeholder: "Neue Gruppe, z. B. Tech" });
    const add2 = () => {
      if (addGroup(newName.value)) app.rerender();
    };
    newName.addEventListener("keydown", (e) => e.key === "Enter" && add2());
    root.append(h("div", { class: "row" }, newName, btn("Anlegen", add2, "primary")));
    if (!data2.groups.length) {
      root.append(h("p", { class: "hint", text: "Lege zuerst eine Gruppe an." }));
      return root;
    }
    root.append(h("h3", { text: "Kanäle zuordnen" }));
    const search = h("input", { type: "search", placeholder: "Kanal suchen …", value: app.ui.sgSearch || "" });
    const onlyFree = toggle(app.ui.sgFree ?? false, (v) => {
      app.ui.sgFree = v;
      draw();
    });
    const list = h("div");
    root.append(search, row("Nur Kanäle ohne Gruppe", onlyFree), list);
    search.addEventListener("input", () => {
      app.ui.sgSearch = search.value;
      draw();
    });
    function draw() {
      const d = groupsData();
      const q2 = search.value.trim().toLowerCase();
      const chans = knownChannels().filter((c) => !q2 || `${c.name} ${c.handle || ""}`.toLowerCase().includes(q2)).filter((c) => !app.ui.sgFree || !groupsOf(c, d).length);
      list.replaceChildren();
      if (!chans.length) {
        list.append(h("p", { class: "hint", text: "Keine Kanäle gefunden. Öffne einmal deinen Abo-Feed." }));
        return;
      }
      for (const c of chans.slice(0, 300)) {
        const mine = new Set(groupsOf(c, d).map((g) => g.id));
        const chips2 = h("div", { class: "chips" }, ...d.groups.map((g) => {
          const b = h("button", { type: "button", class: "chip", "aria-pressed": String(mine.has(g.id)), text: g.name });
          b.addEventListener("click", () => {
            updateGroups((x) => toggleChannel(x, g.id, c));
            b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
          });
          return b;
        }));
        list.append(h("div", { class: "row stack" }, h("div", { class: "label" }, c.name || c.handle || c.id, c.handle && h("small", { text: c.handle })), chips2));
      }
      if (chans.length > 300) list.append(h("p", { class: "hint", text: `${chans.length - 300} weitere, Suche nutzen` }));
    }
    draw();
    return root;
  }
  var WD2 = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
  function bars2(list, limitSec) {
    const top2 = Math.max(60, ...list.map((x) => x.sec));
    const max = limitSec && limitSec <= top2 * 1.25 ? Math.max(top2, limitSec) : top2;
    const H5 = 90;
    const few = list.length <= 14;
    const cols = list.map((x) => {
      const d = /* @__PURE__ */ new Date(`${x.day}T12:00:00`);
      const over = limitSec && x.sec > limitSec;
      return h(
        "div",
        { title: `${x.day}: ${formatDuration(x.sec)}`, style: { flex: "1", minWidth: "6px", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", gap: "2px", height: `${H5 + (few ? 30 : 0)}px` } },
        few && x.sec ? h("span", { text: `${Math.round(x.sec / 60)}m`, style: { fontSize: "10px", opacity: ".7", whiteSpace: "nowrap" } }) : null,
        h("div", { style: { width: "100%", height: `${x.sec ? Math.max(3, x.sec / max * H5) : 2}px`, background: over ? "var(--danger, #e53935)" : "var(--accent)", borderRadius: "3px 3px 0 0", opacity: x.sec ? "1" : ".25" } }),
        few ? h("span", { text: WD2[d.getDay()], style: { fontSize: "10px", opacity: ".7" } }) : null
      );
    });
    const wrap = h("div", { style: { position: "relative", display: "flex", alignItems: "flex-end", gap: "4px", margin: "6px 0 2px" } }, ...cols);
    if (limitSec && limitSec <= max) wrap.append(h("div", { title: `Tageslimit ${formatDuration(limitSec)}`, style: { position: "absolute", left: 0, right: 0, bottom: `${limitSec / max * H5 + (few ? 16 : 0)}px`, borderTop: "1px dashed var(--danger, #e53935)", opacity: ".7", pointerEvents: "none" } }));
    return wrap;
  }
  function watchStatsTab(app) {
    const root = h("div");
    const f = app.store.config.features["watch.time"];
    if (!f?.enabled) {
      root.append(h("p", { class: "hint", text: "Schauzeit ist aus. Unten einschalten." }));
    }
    const ranges = [["7", "7 Tage"], ["30", "30 Tage"], ["90", "90 Tage"]];
    app.ui.wtRange ||= "7";
    const body = h("div");
    const rangeBox = h("div", { class: "chips" }, ...ranges.map(([v, l]) => {
      const b = h("button", { type: "button", class: "chip", "aria-pressed": String(app.ui.wtRange === v), text: l });
      b.addEventListener("click", () => {
        app.ui.wtRange = v;
        app.rerender();
      });
      return b;
    }));
    root.append(row("Zeitraum", rangeBox), body);
    const draw = async () => {
      const days = Number(app.ui.wtRange);
      const now = Date.now();
      const from = startOfDay(now) - (days - 1) * DAY3;
      const views = await ytDb().byIndex("views", "startedAt", IDBKeyRange.lowerBound(from));
      const live = watchTime.instance?.session;
      if (live && live.wallSec >= 1 && !views.some((v) => v.id === live.id)) views.push({ ...live });
      else if (live) Object.assign(views.find((v) => v.id === live.id), { wallSec: live.wallSec });
      const st = watchStats(views, { from, to: now + 1, now, days });
      const today = st.byDay.at(-1)?.sec || 0;
      const limit = f?.limitMinutes || 0;
      body.replaceChildren(
        h(
          "div",
          { class: "summary", style: { flexWrap: "wrap" } },
          h("span", null, h("b", { text: formatDuration(today) }), "heute"),
          h("span", null, h("b", { text: formatDuration(st.avgPerDay) }), "Ø pro Tag"),
          h("span", null, h("b", { text: formatDuration(st.total) }), `in ${days} Tagen`),
          h("span", null, h("b", { text: st.total ? `${Math.round(st.shorts / st.total * 100)} %` : "0 %" }), "Shorts")
        ),
        limit ? h("p", { class: "hint", text: `${Math.min(999, Math.round(today / (limit * 60) * 100))} % vom Tageslimit (${formatDuration(limit * 60)})` }) : ""
      );
      const shown = st.byDay.slice(-Math.min(days, 31));
      const lim = limit * 60;
      body.append(h("h3", { text: "Pro Tag" }), bars2(shown, lim));
      body.append(h("h3", { text: "Meiste Zeit bei" }));
      if (!st.topChannels.length) body.append(h("p", { class: "muted", text: "Noch keine Daten." }));
      st.topChannels.forEach((c, i) => body.append(h("div", { class: "row" }, h("div", { class: "label" }, `${i + 1}. ${c.name}`, h("small", { text: `${c.count} Videos` })), h("span", { class: "muted", text: formatDuration(c.sec) }))));
      body.append(h("h3", { text: "Videos" }));
      st.topVideos.forEach((v) => body.append(h("div", { class: "row" }, h("div", { class: "label" }, v.title || v.videoId, h("small", { text: `${v.channel}${v.kind === "short" ? " · Short" : ""}` })), h("span", { class: "muted", text: formatDuration(v.sec) }))));
    };
    draw().catch((e) => body.replaceChildren(h("p", { class: "err", text: e.message })));
    root.append(h("h3", { text: "Einstellungen" }), featureCard(app, "watch.time", null, { title: "Schauzeit & Tageslimit" }));
    root.append(h("h3", { text: "Daten" }), h(
      "div",
      { class: "btns" },
      btn("Als Text kopieren", async () => {
        const days = Number(app.ui.wtRange);
        const now = Date.now();
        const from = startOfDay(now) - (days - 1) * DAY3;
        const st = watchStats(await ytDb().byIndex("views", "startedAt", IDBKeyRange.lowerBound(from)), { from, to: now + 1, now, days });
        const text = [`Meine YouTube-Zeit · ${days} Tage`, `${formatDuration(st.total)} gesamt · Ø ${formatDuration(st.avgPerDay)} pro Tag`, "", ...st.byDay.map((d) => `${d.day}: ${formatDuration(d.sec)}`), "", "Top-Kanäle", ...st.topChannels.map((c, i) => `${i + 1}. ${c.name} (${formatDuration(c.sec)})`)].join("\n");
        app.flash(await app.copyText(text) ? "Kopiert" : "Kopieren fehlgeschlagen");
      }),
      btn("Verlauf löschen", (e) => {
        const box2 = h("div", { class: "btns" }, h("span", { class: "muted", text: "Gesamte Schauzeit löschen?" }), btn("Ja", async () => {
          await ytDb().clear("views");
          if (watchTime.instance) watchTime.instance.state.todayBase = 0;
          app.flash("Schauzeit gelöscht");
          app.rerender();
        }, "tiny danger"), btn("Nein", () => box2.remove(), "tiny"));
        e.currentTarget.parentElement.after(box2);
      }, "danger")
    ));
    return root;
  }
  function downloadsTab(app) {
    const root = h("div");
    const list = downloadList();
    if (!list.length) {
      root.append(h("p", { class: "hint", text: "Noch leer. Beim Video unter „ytx“ auf „Herunterladen (YouTube-App)“ tippen." }));
      return root;
    }
    for (const it of list) {
      const open2 = h("button", { type: "button", class: "btn", text: "Öffnen" });
      open2.addEventListener("click", () => openInYoutubeApp(it.id));
      const del = h("button", { type: "button", class: "iconbtn", title: "Aus der Liste entfernen", "aria-label": "Aus der Liste entfernen" }, icon("close", 20));
      del.addEventListener("click", () => {
        removeDownload(it.id);
        app.rerender();
      });
      root.append(h(
        "div",
        { class: "row" },
        h("img", { src: `https://i.ytimg.com/vi/${it.id}/mqdefault.jpg`, alt: "", loading: "lazy", style: { width: "96px", height: "54px", objectFit: "cover", borderRadius: "6px", flex: "none" } }),
        h("div", { class: "label", text: it.title }),
        open2,
        del
      ));
    }
    return root;
  }

  // src/panel/statsTab.js
  function statsTab() {
    const root = h("div");
    renderStats(root, { onFull: openFull });
    return root;
  }

  // src/panel/geometry.js
  var MIN_W = 300;
  var MIN_H = 220;
  var GAP = 8;
  function clampRect(r, vw, vh) {
    const width = Math.max(Math.min(MIN_W, vw - 2 * GAP), Math.min(r.width, vw - 2 * GAP));
    const height = Math.max(Math.min(MIN_H, vh - 2 * GAP), Math.min(r.height, vh - 2 * GAP));
    const left = Math.min(Math.max(GAP, r.left), Math.max(GAP, vw - width - GAP));
    const top2 = Math.min(Math.max(GAP, r.top), Math.max(GAP, vh - height - GAP));
    return { left: Math.round(left), top: Math.round(top2), width: Math.round(width), height: Math.round(height) };
  }
  function defaultRect(vw, vh) {
    if (vw < 600) {
      const top3 = Math.round(vh * 0.18);
      return { left: GAP, top: top3, width: vw - 2 * GAP, height: vh - top3 - GAP };
    }
    const width = Math.min(440, vw - 24);
    const top2 = Math.min(64, Math.max(GAP, vh - MIN_H - GAP));
    return { left: vw - width - 12, top: top2, width, height: vh - top2 - 12 };
  }
  function makeMovable(panel, handle, { load: load5, save: save3 }) {
    const vp = () => [document.documentElement.clientWidth || innerWidth, innerHeight];
    let rect = null;
    const sheet = () => innerWidth <= 600;
    const apply = (r) => {
      rect = clampRect(r, ...vp());
      Object.assign(panel.style, { left: `${rect.left}px`, top: `${rect.top}px`, width: `${rect.width}px`, height: `${rect.height}px`, right: "auto", bottom: "auto" });
    };
    const place2 = () => apply(load5() || defaultRect(...vp()));
    const persist2 = debounce(() => rect && save3(rect), 300);
    let drag = null;
    listen(handle, "pointerdown", (e) => {
      if (sheet() || e.button !== 0 || e.target.closest("select, button, input, a")) return;
      drag = { x: e.clientX, y: e.clientY, left: rect.left, top: rect.top };
      handle.setPointerCapture(e.pointerId);
      e.preventDefault();
    });
    listen(handle, "pointermove", (e) => {
      if (!drag) return;
      apply({ ...rect, left: drag.left + e.clientX - drag.x, top: drag.top + e.clientY - drag.y });
    });
    const end = () => {
      if (!drag) return;
      drag = null;
      persist2();
    };
    listen(handle, "pointerup", end);
    listen(handle, "pointercancel", end);
    listen(handle, "dblclick", (e) => {
      if (e.target.closest("select, button, input, a")) return;
      save3(null);
      apply(defaultRect(...vp()));
    });
    const ro = new ResizeObserver(() => {
      if (panel.hidden || drag || !rect || sheet()) return;
      const w = panel.offsetWidth;
      const h2 = panel.offsetHeight;
      if (Math.abs(w - rect.width) < 2 && Math.abs(h2 - rect.height) < 2) return;
      rect = clampRect({ ...rect, width: w, height: h2 }, ...vp());
      persist2();
    });
    ro.observe(panel);
    listen(window, "resize", () => rect && !panel.hidden && apply(rect));
    return { place: place2, get rect() {
      return rect;
    }, stop: () => ro.disconnect() };
  }

  // src/panel/index.js
  var PAGES = [
    ["look", "Design", "color", { look: ["Design", lookTab] }],
    ["hide", "Ausblenden", "eye", { display: ["Elemente", displayTab], filters: ["Videos", filterTab] }],
    ["use", "Funktionen", "grid", { features: ["Extras", featuresTab], behavior: ["Bedienung", behaviorTab], layout: ["Anordnung", layoutTab] }],
    ["mix", "Empfehlungen", "note", { music: ["Für dich", musicTab], musicData: ["Hörverlauf", musicDataTab] }],
    ["time", "Medienzeit", "chart", { stats: ["Alles", statsTab], watchStats: ["YouTube", watchStatsTab], musicStats: ["Music", musicStatsTab] }],
    ["groups", "Abo-Gruppen", "group", { subGroups: ["Abo-Gruppen", subGroupsTab] }, (app) => app.store.config.features["subs.groups"]?.enabled],
    ["saved", "Downloads", "download", { downloads: ["Downloads", downloadsTab] }, () => downloadList().length],
    ["more", "Einstellungen", "sliders", { profiles: ["Profile", profilesTab], diagnose: ["Diagnose", diagnoseTab] }]
  ].map(([id, label, ico, parts, when2]) => ({ id, label, ico, when: when2, parts: Object.entries(parts).filter(([p]) => site2.panelTabs.includes(p)) })).filter((p) => p.parts.length);
  var FOLD = { look: "", filters: "Typen", profiles: "Profile", music: "Entdecken", musicData: "Hörverlauf" };
  var pageOf = (tab) => PAGES.find((p) => p.parts.some(([id]) => id === tab));
  function createPanel(app) {
    const host2 = h("ytx-panel", { "data-ytx-own": "" });
    const shadow = host2.attachShadow({ mode: "closed" });
    const style = document.createElement("style");
    style.textContent = PANEL_CSS;
    shadow.append(style);
    const closeBtn = h("button", { class: "iconbtn", title: "Schließen (Alt+Y)", "aria-label": "Schließen" }, icon("close", 22));
    const backBtn = h("button", { class: "iconbtn back", title: "Zurück", "aria-label": "Zurück", hidden: true }, icon("back", 22));
    const heading = h("span", { class: "logo" });
    const main = h("main");
    const status = h("div", { class: "flash", role: "status", hidden: true });
    const head = h("header", null, backBtn, heading, closeBtn);
    const panel = h("div", { class: "panel", hidden: true }, head, main, status);
    shadow.append(panel);
    const rectKey = `panelRect.${site2.id}`;
    const geo = makeMovable(panel, head, {
      load: () => app.store.settings[rectKey] || null,
      save: (r) => app.store.updateSettings((s2) => r ? s2[rectKey] = r : delete s2[rectKey])
    });
    let tab = null;
    let content = null;
    let flashTimer = null;
    let countTimer = null;
    closeBtn.addEventListener("click", () => close());
    backBtn.addEventListener("click", () => select2(null));
    function select2(id) {
      tab = pageOf(id) ? id : null;
      render3();
      main.scrollTop = 0;
    }
    function homePage() {
      const root = h("div", { class: "home" });
      const sum = summarize2(runChecks());
      const extra = { look: currentDesign(app).label, more: sum.fail ? `${sum.fail} Fehler` : app.store.profiles().find((p) => p.active)?.name };
      for (const p of PAGES) {
        if (p.when && !p.when(app)) continue;
        const b = h("button", { type: "button", class: "nav" }, icon(p.ico, 22), h("span", { class: "name", text: p.label }), extra[p.id] && h("span", { class: "extra", text: extra[p.id] }), icon("next", 20));
        b.addEventListener("click", () => select2((app.ui.parts ||= {})[p.id] || p.parts[0][0]));
        root.append(b);
      }
      return root;
    }
    function partBar(page) {
      ;
      (app.ui.parts ||= {})[page.id] = tab;
      return page.parts.length > 1 ? h("div", { class: "parts" }, segmented(page.parts.map(([id, d]) => [id, d[0]]), tab, select2)) : null;
    }
    function fold(root, id) {
      const opened = (app.ui.folds ||= {})[id] ||= /* @__PURE__ */ new Set([FOLD[id]]);
      let body = null;
      for (const el of [...root.children]) {
        if (el.tagName === "H3") {
          const name = el.textContent;
          body = h("div", { class: "body" });
          const det = h("details", { open: opened.has(name) }, h("summary", null, name), body);
          det.addEventListener("toggle", () => det.open ? opened.add(name) : opened.delete(name));
          el.replaceWith(det);
        } else if (body) body.append(el);
      }
    }
    function paint() {
      const c = lookColors(app.store.config.vars);
      const set = { "--bg": c.menu || c.raised || c.bg, "--bg2": c.raised, "--fg": c.text, "--fg2": c.textSecondary || c.text && `color-mix(in srgb, ${c.text} 65%, transparent)`, "--line": c.outline || c.text && `color-mix(in srgb, ${c.text} 14%, transparent)`, "--accent": c.accent || c.text };
      for (const [k, v] of Object.entries(set)) v ? panel.style.setProperty(k, v) : panel.style.removeProperty(k);
    }
    function render3() {
      if (panel.hidden) return;
      paint();
      const scroll = main.scrollTop;
      const page = pageOf(tab);
      backBtn.hidden = !page;
      heading.textContent = page ? page.label : "ytx";
      let bar = null;
      try {
        bar = page && partBar(page);
        content = page ? page.parts.find(([id]) => id === tab)[1][1](app) : homePage();
        if (tab in FOLD) fold(content, tab);
      } catch (e) {
        app.log.error(`panel ${tab}`, e);
        content = h("p", { class: "err", text: `Seite konnte nicht gezeichnet werden: ${e.message}` });
      }
      main.replaceChildren(...[bar, content].filter(Boolean));
      main.scrollTop = scroll;
    }
    app.rerender = render3;
    app.flash = (text) => {
      status.textContent = text;
      status.hidden = false;
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => status.hidden = true, 3500);
    };
    const tellApp = () => window.__ytxNative?.({ a: `panel:${panel.hidden ? 0 : 1}` });
    if (window.__ytxNative)
      listen(window, "keydown", (e) => {
        if (e.key !== "Escape" || panel.hidden) return;
        e.stopImmediatePropagation();
        e.preventDefault();
        tab ? select2(null) : close();
      }, true);
    function open2() {
      if (!host2.isConnected) document.documentElement.append(host2);
      panel.hidden = false;
      tellApp();
      geo.place();
      render3();
      clearInterval(countTimer);
      countTimer = setInterval(() => {
        if (panel.hidden) return;
        if ((tab === "display" || tab === "diagnose") && !shadow.activeElement) content?.refreshCounts?.();
      }, 3e3);
    }
    function close() {
      panel.hidden = true;
      tab = null;
      tellApp();
      clearInterval(countTimer);
    }
    function toggle2() {
      panel.hidden ? open2() : close();
    }
    app.store.subscribe((cfg, reason) => {
      if (panel.hidden) return;
      paint();
      if (reason === "panel") return;
      if (reason !== "settings" && !reason.startsWith("bucket:")) render3();
    });
    listen(shadow, "keydown", (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
      if (!e.altKey && !e.ctrlKey && !e.metaKey && e.key !== "Escape") e.stopPropagation();
    });
    for (const type of ["keyup", "keypress"]) listen(shadow, type, (e) => e.stopPropagation());
    document.documentElement.append(host2);
    tellApp();
    onDispose(() => {
      clearInterval(countTimer);
      geo.stop();
      host2.remove();
    });
    return { open: open2, close, toggle: toggle2, render: render3, select: select2, shadow, get isOpen() {
      return !panel.hidden;
    } };
  }
  function mastheadButton(app, panel) {
    return app.mount({
      id: "top.ytx",
      anchor: "top.buttons",
      position: "prepend",
      when: () => app.store.settings.panelButton !== false,
      create: () => {
        const b = button({ label: "ytx", title: "ytx Einstellungen (Alt+Y)", small: true, onClick: () => panel.toggle() });
        b.style.margin = "0 8px";
        return b;
      }
    });
  }

  // src/main.js
  var VERSION = package_default.version;
  function boot() {
    if (pageWindow.__ytx?.destroy) pageWindow.__ytx.destroy();
    const api = {
      version: VERSION,
      site: site2.id,
      debug: site2.debug,
      store,
      nav,
      panel: null,
      sweep: sweepNow,
      feature: featureInstance,
      log: () => log.entries(),
      diagnose: () => runChecks(),
      destroy() {
        disposeAll();
        if (pageWindow.__ytx === api) delete pageWindow.__ytx;
      }
    };
    pageWindow.__ytx = api;
    initNav();
    site2.boot?.();
    store.init();
    const cfg = store.config;
    initDisplay();
    applyDisplay(cfg);
    applyVars(cfg);
    initLayout(() => store.config);
    applyLayout(cfg);
    initUiCss();
    let sweepIds = 0;
    const sweepHook = (fn) => onSweep(`hook${++sweepIds}`, fn);
    initBehavior({ nav, state: store.state, onSweep: sweepHook });
    applyBehavior(cfg);
    initTagger();
    if (site2.filters) {
      initFilters();
      applyFilters(cfg);
    }
    initFeatures(site2.features, (m, settings) => {
      const cleanups = [];
      return {
        settings,
        nav,
        mount,
        copyText,
        log,
        state: store.state,
        onSweep: (fn) => {
          const off = sweepHook(fn);
          cleanups.push(off);
          return off;
        },
        css: (text) => text ? setCss(`feature.${m.id}`, text) : removeCss(`feature.${m.id}`),
        action: (id, fn) => {
          const hk = (m.hotkeys || []).find((x) => x[0] === id);
          cleanups.push(registerAction(id, hk?.[1] || id, fn, hk?.[2] || ""));
        },
        cleanup: () => {
          for (const fn of cleanups.splice(0)) fn();
          removeCss(`feature.${m.id}`);
        }
      };
    });
    applyFeatures(cfg);
    store.subscribe((c, reason) => {
      if (reason === "settings" || reason.startsWith("bucket:")) {
        setBindings(store.settings.hotkeys);
        requestSweep();
        return;
      }
      if (reason === "sync") setBindings(store.settings.hotkeys);
      applyDisplay(c);
      applyVars(c);
      applyLayout(c);
      applyBehavior(c);
      if (site2.filters) applyFilters(c);
      applyFeatures(c);
      requestSweep();
    });
    initHotkeys();
    setBindings(store.settings.hotkeys);
    initMenuDismiss();
    onSweep("css", ensureCss);
    onSweep("nav", checkNav);
    const app = {
      version: VERSION,
      store,
      nav,
      site: site2,
      features: site2.features,
      ui: {},
      log,
      mount,
      copyText,
      applyHotkeys: () => setBindings(store.settings.hotkeys),
      rerender: () => {
      },
      flash: () => {
      }
    };
    registerCoreChecks(registerCheck, app);
    startObserver();
    whenBody(() => {
      const panel = createPanel(app);
      api.panel = panel;
      const btn2 = mastheadButton(app, panel);
      onDispose(() => btn2.destroy());
      registerAction("panel.toggle", "ytx-Panel öffnen/schließen", () => panel.toggle(), "Alt+Y");
      registerAction("profile.cycle", "Nächstes Profil", () => toast(`Profil: ${store.cycleProfile()}`), "Alt+P");
      sweepNow();
    });
    log.info(`ytx ${VERSION} gestartet auf ${site2.label} · ${nav.page}`);
  }
  try {
    if (window.top === window.self) boot();
  } catch (e) {
    console.error("[ytx] start fehlgeschlagen", e);
  }
})();
