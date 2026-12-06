"use strict";
if (!globalThis.SMS) {
  importScripts("shared.js");
}

(function () {
  var SMS = globalThis.SMS;
  var lastToggle = 0;

  function badgeColor(enabled) {
    return enabled ? "#2f6f4e" : "#6b3a32";
  }

  async function updateBadge(enabled) {
    var action = SMS.api().action;
    if (!action) return;
    var text = enabled ? "ON" : "OFF";
    await SMS.call(function (done) { action.setBadgeText({ text: text }, done); });
    await SMS.call(function (done) { action.setBadgeBackgroundColor({ color: badgeColor(enabled) }, done); });
    if (action.setBadgeTextColor) {
      try {
        await SMS.call(function (done) { action.setBadgeTextColor({ color: "#f3efe6" }, done); });
      } catch (err) {}
    }
    await SMS.call(function (done) {
      action.setTitle({ title: "Social Media Signature Tool — " + text }, done);
    });
  }

  async function registerCustomScripts(settings) {
    var browserApi = SMS.api();
    var existing = await SMS.call(function (done) { browserApi.scripting.getRegisteredContentScripts(done); });
    var ids = (existing || []).map(function (script) { return script.id; }).filter(function (id) { return id.indexOf("sms-") === 0; });
    if (ids.length) {
      await SMS.call(function (done) { browserApi.scripting.unregisterContentScripts({ ids: ids }, done); });
    }
    var granted = await SMS.call(function (done) { browserApi.permissions.getAll(done); });
    var origins = new Set((granted && granted.origins) || []);
    var scripts = [];
    var sites = (settings && settings.customSites) || [];
    for (var i = 0; i < sites.length; i += 1) {
      var site = sites[i];
      if (!site.enabled) continue;
      var matches = (site.matchPatterns || []).filter(function (pattern) {
        return origins.has(pattern) || origins.has("*://*/*") || origins.has("<all_urls>");
      });
      if (!matches.length) continue;
      scripts.push({
        id: SMS.scriptId(site.id),
        matches: matches,
        js: ["shared.js", "content.js"],
        runAt: "document_start",
        allFrames: true,
        matchAboutBlank: true
      });
    }
    if (scripts.length) {
      await SMS.call(function (done) { browserApi.scripting.registerContentScripts(scripts, done); });
    }
  }

  /* Runs inside the page, in the extension's isolated world. */
  function probeCopy() {
    if (typeof globalThis.__SMS_EVICT__ === "function") return "evictable";
    if (typeof __smsSkip === "function") return "legacy";
    return "none";
  }

  /* Tabs that were open when the extension was installed or updated do not
     get the content script until they reload. Put it into every frame that
     has none, and into frames whose copy knows how to step aside. A frame
     that still has an older copy without that ability is left alone,
     because two copies would both add the signature. Those tabs need a
     refresh. */
  async function injectIntoOpenTabs() {
    var browserApi = SMS.api();
    if (!browserApi.scripting || !browserApi.tabs) return;
    var patterns = [];
    SMS.SITES.forEach(function (site) {
      site.matches.forEach(function (pattern) { patterns.push(pattern); });
    });
    var tabs = await SMS.call(function (done) { browserApi.tabs.query({ url: patterns }, done); });
    for (var i = 0; i < (tabs || []).length; i += 1) {
      var tabId = tabs[i].id;
      if (tabId == null || tabs[i].discarded) continue;
      try {
        var probed = await SMS.call(function (done) {
          browserApi.scripting.executeScript({ target: { tabId: tabId, allFrames: true }, func: probeCopy }, done);
        });
        var frames = [];
        (probed || []).forEach(function (item) {
          if (item && (item.result === "none" || item.result === "evictable")) frames.push(item.frameId);
        });
        if (!frames.length) continue;
        await SMS.call(function (done) {
          browserApi.scripting.executeScript({ target: { tabId: tabId, frameIds: frames }, files: ["shared.js", "content.js"] }, done);
        });
      } catch (err) {}
    }
  }

  async function boot() {
    var settings = SMS.defaultSettings();
    try {
      settings = await SMS.loadSettings();
      if (await SMS.needsMigration()) settings = await SMS.saveSettings(settings);
    } catch (err) {
      console.error("[Social Media Signature] Could not migrate settings.", err);
    }
    try { await updateBadge(settings.globalEnabled !== false); } catch (err) {}
    try { await registerCustomScripts(settings); } catch (err) {}
    return settings;
  }

  async function toggleEnabled() {
    var now = Date.now();
    if (now - lastToggle < 400) {
      var current = await SMS.loadSettings();
      return current;
    }
    lastToggle = now;
    var settings = await SMS.loadSettings();
    settings.globalEnabled = settings.globalEnabled === false;
    settings = await SMS.saveSettings(settings);
    await updateBadge(settings.globalEnabled !== false);
    return settings;
  }

  async function refreshBadge() {
    var settings = await SMS.loadSettings();
    await updateBadge(settings.globalEnabled !== false);
    return settings;
  }

  function listen() {
    var browserApi = SMS.api();
    if (browserApi.runtime && browserApi.runtime.onInstalled) {
      browserApi.runtime.onInstalled.addListener(function () {
        boot().then(function () { return injectIntoOpenTabs(); }).catch(function () {});
      });
    }
    if (browserApi.runtime && browserApi.runtime.onStartup) {
      browserApi.runtime.onStartup.addListener(function () { boot(); });
    }
    if (browserApi.storage && browserApi.storage.onChanged) {
      browserApi.storage.onChanged.addListener(function (changes, area) {
        if (area === "sync" && changes.settings) {
          var next = changes.settings.newValue;
          var enabled = !next || next.globalEnabled !== false;
          updateBadge(enabled).catch(function () {});
        }
      });
    }
    if (browserApi.commands && browserApi.commands.onCommand) {
      browserApi.commands.onCommand.addListener(function (command) {
        if (command === "toggle-extension") {
          toggleEnabled().catch(function (err) {
            console.error("[Social Media Signature] Could not toggle the extension.", err);
          });
          return;
        }
        if (command !== "insert-signature") return;
        (async function () {
          var settings = await SMS.loadSettings();
          if (!settings.manualShortcutEnabled) return;
          var tabs = await SMS.call(function (done) {
            browserApi.tabs.query({ active: true, currentWindow: true }, done);
          });
          var tabId = tabs && tabs[0] && tabs[0].id;
          if (tabId == null) return;
          try {
            await SMS.call(function (done) {
              browserApi.tabs.sendMessage(tabId, { type: "insert-manual" }, done);
            });
          } catch (err) {}
        })();
      });
    }
    if (browserApi.runtime && browserApi.runtime.onMessage) {
      browserApi.runtime.onMessage.addListener(function (message, sender, respond) {
        if (!message || !message.type) return undefined;
        if (message.type === "sync-custom-scripts") {
          SMS.loadSettings().then(registerCustomScripts).then(function () { respond({ ok: true }); }).catch(function (err) {
            respond({ ok: false, error: err instanceof Error ? err.message : String(err) });
          });
          return true;
        }
        if (message.type === "refresh-badge") {
          refreshBadge().then(function (settings) {
            respond({ ok: true, globalEnabled: settings.globalEnabled !== false });
          }).catch(function (err) {
            respond({ ok: false, error: err instanceof Error ? err.message : String(err) });
          });
          return true;
        }
        if (message.type === "toggle-extension") {
          toggleEnabled().then(function (settings) {
            respond({ ok: true, globalEnabled: settings.globalEnabled !== false });
          }).catch(function (err) {
            respond({ ok: false, error: err instanceof Error ? err.message : String(err) });
          });
          return true;
        }
        return undefined;
      });
    }
  }

  listen();
  boot();
})();
