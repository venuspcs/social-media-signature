"use strict";
(function () {
  var SMS = globalThis.SMS;
  var globalEnabled = document.querySelector("#global-enabled");
  var useSame = document.querySelector("#use-same");
  var signature = document.querySelector("#signature");
  var separator = document.querySelector("#separator");
  var customSeparator = document.querySelector("#custom-separator");
  var customSeparatorField = document.querySelector("#custom-separator-field");
  var preview = document.querySelector("#preview");
  var siteList = document.querySelector("#site-list");
  var customList = document.querySelector("#custom-list");
  var customEmpty = document.querySelector("#custom-empty");
  var manual = document.querySelector("#manual");
  var manualLabel = document.querySelector("#manual-label");
  var debugBox = document.querySelector("#debug");
  var addStatus = document.querySelector("#add-status");
  var saveStatus = document.querySelector("#save-status");
  var loadError = document.querySelector("#load-error");
  var quotaNote = document.querySelector("#quota-note");
  var toggleShortcut = document.querySelector("#toggle-shortcut");
  var toggleCapture = document.querySelector("#toggle-capture");
  var settings = SMS.defaultSettings();
  var timer = 0;
  var rendering = false;
  var capturing = false;

  function selected(name) {
    var node = document.querySelector('input[name="' + name + '"]:checked');
    return node ? node.value : "";
  }

  function paintPreview() {
    var plan = SMS.planInsertion({
      body: "Your post",
      signature: settings.signature.trim() || "Your signature",
      separator: settings.separator,
      customSeparator: settings.customSeparator,
      lengthPolicy: "warn",
      maxLength: null
    });
    preview.textContent = plan.action === "insert" ? plan.combined : "Your post";
  }

  function applyOptions(site, bothLabel) {
    return [
      ["off", "Off"],
      ["posts", "Posts only"],
      ["replies", "Replies only"],
      ["both", bothLabel || "Posts and replies"]
    ];
  }

  function paintSites() {
    siteList.replaceChildren();
    SMS.SITES.forEach(function (site) {
      var record = settings.sites[site.id];
      var card = document.createElement("div");
      card.className = "site-card";
      var title = document.createElement("strong");
      title.textContent = site.label;
      var blurb = document.createElement("p");
      blurb.className = "hint";
      blurb.textContent = site.blurb;
      var limit = document.createElement("p");
      limit.className = "hint";
      limit.textContent = site.limitNote;
      var applyLabel = document.createElement("label");
      applyLabel.className = "field";
      var applyCaption = document.createElement("span");
      applyCaption.textContent = "Apply when";
      var apply = document.createElement("select");
      applyOptions(site, site.applyBothLabel).forEach(function (pair) {
        var option = document.createElement("option");
        option.value = pair[0];
        option.textContent = pair[1];
        apply.append(option);
      });
      apply.value = record.applyWhen;
      apply.addEventListener("change", function () {
        if (apply.value !== "off") record.lastApplyWhen = apply.value;
        record.applyWhen = apply.value;
        settings.sites[site.id] = record;
        saveNow();
      });
      applyLabel.append(applyCaption, apply);
      var sigLabel = document.createElement("label");
      sigLabel.className = "field";
      var sigCaption = document.createElement("span");
      sigCaption.textContent = "Signature for " + site.label;
      var area = document.createElement("textarea");
      area.rows = 3;
      area.maxLength = SMS.SIGNATURE_MAX;
      area.placeholder = "Leave blank to use the main signature";
      area.value = record.signature;
      area.disabled = settings.useSameSignature === true;
      area.addEventListener("input", function () {
        record.signature = area.value;
        settings.sites[site.id] = record;
        saveSoon();
      });
      sigLabel.append(sigCaption, area);
      card.append(title, blurb, limit, applyLabel, sigLabel);
      siteList.append(card);
    });
  }

  function paintCustom() {
    customList.replaceChildren();
    customEmpty.classList.toggle("hidden", settings.customSites.length > 0);
    settings.customSites.forEach(function (site) {
      var block = document.createElement("div");
      block.className = "custom-block";
      var row = document.createElement("div");
      row.className = "spread";
      var name = document.createElement("strong");
      name.textContent = site.label + " · " + site.host;
      var remove = document.createElement("button");
      remove.type = "button";
      remove.className = "ghost danger";
      remove.textContent = "Remove";
      remove.addEventListener("click", function () { removeSite(site); });
      row.append(name, remove);
      var applyLabel = document.createElement("label");
      applyLabel.className = "field";
      var caption = document.createElement("span");
      caption.textContent = "Apply when";
      var apply = document.createElement("select");
      [
        ["inherit", "Use the extra-sites choice"],
        ["off", "Off"],
        ["posts", "Posts only"],
        ["replies", "Replies only"],
        ["both", "Posts, comments, and replies"]
      ].forEach(function (pair) {
        var option = document.createElement("option");
        option.value = pair[0];
        option.textContent = pair[1];
        apply.append(option);
      });
      apply.value = site.applyWhen || "inherit";
      apply.addEventListener("change", function () {
        site.applyWhen = apply.value;
        site.enabled = apply.value !== "off";
        if (apply.value !== "off") site.lastApplyWhen = apply.value;
        saveNow().then(syncScripts);
      });
      applyLabel.append(caption, apply);
      var sigLabel = document.createElement("label");
      sigLabel.className = "field";
      var sigCaption = document.createElement("span");
      sigCaption.textContent = "Signature for this site";
      var area = document.createElement("textarea");
      area.rows = 3;
      area.maxLength = SMS.SIGNATURE_MAX;
      area.placeholder = "Leave blank to use the main signature";
      area.value = site.signature || "";
      area.disabled = settings.useSameSignature === true;
      area.addEventListener("input", function () {
        site.signature = area.value;
        saveSoon();
      });
      sigLabel.append(sigCaption, area);
      var enter = document.createElement("label");
      enter.className = "toggle";
      var enterBox = document.createElement("input");
      enterBox.type = "checkbox";
      enterBox.checked = site.enterSubmits === true;
      enterBox.addEventListener("change", function () {
        site.enterSubmits = enterBox.checked;
        saveNow();
      });
      var enterText = document.createElement("span");
      enterText.textContent = "Enter submits on this site";
      enter.append(enterBox, enterText);
      block.append(row, applyLabel, sigLabel, enter);
      customList.append(block);
    });
  }

  function paint() {
    rendering = true;
    globalEnabled.checked = settings.globalEnabled !== false;
    useSame.checked = settings.useSameSignature !== false;
    if (document.activeElement !== signature) signature.value = settings.signature;
    separator.value = settings.separator;
    if (document.activeElement !== customSeparator) customSeparator.value = settings.customSeparator;
    customSeparatorField.classList.toggle("hidden", settings.separator !== "custom");
    manual.checked = settings.manualShortcutEnabled === true;
    debugBox.checked = settings.debug === true;
    var reply = document.querySelector('input[name="reply"][value="' + settings.replyPolicy + '"]');
    if (reply) reply.checked = true;
    var length = document.querySelector('input[name="length"][value="' + settings.lengthPolicy + '"]');
    if (length) length.checked = true;
    quotaNote.classList.toggle("hidden", settings.signaturesStoredLocally !== true);
    if (settings.toggleShortcutFallback) toggleCapture.value = SMS.formatShortcut(settings.toggleShortcutFallback);
    else if (document.activeElement !== toggleCapture) toggleCapture.value = "";
    paintPreview();
    paintSites();
    paintCustom();
    rendering = false;
  }

  async function saveNow() {
    var typed = signature.value;
    try {
      settings = await SMS.saveSettings(settings);
      if (typed.length > SMS.SIGNATURE_MAX) saveStatus.textContent = "Saved. The signature was shortened to 1,500 characters.";
      else saveStatus.textContent = "Saved";
      quotaNote.classList.toggle("hidden", settings.signaturesStoredLocally !== true);
      try { SMS.api().runtime.sendMessage({ type: "refresh-badge" }); } catch (err) {}
    } catch (err) {
      saveStatus.textContent = "Could not save. Shorten the signature and try again.";
    }
  }

  function saveSoon() {
    window.clearTimeout(timer);
    timer = window.setTimeout(function () { saveNow(); }, 250);
  }

  async function syncScripts() {
    try {
      await SMS.call(function (done) {
        SMS.api().runtime.sendMessage({ type: "sync-custom-scripts" }, done);
      });
    } catch (err) {
      addStatus.textContent = "The site is saved. Reload the extension if it does not run there yet.";
    }
  }

  async function removeSite(site) {
    try {
      await SMS.call(function (done) {
        SMS.api().permissions.remove({ origins: site.matchPatterns }, done);
      });
    } catch (err) {}
    settings.customSites = settings.customSites.filter(function (item) { return item.id !== site.id; });
    await saveNow();
    await syncScripts();
    paintCustom();
  }

  async function showCommands() {
    try {
      var commands = await SMS.call(function (done) { SMS.api().commands.getAll(done); });
      var toggle = (commands || []).filter(function (item) { return item.name === "toggle-extension"; })[0];
      var insert = (commands || []).filter(function (item) { return item.name === "insert-signature"; })[0];
      var toggleKeys = toggle && toggle.shortcut ? toggle.shortcut : "not assigned";
      toggleShortcut.textContent = "On/off shortcut: " + toggleKeys + ". Suggested default is Alt+Shift+O.";
      var insertKeys = insert && insert.shortcut ? insert.shortcut : "Alt+Shift+S";
      manualLabel.textContent = insertKeys + " inserts without posting";
    } catch (err) {
      toggleShortcut.textContent = "On/off shortcut: Alt+Shift+O until you change it in the browser’s shortcut settings.";
    }
  }

  globalEnabled.addEventListener("change", function () {
    if (rendering) return;
    settings.globalEnabled = globalEnabled.checked;
    saveNow();
  });
  useSame.addEventListener("change", function () {
    if (rendering) return;
    settings.useSameSignature = useSame.checked;
    saveNow().then(paint);
  });
  signature.addEventListener("input", function () {
    if (rendering) return;
    settings.signature = signature.value;
    paintPreview();
    saveSoon();
  });
  separator.addEventListener("change", function () {
    if (rendering) return;
    settings.separator = separator.value;
    customSeparatorField.classList.toggle("hidden", settings.separator !== "custom");
    paintPreview();
    saveNow();
  });
  customSeparator.addEventListener("input", function () {
    if (rendering) return;
    settings.customSeparator = customSeparator.value;
    paintPreview();
    saveSoon();
  });
  document.querySelectorAll('input[name="reply"]').forEach(function (node) {
    node.addEventListener("change", function () {
      if (rendering) return;
      settings.replyPolicy = selected("reply");
      saveNow();
    });
  });
  document.querySelectorAll('input[name="length"]').forEach(function (node) {
    node.addEventListener("change", function () {
      if (rendering) return;
      settings.lengthPolicy = selected("length");
      saveNow();
    });
  });
  manual.addEventListener("change", function () {
    if (rendering) return;
    settings.manualShortcutEnabled = manual.checked;
    saveNow();
  });
  debugBox.addEventListener("change", function () {
    if (rendering) return;
    settings.debug = debugBox.checked;
    saveNow();
  });
  document.querySelector("#select-all").addEventListener("click", function () {
    SMS.SITES.forEach(function (site) {
      settings.sites[site.id].applyWhen = "both";
      settings.sites[site.id].lastApplyWhen = "both";
    });
    settings.customSites.forEach(function (site) {
      site.applyWhen = "both";
      site.lastApplyWhen = "both";
      site.enabled = true;
    });
    paint();
    saveNow().then(syncScripts);
  });
  document.querySelector("#select-none").addEventListener("click", function () {
    SMS.SITES.forEach(function (site) {
      if (settings.sites[site.id].applyWhen !== "off") settings.sites[site.id].lastApplyWhen = settings.sites[site.id].applyWhen;
      settings.sites[site.id].applyWhen = "off";
    });
    settings.customSites.forEach(function (site) {
      if (site.applyWhen !== "off") site.lastApplyWhen = site.applyWhen;
      site.applyWhen = "off";
      site.enabled = false;
    });
    paint();
    saveNow().then(syncScripts);
  });
  document.querySelector("#add-site").addEventListener("click", function () {
    var hostInput = document.querySelector("#custom-host");
    var limitInput = document.querySelector("#custom-limit");
    var enterInput = document.querySelector("#custom-enter");
    var parsed = SMS.parseHost(hostInput.value);
    if (parsed.error) {
      addStatus.textContent = parsed.error;
      return;
    }
    if (settings.customSites.some(function (site) { return site.host === parsed.host; })) {
      addStatus.textContent = "That site is already on the list.";
      return;
    }
    SMS.call(function (done) {
      SMS.api().permissions.request({ origins: parsed.patterns }, done);
    }).then(async function (granted) {
      if (!granted) {
        addStatus.textContent = "Permission was not granted, so the site was not added.";
        return;
      }
      var limit = Number(limitInput.value);
      settings.customSites.push({
        id: SMS.customId(parsed.host),
        label: parsed.host,
        host: parsed.host,
        matchPatterns: parsed.patterns,
        enabled: true,
        applyWhen: "inherit",
        lastApplyWhen: "inherit",
        signature: "",
        replyPolicy: "inherit",
        enterSubmits: enterInput.checked,
        maxLength: Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : null
      });
      hostInput.value = "";
      limitInput.value = "";
      enterInput.checked = false;
      addStatus.textContent = "Added " + parsed.host + ". The signature runs there after you reload that tab.";
      await saveNow();
      await syncScripts();
      paintCustom();
    }).catch(function () {
      addStatus.textContent = "The browser did not accept the permission request.";
    });
  });

  toggleCapture.addEventListener("focus", function () { capturing = true; });
  toggleCapture.addEventListener("blur", function () { capturing = false; });
  toggleCapture.addEventListener("keydown", function (event) {
    event.preventDefault();
    event.stopPropagation();
    if (event.key === "Escape") {
      settings.toggleShortcutFallback = null;
      toggleCapture.value = "";
      saveNow();
      return;
    }
    if (event.key === "Shift" || event.key === "Control" || event.key === "Alt" || event.key === "Meta") return;
    var combo = SMS.normalizeShortcut({
      alt: event.altKey,
      shift: event.shiftKey,
      ctrl: event.ctrlKey,
      meta: event.metaKey,
      key: event.key
    });
    if (!combo) {
      toggleCapture.value = "Include Alt, Shift, Ctrl, or Cmd";
      return;
    }
    settings.toggleShortcutFallback = combo;
    toggleCapture.value = SMS.formatShortcut(combo);
    saveNow();
  });

  window.addEventListener("keydown", function (event) {
    if (capturing || !settings.toggleShortcutFallback) return;
    var target = event.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
    if (!SMS.shortcutMatches(event, settings.toggleShortcutFallback)) return;
    event.preventDefault();
    SMS.api().runtime.sendMessage({ type: "toggle-extension" });
  });

  async function load() {
    try {
      settings = await SMS.loadSettings();
    } catch (err) {
      settings = SMS.defaultSettings();
      loadError.textContent = "Saved settings could not be read. You can still edit, and a later save will try again.";
      loadError.classList.remove("hidden");
    }
    paint();
    showCommands();
    try {
      SMS.api().storage.onChanged.addListener(function (changes, area) {
        if (rendering) return;
        if ((area === "sync" && changes[SMS.SETTINGS_KEY]) || (area === "local" && changes[SMS.LOCAL_SIGNATURES_KEY])) {
          SMS.loadSettings().then(function (next) {
            settings = next;
            paint();
          }).catch(function () {});
        }
      });
    } catch (err) {}
  }

  load();
})();
