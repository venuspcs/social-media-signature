"use strict";
/* Social Media Signature content script. Inserts only at submit time.
   Rich editors are signed with execCommand / beforeinput, never innerHTML
   and never an HTML clipboard paste. */
var __smsSkip = function (event) {
  try {
    var host = location.hostname || "";
    var path = location.pathname || "";
    if (/(^|\.)(x|twitter)\.com$/.test(host) && /^\/(messages|i\/chat|chat|i\/grok|grok|i\/messages)(\/|$)/i.test(path)) return true;
    if (/(^|\.)messenger\.com$/.test(host)) return true;
    if (/(^|\.)facebook\.com$/.test(host) && /^\/(messages|marketplace\/inbox|marketplace\/messages)(\/|$)/i.test(path)) return true;
    if (/(^|\.)truthsocial\.com$/.test(host) && /^\/(conversations|messages|directs?|direct_messages|chats?)(\/|$)/i.test(path)) return true;
    var nodes = [];
    if (event && event.target && event.target.closest) nodes.push(event.target);
    if (document.activeElement && document.activeElement.closest) nodes.push(document.activeElement);
    for (var i = 0; i < nodes.length; i += 1) {
      var node = nodes[i];
      if (!node || !node.closest) continue;
      if (node.closest("[data-testid*='dm' i], [data-testid*='grok' i], [aria-label*='grok' i], [data-pagelet*='ChatTab' i], [aria-label*='Messenger' i]")) return true;
      if (/(^|\.)(x|twitter)\.com$/.test(host) && node.closest("[data-testid*='chat' i], [aria-label*='message' i][role='textbox'], [placeholder*='message' i], [aria-label*='chat' i]")) return true;
      var box = node.closest("[role='textbox'], textarea, input");
      if (!box) continue;
      var label = ((box.getAttribute("aria-label") || "") + " " + (box.getAttribute("placeholder") || "")).replace(/\s+/g, " ").trim().toLowerCase();
      if (label === "message" || label.indexOf("message ") === 0 || label.indexOf("message to") === 0) return true;
      if (/\b(direct message|private message|messenger)\b/.test(label)) return true;
    }
  } catch (err) {}
  return false;
};

