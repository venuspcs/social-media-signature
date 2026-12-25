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

  function applyOptions() {
    return [
      ["off", "Off"],
      ["on", "On (replies and comments)"]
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
      applyOptions().forEach(function (pair) {
        var option = document.createElement("option");
        option.value = pair[0];
        option.textContent = pair[1];
        apply.append(option);
      });
      apply.value = record.applyWhen;
      apply.addEventListener("change", function () {
        if (apply.value !== "off") record.lastApplyWhen = apply.value === "on" ? "on" : apply.value;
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
      if (settings.useSameSignature === false) {
        if (IMG.imageSiteSupported(site.id)) card.append(buildImagePicker(site.id, "Signature image for " + site.label + " (optional)"));
        else card.append(unsupportedNote(site.id));
      }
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
        ["inherit", "Use extra-sites default"],
        ["off", "Off"],
        ["on", "On (replies and comments)"]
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
      if (settings.useSameSignature === false) block.append(unsupportedNote(site.id));
      customList.append(block);
    });
  }


  /* ---- Signature images (private 1.4.0) ---- */
  var IMG = globalThis.SMSImages;
  var images = IMG.normalizeImages(null);
  var sharedImageBox = document.querySelector("#shared-image");

  function buildImagePicker(slot, labelText) {
    var wrap = document.createElement("div");
    wrap.className = "sig-image";
    wrap.setAttribute("data-slot", slot);
    var caption = document.createElement("span");
    caption.className = "hint";
    caption.textContent = labelText;
    var row = document.createElement("div");
    row.className = "sig-image-row";
    var thumb = document.createElement("img");
    thumb.className = "sig-image-thumb";
    thumb.alt = "Signature image preview";
    var input = document.createElement("input");
    input.type = "file";
    input.accept = "image/png,image/jpeg,image/webp,image/gif";
    input.setAttribute("aria-label", labelText);
    var remove = document.createElement("button");
    remove.type = "button";
    remove.className = "ghost danger";
    remove.textContent = "Remove";
    var status = document.createElement("p");
    status.className = "hint sig-image-status";
    row.append(thumb, input, remove);
    var altLabel = document.createElement("label");
    altLabel.className = "field sig-image-alt";
    var altCaption = document.createElement("span");
    altCaption.textContent = "Image description (alt text), used on X";
    var altBox = document.createElement("textarea");
    altBox.rows = 2;
    altBox.maxLength = IMG.ALT_MAX;
    altBox.placeholder = "Optional. Describes the picture for people who cannot see it.";
    altLabel.append(altCaption, altBox);
    var altTimer = 0;
    altBox.addEventListener("input", function () {
      var img = current();
      if (!img) return;
      img.alt = altBox.value.slice(0, IMG.ALT_MAX);
      altNote.classList.toggle("hidden", !img.alt.trim());
      window.clearTimeout(altTimer);
      altTimer = window.setTimeout(function () { IMG.saveImages(images).catch(function () {}); }, 300);
    });
    var altNote = document.createElement("p");
    altNote.className = "hint sig-image-alt-note";
    altNote.setAttribute("role", "note");
    altNote.textContent = "No description is saved for this image. X will ask for one when you reply. Type a description above so SMS can add it for you.";
    wrap.append(caption, row, altLabel, altNote, status);
    function current() {
      return slot === "same" ? images.same : images.sites[slot] || null;
    }
    function show() {
      var img = current();
      if (img) thumb.src = img.dataUrl;
      else thumb.removeAttribute("src");
      thumb.classList.toggle("hidden", !img);
      remove.classList.toggle("hidden", !img);
      input.title = img ? img.name : "";
      altLabel.classList.toggle("hidden", !img);
      if (document.activeElement !== altBox) altBox.value = img ? img.alt || "" : "";
      altNote.classList.toggle("hidden", !img || !!(img.alt || "").trim());
    }
    input.addEventListener("change", async function () {
      var file = input.files && input.files[0];
      if (!file) return;
      status.textContent = "Reading image…";
      var result = await IMG.prepareImage(file);
      input.value = "";
      if (!result || result.error || !result.image) {
        status.textContent = (result && result.error) || "This image cannot be used.";
        return;
      }
      result.image.alt = await IMG.defaultAlt(result.image);
      if (slot === "same") images.same = result.image;
      else images.sites[slot] = result.image;
      try {
        await IMG.saveImages(images);
        status.textContent = "Image is stored (" + result.image.width + "×" + result.image.height + ").";
      } catch (err) {
        status.textContent = "The image does not save. Try a smaller image.";
      }
      show();
    });
    remove.addEventListener("click", async function () {
      if (slot === "same") images.same = null;
      else delete images.sites[slot];
      try { await IMG.saveImages(images); } catch (err) {}
      status.textContent = "The image is gone.";
      input.value = "";
      show();
    });
    show();
    wrap.refreshImage = show;
    return wrap;
  }

  function unsupportedNote(siteId) {
    var p = document.createElement("p");
    p.className = "hint sig-image-unsupported";
    p.textContent = IMG.noImageNote(siteId);
    return p;
  }

  function paintSharedImage() {
    if (!sharedImageBox) return;
    var sameOn = settings.useSameSignature !== false;
    sharedImageBox.classList.toggle("hidden", !sameOn);
    if (!sameOn) { sharedImageBox.replaceChildren(); return; }
    if (!sharedImageBox.firstChild) {
      var picker = buildImagePicker("same", "Signature image (optional), attached to your replies and comments on sites that allow pictures");
      sharedImageBox.append(picker);
      var note = document.createElement("p");
      note.className = "hint";
      note.textContent = "PNG, JPG, WebP, or GIF, up to 10 MB. Big pictures are shrunk to 2,048 pixels. Stored on this device only. On X, an attached picture is shown instead of the link preview card.";
      sharedImageBox.append(note);
    } else if (sharedImageBox.firstChild.refreshImage) {
      sharedImageBox.firstChild.refreshImage();
    }
  }
  /* ---- end signature images ---- */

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
    var length = document.querySelector('input[name="length"][value="' + settings.lengthPolicy + '"]');
    if (length) length.checked = true;
    quotaNote.classList.toggle("hidden", settings.signaturesStoredLocally !== true);
    if (settings.toggleShortcutFallback) toggleCapture.value = SMS.formatShortcut(settings.toggleShortcutFallback);
    else if (document.activeElement !== toggleCapture) toggleCapture.value = "";
    paintPreview();
    paintSites();
    paintCustom();
    paintSharedImage();
    rendering = false;
  }

  async function saveNow() {
    var typed = signature.value;
    try {
      settings = await SMS.saveSettings(settings);
      if (typed.length > SMS.SIGNATURE_MAX) saveStatus.textContent = "Saved. The signature is shortened to 1,500 characters.";
      else saveStatus.textContent = "Up to date";
      quotaNote.classList.toggle("hidden", settings.signaturesStoredLocally !== true);
      try { SMS.api().runtime.sendMessage({ type: "refresh-badge" }); } catch (err) {}
    } catch (err) {
      saveStatus.textContent = "Cannot save. Shorten the signature and try again.";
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
      if (toggle && toggle.shortcut) {
        toggleShortcut.textContent = "On/off shortcut: " + toggle.shortcut + ".";
      } else {
        toggleShortcut.textContent = "On/off shortcut: not assigned. Chrome leaves the suggested Alt+Shift+O unassigned when another extension or the browser already uses those keys, so the shortcut does nothing until keys are set at chrome://extensions/shortcuts (full browser list below). The backup shortcut under this note also works on supported sites.";
      }
      if (insert && insert.shortcut) {
        manualLabel.textContent = insert.shortcut + " inserts without posting";
      } else {
        manualLabel.textContent = "Insert shortcut: not assigned. Chrome leaves the suggested Alt+Shift+S unassigned when those keys are already in use; set keys at chrome://extensions/shortcuts.";
      }
    } catch (err) {
      toggleShortcut.textContent = "On/off shortcut: this page cannot read the browser assignment. Chrome can leave the suggested Alt+Shift+O unassigned; check or set the keys at chrome://extensions/shortcuts.";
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
      settings.sites[site.id].applyWhen = "on";
      settings.sites[site.id].lastApplyWhen = "on";
    });
    settings.customSites.forEach(function (site) {
      site.applyWhen = "on";
      site.lastApplyWhen = "on";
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
        addStatus.textContent = "Permission is not granted, so the site is not added.";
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
      addStatus.textContent = "The browser does not accept the permission request.";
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
      loadError.textContent = "Saved settings cannot be read. You can still edit, and a later save will try again.";
      loadError.classList.remove("hidden");
    }
    images = await IMG.fillMissingAlts(await IMG.loadImages());
    paint();
    showCommands();
    try {
      SMS.api().storage.onChanged.addListener(function (changes, area) {
        if (rendering) return;
        if (area === "local" && changes[IMG.IMAGES_KEY]) {
          images = IMG.normalizeImages(changes[IMG.IMAGES_KEY].newValue);
          paint();
        }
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
