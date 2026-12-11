"use strict";
/* Shared settings, migration, and insertion checks for Social Media Signature.
   Classic script: content pages, options, popup, and importScripts() in the
   Chromium service worker all see globalThis.SMS. */
(function (root) {
  var VERSION = "1.3.1";
  var SETTINGS_KEY = "settings";
  var LOCAL_SIGNATURES_KEY = "sms-signatures";
  var SIGNATURE_MAX = 1500;
  var SYNC_ITEM_QUOTA = 8192;
  var SEPARATORS = ["blank-line", "em-dash", "newline", "custom"];
  var LENGTH_POLICIES = ["warn", "trim", "skip"];
  var REPLY_POLICIES = ["all", "skip-replies", "replies-only"];
  var APPLY_WHENS = ["off", "on"];
  var LEGACY_APPLY = ["off", "posts", "replies", "both", "on"];
  var CUSTOM_APPLY = ["off", "on", "inherit"];
  var OPT_IN_OFF = {};

  var SITES = [
    {
      id: "facebook",
      label: "Facebook",
      blurb: "Comments and replies on facebook.com. Messenger and chats are skipped.",
      hosts: ["facebook.com"],
      matches: ["*://facebook.com/*", "*://*.facebook.com/*"],
      limitNote: "Comments are about 8,000 characters."
    },
    {
      id: "instagram",
      label: "Instagram",
      blurb: "Comments and replies on posts and Reels. Direct messages and search are skipped.",
      hosts: ["instagram.com"],
      matches: ["*://instagram.com/*", "*://*.instagram.com/*"],
      limitNote: "Instagram caps vary by surface. Length rules follow the limit you set under Length."
    },
    {
      id: "linkedin",
      label: "LinkedIn",
      blurb: "Comments and replies on posts. Messaging and new posts are skipped.",
      hosts: ["linkedin.com"],
      matches: ["*://linkedin.com/*", "*://*.linkedin.com/*"],
      limitNote: "Comments are limited to about 1,250 characters."
    },
    {
      id: "nextdoor",
      label: "Nextdoor",
      blurb: "Comments and replies on nextdoor.com",
      hosts: ["nextdoor.com"],
      matches: ["*://nextdoor.com/*", "*://*.nextdoor.com/*"],
      limitNote: "Neighbor comments are limited to about 8,192 characters."
    },
    {
      id: "pickax",
      label: "Pickax",
      blurb: "Replies and comments on pickax.com and pickax.app",
      hosts: ["pickax.com", "pickax.app"],
      matches: ["*://pickax.com/*", "*://*.pickax.com/*", "*://pickax.app/*", "*://*.pickax.app/*"],
      limitNote: "No character cap is enforced here yet. An inline reply is treated as about 1,000 characters."
    },
    {
      id: "threads",
      label: "Threads",
      blurb: "Replies and comments on threads.net and threads.com. Direct messages are skipped.",
      hosts: ["threads.net", "threads.com"],
      matches: ["*://threads.net/*", "*://*.threads.net/*", "*://threads.com/*", "*://*.threads.com/*"],
      limitNote: "Replies are limited to 500 characters."
    },
    {
      id: "tiktok",
      label: "TikTok",
      blurb: "Comments and replies on videos. Messages and upload captions are skipped.",
      hosts: ["tiktok.com"],
      matches: ["*://tiktok.com/*", "*://*.tiktok.com/*"],
      limitNote: "Comments are limited to about 150 characters on many surfaces."
    },
    {
      id: "truthsocial",
      label: "Truth Social",
      blurb: "Replies and comments on truthsocial.com. Direct messages are skipped.",
      hosts: ["truthsocial.com"],
      matches: ["*://truthsocial.com/*", "*://*.truthsocial.com/*"],
      limitNote: "Replies are limited to about 1,000 characters. If the composer shows a different limit, that limit is used."
    },
    {
      id: "x",
      label: "X",
      blurb: "Replies on x.com and twitter.com",
      hosts: ["x.com", "twitter.com"],
      matches: ["*://x.com/*", "*://*.x.com/*", "*://twitter.com/*", "*://*.twitter.com/*"],
      limitNote: "Standard accounts allow 280 characters. Links count as 23. Longer Premium replies still get the signature when the length rule is set to warn."
    },
    {
      id: "youtube",
      label: "YouTube",
      blurb: "Comments and replies on videos and Shorts. Live chat and Studio uploads are skipped.",
      hosts: ["youtube.com"],
      matches: ["*://youtube.com/*", "*://*.youtube.com/*"],
      limitNote: "Comments are limited to about 10,000 characters."
    }
  ];

  var BLOCKED_HOSTS = ["messenger.com", "fb.com"];

  function api() {
    var scope = root;
    var found = scope.browser || scope.chrome;
    if (!found) throw new Error("Extension APIs are unavailable in this context.");
    return found;
  }

  function call(fn) {
    return new Promise(function (resolve, reject) {
      var settled = false;
      function ok(value) {
        if (!settled) {
          settled = true;
          resolve(value);
        }
      }
      function bad(err) {
        if (!settled) {
          settled = true;
          reject(err instanceof Error ? err : new Error(String(err)));
        }
      }
      try {
        var result = fn(function (value) {
          var lastError = api().runtime && api().runtime.lastError;
          if (lastError && lastError.message) bad(new Error(lastError.message));
          else ok(value);
        });
        if (result && typeof result.then === "function") result.then(ok, bad);
      } catch (err) {
        bad(err);
      }
    });
  }

  function clipSignature(value) {
    return String(value == null ? "" : value).replace(/\u0000/g, "").slice(0, SIGNATURE_MAX);
  }

  function hostMatches(hostname, host) {
    var name = String(hostname || "").trim().toLowerCase().replace(/\.$/, "");
    var rule = String(host || "").trim().toLowerCase().replace(/^\*\./, "").replace(/\.$/, "");
    if (!name || !rule) return false;
    return name === rule || name.endsWith("." + rule);
  }

  function getSite(id) {
    for (var i = 0; i < SITES.length; i += 1) {
      if (SITES[i].id === id) return SITES[i];
    }
    return null;
  }

  function findBuiltin(hostname) {
    var name = String(hostname || "").trim().toLowerCase();
    if (!name) return null;
    for (var i = 0; i < SITES.length; i += 1) {
      var hosts = SITES[i].hosts;
      for (var h = 0; h < hosts.length; h += 1) {
        if (hostMatches(name, hosts[h])) return SITES[i];
      }
    }
    return null;
  }

  function customId(host) {
    return ("c-" + String(host || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")).slice(0, 62);
  }

  function scriptId(id) {
    return "sms-" + String(id || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 70);
  }

  function defaultSiteRecord(id) {
    var off = !!OPT_IN_OFF[id];
    return {
      applyWhen: off ? "off" : "on",
      signature: "",
      lastApplyWhen: "on"
    };
  }

  function defaultSettings() {
    var sites = {};
    for (var i = 0; i < SITES.length; i += 1) sites[SITES[i].id] = defaultSiteRecord(SITES[i].id);
    return {
      version: 3,
      globalEnabled: true,
      useSameSignature: true,
      signature: "",
      separator: "blank-line",
      customSeparator: " \u2014 ",
      replyPolicy: "replies-only",
      lengthPolicy: "warn",
      manualShortcutEnabled: false,
      debug: false,
      toggleShortcutFallback: null,
      signaturesStoredLocally: false,
      sites: sites,
      customSites: []
    };
  }

  function mapReplyPolicy(policy) {
    if (policy === "skip-replies" || policy === "posts") return "posts";
    if (policy === "replies-only" || policy === "replies") return "replies";
    if (policy === "off") return "off";
    if (policy === "both" || policy === "all") return "both";
    return "both";
  }

  function legacyToOnOff(value) {
    if (value === "off" || value === "posts") return "off";
    if (value === "on" || value === "replies" || value === "both") return "on";
    return null;
  }

  function validApply(value, allowInherit) {
    if (APPLY_WHENS.indexOf(value) >= 0) return value;
    var mapped = legacyToOnOff(value);
    if (mapped) return mapped;
    if (allowInherit && value === "inherit") return value;
    return null;
  }

  function migrateApplyWhenV3(value) {
    if (value === "inherit") return "inherit";
    var mapped = legacyToOnOff(value);
    return mapped || "on";
  }

  function inheritDefaultOn(settings) {
    var policy = settings && settings.replyPolicy ? settings.replyPolicy : "replies-only";
    if (policy === "skip-replies" || policy === "posts") return "off";
    return "on";
  }

  function normalizeShortcut(raw) {
    if (!raw || typeof raw !== "object") return null;
    var key = String(raw.key || "").slice(0, 32);
    if (!key || key === "Escape" || key === "Tab") return null;
    var alt = !!raw.alt;
    var shift = !!raw.shift;
    var ctrl = !!raw.ctrl;
    var meta = !!raw.meta;
    if (!alt && !shift && !ctrl && !meta) return null;
    return { alt: alt, shift: shift, ctrl: ctrl, meta: meta, key: key };
  }

  function builtinSignatureFrom(rawSite) {
    if (!rawSite || typeof rawSite !== "object") return "";
    if (typeof rawSite.signature === "string" || typeof rawSite.signature === "number") return clipSignature(rawSite.signature);
    return clipSignature(rawSite.overrideSignature);
  }

  function migrateBuiltin(id, rawSite, globalReply, alreadyV2) {
    var signature = builtinSignatureFrom(rawSite);
    if (alreadyV2) {
      var live = validApply(rawSite && rawSite.applyWhen, false) || (OPT_IN_OFF[id] ? "off" : "on");
      var remembered = validApply(rawSite && rawSite.lastApplyWhen, false);
      if (!remembered || remembered === "off") remembered = live === "off" ? "on" : live;
      return { applyWhen: live, signature: signature, lastApplyWhen: remembered };
    }
    var mapped = OPT_IN_OFF[id] ? "off" : "on";
    var last = "on";
    if (rawSite && typeof rawSite === "object") {
      var policy = rawSite.replyPolicy && rawSite.replyPolicy !== "inherit" ? rawSite.replyPolicy : globalReply;
      var fromPolicy = mapReplyPolicy(policy);
      if (rawSite.enabled === false) mapped = "off";
      else mapped = legacyToOnOff(fromPolicy) || "on";
      last = mapped === "off" ? "on" : mapped;
    }
    if (OPT_IN_OFF[id]) {
      if (rawSite && typeof rawSite === "object" && rawSite.replyPolicy && rawSite.replyPolicy !== "inherit") {
        var kept = legacyToOnOff(mapReplyPolicy(rawSite.replyPolicy)) || "on";
        last = kept === "off" ? "on" : kept;
      }
      mapped = "off";
    }
    return { applyWhen: mapped, signature: signature, lastApplyWhen: last === "off" ? "on" : last };
  }

  function finishSiteRecordV3(record) {
    if (!record || typeof record !== "object") return record;
    record.applyWhen = migrateApplyWhenV3(record.applyWhen);
    if (record.lastApplyWhen && record.lastApplyWhen !== "off") {
      record.lastApplyWhen = migrateApplyWhenV3(record.lastApplyWhen);
    } else if (record.applyWhen !== "off") record.lastApplyWhen = record.applyWhen;
    else record.lastApplyWhen = "on";
    return record;
  }

  function anyOverride(raw) {
    var sites = raw && raw.sites && typeof raw.sites === "object" ? raw.sites : {};
    var ids = ["x", "nextdoor", "pickax", "facebook", "truthsocial"];
    for (var i = 0; i < ids.length; i += 1) {
      var site = sites[ids[i]];
      if (site && String(site.overrideSignature || site.signature || "").trim()) return true;
    }
    var custom = raw && Array.isArray(raw.customSites) ? raw.customSites : [];
    for (var c = 0; c < custom.length; c += 1) {
      var item = custom[c];
      if (item && String(item.overrideSignature || item.signature || "").trim()) return true;
    }
    return false;
  }

  function normalizeCustom(raw) {
    if (!raw || typeof raw !== "object") return null;
    var host = String(raw.host || "").trim().toLowerCase();
    if (!host || !/^[a-z0-9.-]+$/.test(host)) return null;
    if (findBuiltin(host) || blockedHost(host)) return null;
    var patterns = Array.isArray(raw.matchPatterns)
      ? raw.matchPatterns.map(function (item) { return String(item); }).filter(function (item) {
        return item.indexOf("*://") === 0 && item.length < 200;
      }).slice(0, 4)
      : ["*://" + host + "/*", "*://*." + host + "/*"];
    if (!patterns.length) patterns = ["*://" + host + "/*", "*://*." + host + "/*"];
    var maxLength = typeof raw.maxLength === "number" && raw.maxLength > 0 ? Math.min(Math.floor(raw.maxLength), 100000) : null;
    var applyWhen = validApply(raw.applyWhen, true);
    if (!applyWhen) {
      if (raw.enabled === false) applyWhen = "off";
      else if (raw.replyPolicy && raw.replyPolicy !== "inherit" && REPLY_POLICIES.indexOf(raw.replyPolicy) >= 0) applyWhen = legacyToOnOff(mapReplyPolicy(raw.replyPolicy)) || "inherit";
      else applyWhen = "inherit";
    }
    var replyPolicy = REPLY_POLICIES.indexOf(raw.replyPolicy) >= 0 || raw.replyPolicy === "inherit" ? raw.replyPolicy : "inherit";
    var last = validApply(raw.lastApplyWhen, true);
    if (!last || last === "off") last = applyWhen === "off" ? "inherit" : applyWhen;
    return {
      id: String(raw.id || customId(host)).slice(0, 80),
      label: String(raw.label || host).slice(0, 80),
      host: host,
      matchPatterns: patterns,
      enabled: applyWhen !== "off",
      applyWhen: applyWhen,
      lastApplyWhen: last,
      signature: clipSignature(raw.signature != null ? raw.signature : raw.overrideSignature),
      replyPolicy: replyPolicy,
      enterSubmits: raw.enterSubmits === true,
      maxLength: maxLength
    };
  }

  function normalizeInner(input) {
    var defaults = defaultSettings();
    if (!input || typeof input !== "object" || Array.isArray(input)) return defaults;
    var raw = input;
    var alreadyV2 = Number(raw.version) >= 2;
    var globalReply = REPLY_POLICIES.indexOf(raw.replyPolicy) >= 0 ? raw.replyPolicy : defaults.replyPolicy;
    var sites = {};
    for (var i = 0; i < SITES.length; i += 1) {
      var id = SITES[i].id;
      var rawSites = raw.sites && typeof raw.sites === "object" ? raw.sites : {};
      var rawSite = id === "threads" && !alreadyV2 ? undefined : rawSites[id];
      sites[id] = migrateBuiltin(id, rawSite, globalReply, alreadyV2);
    }
    var seen = {};
    var customSites = [];
    var list = Array.isArray(raw.customSites) ? raw.customSites : [];
    for (var c = 0; c < list.length; c += 1) {
      var custom = normalizeCustom(list[c]);
      if (!custom || seen[custom.id] || seen[custom.host]) continue;
      seen[custom.id] = true;
      seen[custom.host] = true;
      customSites.push(custom);
      if (customSites.length >= 20) break;
    }
    var useSame = alreadyV2 && typeof raw.useSameSignature === "boolean" ? raw.useSameSignature : !anyOverride(raw);
    for (var s in sites) {
      if (Object.prototype.hasOwnProperty.call(sites, s)) finishSiteRecordV3(sites[s]);
    }
    for (var u = 0; u < customSites.length; u += 1) {
      if (customSites[u].applyWhen !== "inherit") finishSiteRecordV3(customSites[u]);
      else customSites[u].applyWhen = "inherit";
    }
    return {
      version: 3,
      globalEnabled: raw.globalEnabled !== false,
      useSameSignature: useSame,
      signature: clipSignature(raw.signature),
      separator: SEPARATORS.indexOf(raw.separator) >= 0 ? raw.separator : defaults.separator,
      customSeparator: String(raw.customSeparator == null ? defaults.customSeparator : raw.customSeparator).slice(0, 40),
      replyPolicy: globalReply,
      lengthPolicy: LENGTH_POLICIES.indexOf(raw.lengthPolicy) >= 0 ? raw.lengthPolicy : defaults.lengthPolicy,
      manualShortcutEnabled: raw.manualShortcutEnabled === true,
      debug: raw.debug === true,
      toggleShortcutFallback: normalizeShortcut(raw.toggleShortcutFallback),
      signaturesStoredLocally: raw.signaturesStoredLocally === true,
      sites: sites,
      customSites: customSites
    };
  }

  function normalizeSettings(input) {
    try {
      return normalizeInner(input);
    } catch (err) {
      return defaultSettings();
    }
  }

  function resolveApplyWhen(settings, siteId) {
    var builtin = settings.sites && settings.sites[siteId];
    if (builtin) return builtin.applyWhen || "off";
    var custom = null;
    var list = settings.customSites || [];
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === siteId) custom = list[i];
    }
    if (!custom) return "off";
    if (custom.applyWhen === "inherit") return "inherit";
    return migrateApplyWhenV3(custom.applyWhen);
  }

  function effectiveOn(settings, siteId) {
    var when = resolveApplyWhen(settings, siteId);
    if (when === "inherit") when = inheritDefaultOn(settings);
    return migrateApplyWhenV3(when) === "on";
  }

  function shouldApply(settings, siteId, isReply) {
    if (!settings || settings.globalEnabled === false) return false;
    if (!isReply) return false;
    return effectiveOn(settings, siteId);
  }

  function signatureFor(settings, siteId) {
    var globalSig = String(settings.signature || "").trim();
    if (settings.useSameSignature !== false && settings.useSameSignature !== true) return globalSig;
    if (settings.useSameSignature) return globalSig;
    var own = "";
    if (settings.sites && settings.sites[siteId]) own = String(settings.sites[siteId].signature || "");
    if (!own.trim()) {
      var list = settings.customSites || [];
      for (var i = 0; i < list.length; i += 1) {
        if (list[i].id === siteId) own = String(list[i].signature || "");
      }
    }
    return (own.trim() ? own : settings.signature || "").trim();
  }

  function collapsed(value) {
    return String(value || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  }

  function endsWithSignature(body, signature) {
    var sig = collapsed(signature);
    if (!sig) return false;
    return collapsed(body).endsWith(sig);
  }

  function separatorFor(body, separator, custom) {
    var text = String(body || "");
    if (!text.trim()) return "";
    if (separator === "em-dash") return " \u2014 ";
    if (separator === "custom") {
      var value = String(custom || "").slice(0, 40);
      return value.length > 0 ? value : "\n";
    }
    var trailing = (/\n*$/.exec(text) || [""])[0].length;
    var need = Math.max(0, (separator === "newline" ? 1 : 2) - trailing);
    return "\n".repeat(need);
  }

  var URL_PATTERN = /https?:\/\/[^\s]+/gi;

  function countLength(value, urlWeight) {
    var text = String(value || "");
    if (!urlWeight) return Array.from(text).length;
    var total = 0;
    var cursor = 0;
    URL_PATTERN.lastIndex = 0;
    var match;
    while ((match = URL_PATTERN.exec(text))) {
      var index = match.index || 0;
      total += Array.from(text.slice(cursor, index)).length;
      var token = match[0];
      var trailing = /[),.;!?]+$/.exec(token);
      if (trailing && trailing[0].length < token.length) total += 23 + Array.from(trailing[0]).length;
      else total += 23;
      cursor = index + match[0].length;
    }
    total += Array.from(text.slice(cursor)).length;
    return total;
  }

  function urlSpans(text) {
    var spans = [];
    URL_PATTERN.lastIndex = 0;
    var match;
    while ((match = URL_PATTERN.exec(text))) {
      spans.push({ start: match.index, end: match.index + match[0].length });
    }
    return spans;
  }

  function cutsInsideUrl(len, spans) {
    for (var i = 0; i < spans.length; i += 1) {
      if (len > spans[i].start && len < spans[i].end) return true;
    }
    return false;
  }

  function trimToFit(body, separatorText, signature, maxLength, count) {
    var prefix = body + separatorText;
    if (count(prefix) >= maxLength) return null;
    var spans = urlSpans(signature);
    var lengths = [];
    var i;
    for (i = signature.length; i >= 0; i -= 1) {
      if (cutsInsideUrl(i, spans)) continue;
      if (i > 0 && i < signature.length) {
        var edge = signature.charAt(i - 1);
        if (edge !== "\n" && !/\s/.test(edge)) continue;
      }
      lengths.push(i);
    }
    for (var j = 0; j < lengths.length; j += 1) {
      var fitted = signature.slice(0, lengths[j]).trimEnd();
      if (!fitted) continue;
      if (count(prefix + fitted) <= maxLength) return fitted;
    }
    return null;
  }

  function lengthWarning(maxLength, actual) {
    var note = "This post is about " + actual + " characters, over the " + maxLength + " character limit.";
    if (maxLength === 280) note += " Standard X accounts may refuse it. Premium accounts can ignore this.";
    return note;
  }

  function planInsertion(input) {
    var source = input || {};
    var signature = String(source.signature || "").replace(/\u00a0/g, " ").trim();
    var body = source.body == null ? "" : String(source.body);
    if (!signature) return { action: "skip", reason: "empty-signature" };
    if (!body.trim()) return { action: "skip", reason: "empty-body" };
    if (endsWithSignature(body, signature)) return { action: "skip", reason: "already-present" };
    var count = source.count || function (value) { return countLength(value, false); };
    var separatorText = separatorFor(body, source.separator, source.customSeparator);
    var maxLength = source.maxLength;
    var uncapped = maxLength == null || maxLength <= 0;
    var insertion = separatorText + signature;
    var combined = body + insertion;
    if (uncapped || count(combined) <= maxLength) return { action: "insert", insertion: insertion, combined: combined };
    if (source.lengthPolicy === "warn") {
      return { action: "insert", insertion: insertion, combined: combined, warning: lengthWarning(maxLength, count(combined)) };
    }
    if (source.lengthPolicy === "skip") {
      return { action: "skip", reason: "too-long", warning: "Signature skipped because it would exceed the " + maxLength + " character limit." };
    }
    var trimmed = trimToFit(body, separatorText, signature, maxLength, count);
    if (!trimmed) {
      return { action: "skip", reason: "too-long", warning: "Signature skipped because it would exceed the " + maxLength + " character limit." };
    }
    var fitted = separatorText + trimmed;
    return {
      action: "insert",
      insertion: fitted,
      combined: body + fitted,
      trimmed: true,
      warning: "Signature trimmed to fit the " + maxLength + " character limit."
    };
  }

  function normalizeNewlines(value) {
    return String(value || "").replace(/\u00a0/g, " ").replace(/\r\n/g, "\n").replace(/[ \t]+\n/g, "\n").replace(/\n+$/g, "");
  }

  function textMatchesPlan(actual, original, insertion) {
    var got = normalizeNewlines(actual);
    var combined = normalizeNewlines(String(original || "") + String(insertion || ""));
    if (got === combined) return true;
    var ins = normalizeNewlines(insertion || "");
    var orig = normalizeNewlines(original || "");
    if (!ins) return got === orig;
    if (!orig) return got === ins;
    return got.endsWith(ins) && got.indexOf(orig) >= 0;
  }

  function squash(value) {
    return String(value || "").replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\u00a0/g, " ").replace(/\s+/g, "");
  }

  /* Judge what the editor holds after an insertion, ignoring every kind of
     whitespace and invisible characters, because rich editors re-render the
     same words with different line structure.
       match      the original text plus the signature, with its line breaks
       flat       all the words are there but the line breaks are wrong
       unchanged  exactly the original text (the insertion did nothing)
       preserved  the original text is still there, but extra or odd content
       lost       some of the original text is gone */
  function invisibleFree(value) {
    return String(value || "").replace(/[\u200b-\u200d\ufeff]/g, "");
  }

  function judgeInsertion(actual, original, insertion, signature) {
    if (textMatchesPlan(invisibleFree(actual), invisibleFree(original), invisibleFree(insertion))) return "match";
    var got = squash(actual);
    var orig = squash(original);
    var sig = squash(signature || insertion);
    if (got === orig) return "unchanged";
    if (sig && got === orig + sig) return "flat";
    if (!orig) return "lost";
    if (got.indexOf(orig) >= 0) return "preserved";
    return "lost";
  }

  function collectSignatures(settings) {
    var bag = { signature: settings.signature || "", sites: {}, custom: {} };
    var sites = settings.sites || {};
    for (var id in sites) {
      if (Object.prototype.hasOwnProperty.call(sites, id)) bag.sites[id] = sites[id].signature || "";
    }
    var list = settings.customSites || [];
    for (var i = 0; i < list.length; i += 1) bag.custom[list[i].id] = list[i].signature || "";
    return bag;
  }

  function applySignatureBag(settings, bag) {
    var next = normalizeSettings(settings);
    if (!bag || typeof bag !== "object") return next;
    next.signature = clipSignature(bag.signature);
    var sites = bag.sites || {};
    for (var id in next.sites) {
      if (Object.prototype.hasOwnProperty.call(sites, id)) next.sites[id].signature = clipSignature(sites[id]);
    }
    var custom = bag.custom || {};
    for (var i = 0; i < next.customSites.length; i += 1) {
      var item = next.customSites[i];
      if (Object.prototype.hasOwnProperty.call(custom, item.id)) item.signature = clipSignature(custom[item.id]);
    }
    return next;
  }

  function stripSignatures(settings) {
    var next = normalizeSettings(settings);
    next.signature = "";
    for (var id in next.sites) {
      if (Object.prototype.hasOwnProperty.call(next.sites, id)) next.sites[id].signature = "";
    }
    for (var i = 0; i < next.customSites.length; i += 1) next.customSites[i].signature = "";
    next.signaturesStoredLocally = true;
    return next;
  }

  function itemBytes(key, value) {
    var json = JSON.stringify(value);
    if (typeof TextEncoder !== "undefined") {
      var encoder = new TextEncoder();
      return encoder.encode(json).length + encoder.encode(String(key)).length;
    }
    return json.length + String(key).length;
  }

  function partitionForStorage(settings) {
    var normalized = normalizeSettings(settings);
    normalized.signaturesStoredLocally = false;
    if (itemBytes(SETTINGS_KEY, normalized) <= SYNC_ITEM_QUOTA) {
      return { settings: normalized, local: null, storedLocally: false };
    }
    var local = collectSignatures(normalized);
    var slim = stripSignatures(normalized);
    return { settings: slim, local: local, storedLocally: true };
  }

  function isQuotaError(err) {
    var message = String(err && err.message ? err.message : err || "").toLowerCase();
    return message.indexOf("quota") >= 0 || message.indexOf("exceeded") >= 0 || message.indexOf("too large") >= 0;
  }

  function storageGet(area, key) {
    return call(function (done) { api().storage[area].get(key, done); });
  }

  function storageSet(area, payload) {
    return call(function (done) { api().storage[area].set(payload, done); });
  }

  function storageRemove(area, key) {
    return call(function (done) { api().storage[area].remove(key, done); });
  }

  async function loadSettings() {
    var syncData = await storageGet("sync", SETTINGS_KEY);
    var raw = syncData ? syncData[SETTINGS_KEY] : null;
    var settings = normalizeSettings(raw);
    if (raw && raw.signaturesStoredLocally) {
      var localData = await storageGet("local", LOCAL_SIGNATURES_KEY);
      var bag = localData ? localData[LOCAL_SIGNATURES_KEY] : null;
      settings = applySignatureBag(settings, bag);
      settings.signaturesStoredLocally = true;
    }
    return settings;
  }

  /* True only when the stored settings are older than version 2 or lack a
     built-in site. The service worker uses this so that waking up does not
     rewrite settings the user may be editing at that moment. */
  async function needsMigration() {
    var data = await storageGet("sync", SETTINGS_KEY);
    var raw = data ? data[SETTINGS_KEY] : null;
    if (!raw || typeof raw !== "object") return false;
    if (Number(raw.version) < 3) return true;
    for (var i = 0; i < SITES.length; i += 1) {
      if (!raw.sites || !raw.sites[SITES[i].id]) return true;
    }
    return false;
  }

  async function saveSettings(settings) {
    var part = partitionForStorage(settings);
    if (!part.storedLocally) {
      try {
        await storageSet("sync", { settings: part.settings });
        try { await storageRemove("local", LOCAL_SIGNATURES_KEY); } catch (ignore) {}
        return part.settings;
      } catch (err) {
        if (!isQuotaError(err)) throw err;
        part = {
          settings: stripSignatures(part.settings),
          local: collectSignatures(normalizeSettings(settings)),
          storedLocally: true
        };
      }
    }
    if (itemBytes(SETTINGS_KEY, part.settings) > SYNC_ITEM_QUOTA) {
      throw new Error("Settings exceed sync storage quota even without signatures.");
    }
    await storageSet("sync", { settings: part.settings });
    await storageSet("local", { "sms-signatures": part.local });
    var merged = applySignatureBag(part.settings, part.local);
    merged.signaturesStoredLocally = true;
    return merged;
  }

  function shortcutMatches(event, combo) {
    if (!combo || !combo.key || !event) return false;
    if (!!combo.alt !== !!event.altKey) return false;
    if (!!combo.shift !== !!event.shiftKey) return false;
    if (!!combo.ctrl !== !!event.ctrlKey) return false;
    if (!!combo.meta !== !!event.metaKey) return false;
    var key = String(event.key || "");
    var code = String(event.code || "");
    return key.toLowerCase() === String(combo.key).toLowerCase() || code === combo.key;
  }

  function formatShortcut(combo) {
    if (!combo || !combo.key) return "";
    var parts = [];
    if (combo.ctrl) parts.push("Ctrl");
    if (combo.alt) parts.push("Alt");
    if (combo.shift) parts.push("Shift");
    if (combo.meta) parts.push("Cmd");
    parts.push(combo.key.length === 1 ? combo.key.toUpperCase() : combo.key);
    return parts.join("+");
  }

  function blockedHost(host) {
    var name = String(host || "").trim().toLowerCase();
    for (var i = 0; i < BLOCKED_HOSTS.length; i += 1) {
      if (hostMatches(name, BLOCKED_HOSTS[i])) return true;
    }
    return false;
  }

  function parseHost(input) {
    var text = String(input || "").trim().toLowerCase();
    if (!text) return { error: "Enter a domain, like example.com." };
    text = text.replace(/^[a-z][a-z0-9+.-]*:\/\//, "").split(/[/?#]/)[0] || "";
    text = text.replace(/:\d+$/, "").replace(/^\*\./, "").replace(/\.$/, "");
    if (!text || text.indexOf("*") >= 0 || text.indexOf(" ") >= 0 || text.indexOf("@") >= 0) {
      return { error: "Enter a plain domain, without wildcards or a path." };
    }
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(text)) return { error: "That does not look like a domain." };
    var labels = text.split(".");
    for (var i = 0; i < labels.length; i += 1) {
      var label = labels[i];
      if (!label || label.length > 63 || label.charAt(0) === "-" || label.charAt(label.length - 1) === "-") {
        return { error: "That does not look like a domain." };
      }
    }
    if (blockedHost(text)) return { error: "Messenger cannot be signed by this extension." };
    if (findBuiltin(text)) return { error: "That site is already in the built-in list. Use its Apply when menu." };
    return { host: text, patterns: ["*://" + text + "/*", "*://*." + text + "/*"] };
  }

  function applyStatus(when) {
    if (when === "off") return "Off";
    if (when === "inherit") return "Uses extra-sites default";
    if (when === "on") return "On (replies and comments)";
    var mapped = migrateApplyWhenV3(when);
    if (mapped === "off") return "Off";
    return "On (replies and comments)";
  }

  root.SMS = {
    VERSION: VERSION,
    SETTINGS_KEY: SETTINGS_KEY,
    LOCAL_SIGNATURES_KEY: LOCAL_SIGNATURES_KEY,
    SIGNATURE_MAX: SIGNATURE_MAX,
    SITES: SITES,
    api: api,
    call: call,
    getSite: getSite,
    findBuiltin: findBuiltin,
    hostMatches: hostMatches,
    customId: customId,
    scriptId: scriptId,
    defaultSettings: defaultSettings,
    normalizeSettings: normalizeSettings,
    mapReplyPolicy: mapReplyPolicy,
    resolveApplyWhen: resolveApplyWhen,
    shouldApply: shouldApply,
    signatureFor: signatureFor,
    planInsertion: planInsertion,
    countLength: countLength,
    textMatchesPlan: textMatchesPlan,
    judgeInsertion: judgeInsertion,
    partitionForStorage: partitionForStorage,
    loadSettings: loadSettings,
    saveSettings: saveSettings,
    needsMigration: needsMigration,
    normalizeShortcut: normalizeShortcut,
    shortcutMatches: shortcutMatches,
    formatShortcut: formatShortcut,
    parseHost: parseHost,
    applyStatus: applyStatus,
    isQuotaError: isQuotaError
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