(function () {
  var SMS = globalThis.SMS;
  if (!SMS) {
    console.error("[Social Media Signature] Shared settings did not load.");
    return;
  }

  var adapters = [];
  var state = SMS.defaultSettings();
  var ready = false;
  var boot = Promise.resolve();
  var lastFocused = null;
  var inFlight = new WeakSet();
  var recent = new WeakMap();
  var armedUntil = new WeakMap();
  var activeButton = null;

  function log(eventName, details) {
    if (!state.debug) return;
    var frame = "top";
    try {
      frame = window.top === window ? "top" : "sub";
    } catch (err) {
      frame = "sub";
    }
    var line = "[Social Media Signature] " + eventName + " " + JSON.stringify({
      version: SMS.VERSION,
      host: location.host,
      frame: frame,
      adapter: details && details.adapter,
      event: details && details.event,
      decision: details && details.decision,
      reason: details && details.reason,
      ok: details && details.ok,
      restored: details && details.restored,
      composer: details && details.composer,
      button: details && details.button,
      matched: details && details.matched
    });
    console.info(line);
    try {
      if (window.top && window.top !== window) window.top.console.info(line);
    } catch (err) {}
  }

  function register(adapter) {
    if (!adapter || !adapter.id || !Array.isArray(adapter.hosts)) return;
    var index = -1;
    for (var i = 0; i < adapters.length; i += 1) {
      if (adapters[i].id === adapter.id) index = i;
    }
    if (index >= 0) adapters[index] = adapter;
    else adapters.push(adapter);
  }

  function findAdapter(hostname) {
    var builtin = SMS.findBuiltin(hostname);
    if (builtin) {
      for (var i = 0; i < adapters.length; i += 1) {
        if (adapters[i].id === builtin.id) return adapters[i];
      }
    }
    var name = String(hostname || "").trim().toLowerCase();
    var list = state.customSites || [];
    for (var c = 0; c < list.length; c += 1) {
      if (SMS.hostMatches(name, list[c].host)) return customAdapter(list[c]);
    }
    return null;
  }

  function pageHost() {
    if (location.hostname) return location.hostname;
    try {
      if (window.parent && window.parent.location && window.parent.location.hostname) return window.parent.location.hostname;
    } catch (err) {}
    try {
      if (window.top && window.top.location && window.top.location.hostname) return window.top.location.hostname;
    } catch (err) {}
    return "";
  }

  function currentAdapter() {
    return findAdapter(pageHost());
  }

  function pathFrom(event, start) {
    if (event && event.composedPath) {
      var path = event.composedPath().filter(function (node) { return node && node.nodeType === Node.ELEMENT_NODE; });
      if (path.length) return path;
    }
    var nodes = [];
    var cursor = start || null;
    while (cursor) {
      nodes.push(cursor);
      cursor = cursor.parentElement;
    }
    return nodes;
  }

  function first(nodes, test) {
    for (var i = 0; i < nodes.length; i += 1) {
      if (test(nodes[i])) return nodes[i];
    }
    return null;
  }

  function accessibleName(element) {
    if (!element || !element.getAttribute) return "";
    var label = element.getAttribute("aria-label");
    if (label && label.trim()) return label.trim();
    var labelledBy = element.getAttribute("aria-labelledby");
    if (labelledBy && element.ownerDocument) {
      var ids = labelledBy.split(/\s+/);
      var parts = [];
      for (var i = 0; i < ids.length; i += 1) {
        var node = element.ownerDocument.getElementById(ids[i]);
        if (node && node.textContent) parts.push(node.textContent);
      }
      var joined = parts.join(" ").trim();
      if (joined) return joined;
    }
    return String(element.innerText || element.textContent || "").replace(/\s+/g, " ").trim();
  }

  function cleanLabel(value) {
    return String(value || "").replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\s+/g, " ").trim();
  }

  function isDisabled(element) {
    if (!element) return true;
    if (element.disabled) return true;
    return element.getAttribute && element.getAttribute("aria-disabled") === "true";
  }

  function isSearch(element) {
    if (!element || !element.getAttribute) return false;
    if (element.getAttribute("role") === "searchbox" || element.getAttribute("role") === "combobox") return true;
    if (element.closest && (element.closest("[role='search']") || element.closest("[data-sms-skip]"))) return true;
    var blob = ((element.getAttribute("aria-label") || "") + " " + (element.getAttribute("placeholder") || "") + " " + (element.getAttribute("data-placeholder") || "")).toLowerCase();
    return blob.indexOf("search") >= 0;
  }

  function isButton(element) {
    if (!element || !element.getAttribute) return false;
    if (element instanceof HTMLButtonElement || element.getAttribute("role") === "button") return true;
    var type = element.getAttribute("type");
    return element instanceof HTMLInputElement && (type === "submit" || type === "button");
  }

  var SUBMIT_NAME = /^(post|reply|comment|publish|send|share|truth|answer)$/i;
  var SUBMIT_PHRASE = /^(post|reply|comment|send|share|answer|publish|truth)(?:\s+(?:comment|reply|answer|post|truth)s?)?$/i;

  function exactSubmit(name) {
    return SUBMIT_NAME.test(cleanLabel(name));
  }

  function phraseSubmit(name) {
    return SUBMIT_PHRASE.test(cleanLabel(name));
  }

  function editable(element) {
    if (!(element instanceof HTMLElement) || (element.closest && element.closest("[data-sms-skip]"))) return null;
    if (element instanceof HTMLTextAreaElement) return element.disabled || element.readOnly ? null : element;
    if (element instanceof HTMLInputElement) return null;
    var box = element.closest && element.closest("[contenteditable='true'], [contenteditable=''], [contenteditable='plaintext-only']");
    if (box && !(box.closest && box.closest("[data-sms-skip]"))) return box;
    return element.isContentEditable ? element : null;
  }

  function distance(a, b) {
    var ar = a.getBoundingClientRect();
    var br = b.getBoundingClientRect();
    if ((ar.width === 0 && ar.height === 0) || (br.width === 0 && br.height === 0)) return Infinity;
    var dx = Math.max(ar.left - br.right, br.left - ar.right, 0);
    var dy = Math.max(ar.top - br.bottom, br.top - ar.bottom, 0);
    return Math.hypot(dx, dy);
  }

  function composersIn(root) {
    var found = [];
    if (!(root instanceof HTMLElement)) return found;
    if (root instanceof HTMLTextAreaElement || root.isContentEditable) found.push(root);
    root.querySelectorAll("textarea, [contenteditable='true'], [contenteditable=''], [contenteditable='plaintext-only']").forEach(function (node) {
      if (node instanceof HTMLTextAreaElement) {
        if (!node.disabled && !node.readOnly) found.push(node);
      } else if (node.isContentEditable) found.push(node);
    });
    return found;
  }

  function nearestComposer(button, test, focus) {
    var focused = focus ? (editable(focus) || focus) : null;
    var cursor = button;
    var fallback = null;
    for (var depth = 0; cursor && depth < 16; depth += 1) {
      var matches = composersIn(cursor).filter(function (node) { return node !== button && test(node); });
      if (matches.length === 1) {
        if (!focused || containsEither(matches[0], focused)) return matches[0];
        if (!fallback) fallback = matches[0];
      } else if (!fallback && focused) {
        for (var i = 0; i < matches.length; i += 1) {
          if (containsEither(matches[i], focused)) return matches[i];
        }
      }
      if (cursor === button.ownerDocument.body) break;
      cursor = cursor.parentElement;
    }
    if (fallback) return fallback;
    if (focused && test(focused) && near(button, focused)) return focused;
    return null;
  }

  function containsEither(a, b) {
    var box = editable(b) || b;
    return a === box || a.contains(box) || box.contains(a);
  }

  function near(button, node) {
    var box = editable(node) || node;
    if (!box.isConnected || !button.isConnected) return false;
    if (button.contains(box) || box.contains(button)) return true;
    var dialog = box.closest && box.closest("[role='dialog'], [aria-modal='true']");
    if (dialog && (dialog.contains(button) || distance(dialog, button) < 160)) return true;
    var form = box.closest && box.closest("form");
    if (form && form.contains(button)) return true;
    return distance(box, button) < 360;
  }

  function composerHook(element) {
    if (!element) return null;
    var box = editable(element) || element;
    var editor = "";
    if (box.getAttribute && box.getAttribute("data-lexical-editor") === "true") editor = "lexical";
    else if (box.classList && (box.classList.contains("public-DraftEditor-content") || box.querySelector("[data-block='true']"))) editor = "draft";
    else if (box.getAttribute && (box.getAttribute("data-slate-editor") === "true" || box.getAttribute("data-slate-editor") === "")) editor = "slate";
    else if (box.classList && box.classList.contains("mce-content-body")) editor = "tinymce";
    else if (box.closest && box.closest(".px-inline-editor")) editor = "pickax";
    else if (box instanceof HTMLTextAreaElement) editor = "textarea";
    return {
      tag: box.tagName ? box.tagName.toLowerCase() : "",
      role: (box.getAttribute && box.getAttribute("role")) || "",
      editor: editor,
      testId: ((box.getAttribute && box.getAttribute("data-testid")) || "").slice(0, 80)
    };
  }

  function buttonHook(element) {
    if (!element) return null;
    return {
      tag: element.tagName ? element.tagName.toLowerCase() : "",
      role: (element.getAttribute && element.getAttribute("role")) || "",
      name: cleanLabel(accessibleName(element)).slice(0, 80),
      testId: ((element.getAttribute && element.getAttribute("data-testid")) || "").slice(0, 80)
    };
  }

  function isDecorator(node) {
    return !!(node && node.closest && node.closest(".link-preview, [data-lexical-decorator], [data-lexical-decorator='true'], [data-testid*='link-preview' i]"));
  }

  function placeholderOf(element) {
    if (!element || !element.getAttribute) return "";
    return cleanLabel(element.getAttribute("aria-placeholder") || element.getAttribute("data-placeholder") || element.getAttribute("placeholder") || "");
  }

  function readDraft(element) {
    var root = element.classList && element.classList.contains("public-DraftEditor-content")
      ? element
      : (element.querySelector ? element.querySelector(".public-DraftEditor-content") : null);
    if (!root && element.querySelector && element.querySelector("[data-block='true']")) root = element;
    if (!root) return null;
    var blocks = root.querySelectorAll("[data-block='true']");
    if (!blocks.length) return null;
    var lines = [];
    blocks.forEach(function (block) {
      if (isDecorator(block)) return;
      var texts = block.querySelectorAll("[data-text='true']");
      if (!texts.length) {
        lines.push(String(block.textContent || "").replace(/\u00a0/g, " "));
        return;
      }
      var line = "";
      texts.forEach(function (text) {
        if (!isDecorator(text)) line += String(text.textContent || "").replace(/\u00a0/g, " ");
      });
      lines.push(line);
    });
    return lines.join("\n");
  }

  function readLexical(element) {
    var root = element.getAttribute && element.getAttribute("data-lexical-editor") === "true"
      ? element
      : (element.querySelector ? element.querySelector("[data-lexical-editor='true']") : null);
    var hasText = element.querySelector && element.querySelector("[data-lexical-text='true']");
    if (!root && !hasText) return null;
    var scope = root || element;
    var blocks = scope.querySelectorAll(":scope > p, :scope > div, :scope > li, :scope > h1, :scope > h2");
    if (!blocks.length) {
      var only = scope.querySelector("[data-lexical-text='true']");
      if (!only || isDecorator(only)) return "";
      return String(only.textContent || "").replace(/\u00a0/g, " ");
    }
    var lines = [];
    blocks.forEach(function (block) {
      if (isDecorator(block)) return;
      var bits = block.querySelectorAll("[data-lexical-text='true']");
      var line = "";
      if (bits.length) {
        bits.forEach(function (bit) {
          if (!isDecorator(bit)) line += String(bit.textContent || "");
        });
      } else line = String(block.innerText || block.textContent || "");
      lines.push(line.replace(/\u00a0/g, " ").replace(/\n/g, ""));
    });
    return lines.join("\n");
  }

  function readComposerText(element) {
    if (!element) return "";
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) return element.value || "";
    var lexical = readLexical(element);
    if (lexical != null) return stripPlaceholder(element, lexical);
    var draft = readDraft(element);
    if (draft != null) return stripPlaceholder(element, draft);
    var blocks = element.querySelectorAll ? element.querySelectorAll(":scope > p, :scope > div, :scope > li") : [];
    if (blocks.length) {
      var lines = [];
      blocks.forEach(function (block) {
        if (isDecorator(block)) return;
        lines.push(String(block.innerText || block.textContent || "").replace(/\u00a0/g, " ").replace(/\n/g, ""));
      });
      return stripPlaceholder(element, lines.join("\n"));
    }
    var plain = String(element.innerText || element.textContent || "").replace(/\u00a0/g, " ");
    if (plain.endsWith("\n")) {
      var html = element.innerHTML || "";
      if (!/(<br\s*\/?>|<\/(div|p|li)>)\s*$/i.test(html)) plain = plain.replace(/\n$/, "");
    }
    return stripPlaceholder(element, plain);
  }

  function stripPlaceholder(element, text) {
    var placeholder = placeholderOf(element);
    var normalized = String(text || "").replace(/\u00a0/g, " ").trim();
    if (!normalized) return "";
    if (placeholder && normalized === placeholder) return "";
    return String(text || "");
  }

  function lastRealTextNode(element) {
    var doc = element.ownerDocument;
    if (!doc || !doc.createTreeWalker) return null;
    var walker = doc.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    var last = null;
    while (walker.nextNode()) {
      var node = walker.currentNode;
      var parent = node.parentElement;
      if (!parent || isDecorator(parent)) continue;
      if (parent.getAttribute && parent.getAttribute("aria-hidden") === "true") continue;
      if (parent.closest && parent.closest("[data-lexical-decorator], .link-preview")) continue;
      last = node;
    }
    return last;
  }

  function placeCaretAtEnd(element) {
    var doc = element.ownerDocument;
    var view = doc.defaultView || window;
    element.focus();
    var selection = view.getSelection && view.getSelection();
    if (!selection) return false;
    var range = doc.createRange();
    var textNode = lastRealTextNode(element);
    if (textNode) {
      range.setStart(textNode, textNode.data.length);
      range.collapse(true);
    } else {
      range.selectNodeContents(element);
      range.collapse(false);
    }
    selection.removeAllRanges();
    selection.addRange(range);
    var check = view.getSelection();
    if (!check || check.rangeCount === 0 || !check.isCollapsed) return false;
    var anchor = check.anchorNode;
    return !!(anchor && (anchor === element || element.contains(anchor)));
  }

  function dispatchInput(element, inputType, data) {
    var accepted = false;
    try {
      accepted = element.dispatchEvent(new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        inputType: inputType,
        data: data || null
      }));
    } catch (err) {
      accepted = false;
    }
    if (accepted) {
      try {
        element.dispatchEvent(new InputEvent("input", {
          bubbles: true,
          cancelable: false,
          inputType: inputType,
          data: data || null
        }));
      } catch (err) {}
    }
    return accepted;
  }

  function insertTextChunk(element, chunk) {
    var doc = element.ownerDocument;
    var ok = false;
    try {
      ok = doc.execCommand("insertText", false, chunk) === true;
    } catch (err) {
      ok = false;
    }
    if (ok) return true;
    return dispatchInput(element, "insertText", chunk);
  }

  function insertBreak(element) {
    var doc = element.ownerDocument;
    var ok = false;
    try {
      ok = doc.execCommand("insertParagraph", false) === true;
    } catch (err) {
      ok = false;
    }
    if (!ok) {
      try {
        ok = doc.execCommand("insertLineBreak", false) === true;
      } catch (err) {
        ok = false;
      }
    }
    if (ok) return true;
    if (dispatchInput(element, "insertParagraph", null)) return true;
    return dispatchInput(element, "insertLineBreak", null);
  }

  function insertRichText(element, text) {
    placeCaretAtEnd(element);
    var parts = String(text || "").split("\n");
    for (var i = 0; i < parts.length; i += 1) {
      if (i > 0) insertBreak(element);
      if (parts[i]) insertTextChunk(element, parts[i]);
    }
  }

  function setNativeValue(element, value) {
    var proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    var descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    if (element._valueTracker && element._valueTracker.setValue) element._valueTracker.setValue(value);
    if (descriptor && descriptor.set) descriptor.set.call(element, value);
    else element.value = value;
    try {
      element.setSelectionRange(value.length, value.length);
    } catch (err) {}
    element.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertText", data: value }));
  }

  function insertIntoField(element, text) {
    element.focus();
    var end = element.value.length;
    try { element.setSelectionRange(end, end); } catch (err) {}
    var ok = false;
    try { ok = element.ownerDocument.execCommand("insertText", false, text) === true; } catch (err) { ok = false; }
    if (ok && String(element.value || "").endsWith(text)) return;
    var start = element.selectionStart == null ? element.value.length : element.selectionStart;
    var stop = element.selectionEnd == null ? element.value.length : element.selectionEnd;
    var next = element.value.slice(0, start) + text + element.value.slice(stop);
    setNativeValue(element, next);
  }

  function plainTextPaste(element, text) {
    var data = new DataTransfer();
    data.setData("text/plain", text);
    var paste;
    try {
      paste = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data });
    } catch (err) {
      paste = new ClipboardEvent("paste", { bubbles: true, cancelable: true });
    }
    if (!paste.clipboardData) {
      Object.defineProperty(paste, "clipboardData", { configurable: true, value: data });
    }
    return !element.dispatchEvent(paste);
  }

  function insertSignatureInto(siteId, element, text) {
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      insertIntoField(element, text);
      return;
    }
    var lexical = element.getAttribute && (element.getAttribute("data-lexical-editor") === "true" || element.querySelector("[data-lexical-text='true']"));
    var before = readComposerText(element);
    insertRichText(element, text);
    if (siteId === "facebook" || siteId === "truthsocial" || lexical) return;
    if (SMS.textMatchesPlan(readComposerText(element), before, text)) return;
    if (normalizeLoose(readComposerText(element)) === normalizeLoose(before)) {
      placeCaretAtEnd(element);
      plainTextPaste(element, text);
    }
  }

  function normalizeLoose(value) {
    return String(value || "").replace(/\u00a0/g, " ").replace(/\r\n/g, "\n").replace(/\n+$/g, "");
  }

  function selectAll(element) {
    var doc = element.ownerDocument;
    var view = doc.defaultView || window;
    element.focus();
    var selection = view.getSelection && view.getSelection();
    if (!selection) return;
    var range = doc.createRange();
    range.selectNodeContents(element);
    selection.removeAllRanges();
    selection.addRange(range);
  }

  function replaceEditorText(element, text) {
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      setNativeValue(element, text);
      return;
    }
    selectAll(element);
    try { element.ownerDocument.execCommand("insertText", false, text); } catch (err) {}
    if (normalizeLoose(readComposerText(element)) === normalizeLoose(text)) return;
    selectAll(element);
    try { element.ownerDocument.execCommand("delete", false); } catch (err) {}
    if (!text) return;
    insertRichText(element, text);
  }

  function toast(message) {
    if (!message) return;
    var doc = document;
    try {
      if (window.top && window.top.document) doc = window.top.document;
    } catch (err) {}
    var host = doc.getElementById("sms-toast-host");
    if (!host) {
      host = doc.createElement("div");
      host.id = "sms-toast-host";
      host.setAttribute("data-sms-skip", "true");
      host.style.cssText = "all:initial;position:fixed;z-index:2147483647;right:16px;bottom:16px;width:min(360px,calc(100vw - 32px));";
      var shadow = host.attachShadow({ mode: "open" });
      var style = doc.createElement("style");
      style.textContent = ".card{background:#171b22;color:#f3efe6;border:1px solid #e2b15a;border-radius:12px;padding:12px 14px;box-shadow:0 12px 40px rgba(0,0,0,.45);font:13px/1.45 ui-sans-serif,system-ui,sans-serif}.row{display:flex;gap:10px;align-items:flex-start}p{margin:0}button{all:unset;cursor:pointer;color:#e2b15a;font:12px/1 ui-sans-serif,system-ui,sans-serif}";
      var card = doc.createElement("div");
      card.className = "card";
      var row = doc.createElement("div");
      row.className = "row";
      var paragraph = doc.createElement("p");
      var dismiss = doc.createElement("button");
      dismiss.type = "button";
      dismiss.textContent = "Dismiss";
      dismiss.addEventListener("click", function () { host.remove(); });
      row.append(paragraph, dismiss);
      card.append(row);
      shadow.append(style, card);
      doc.documentElement.append(host);
    }
    var target = host.shadowRoot && host.shadowRoot.querySelector("p");
    if (target) target.textContent = message;
    window.setTimeout(function () {
      var current = host.shadowRoot && host.shadowRoot.querySelector("p");
      if (host.isConnected && current && current.textContent === message) host.remove();
    }, 7000);
  }

  function showPlanWarning(plan) {
    if (!plan || !plan.warning) return;
    if (plan.action === "insert" || plan.action === "skip") toast(plan.warning);
  }

  function planFor(composer, adapter) {
    if (!SMS.shouldApply(state, adapter.id, !!composer.isReply)) return { action: "ignore" };
    var signature = SMS.signatureFor(state, adapter.id);
    var stamp = recent.get(composer.element);
    if (stamp && Date.now() - stamp.at < 1500 && stamp.signature === signature) {
      return { action: "skip", reason: "already-present" };
    }
    var body = readComposerText(composer.element);
    return SMS.planInsertion({
      body: body,
      signature: signature,
      separator: state.separator,
      customSeparator: state.customSeparator,
      maxLength: composer.maxLength,
      lengthPolicy: state.lengthPolicy,
      count: function (value) { return SMS.countLength(value, !!composer.urlWeight); }
    });
  }

  function nextFrame() {
    return new Promise(function (resolve) { requestAnimationFrame(function () { resolve(); }); });
  }

  async function waitUntil(test, frames) {
    if (test()) return true;
    for (var i = 0; i < frames; i += 1) {
      await nextFrame();
      if (test()) return true;
    }
    return !!test();
  }

  function markPresent(element, signature) {
    recent.set(element, { at: Date.now(), signature: signature });
  }

  function arm(button) {
    if (!button) return;
    inFlight.add(button);
    armedUntil.set(button, Date.now());
    activeButton = button;
  }

  function disarm(button) {
    if (!button) return;
    inFlight.delete(button);
    if (activeButton === button) activeButton = null;
  }

  function eventBlocked(event) {
    if (event.__smsBypass) return false;
    var path = event.composedPath ? event.composedPath() : [];
    for (var i = 0; i < path.length; i += 1) {
      if (inFlight.has(path[i])) return true;
      var until = armedUntil.get(path[i]);
      if (until && Date.now() - until < 1000) return true;
    }
    return !!(activeButton && path.indexOf(activeButton) >= 0);
  }

  function trustedClick(button) {
    var view = button.ownerDocument.defaultView || window;
    var base = { bubbles: true, cancelable: true, composed: true, view: view, button: 0 };
    var down = new PointerEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, view: view, button: 0, pointerId: 1, pointerType: "mouse" });
    var click = new MouseEvent("click", base);
    down.__smsBypass = true;
    click.__smsBypass = true;
    button.dispatchEvent(down);
    button.dispatchEvent(click);
  }

  async function finishLater(adapter, button, element, original, insertion, signature, plan, proceed) {
    arm(button);
    var matched = false;
    try {
      matched = await waitUntil(function () {
        return SMS.textMatchesPlan(readComposerText(element), original, insertion);
      }, 8);
      if (matched) {
        markPresent(element, signature);
        showPlanWarning(plan);
        log("verify", { adapter: adapter.id, ok: true, restored: false, composer: composerHook(element), button: buttonHook(button) });
        proceed();
        return;
      }
      replaceEditorText(element, original);
      var restored = await waitUntil(function () {
        return normalizeLoose(readComposerText(element)) === normalizeLoose(original);
      }, 6);
      toast(restored
        ? "The signature was not added, because the editor would have replaced your text. The original post was kept."
        : "Post was stopped because adding the signature would have erased your text.");
      log("verify", { adapter: adapter.id, ok: false, restored: restored, composer: composerHook(element), button: buttonHook(button) });
    } finally {
      disarm(button);
    }
  }

  function onSubmitEvent(event, viaKeyboard) {
    if (!event || event.button > 0 || event.__smsBypass) return;
    var adapter = currentAdapter();
    if (!adapter) {
      log("submit", { adapter: "none", event: event.type, decision: "no-adapter" });
      return;
    }
    var match = null;
    var matched = "adapter";
    try {
      match = viaKeyboard ? null : adapter.findSubmit({ event: event, lastFocused: lastFocused });
      if (viaKeyboard) {
        var composed = adapter.findComposer({ event: event, element: event.target, lastFocused: lastFocused });
        match = composed ? { button: composed.element, composer: composed } : null;
      }
    } catch (err) {
      console.error("[Social Media Signature] Could not read the composer.", err);
      return;
    }
    if (!match) {
      log("submit", {
        adapter: adapter.id,
        event: event.type,
        decision: "no-match",
        button: buttonHook(first(pathFrom(event, event.target), isButton)),
        composer: composerHook(editable(lastFocused))
      });
      return;
    }
    if (inFlight.has(match.button) || activeButton === match.button) {
      event.preventDefault();
      event.stopPropagation();
      log("submit", { adapter: adapter.id, event: event.type, decision: "duplicate", button: buttonHook(match.button) });
      return;
    }
    if (!ready) {
      event.preventDefault();
      event.stopPropagation();
      var retryButton = match.button;
      boot.then(function () {
        if (retryButton && retryButton.isConnected) trustedClick(retryButton);
      });
      return;
    }
    var plan;
    try {
      plan = planFor(match.composer, adapter);
    } catch (err) {
      console.error("[Social Media Signature] Could not prepare the post.", err);
      return;
    }
    log("submit", {
      adapter: adapter.id,
      event: event.type,
      matched: matched,
      decision: plan.action,
      reason: plan.reason,
      button: buttonHook(match.button),
      composer: composerHook(match.composer.element)
    });
    if (plan.action !== "insert") {
      showPlanWarning(plan);
      return;
    }
    var element = match.composer.element;
    var original = readComposerText(element);
    var signature = SMS.signatureFor(state, adapter.id);
    try {
      insertSignatureInto(adapter.id, element, plan.insertion);
    } catch (err) {
      console.error("[Social Media Signature] Could not insert the signature.", err);
      event.preventDefault();
      event.stopPropagation();
      try { replaceEditorText(element, original); } catch (restoreErr) {}
      toast("Post was stopped because adding the signature would have erased your text.");
      return;
    }
    if (SMS.textMatchesPlan(readComposerText(element), original, plan.insertion)) {
      markPresent(element, signature);
      showPlanWarning(plan);
      log("verify", { adapter: adapter.id, ok: true, restored: false, composer: composerHook(element), button: buttonHook(match.button) });
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    var proceed = function () {
      if (viaKeyboard) {
        var again = new KeyboardEvent("keydown", {
          key: event.key,
          code: event.code,
          bubbles: true,
          cancelable: true,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          shiftKey: event.shiftKey,
          altKey: event.altKey
        });
        again.__smsBypass = true;
        element.dispatchEvent(again);
      } else if (match.button && match.button !== element) {
        trustedClick(match.button);
      }
    };
    finishLater(adapter, match.button, element, original, plan.insertion, signature, plan, proceed);
  }

  function enterSubmits(event, behavior) {
    if (!event || event.repeat || event.isComposing || event.key !== "Enter" || event.altKey) return false;
    var command = event.ctrlKey || event.metaKey;
    if (event.shiftKey && !command) return false;
    if (command) return true;
    return behavior === "submit";
  }

  function onKeyDown(event) {
    if (event.__smsBypass) return;
    if (!ready) return;
    var adapter = currentAdapter();
    if (!adapter) return;
    var composer = null;
    try {
      composer = adapter.findComposer({ event: event, element: event.target, lastFocused: lastFocused });
    } catch (err) {
      return;
    }
    if (!composer || !enterSubmits(event, composer.enterBehavior)) return;
    onSubmitEvent(event, true);
  }

  function onPointerDown(event) {
    if (__smsSkip(event)) return;
    onSubmitEvent(event, false);
  }

  function onClick(event) {
    if (event.__smsBypass || __smsSkip(event)) return;
    if (eventBlocked(event)) {
      event.preventDefault();
      event.stopPropagation();
    }
  }

  function onFocusIn(event) {
    var target = event.target;
    var box = editable(target instanceof HTMLElement ? target : null);
    if (box) {
      lastFocused = box;
      log("focus", { adapter: (currentAdapter() || {}).id || "none", composer: composerHook(box) });
    }
  }

  function activeInFrame() {
    var active = document.activeElement;
    if (active instanceof HTMLIFrameElement) {
      try {
        var inner = active.contentDocument && active.contentDocument.activeElement;
        if (inner instanceof HTMLElement) return inner;
        var body = active.contentDocument && active.contentDocument.body;
        if (body && body.isContentEditable) return body;
      } catch (err) {}
    }
    return active instanceof HTMLElement ? active : lastFocused;
  }

  async function insertManual() {
    if (!state.manualShortcutEnabled) return { ok: false, reason: "disabled" };
    var adapter = currentAdapter();
    if (!adapter) return { ok: false, reason: "site" };
    var focused = activeInFrame();
    var composer = adapter.findComposer({ element: focused, lastFocused: focused || lastFocused });
    if (!composer) return { ok: false, reason: "composer" };
    var plan = planFor(composer, adapter);
    if (plan.action !== "insert") return { ok: false, reason: plan.reason || "ignored" };
    var element = composer.element;
    var original = readComposerText(element);
    var signature = SMS.signatureFor(state, adapter.id);
    try {
      insertSignatureInto(adapter.id, element, plan.insertion);
    } catch (err) {
      try { replaceEditorText(element, original); } catch (restoreErr) {}
      return { ok: false, reason: "rejected" };
    }
    if (SMS.textMatchesPlan(readComposerText(element), original, plan.insertion) || await waitUntil(function () {
      return SMS.textMatchesPlan(readComposerText(element), original, plan.insertion);
    }, 8)) {
      markPresent(element, signature);
      showPlanWarning(plan);
      log("verify", { adapter: adapter.id, ok: true, restored: false, composer: composerHook(element) });
      return { ok: true };
    }
    replaceEditorText(element, original);
    toast("The signature was not added, because the editor would have replaced your text. The original post was kept.");
    log("verify", { adapter: adapter.id, ok: false, restored: true, composer: composerHook(element) });
    return { ok: false, reason: "rejected" };
  }

  function fieldBlob(element) {
    var placeholder = element instanceof HTMLTextAreaElement ? element.placeholder : "";
    return ((element.getAttribute && element.getAttribute("aria-label")) || "") + " " +
      ((element.getAttribute && element.getAttribute("placeholder")) || "") + " " +
      ((element.getAttribute && element.getAttribute("data-placeholder")) || "") + " " +
      placeholder + " " + ((element.getAttribute && element.getAttribute("name")) || "") + " " +
      ((element.getAttribute && element.getAttribute("data-testid")) || "");
  }

  function xComposer(element) {
    var testId = (element.getAttribute && element.getAttribute("data-testid")) || "";
    var root = testId.indexOf("tweetTextarea_") === 0 && testId.indexOf("dm") < 0 ? element : element.closest && element.closest("[data-testid^='tweetTextarea_']");
    if (!root || String(root.getAttribute("data-testid") || "").indexOf("dm") >= 0 || isSearch(root)) return null;
    if (root.isContentEditable) return root;
    var inner = root.querySelector && root.querySelector("[contenteditable='true'], [contenteditable='']");
    return inner && !isSearch(inner) ? inner : null;
  }

  function xRecord(element) {
    var reply = ((element.getAttribute("aria-label") || "").toLowerCase().indexOf("reply") >= 0) || !!(element.closest && element.closest("[data-testid='inline_reply_offscreen']"));
    return { element: element, isReply: reply, maxLength: 280, urlWeight: true, enterBehavior: "newline" };
  }

  register({
    id: "x",
    label: "X",
    hosts: ["x.com", "twitter.com"],
    findComposer: function (ctx) {
      var node = first(pathFrom(ctx.event, ctx.element || ctx.lastFocused), function (item) { return !!xComposer(item); });
      var box = node ? xComposer(node) : null;
      return box ? xRecord(box) : null;
    },
    findSubmit: function (ctx) {
      var button = first(pathFrom(ctx.event, ctx.element), function (item) {
        var testId = item.getAttribute && item.getAttribute("data-testid");
        return testId === "tweetButton" || testId === "tweetButtonInline";
      });
      if (!button || isDisabled(button)) return null;
      var scope = button.closest("[role='dialog'], form, article, section") || button.ownerDocument.body;
      var focused = ctx.lastFocused ? xComposer(ctx.lastFocused) : null;
      var box = focused && scope.contains(focused) ? focused : null;
      if (!box) {
        var areas = scope.querySelectorAll("[data-testid^='tweetTextarea_']");
        for (var i = 0; i < areas.length; i += 1) {
          var candidate = xComposer(areas[i]);
          if (candidate) { box = candidate; break; }
        }
      }
      return box ? { button: button, composer: xRecord(box) } : null;
    }
  });

  function nextdoorBlob(element) {
    return fieldBlob(element).toLowerCase();
  }

  function nextdoorReply(element) {
    return (element.getAttribute("data-testid") || "") === "comment-add-reply-input" || /comment|reply/.test(nextdoorBlob(element));
  }

  function nextdoorRich(element) {
    return element.getAttribute("data-slate-editor") != null || element.classList.contains("public-DraftEditor-content") || element.getAttribute("data-lexical-editor") === "true";
  }

  function nextdoorComposer(element, relaxed) {
    if (element instanceof HTMLTextAreaElement) {
      if (element.disabled || element.readOnly || isSearch(element)) return false;
      var blob = nextdoorBlob(element);
      if (blob.indexOf("search") >= 0) return false;
      return nextdoorReply(element) || /composer|post|share|story|neighbor|comment|reply/.test(blob) || !!relaxed;
    }
    if (!element.isContentEditable || isSearch(element) || nextdoorBlob(element).indexOf("message") >= 0) return false;
    return element.getAttribute("role") === "textbox" || nextdoorRich(element) || !!relaxed;
  }

  function nextdoorRecord(element) {
    var reply = nextdoorReply(element);
    return { element: element, isReply: reply, maxLength: 8192, urlWeight: false, enterBehavior: reply ? "submit" : "newline" };
  }

  function nextdoorButton(element) {
    if ((element.getAttribute("data-testid") || "") === "inline-composer-reply-button") return true;
    if (!isButton(element)) return false;
    var name = cleanLabel(accessibleName(element));
    if (exactSubmit(name)) return true;
    return /^next$/i.test(name) && !!(element.closest && element.closest("[role='dialog'], form, [data-testid*='composer' i]"));
  }

  register({
    id: "nextdoor",
    label: "Nextdoor",
    hosts: ["nextdoor.com"],
    findComposer: function (ctx) {
      var node = first(pathFrom(ctx.event, ctx.element || ctx.lastFocused), function (item) { return nextdoorComposer(item, false); });
      return node ? nextdoorRecord(node) : null;
    },
    findSubmit: function (ctx) {
      var button = first(pathFrom(ctx.event, ctx.element), nextdoorButton);
      if (!button || isDisabled(button)) return null;
      var box = nearestComposer(button, function (item) { return nextdoorComposer(item, true); }, ctx.lastFocused);
      if (!box) return null;
      var record = nextdoorRecord(box);
      var name = accessibleName(button).toLowerCase();
      if ((button.getAttribute("data-testid") || "") === "inline-composer-reply-button" || /reply|comment/.test(name)) {
        record.isReply = true;
        record.enterBehavior = "submit";
      }
      return { button: button, composer: record };
    }
  });

  function pickaxInline(element) {
    return !!(element.closest && element.closest(".px-inline-editor")) || (element.hasAttribute && element.hasAttribute("data-placeholder"));
  }

  function pickaxComposer(element, relaxed) {
    if (element.closest && element.closest("[data-sms-skip]") || isSearch(element)) return false;
    if (element.classList && element.classList.contains("mce-content-body") && element.isContentEditable) return true;
    var blob = fieldBlob(element).toLowerCase();
    if (element instanceof HTMLTextAreaElement) {
      if (element.disabled || element.readOnly) return false;
      if (/search|email|password/.test(blob)) return false;
      return /post|reply|comment|article|write|publish|caption/.test(blob) || !!relaxed;
    }
    if (!element.isContentEditable) return false;
    if (/message|search|email|password/.test(blob)) return false;
    return pickaxInline(element) || element.getAttribute("role") === "textbox" || element.getAttribute("data-lexical-editor") === "true" || element.getAttribute("data-slate-editor") != null || !!relaxed;
  }

  function pickaxRecord(element) {
    var blob = fieldBlob(element).toLowerCase();
    var reply = /reply|comment/.test(blob);
    var inline = pickaxInline(element);
    return { element: element, isReply: reply, maxLength: inline ? 1000 : null, urlWeight: false, enterBehavior: inline ? "submit" : "newline" };
  }

  register({
    id: "pickax",
    label: "Pickax",
    hosts: ["pickax.com", "pickax.app"],
    findComposer: function (ctx) {
      var node = first(pathFrom(ctx.event, ctx.element || ctx.lastFocused), function (item) { return pickaxComposer(item, false); });
      return node ? pickaxRecord(node) : null;
    },
    findSubmit: function (ctx) {
      var button = first(pathFrom(ctx.event, ctx.element), function (item) {
        if (!isButton(item)) return false;
        var name = cleanLabel(accessibleName(item));
        return exactSubmit(name) || /^(post anyways|update post)$/i.test(name);
      });
      if (!button || isDisabled(button)) return null;
      var box = nearestComposer(button, function (item) { return pickaxComposer(item, true); }, ctx.lastFocused);
      if (!box) return null;
      var record = pickaxRecord(box);
      if (/reply|comment/.test(accessibleName(button).toLowerCase())) record.isReply = true;
      return { button: button, composer: record };
    }
  });

  function facebookIgnored(element) {
    var host = location.hostname || "";
    var path = location.pathname || "";
    if (/(^|\.)messenger\.com$/.test(host)) return true;
    if (/^\/(messages|marketplace\/inbox|marketplace\/messages)(\/|$)/i.test(path)) return true;
    if (/^\/stories(\/|$)/i.test(path)) return true;
    if (!element) return false;
    var label = cleanLabel(element.getAttribute && element.getAttribute("aria-label")).toLowerCase();
    if (label === "message" || label.indexOf("message ") === 0 || label.indexOf("message to") === 0) return true;
    if (/\b(direct message|messenger|chat)\b/.test(label)) return true;
    if (element.closest && element.closest("[aria-label*='Messenger' i], [data-pagelet*='ChatTab' i], [aria-label*='Chat' i]")) return true;
    return false;
  }

  function facebookKind(element) {
    var box = editable(element) || element;
    if (!(box instanceof HTMLElement) || !box.isContentEditable) return "ignore";
    if (isSearch(box) || facebookIgnored(box)) return "ignore";
    var lexical = box.getAttribute("data-lexical-editor") === "true" || !!(box.querySelector && box.querySelector("[data-lexical-text='true']"));
    var textbox = box.getAttribute("role") === "textbox";
    if (!lexical && !textbox) return "ignore";
    var hint = ((box.getAttribute("aria-label") || "") + " " + (box.getAttribute("aria-placeholder") || "") + " " + (box.getAttribute("placeholder") || "")).toLowerCase();
    if (/comment|reply|answer|comentario|commentaire|commento|kommentar|回复|回覆|评论/.test(hint)) return "comment";
    if (/on your mind|create a (public )?post|write something|start a post|what are you thinking/.test(hint)) return "post";
    if (box.closest && box.closest("[aria-label*='comment' i], [data-testid*='comment' i], [data-pagelet*='Comment' i]")) return "comment";
    if (box.closest && box.closest("[role='article']")) return "comment";
    if (box.closest && box.closest("[role='dialog'], [data-pagelet*='Composer' i]")) return "post";
    if (lexical || textbox) return "unknown";
    return "ignore";
  }

  function facebookRecord(element, kind) {
    var reply = kind === "comment";
    return {
      element: element,
      isReply: reply,
      maxLength: reply ? 8000 : 63206,
      urlWeight: false,
      enterBehavior: reply ? "submit" : "newline"
    };
  }

  function facebookTool(name) {
    return /photo|video|gif|feeling|tag people|sticker|emoji|poll|live video|check in|life event|background|camera|music/.test(name);
  }

  function soleFacebookAction(button) {
    if (!isButton(button) || isDisabled(button)) return false;
    var name = cleanLabel(accessibleName(button)).toLowerCase();
    if (!name || facebookTool(name) || name.length > 24) return false;
    if (button.getAttribute("aria-haspopup")) return false;
    var cursor = button;
    for (var depth = 0; cursor && depth < 8; depth += 1) {
      var actions = [];
      var candidates = cursor.querySelectorAll ? cursor.querySelectorAll("button, [role='button'], input[type='submit']") : [];
      for (var i = 0; i < candidates.length; i += 1) {
        var item = candidates[i];
        var itemName = cleanLabel(accessibleName(item)).toLowerCase();
        if (!itemName || facebookTool(itemName) || item.getAttribute("aria-haspopup") || itemName.length > 24) continue;
        actions.push(item);
      }
      var hasComposer = false;
      var boxes = composersIn(cursor);
      for (var b = 0; b < boxes.length; b += 1) {
        if (facebookKind(boxes[b]) !== "ignore") hasComposer = true;
      }
      if (hasComposer && actions.length === 1 && (actions[0] === button || actions[0].contains(button))) return true;
      if (cursor === button.ownerDocument.body) break;
      cursor = cursor.parentElement;
    }
    return false;
  }

  register({
    id: "facebook",
    label: "Facebook",
    hosts: ["facebook.com"],
    findComposer: function (ctx) {
      var node = first(pathFrom(ctx.event, ctx.element || ctx.lastFocused), function (item) {
        var kind = facebookKind(item);
        return kind === "comment" || kind === "post";
      });
      if (!node) return null;
      var kind = facebookKind(node);
      if (kind !== "comment" && kind !== "post") return null;
      return facebookRecord(editable(node) || node, kind);
    },
    findSubmit: function (ctx) {
      var nodes = pathFrom(ctx.event, ctx.element);
      var button = first(nodes, function (item) {
        return isButton(item) && (phraseSubmit(accessibleName(item)) || exactSubmit(accessibleName(item)));
      });
      if (!button) {
        var clicked = first(nodes, isButton);
        if (clicked && soleFacebookAction(clicked)) button = clicked;
      }
      if (!button || isDisabled(button)) return null;
      var box = nearestComposer(button, function (item) { return facebookKind(item) !== "ignore"; }, ctx.lastFocused);
      if (!box) return null;
      var kind = facebookKind(box);
      if (kind === "ignore") return null;
      if (kind === "unknown") {
        var name = accessibleName(button).toLowerCase();
        kind = /comment|reply|answer/.test(name) ? "comment" : "post";
      }
      return { button: button, composer: facebookRecord(box, kind) };
    }
  });

  function truthIgnored(element) {
    var path = location.pathname || "";
    if (/^\/(conversations|messages|directs?|direct_messages|chats?)(\/|$)/i.test(path)) return true;
    if (!element) return false;
    var blob = fieldBlob(element).toLowerCase();
    if (/\b(direct message|private message|search|display name|bio|website)\b/.test(blob)) return true;
    if (element.closest && element.closest("[aria-label*='Direct message' i], [aria-label*='Conversation' i], [data-testid*='conversation' i]")) return true;
    return false;
  }

  function truthComposer(element, relaxed) {
    if (truthIgnored(element) || isSearch(element)) return false;
    var blob = fieldBlob(element).toLowerCase();
    if (/search|email|password|display name|bio|website/.test(blob)) return false;
    var region = element.closest && element.closest("[role='dialog'], [class*='compose' i], [data-testid*='compose' i], [aria-label*='compose' i], [aria-label*='Write' i]");
    if (element instanceof HTMLTextAreaElement) {
      if (element.disabled || element.readOnly) return false;
      if (/truth|post|reply|comment|what|compose|write/.test(blob) || region) return true;
      return !!relaxed;
    }
    if (!element.isContentEditable) return false;
    if (element.getAttribute("role") !== "textbox" && element.getAttribute("data-lexical-editor") !== "true") return false;
    return !/message|search|bio/.test(blob);
  }

  function truthCap(element) {
    if (!(element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement)) return null;
    var max = element.maxLength;
    if (typeof max === "number" && max > 0 && max < 100000) return max;
    return null;
  }

  function truthRecord(element, button) {
    var blob = (fieldBlob(element) + " " + (button ? accessibleName(button) : "")).toLowerCase();
    var reply = /reply|comment/.test(blob);
    return { element: element, isReply: reply, maxLength: truthCap(element), urlWeight: false, enterBehavior: "newline" };
  }

  register({
    id: "truthsocial",
    label: "Truth Social",
    hosts: ["truthsocial.com"],
    findComposer: function (ctx) {
      var node = first(pathFrom(ctx.event, ctx.element || ctx.lastFocused), function (item) { return truthComposer(item, false); });
      return node ? truthRecord(node, null) : null;
    },
    findSubmit: function (ctx) {
      var button = first(pathFrom(ctx.event, ctx.element), function (item) {
        if (!isButton(item)) return false;
        var name = cleanLabel(accessibleName(item));
        return exactSubmit(name) || phraseSubmit(name);
      });
      if (!button || isDisabled(button)) return null;
      var box = nearestComposer(button, function (item) { return truthComposer(item, true); }, ctx.lastFocused);
      if (!box || truthIgnored(box)) return null;
      return { button: button, composer: truthRecord(box, button) };
    }
  });

  function customComposer(element, relaxed) {
    if (element.closest && element.closest("[data-sms-skip]") || isSearch(element)) return false;
    if (element instanceof HTMLTextAreaElement) return !element.disabled && !element.readOnly;
    if (!element.isContentEditable) return false;
    return element.getAttribute("role") === "textbox" || element.getAttribute("data-lexical-editor") === "true" || element.classList.contains("mce-content-body") || element.getAttribute("aria-multiline") === "true" || !!relaxed;
  }

  function customAdapter(site) {
    return {
      id: site.id,
      label: site.label,
      hosts: [site.host],
      findComposer: function (ctx) {
        var node = first(pathFrom(ctx.event, ctx.element || ctx.lastFocused), function (item) { return customComposer(item, false); });
        if (!node) return null;
        var name = (fieldBlob(node) + " " + accessibleName(node)).toLowerCase();
        return {
          element: node,
          isReply: /reply|comment/.test(name),
          maxLength: site.maxLength,
          urlWeight: false,
          enterBehavior: site.enterSubmits ? "submit" : "newline"
        };
      },
      findSubmit: function (ctx) {
        var button = first(pathFrom(ctx.event, ctx.element), function (item) {
          if (item instanceof HTMLButtonElement && item.type === "submit") return true;
          return isButton(item) && exactSubmit(accessibleName(item));
        });
        if (!button || isDisabled(button)) return null;
        var box = nearestComposer(button, function (item) { return customComposer(item, true); }, ctx.lastFocused);
        if (!box) return null;
        var record = this.findComposer({ element: box, lastFocused: ctx.lastFocused });
        if (!record) return null;
        if (/reply|comment/.test(accessibleName(button).toLowerCase())) record.isReply = true;
        return { button: button, composer: record };
      }
    };
  }

  function start() {
    if (location.protocol === "chrome-extension:" || location.protocol === "moz-extension:") return;
    window.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("click", onClick, true);
    window.addEventListener("keydown", function (event) {
      if (state.toggleShortcutFallback && SMS.shortcutMatches(event, state.toggleShortcutFallback)) {
        event.preventDefault();
        event.stopPropagation();
        try { SMS.api().runtime.sendMessage({ type: "toggle-extension" }); } catch (err) {}
        return;
      }
      if (!__smsSkip(event)) onKeyDown(event);
    }, true);
    window.addEventListener("focusin", onFocusIn, true);
    boot = (async function () {
      try {
        state = await SMS.loadSettings();
      } catch (err) {
        console.error("[Social Media Signature] Could not read saved settings.", err);
        state = SMS.defaultSettings();
      }
      ready = true;
      log("startup", { adapter: (currentAdapter() || {}).id || "none" });
      try {
        SMS.api().storage.onChanged.addListener(function (changes, area) {
          if ((area === "sync" && changes[SMS.SETTINGS_KEY]) || (area === "local" && changes[SMS.LOCAL_SIGNATURES_KEY])) {
            SMS.loadSettings().then(function (next) { state = next; }).catch(function () {});
          }
        });
        SMS.api().runtime.onMessage.addListener(function (message, sender, respond) {
          if (message && message.type === "ping") {
            respond({ ok: true, adapter: (currentAdapter() || {}).id || null });
            return;
          }
          if (message && message.type === "insert-manual") {
            insertManual().then(respond);
            return true;
          }
          return undefined;
        });
      } catch (err) {
        console.error("[Social Media Signature] Could not subscribe to settings.", err);
      }
    })();
  }

  try { start(); } catch (err) {
    console.error("[Social Media Signature] Could not start.", err);
  }

  try {
    if (globalThis.__SMS_ALLOW_TEST__) {
      globalThis.__SMS_TEST__ = {
        getSite: SMS.getSite,
        normalizeSettings: SMS.normalizeSettings,
        planInsertion: SMS.planInsertion,
        listAdapters: function () { return adapters.map(function (item) { return item.id; }); },
        findAdapter: findAdapter,
        version: SMS.VERSION,
        shouldApply: SMS.shouldApply,
        signatureFor: SMS.signatureFor,
        textMatchesPlan: SMS.textMatchesPlan,
        insertRichText: insertRichText,
        readComposerText: readComposerText,
        insertSignatureInto: insertSignatureInto,
        replaceEditorText: replaceEditorText
      };
    }
  } catch (err) {}
})();
