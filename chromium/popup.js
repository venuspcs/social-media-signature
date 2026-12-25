"use strict";
(function () {
  var SMS = globalThis.SMS;
  var globalEnabled = document.querySelector("#global-enabled");
  var signature = document.querySelector("#signature");
  var signatureLabel = document.querySelector("#signature-label");
  var signatureNote = document.querySelector("#signature-note");
  var siteList = document.querySelector("#site-list");
  var customEmpty = document.querySelector("#custom-empty");
  var currentSite = document.querySelector("#current-site");
  var emptyNote = document.querySelector("#empty-note");
  var status = document.querySelector("#status");
  var badgeNote = document.querySelector("#badge-note");
  var settings = SMS.defaultSettings();
  var host = "";
  var timer = 0;
  var editingSiteId = "";

  function siteByHost(name) {
    var builtin = SMS.findBuiltin(name);
    if (builtin) return { id: builtin.id, label: builtin.label, hosts: builtin.hosts, custom: false };
    var custom = (settings.customSites || []).filter(function (site) { return SMS.hostMatches(name, site.host); })[0];
    return custom ? { id: custom.id, label: custom.label, hosts: [custom.host], custom: true } : null;
  }

  function recordFor(id) {
    if (settings.sites[id]) return settings.sites[id];
    for (var i = 0; i < settings.customSites.length; i += 1) {
      if (settings.customSites[i].id === id) return settings.customSites[i];
    }
    return null;
  }

  function checked(id) {
    var record = recordFor(id);
    if (!record) return false;
    return record.applyWhen !== "off";
  }

  function setChecked(id, on) {
    var record = recordFor(id);
    if (!record) return;
    if (on) {
      var restore = record.lastApplyWhen && record.lastApplyWhen !== "off" ? record.lastApplyWhen : (record.applyWhen === "inherit" ? "inherit" : "on");
      if (settings.sites[id] && restore === "inherit") restore = "on";
      if (restore !== "inherit" && restore !== "off") restore = "on";
      record.applyWhen = restore;
      record.enabled = true;
    } else {
      if (record.applyWhen && record.applyWhen !== "off") record.lastApplyWhen = record.applyWhen;
      record.applyWhen = "off";
      record.enabled = false;
    }
  }

  function activeSignature() {
    if (settings.useSameSignature === false && editingSiteId) {
      var record = recordFor(editingSiteId);
      return record ? record.signature || "" : settings.signature;
    }
    return settings.signature;
  }

  function setActiveSignature(value) {
    if (settings.useSameSignature === false && editingSiteId) {
      var record = recordFor(editingSiteId);
      if (record) record.signature = value;
      return;
    }
    settings.signature = value;
  }

  function paint() {
    globalEnabled.checked = settings.globalEnabled !== false;
    badgeNote.textContent = settings.globalEnabled === false ? "Toolbar badge: OFF" : "Toolbar badge: ON";
    var here = host ? siteByHost(host) : null;
    editingSiteId = settings.useSameSignature === false && here ? here.id : "";
    if (document.activeElement !== signature) signature.value = activeSignature();
    var shown = activeSignature().trim() || (settings.useSameSignature !== false ? "" : settings.signature.trim());
    emptyNote.classList.toggle("hidden", (settings.useSameSignature === false && editingSiteId ? (activeSignature().trim() || settings.signature.trim()) : settings.signature.trim()).length > 0);
    if (settings.useSameSignature !== false) {
      signatureLabel.textContent = "Signature";
      signatureNote.textContent = "Using the same signature on every site.";
    } else if (here) {
      signatureLabel.textContent = "Signature for " + here.label;
      signatureNote.textContent = "Leave this blank to use the main signature. The main signature is edited on the options page.";
    } else {
      signatureLabel.textContent = "Signature";
      signatureNote.textContent = "Per-site signatures are edited on the options page. This box is the main signature.";
    }
    if (!host) currentSite.textContent = "Signature is added when you reply or comment.";
    else if (here && settings.globalEnabled !== false && checked(here.id)) currentSite.textContent = "Active on this site · " + SMS.applyStatus(SMS.resolveApplyWhen(settings, here.id));
    else if (here) currentSite.textContent = here.label + " is turned off.";
    else currentSite.textContent = host + " is not a selected site.";
    siteList.replaceChildren();
    SMS.SITES.forEach(function (site) {
      siteList.append(row(site.id, site.label, site.hosts.join(", "), SMS.resolveApplyWhen(settings, site.id), site.hosts.some(function (item) { return SMS.hostMatches(host, item); })));
    });
    settings.customSites.forEach(function (site) {
      siteList.append(row(site.id, site.label, site.host, SMS.resolveApplyWhen(settings, site.id), SMS.hostMatches(host, site.host)));
    });
    customEmpty.classList.toggle("hidden", settings.customSites.length > 0);
    void shown;
  }

  function row(id, label, detail, when, here) {
    var wrap = document.createElement("label");
    wrap.className = here ? "site here" : "site";
    var box = document.createElement("input");
    box.type = "checkbox";
    box.checked = checked(id);
    box.addEventListener("change", function () {
      setChecked(id, box.checked);
      save(box.checked ? "Up to date" : "Up to date");
    });
    var text = document.createElement("span");
    var strong = document.createElement("strong");
    strong.textContent = label;
    var small = document.createElement("small");
    small.textContent = detail;
    var mode = document.createElement("small");
    mode.textContent = SMS.applyStatus(when);
    text.append(strong, small, mode);
    wrap.append(box, text);
    return wrap;
  }

  async function save(message) {
    try {
      settings = await SMS.saveSettings(settings);
      status.textContent = message;
      try { SMS.api().runtime.sendMessage({ type: "refresh-badge" }); } catch (err) {}
      paint();
    } catch (err) {
      status.textContent = "Cannot save. The signature may be too large for sync storage.";
    }
  }

  async function tabHost() {
    try {
      var tabs = await SMS.call(function (done) {
        SMS.api().tabs.query({ active: true, currentWindow: true }, done);
      });
      var url = tabs && tabs[0] && tabs[0].url;
      return url ? new URL(url).hostname : "";
    } catch (err) {
      return "";
    }
  }

  globalEnabled.addEventListener("change", function () {
    settings.globalEnabled = globalEnabled.checked;
    save(settings.globalEnabled ? "Extension on" : "Extension off");
  });
  signature.addEventListener("input", function () {
    setActiveSignature(signature.value);
    emptyNote.classList.toggle("hidden", signature.value.trim().length > 0 || (settings.useSameSignature === false && settings.signature.trim().length > 0 && !signature.value.trim()));
    window.clearTimeout(timer);
    timer = window.setTimeout(function () { save("Up to date"); }, 250);
  });
  document.querySelector("#open-options").addEventListener("click", function () {
    var open = SMS.api().runtime && SMS.api().runtime.openOptionsPage;
    if (!open) return;
    var result = open.call(SMS.api().runtime, function () {});
    if (result && result.then) result.catch(function () {});
  });

  async function load() {
    try {
      settings = await SMS.loadSettings();
    } catch (err) {
      settings = SMS.defaultSettings();
      status.textContent = "Saved settings cannot be read. Showing defaults.";
    }
    host = await tabHost();
    paint();
    SMS.api().storage.onChanged.addListener(function (changes, area) {
      if ((area === "sync" && changes[SMS.SETTINGS_KEY]) || (area === "local" && changes[SMS.LOCAL_SIGNATURES_KEY])) {
        SMS.loadSettings().then(function (next) {
          settings = next;
          paint();
        }).catch(function () {});
      }
    });
  }

  load();
})();
