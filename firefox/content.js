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
    if (/(^|\.)threads\.(net|com)$/.test(host) && /^\/(messages|direct|inbox)(\/|$)/i.test(path)) return true;
    if (/(^|\.)facebook\.com$/.test(host) && /^\/(messages|marketplace\/inbox|marketplace\/messages)(\/|$)/i.test(path)) return true;
    if (/(^|\.)truthsocial\.com$/.test(host) && /^\/(conversations|messages|directs?|direct_messages|chats?)(\/|$)/i.test(path)) return true;
    if (/(^|\.)instagram\.com$/.test(host) && /^\/direct(\/|$)/i.test(path)) return true;
    if (/(^|\.)tiktok\.com$/.test(host) && /^\/(messages)(\/|$)/i.test(path)) return true;
    if (/(^|\.)youtube\.com$/.test(host) && /^\/(live|gaming|channel\/[^/]+\/live)(\/|$)/i.test(path)) return true;
    if (/(^|\.)linkedin\.com$/.test(host) && /^\/(messaging)(\/|$)/i.test(path)) return true;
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

  /* Always-on diagnostics. Open DevTools (F12) on the page, pick the Console,
     type SMS in the filter box. Lines never contain the text of a post. */
  function diag(eventName, details) {
    var frame = "top";
    try {
      frame = window.top === window ? "top" : "sub";
    } catch (err) {
      frame = "sub";
    }
    var data = { version: SMS.VERSION, host: location.host, frame: frame };
    if (details) {
      for (var key in details) {
        if (Object.prototype.hasOwnProperty.call(details, key)) data[key] = details[key];
      }
    }
    var line = "[SMS] " + eventName + " " + JSON.stringify(data);
    try {
      console.info(line);
    } catch (err) {}
  }

  function textInfo(value) {
    var text = String(value || "");
    return { length: text.length, lines: text ? text.split("\n").length : 0 };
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

  function isUsableTextarea(element) {
    if (!(element instanceof HTMLTextAreaElement)) return false;
    if (element.disabled || element.readOnly) return false;
    if (element.getAttribute("aria-hidden") === "true") return false;
    if (element.getAttribute("tabindex") === "-1") return false;
    try {
      var style = element.ownerDocument.defaultView.getComputedStyle(element);
      if (style.display === "none" || style.visibility === "hidden") return false;
    } catch (err) {
      return false;
    }
    return true;
  }

  function editable(element) {
    if (!(element instanceof HTMLElement) || (element.closest && element.closest("[data-sms-skip]"))) return null;
    if (element instanceof HTMLTextAreaElement) return isUsableTextarea(element) ? element : null;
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
        if (isUsableTextarea(node)) found.push(node);
      } else if (node.isContentEditable) found.push(node);
    });
    return found;
  }

  function shadowHost(node) {
    var root = node && node.getRootNode ? node.getRootNode() : null;
    return root && root.host ? root.host : null;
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
      cursor = cursor.parentElement || shadowHost(cursor);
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

  function lexicalBlockText(block) {
    var tokens = [];
    (function walk(node) {
      for (var child = node.firstChild; child; child = child.nextSibling) {
        if (child.nodeType !== 1 || isDecorator(child)) continue;
        if (child.tagName === "BR") {
          tokens.push(null);
        } else if (child.getAttribute("data-lexical-text") === "true") {
          tokens.push(String(child.textContent || ""));
        } else {
          walk(child);
        }
      }
    })(block);
    if (!tokens.length) return String(block.innerText || block.textContent || "").replace(/\u00a0/g, " ").replace(/\n/g, "");
    if (tokens[tokens.length - 1] === null) tokens.pop();
    return tokens.map(function (token) { return token === null ? "\n" : token; }).join("").replace(/\u00a0/g, " ");
  }

  function readLexical(element) {
    var root = element.getAttribute && element.getAttribute("data-lexical-editor") === "true"
      ? element
      : (element.querySelector ? element.querySelector("[data-lexical-editor='true']") : null);
    var hasText = element.querySelector && element.querySelector("[data-lexical-text='true']");
    if (!root && !hasText) return null;
    var scope = root || element;
    var blocks = scope.querySelectorAll(":scope > p, :scope > div, :scope > li, :scope > h1, :scope > h2");
    if (!blocks.length) return lexicalBlockText(scope);
    var lines = [];
    blocks.forEach(function (block) {
      if (isDecorator(block)) return;
      lines.push(lexicalBlockText(block));
    });
    return lines.join("\n");
  }

  function isBlockNode(node) {
    return node.nodeType === 1 && /^(P|DIV|LI)$/.test(node.tagName);
  }

  function hasLooseText(element) {
    for (var i = 0; i < element.childNodes.length; i += 1) {
      var node = element.childNodes[i];
      if (isBlockNode(node)) continue;
      if (node.nodeType === 3 && String(node.nodeValue || "").replace(/[\u200b-\u200d\ufeff]/g, "").trim()) return true;
      if (node.nodeType === 1 && node.tagName !== "BR" && !isDecorator(node) && String(node.textContent || "").trim()) return true;
    }
    return false;
  }

  // Plain contenteditable boxes (YouTube, some comment widgets) keep the first
  // line as a bare text node and later lines as divs. Read both kinds in order.
  function readMixedBlocks(element) {
    var lines = [];
    var run = null;
    function flush() {
      if (run !== null) lines.push(run);
      run = null;
    }
    for (var i = 0; i < element.childNodes.length; i += 1) {
      var node = element.childNodes[i];
      if (isBlockNode(node)) {
        flush();
        if (isDecorator(node)) continue;
        lines.push(String(node.innerText || node.textContent || "").replace(/\u00a0/g, " ").replace(/\n/g, ""));
      } else if (node.nodeType === 3) {
        run = (run || "") + String(node.nodeValue || "").replace(/\u00a0/g, " ");
      } else if (node.nodeType === 1 && node.tagName === "BR") {
        if (run === null) run = "";
        flush();
      } else if (node.nodeType === 1 && !isDecorator(node)) {
        run = (run || "") + String(node.textContent || "").replace(/\u00a0/g, " ");
      }
    }
    flush();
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
    if (blocks.length && hasLooseText(element)) return stripPlaceholder(element, readMixedBlocks(element));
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
    try { doc.dispatchEvent(new Event("selectionchange")); } catch (err) {}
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

  function caretCollapsedAtEnd(element) {
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      element.focus();
      try {
        var start = element.selectionStart;
        var end = element.selectionEnd;
        return start != null && start === end && start === element.value.length;
      } catch (err) {
        return false;
      }
    }
    if (!placeCaretAtEnd(element)) return false;
    var view = element.ownerDocument.defaultView || window;
    var selection = view.getSelection && view.getSelection();
    if (!selection || !selection.isCollapsed || selection.rangeCount === 0) return false;
    var anchor = selection.anchorNode;
    return !!(anchor && (anchor === element || element.contains(anchor)));
  }

  var FAIL_SAFE_TOAST = "The signature cannot go in safely. Your text stays as you wrote it.";

  function insertRichText(element, text) {
    if (!caretCollapsedAtEnd(element)) return false;
    var parts = String(text || "").split("\n");
    for (var i = 0; i < parts.length; i += 1) {
      if (i > 0) insertBreak(element);
      if (parts[i]) insertTextChunk(element, parts[i]);
    }
    return true;
  }

  function setNativeValue(element, value) {
    var proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    var descriptor = Object.getOwnPropertyDescriptor(proto, "value");
    /* Leave any React value tracker alone: it must still hold the previous value,
       or React sees no change and ignores the input event (page world only; an
       extension's isolated world cannot see the tracker). */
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
    if (!caretCollapsedAtEnd(element)) return false;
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

  function originalTextIntact(actual, original) {
    var got = squashText(actual);
    var orig = squashText(original);
    if (!orig) return true;
    return got.indexOf(orig) >= 0;
  }

  function editorKind(element) {
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) return "field";
    var hasLexical = element.getAttribute && (element.getAttribute("data-lexical-editor") === "true" || element.querySelector("[data-lexical-text='true']"));
    if (hasLexical) return "lexical";
    var draft = (element.classList && element.classList.contains("public-DraftEditor-content")) || (element.querySelector && element.querySelector(".public-DraftEditor-content, [data-block='true']"));
    if (draft) return "draft";
    return "other";
  }

  /* X, TikTok (Draft.js) and Facebook (Lexical) are never given a native
     execCommand line break: in a real browser that call replaces the user's
     text in these editors. Their lines are typed with insertText, and each
     break is a synthetic Shift+Enter key press, which both editors handle
     themselves. A plain-text paste at a collapsed end caret is the only
     fallback. */
  function strategyOrder(element) {
    var kind = editorKind(element);
    if (kind === "draft") return ["paste", "lines"];
    if (kind === "lexical") return ["lines", "paste"];
    return ["type", "paste"];
  }

  function runSyncStrategy(name, element, text) {
    if (name === "paste") return plainTextPaste(element, text);
    if (name === "type") return insertRichText(element, text);
    return false;
  }

  async function waitFor(test, maxMs) {
    var started = Date.now();
    while (true) {
      if (test()) return true;
      if (Date.now() - started >= maxMs) return false;
      await sleep(40);
    }
  }

  function lineCount(element) {
    return readComposerText(element).split("\n").length;
  }

  function breakCount(element) {
    return element.querySelectorAll ? element.querySelectorAll("br, p").length : 0;
  }

  function shiftEnter(element) {
    var init = { key: "Enter", code: "Enter", keyCode: 13, which: 13, shiftKey: true, bubbles: true, cancelable: true, composed: true };
    var down = new KeyboardEvent("keydown", init);
    down.__smsBypass = true;
    element.dispatchEvent(down);
    var up = new KeyboardEvent("keyup", init);
    up.__smsBypass = true;
    element.dispatchEvent(up);
  }

  var BREAK_METHODS = ["linebreak", "paragraph", "shift-enter"];

  function doBreak(element, method) {
    var doc = element.ownerDocument;
    if (method === "shift-enter") {
      shiftEnter(element);
      return;
    }
    try { doc.execCommand(method === "linebreak" ? "insertLineBreak" : "insertParagraph", false); } catch (err) {}
  }

  /* One verified line break: try each method until the editor reports one
     more line. Returns the method that worked, or null. */
  async function verifiedBreak(element, preferred) {
    var kind = editorKind(element);
    var order = (kind === "draft" || kind === "lexical") ? ["shift-enter"]
      : (preferred ? [preferred].concat(BREAK_METHODS.filter(function (name) { return name !== preferred; })) : BREAK_METHODS);
    for (var i = 0; i < order.length; i += 1) {
      var beforeLines = lineCount(element);
      var beforeBreaks = breakCount(element);
      doBreak(element, order[i]);
      if (await waitFor(function () { return lineCount(element) > beforeLines || breakCount(element) > beforeBreaks; }, 700)) return order[i];
    }
    return null;
  }

  async function typeLines(element, text) {
    if (!caretCollapsedAtEnd(element)) return false;
    await nextFrame();
    await nextFrame();
    var parts = String(text || "").split("\n");
    var method = null;
    var baseline = readComposerText(element);
    for (var i = 0; i < parts.length; i += 1) {
      if (i > 0) {
        method = await verifiedBreak(element, method);
        if (!method) {
          diag("lines-break-failed", { line: i, of: parts.length, composer: composerHook(element) });
          return false;
        }
        if (!originalTextIntact(readComposerText(element), baseline)) {
          diag("lines-damaged", { line: i, of: parts.length, composer: composerHook(element) });
          return false;
        }
      }
      var chunk = parts[i];
      if (!chunk) continue;
      insertTextChunk(element, chunk);
      var wanted = squashText(chunk);
      var landed = await waitFor(function () { return squashText(readComposerText(element)).endsWith(wanted); }, 1500);
      if (!landed) {
        diag("lines-text-failed", { line: i, of: parts.length, composer: composerHook(element) });
        return false;
      }
      if (!originalTextIntact(readComposerText(element), baseline)) {
        diag("lines-damaged", { line: i, of: parts.length, composer: composerHook(element) });
        return false;
      }
    }
    return true;
  }

  function squashText(value) {
    return String(value || "").replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\u00a0/g, " ").replace(/\s+/g, "");
  }

  async function runStrategy(name, element, text) {
    if (name === "lines") return typeLines(element, text);
    if (name === "paste") {
      await nextFrame();
      await nextFrame();
      return plainTextPaste(element, text);
    }
    return insertRichText(element, text);
  }

  /* Sync first attempt for editors that settle at once. Lexical is never
     typed in synchronously because its breaks need checking, so it returns
     null and the async path does the work. */
  function insertSignatureInto(siteId, element, text) {
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      insertIntoField(element, text);
      return "field";
    }
    var first = strategyOrder(element)[0];
    if (first === "lines") return null;
    if (!runSyncStrategy(first, element, text)) return null;
    return first;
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
    void element;
    void text;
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
    if (!SMS.shouldApply(state, adapter.id, !!composer.isReply)) {
      var when = SMS.resolveApplyWhen(state, adapter.id);
      var why = state.globalEnabled === false ? "extension-off" : when === "off" ? "site-off" : !composer.isReply ? "not-a-reply" : "site-off";
      return { action: "ignore", reason: why, applyWhen: when };
    }
    var gaveUp = giveUp.get(composer.element);
    if (gaveUp && Date.now() - gaveUp < 60000) return { action: "skip", reason: "gave-up" };
    var signature = SMS.signatureFor(state, adapter.id);
    var body = readComposerText(composer.element);
    var stamp = recent.get(composer.element);
    if (stamp && Date.now() - stamp.at < 1500 && stamp.signature === signature &&
        SMS.linkGuard(body, signature, collectLinkHrefs(composer.element)).action === "allow") {
      return { action: "skip", reason: "already-present" };
    }
    return SMS.planInsertion({
      body: body,
      signature: signature,
      separator: state.separator,
      customSeparator: state.customSeparator,
      maxLength: composer.maxLength,
      lengthPolicy: state.lengthPolicy,
      count: function (value) { return SMS.countLength(value, !!composer.urlWeight); },
      extraUrls: collectLinkHrefs(composer.element)
    });
  }


  /* ---- Link guard wiring (1.4.4) ----
     shared.js decides; this part only reads the composer, hands over link
     hrefs the editor splits across elements, and takes a signature back
     out when a foreign link shows up after it. The user's own text and
     media are never touched: image removal only runs on a picture this
     extension attached itself (an imgMarks entry in "attached" state). */
  function collectLinkHrefs(element) {
    var hrefs = [];
    try {
      if (!element || !element.querySelectorAll) return hrefs;
      element.querySelectorAll("a[href]").forEach(function (anchor) {
        var href = anchor.getAttribute("href") || "";
        var shown = String(anchor.textContent || "").trim();
        if (/^[@#]/.test(shown)) return;
        if (/^(https?:)?\/\//i.test(href)) hrefs.push(href);
      });
    } catch (err) {}
    return hrefs;
  }

  function foreignGuardFor(composer, adapter) {
    var signature = SMS.signatureFor(state, adapter.id);
    return SMS.linkGuard(readComposerText(composer.element), signature, collectLinkHrefs(composer.element));
  }

  function signatureImageMark(adapter, element) {
    try {
      var scope = xScopeFor(adapter.id, element);
      var mark = imgMarkFor(element, scope);
      return mark && mark.state === "attached" ? { mark: mark, scope: scope } : null;
    } catch (err) {
      return null;
    }
  }

  async function removeSignatureImage(adapter, element) {
    var found = signatureImageMark(adapter, element);
    if (!found) return true;
    var scope = found.scope;
    var hasMedia = function () {
      return adapter.id === "x" ? xHasMedia(scope, element) : imgHasMedia(scope);
    };
    if (!hasMedia()) { found.mark.state = "removed"; return true; }
    var button = scope && scope.querySelector
      ? scope.querySelector("[data-testid='removeMedia'], [aria-label*='Remove media' i], [aria-label*='Remove photo' i], [aria-label*='Remove image' i], [aria-label*='Remove attachment' i]")
      : null;
    if (!button) return false;
    try { button.click(); } catch (err) { return false; }
    var until = Date.now() + 1500;
    while (Date.now() < until && hasMedia()) await sleep(80);
    if (!hasMedia()) { found.mark.state = "removed-by-link"; return true; }
    return false;
  }

  /* Select the last count rendered characters of a contenteditable, walking
     text nodes backwards, so only the signature suffix is deleted and the
     editor keeps the user's own formatting and entities. */
  function selectTextSuffix(element, count) {
    var doc = element.ownerDocument;
    var view = doc.defaultView || window;
    if (!doc.createTreeWalker || !view.getSelection) return false;
    var nodes = [];
    var walker = doc.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      var parent = walker.currentNode.parentElement;
      if (parent && !isDecorator(parent)) nodes.push(walker.currentNode);
    }
    var remaining = count;
    var startNode = null;
    var startOffset = 0;
    for (var i = nodes.length - 1; i >= 0 && remaining > 0; i -= 1) {
      var value = String(nodes[i].nodeValue || "");
      var take = Math.min(remaining, value.length);
      remaining -= take;
      startNode = nodes[i];
      startOffset = value.length - take;
    }
    if (!startNode || remaining > 0 || !nodes.length) return false;
    var range = doc.createRange();
    range.setStart(startNode, startOffset);
    var last = nodes[nodes.length - 1];
    range.setEnd(last, String(last.nodeValue || "").length);
    var selection = view.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  }

  function signatureGone(element, cleaned, signature) {
    var now = readComposerText(element);
    if (SMS.stripSignature(now, signature).removed) return false;
    return squashText(now) === squashText(cleaned);
  }

  async function removeSignatureText(element, cleaned, signature) {
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      setNativeValue(element, cleaned);
      return signatureGone(element, cleaned, signature);
    }
    var current = readComposerText(element);
    element.focus();
    /* Targeted suffix delete first: the rendered draft is the cleaned text
       plus the signature, so delete exactly that many rendered characters.
       Block breaks read as newlines but hold no text characters, so count
       only what sits in text nodes. */
    if (current.indexOf(cleaned) === 0 && current.length > cleaned.length) {
      var suffix = current.slice(cleaned.length);
      var chars = suffix.replace(/\n/g, "").length;
      if (chars > 0 && selectTextSuffix(element, chars)) {
        var deleted = false;
        try { deleted = document.execCommand("delete"); } catch (err) {}
        if (!deleted) dispatchInput(element, "deleteContentBackward", null);
        await sleep(60);
        if (signatureGone(element, cleaned, signature)) return true;
      }
    }
    /* Fallback: rewrite the whole draft with the cleaned text through the
       same paste path insertion uses, then verify word for word. */
    try {
      selectAll(element);
      if (cleaned) insertTextChunk(element, cleaned);
      else { try { document.execCommand("delete"); } catch (err3) {} }
      await sleep(60);
      if (signatureGone(element, cleaned, signature)) return true;
    } catch (err) {}
    if (editorKind(element) === "other") {
      try { element.textContent = cleaned; } catch (err2) {}
      dispatchInput(element, "insertText", null);
      await sleep(60);
      return signatureGone(element, cleaned, signature);
    }
    return signatureGone(element, cleaned, signature);
  }

  var linkGuardBusy = new WeakSet();
  var foreignReplay = new WeakMap();

  async function stripSignatureForForeignLink(adapter, composer) {
    var element = composer.element;
    if (linkGuardBusy.has(element)) return false;
    var guard = foreignGuardFor(composer, adapter);
    if (guard.action === "allow") return true;
    if (guard.action === "suppress") {
      /* No signature text to take out, but a signature picture from an
         earlier manual insert or early attach still comes back. */
      return removeSignatureImage(adapter, element);
    }
    linkGuardBusy.add(element);
    try {
      var signature = SMS.signatureFor(state, adapter.id);
      var textOk = await removeSignatureText(element, guard.cleanedBody, signature);
      var imageOk = await removeSignatureImage(adapter, element);
      recent.delete(element);
      diag("link-guard", { adapter: adapter.id, outcome: textOk && imageOk ? "signature-removed" : "removal-incomplete", textOk: textOk, imageOk: imageOk, foreign: guard.foreign.length });
      return textOk && imageOk;
    } catch (err) {
      diag("link-guard-error", { adapter: adapter.id, message: String(err && err.message || err) });
      return false;
    } finally {
      linkGuardBusy.delete(element);
    }
  }

  /* Live watch: a link typed or pasted after the signature is already in
     the draft takes the signature back out right away, so the other site's
     preview card is the one that shows. Deleting the link before sending
     needs no undo here: the next submit signs as usual. */
  var linkGuardTimers = new WeakMap();

  function onDraftInput(event) {
    try {
      if (!ready || disposed) return;
      var adapter = currentAdapter();
      if (!adapter) return;
      var target = event.target;
      if (!(target instanceof HTMLElement)) return;
      var composer = adapter.findComposer({ event: event, element: target, lastFocused: target });
      if (!composer || !composer.element || !composer.isReply) return;
      if (!SMS.shouldApply(state, adapter.id, true)) return;
      var element = composer.element;
      /* Cheap pre-check so ordinary typing costs one text read: the watcher
         only matters when the signature text or a signature picture is
         already in the draft. Suppression alone is a submit-time decision. */
      var sigText = SMS.signatureFor(state, adapter.id);
      var sigInDraft = sigText && squashText(readComposerText(element)).indexOf(squashText(sigText)) >= 0;
      if (!sigInDraft && !signatureImageMark(adapter, element)) return;
      var old = linkGuardTimers.get(element);
      if (old) window.clearTimeout(old);
      linkGuardTimers.set(element, window.setTimeout(function () {
        linkGuardTimers.delete(element);
        if (!element.isConnected || linkGuardBusy.has(element)) return;
        var guard = foreignGuardFor(composer, adapter);
        if (guard.action === "remove-signature") stripSignatureForForeignLink(adapter, composer);
      }, 350));
    } catch (err) {}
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
    var pointer = { bubbles: true, cancelable: true, composed: true, view: view, button: 0, pointerId: 1, pointerType: "mouse" };
    var sequence = [
      new PointerEvent("pointerdown", pointer),
      new MouseEvent("mousedown", base),
      new PointerEvent("pointerup", pointer),
      new MouseEvent("mouseup", base),
      new MouseEvent("click", base)
    ];
    for (var i = 0; i < sequence.length; i += 1) {
      sequence[i].__smsBypass = true;
      button.dispatchEvent(sequence[i]);
    }
  }

  function sleep(ms) {
    return new Promise(function (resolve) { window.setTimeout(resolve, ms); });
  }

  function renderedText(element) {
    if (!element || element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) return null;
    var raw = element.innerText;
    if (typeof raw !== "string") return null;
    return raw.replace(/\u00a0/g, " ").replace(/\r\n/g, "\n").replace(/\n+$/g, "");
  }

  /* The editor's own structure is read first. If its line breaks do not
     match the plan, the browser's rendered text gets a second chance. */
  function verdictFor(element, original, insertion, signature) {
    var verdict = SMS.judgeInsertion(readComposerText(element), original, insertion, signature);
    if (verdict === "match") return verdict;
    var rendered = renderedText(element);
    if (rendered != null && SMS.judgeInsertion(rendered, original, insertion, signature) === "match") return "match";
    return verdict;
  }

  /* Wait for an editor to finish re-rendering. Returns as soon as the text
     matches the plan. If nothing changed for a while it reports "unchanged".
     If the text changed but is not what we planned, it waits until the text
     holds still before it gives a verdict. */
  async function settle(element, original, insertion, signature, maxMs) {
    var started = Date.now();
    var last = null;
    var steady = 0;
    while (true) {
      var now = readComposerText(element);
      var verdict = verdictFor(element, original, insertion, signature);
      if (verdict === "match") return { verdict: verdict, text: now };
      steady = now === last ? steady + 1 : 0;
      last = now;
      var elapsed = Date.now() - started;
      if (verdict === "unchanged" && elapsed >= Math.min(maxMs, 450)) return { verdict: verdict, text: now };
      if (verdict !== "unchanged" && steady >= 12 && elapsed >= 600) return { verdict: verdict, text: now };
      if (elapsed >= maxMs) return { verdict: verdict, text: now };
      await sleep(40);
    }
  }

  function rewriteUserOriginal(element, original) {
    if (!element) return false;
    var text = original == null ? "" : String(original);
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      setNativeValue(element, text);
      return originalTextIntact(readComposerText(element), original);
    }
    if (element.isContentEditable && editorKind(element) === "other") {
      try { element.textContent = text; } catch (err) { return false; }
      return originalTextIntact(readComposerText(element), original);
    }
    return originalTextIntact(readComposerText(element), original);
  }

  async function verifyAndRepair(adapter, element, original, insertion, signature, tried) {
    var remaining = strategyOrder(element).filter(function (name) { return tried.indexOf(name) < 0; });
    var result = tried.length
      ? await settle(element, original, insertion, signature, 3000)
      : { verdict: "unchanged", text: readComposerText(element) };
    while (result.verdict === "unchanged" && remaining.length) {
      var next = remaining.shift();
      tried.push(next);
      diag("insert", { adapter: adapter.id, strategy: next, editor: editorKind(element), composer: composerHook(element) });
      try {
        await runStrategy(next, element, insertion);
      } catch (err) {
        diag("insert-error", { adapter: adapter.id, strategy: next, message: String(err && err.message || err) });
        break;
      }
      if (!originalTextIntact(readComposerText(element), original)) rewriteUserOriginal(element, original);
      await nextFrame();
      await nextFrame();
      result = await settle(element, original, insertion, signature, 3000);
    }
    return result;
  }

  function collapseCaret(element) {
    try {
      if (!(element instanceof HTMLTextAreaElement) && !(element instanceof HTMLInputElement)) placeCaretAtEnd(element);
    } catch (err) {}
  }

  async function restoreOriginal(element, original) {
    var held = SMS.judgeInsertion(readComposerText(element), original, "", "");
    return held === "match" || held === "unchanged" || originalTextIntact(readComposerText(element), original);
  }

  function structure(element) {
    var parts = [];
    var scope = element;
    var root = element.querySelector ? element.querySelector("[data-lexical-editor='true']") : null;
    if (root) scope = root;
    var kids = scope.children ? Array.prototype.slice.call(scope.children, 0, 12) : [];
    kids.forEach(function (kid) {
      var inner = Array.prototype.slice.call(kid.children || [], 0, 6).map(function (item) { return item.tagName.toLowerCase(); });
      parts.push(kid.tagName.toLowerCase() + "[" + inner.join(",") + "]");
    });
    return parts.join(" ");
  }

  async function finishLater(adapter, button, element, original, insertion, signature, plan, proceed, tried) {
    arm(button);
    try {
      var result = await verifyAndRepair(adapter, element, original, insertion, signature, tried || []);
      var guard = {
        adapter: adapter.id,
        verdict: result.verdict,
        tried: (tried || []).join(","),
        original: textInfo(original),
        now: textInfo(result.text),
        composer: composerHook(element),
        button: buttonHook(button)
      };
      if (result.verdict === "match" && originalTextIntact(result.text, original)) {
        markPresent(element, signature);
        showPlanWarning(plan);
        collapseCaret(element);
        diag("guard", Object.assign({ outcome: "signed" }, guard));
        log("verify", { adapter: adapter.id, ok: true, restored: false, composer: composerHook(element), button: buttonHook(button) });
        proceed();
        return;
      }
      if (result.verdict === "flat") {
        guard.structure = structure(element);
        toast("The signature goes in without its line breaks, so the post is not sent. Fix the lines, or press Post again to send it as it is.");
        giveUp.set(element, Date.now());
        diag("guard", Object.assign({ outcome: "blocked-flat" }, guard));
        log("verify", { adapter: adapter.id, ok: false, restored: false, composer: composerHook(element), button: buttonHook(button) });
        return;
      }
      guard.structure = structure(element);
      var nowText = readComposerText(element);
      guard.intact = originalTextIntact(nowText, original);
      var restored = false;
      if (!guard.intact) {
        restored = rewriteUserOriginal(element, original);
        guard.restored = restored;
        guard.after = textInfo(readComposerText(element));
        if (!restored) {
          diag("guard", Object.assign({ outcome: "blocked-restore-failed" }, guard));
          toast("The post stops because your text cannot be restored safely.");
          log("verify", { adapter: adapter.id, ok: false, restored: false, composer: composerHook(element), button: buttonHook(button) });
          return;
        }
        diag("guard", Object.assign({ outcome: "restored-unsigned" }, guard));
        toast("The signature is not added. Your reply is back and sends as you wrote it.");
      } else if (result.verdict !== "unchanged") {
        giveUp.set(element, Date.now());
        diag("guard", Object.assign({ outcome: "blocked-partial", verdict: result.verdict }, guard));
        toast("The signature does not go in cleanly. Your text stays as you wrote it and the post is not sent. Press Post again to send it as it is.");
        log("verify", { adapter: adapter.id, ok: false, restored: false, composer: composerHook(element), button: buttonHook(button) });
        return;
      } else {
        diag("guard", Object.assign({ outcome: "fail-safe-unsigned", verdict: result.verdict }, guard));
        toast(FAIL_SAFE_TOAST);
      }
      log("verify", { adapter: adapter.id, ok: false, restored: restored, composer: composerHook(element), button: buttonHook(button) });
      proceed();
    } finally {
      disarm(button);
    }
  }

  function refindButton(old, element) {
    if (old && old.isConnected) return old;
    var name = cleanLabel(accessibleName(old)).toLowerCase();
    var cursor = element;
    for (var depth = 0; cursor && depth < 14; depth += 1) {
      var found = cursor.querySelectorAll ? cursor.querySelectorAll("[role='button'], button") : [];
      for (var i = 0; i < found.length; i += 1) {
        if (cleanLabel(accessibleName(found[i])).toLowerCase() === name) return found[i];
      }
      cursor = cursor.parentElement;
    }
    return null;
  }

  /* Press the button again once the editor has committed the signature.
     The page may have swapped the button while the editor re-rendered, so
     it is looked up again, and a disabled button is waited for. One retry
     is made only if the composer still holds the signed text afterwards. */
  async function replayClick(button, element) {
    await nextFrame();
    await nextFrame();
    var target = refindButton(button, element);
    var until = Date.now() + 1500;
    while (target && isDisabled(target) && Date.now() < until) {
      await sleep(50);
      target = refindButton(target, element);
    }
    if (!target && /(^|\.)facebook\.com$/.test(location.hostname || "")) target = fbLiveButton(button, element);
    if (!target) {
      diag("replay-failed", { reason: "no-button" });
      toast("The signature is in. Press the button to send.");
      return;
    }
    trustedClick(target);
    diag("replay", { button: buttonHook(target) });
  }

  /* Sites such as Instagram, LinkedIn, Nextdoor and Truth Social redraw the
     button as soon as the signature goes in, so the browser never delivers
     the user's click to the new button and a second press was needed. After a
     signed press this watches for the click. If none reached a button, and
     the signed text is still in the composer, the press is repeated once. */
  var lostWatch = new WeakSet();

  function watchLostClick(adapter, button, element, signature) {
    if (!button || !element || lostWatch.has(element)) return;
    lostWatch.add(element);
    var name = cleanLabel(accessibleName(button)).toLowerCase();
    var clicked = false;
    var done = false;
    var upTimer = 0;
    var capTimer = 0;
    function seen(ev) {
      if (ev.__smsBypass) return;
      var path = ev.composedPath ? ev.composedPath() : [];
      for (var i = 0; i < path.length; i += 1) {
        var node = path[i];
        if (node === button) { clicked = true; return; }
        if (node && node.getAttribute && isButton(node) && name && cleanLabel(accessibleName(node)).toLowerCase() === name) { clicked = true; return; }
      }
    }
    function onUp() {
      if (upTimer) return;
      upTimer = window.setTimeout(finish, 350);
    }
    function finish() {
      if (done) return;
      done = true;
      window.clearTimeout(upTimer);
      window.clearTimeout(capTimer);
      window.removeEventListener("click", seen, true);
      window.removeEventListener("pointerup", onUp, true);
      lostWatch.delete(element);
      if (clicked || disposed || !element.isConnected) return;
      var now = readComposerText(element);
      var sig = squashText(signature);
      var squashed = squashText(now);
      if (!sig || !squashed.endsWith(sig) || squashed.split(sig).length !== 2) return;
      diag("lost-click", { adapter: adapter.id, button: buttonHook(button) });
      replayClick(button, element);
    }
    window.addEventListener("click", seen, true);
    window.addEventListener("pointerup", onUp, true);
    capTimer = window.setTimeout(finish, 2500);
  }

  var giveUp = new WeakMap();

  function makeProceed(event, viaKeyboard, element, button) {
    return function () {
      var relink = { composer: { element: element }, button: button };
      xRelinkMatch(relink);
      element = relink.composer.element;
      button = relink.button;
      xReminderArm({ composer: { element: element }, button: button }, event, viaKeyboard);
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
      } else if (button && button !== element) {
        replayClick(button, element);
      }
    };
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
      if (!viaKeyboard) {
        var pressed = first(pathFrom(event, event.target), isButton);
        if (pressed && phraseSubmit(cleanLabel(accessibleName(pressed)))) {
          diag("submit-nomatch", { adapter: adapter.id, event: event.type, button: buttonHook(pressed), lastFocused: composerHook(editable(lastFocused)), ready: ready });
        }
      }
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
    diag("submit", {
      adapter: adapter.id,
      event: event.type,
      decision: plan.action,
      reason: plan.reason,
      isReply: !!match.composer.isReply,
      applyWhen: SMS.resolveApplyWhen(state, adapter.id),
      globalEnabled: state.globalEnabled !== false,
      signatureLength: SMS.signatureFor(state, adapter.id).length,
      editor: editorKind(match.composer.element),
      composer: composerHook(match.composer.element),
      button: buttonHook(match.button),
      body: textInfo(readComposerText(match.composer.element))
    });
    if (plan.action === "remove-signature" || plan.reason === "foreign-link") {
      /* Foreign link in the draft: add nothing, take back any signature
         text/image already in, then release the user's own submit once.
         The replay carries a short bypass so it is not held a second time. */
      var replayedAt = foreignReplay.get(match.composer.element);
      if (replayedAt && Date.now() - replayedAt < 3000) return;
      if (plan.action !== "remove-signature" && !signatureImageMark(adapter, match.composer.element)) return;
      event.preventDefault();
      event.stopPropagation();
      arm(match.button);
      var proceedForeign = makeProceed(event, viaKeyboard, match.composer.element, match.button);
      stripSignatureForForeignLink(adapter, match.composer).then(function (ok) {
        disarm(match.button);
        if (ok) {
          foreignReplay.set(match.composer.element, Date.now());
          proceedForeign();
        } else {
          toast("The signature stays in this draft because it does not come out cleanly. Take it out by hand, then press Post again. Your link and your text stay as they are.");
        }
      });
      return;
    }
    if (plan.action !== "insert") {
      showPlanWarning(plan);
      if (plan.reason === "already-present") {
        fbAttachBeforeSubmit(adapter, match.composer).then(function () {
          return imgAttach(adapter, match.composer, viaKeyboard ? null : match.button, event, viaKeyboard, readComposerText(match.composer.element));
        }).then(function (held) {
          if (held) imgReplay(event, viaKeyboard, match);
          else if (event && adapter.id === "x") xReminderArm(match, event, viaKeyboard);
        });
      }
      return;
    }
    var element = match.composer.element;
    var original = readComposerText(element);
    var signature = SMS.signatureFor(state, adapter.id);
    var tried = [];
    var threw = false;
    var imgSyncHold = false;
    if (IMGAPI && IMGAPI.imageFor(state, images, adapter.id) && match.composer.isReply && SMS.shouldApply(state, adapter.id, true) && editorKind(element) !== "lexical") {
      event.preventDefault();
      event.stopPropagation();
      arm(match.button);
      imgSyncHold = true;
    }
    if (editorKind(element) === "lexical") {
      event.preventDefault();
      event.stopPropagation();
      var lexProceed = makeProceed(event, viaKeyboard, element, match.button);
      finishLater(adapter, match.button, element, original, plan.insertion, signature, plan, function () {
        fbAttachBeforeSubmit(adapter, match.composer).then(function () {
          return imgAttach(adapter, match.composer, match.button, null, viaKeyboard, readComposerText(element).trim() ? readComposerText(element) : original + plan.insertion);
        }).then(lexProceed, lexProceed);
      }, tried);
      return;
    }
    try {
      var used = insertSignatureInto(adapter.id, element, plan.insertion);
      if (used) tried.push(used);
    } catch (err) {
      threw = true;
      diag("insert-error", { adapter: adapter.id, message: String(err && err.message || err) });
      console.error("[Social Media Signature] Could not insert the signature.", err);
    }
    if (!threw && verdictFor(element, original, plan.insertion, signature) === "match" && originalTextIntact(readComposerText(element), original)) {
      markPresent(element, signature);
      showPlanWarning(plan);
      diag("guard", { adapter: adapter.id, outcome: "signed", sync: true, tried: tried.join(",") });
      log("verify", { adapter: adapter.id, ok: true, restored: false, composer: composerHook(element), button: buttonHook(match.button) });
      if (imgSyncHold) {
        fbAttachBeforeSubmit(adapter, match.composer).then(function () {
          return imgAttach(adapter, match.composer, match.button, null, viaKeyboard, readComposerText(element).trim() ? readComposerText(element) : original + plan.insertion);
        }).then(function () {
          disarm(match.button);
          imgReplay(event, viaKeyboard, match);
        });
        return;
      }
      if (!viaKeyboard) watchLostClick(adapter, match.button, element, signature);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    var laterProceed = makeProceed(event, viaKeyboard, element, match.button);
    finishLater(adapter, match.button, element, original, plan.insertion, signature, plan, function () {
      fbAttachBeforeSubmit(adapter, match.composer).then(function () {
        return imgAttach(adapter, match.composer, match.button, null, viaKeyboard, readComposerText(element).trim() ? readComposerText(element) : original + plan.insertion);
      }).then(laterProceed, laterProceed);
    }, tried);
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
    var target = event.composedPath && event.composedPath().length ? event.composedPath()[0] : event.target;
    var box = editable(target instanceof HTMLElement ? target : null);
    if (box) {
      lastFocused = box;
      if (/(^|\.)(x|twitter)\.com$/.test(location.hostname || "")) xNoteFocus(box);
      if (/(^|\.)threads\.(net|com)$/.test(location.hostname || "")) threadsNoteFocus(box);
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
    if (plan.action === "remove-signature" || plan.reason === "foreign-link") {
      await stripSignatureForForeignLink(adapter, composer);
      return { ok: false, reason: "foreign-link" };
    }
    if (plan.action !== "insert") return { ok: false, reason: plan.reason || "ignored" };
    var element = composer.element;
    var original = readComposerText(element);
    var signature = SMS.signatureFor(state, adapter.id);
    var tried = [];
    try {
      var firstUsed = insertSignatureInto(adapter.id, element, plan.insertion);
      if (firstUsed) tried.push(firstUsed);
    } catch (err) {
      diag("insert-error", { adapter: adapter.id, manual: true, message: String(err && err.message || err) });
    }
    var result = await verifyAndRepair(adapter, element, original, plan.insertion, signature, tried);
    diag("guard", { adapter: adapter.id, manual: true, verdict: result.verdict, tried: tried.join(","), original: textInfo(original), now: textInfo(result.text) });
    if (result.verdict === "match" && originalTextIntact(result.text, original)) {
      markPresent(element, signature);
      showPlanWarning(plan);
      log("verify", { adapter: adapter.id, ok: true, restored: false, composer: composerHook(element) });
      await fbAttachBeforeSubmit(adapter, composer);
      await imgAttach(adapter, composer, null, null, false, readComposerText(element));
      return { ok: true };
    }
    if (result.verdict === "flat") {
      collapseCaret(element);
      toast("The signature goes in without its line breaks. Your text stays as you wrote it.");
      log("verify", { adapter: adapter.id, ok: false, restored: false, composer: composerHook(element) });
      return { ok: false, reason: "flat" };
    }
    var restoredManual = false;
    if (!originalTextIntact(result.text, original)) restoredManual = rewriteUserOriginal(element, original);
    collapseCaret(element);
    toast(restoredManual ? "The signature is not added. Your text is back as you wrote it." : FAIL_SAFE_TOAST);
    log("verify", { adapter: adapter.id, ok: false, restored: restoredManual, composer: composerHook(element) });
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

  /* X keeps "Post your reply" only in a placeholder that disappears once the
     user types, and its reply box is labelled "Post text" like a new post. So
     a reply is recognised from several signals, and the placeholder is
     remembered when the box gets focus. */
  var xReplySeen = new WeakMap();

  function xPlaceholderText(element) {
    var parts = [];
    var nodes = [element, element.closest && element.closest("[data-testid^='tweetTextarea_']")];
    for (var i = 0; i < nodes.length; i += 1) {
      var node = nodes[i];
      if (!node || !node.getAttribute) continue;
      parts.push(node.getAttribute("aria-label") || "", node.getAttribute("aria-placeholder") || "", node.getAttribute("data-placeholder") || "", node.getAttribute("placeholder") || "");
      var described = node.getAttribute("aria-describedby");
      if (described && node.ownerDocument) {
        described.split(/\s+/).forEach(function (id) {
          var target = id ? node.ownerDocument.getElementById(id) : null;
          if (target) parts.push(target.textContent || "");
        });
      }
      var holder = node.querySelector && node.querySelector(".public-DraftEditorPlaceholder-root");
      if (holder) parts.push(holder.textContent || "");
    }
    return parts.join(" ").toLowerCase();
  }

  function xNoteFocus(element) {
    if (element && /\breply\b/.test(xPlaceholderText(element))) xReplySeen.set(element, true);
  }

  function xIsReply(element) {
    if (/\breply\b/.test(xPlaceholderText(element))) return true;
    if (xReplySeen.get(element)) return true;
    if (element.closest && element.closest("[data-testid='inline_reply_offscreen']")) return true;
    var dialog = element.closest && element.closest("[role='dialog'], [aria-modal='true']");
    if (dialog) return !!dialog.querySelector("article[data-testid='tweet']");
    return /\/status\/\d+/.test(location.pathname || "");
  }

  function xRecord(element) {
    return { element: element, isReply: xIsReply(element), maxLength: 280, urlWeight: true, enterBehavior: "newline" };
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

  function pickaxInlineReplyButton(item) {
    return isButton(item) && (item.getAttribute("data-testid") || "") === "inline-composer-reply-button";
  }

  function pickaxRecord(element, forceReply) {
    var blob = fieldBlob(element).toLowerCase();
    var inline = pickaxInline(element);
    var reply = !!forceReply || /reply|comment/.test(blob) || inline;
    return { element: element, isReply: reply, maxLength: inline ? 1000 : null, urlWeight: false, enterBehavior: inline && reply ? "submit" : "newline" };
  }

  register({
    id: "pickax",
    label: "Pickax",
    hosts: ["pickax.com", "pickax.app"],
    findComposer: function (ctx) {
      var node = first(pathFrom(ctx.event, ctx.element || ctx.lastFocused), function (item) { return pickaxComposer(item, false); });
      return node ? pickaxRecord(node, false) : null;
    },
    findSubmit: function (ctx) {
      var button = first(pathFrom(ctx.event, ctx.element), function (item) {
        if (pickaxInlineReplyButton(item)) return true;
        if (!isButton(item)) return false;
        var name = cleanLabel(accessibleName(item));
        return exactSubmit(name) || /^(post anyways|update post)$/i.test(name);
      });
      if (!button || isDisabled(button)) return null;
      var box = nearestComposer(button, function (item) { return pickaxComposer(item, true); }, ctx.lastFocused);
      if (!box) return null;
      var record = pickaxRecord(box, pickaxInlineReplyButton(button) || /reply|comment/.test(accessibleName(button).toLowerCase()));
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

  function threadsBlob(element) {
    if (!element || !element.getAttribute) return "";
    return ((element.getAttribute("aria-label") || "") + " " + (element.getAttribute("aria-placeholder") || "") + " " + (element.getAttribute("placeholder") || "") + " " + (element.getAttribute("data-placeholder") || "")).toLowerCase();
  }

  function threadsIgnored(element) {
    var path = location.pathname || "";
    if (/^\/(messages|direct|inbox)(\/|$)/i.test(path)) return true;
    if (!element) return false;
    if (/\b(message|messages|direct message)\b/.test(threadsBlob(element))) return true;
    return !!(element.closest && element.closest("[aria-label*='Direct message' i], [data-pagelet*='Direct' i]"));
  }

  function threadsComposer(element) {
    if (!(element instanceof HTMLElement) || editable(element) !== element || !element.isContentEditable) return false;
    if (isSearch(element) || threadsIgnored(element)) return false;
    var lexical = element.getAttribute("data-lexical-editor") === "true" || !!element.querySelector("[data-lexical-text='true']");
    return lexical || element.getAttribute("role") === "textbox";
  }

  var threadsReplySeen = new WeakMap();

  function threadsNoteFocus(element) {
    if (element && /\breply\b/.test(threadsBlob(element))) threadsReplySeen.set(element, true);
  }

  function threadsIsReply(element) {
    if (/\breply\b/.test(threadsBlob(element)) || threadsReplySeen.get(element)) return true;
    var dialog = element.closest && element.closest("[role='dialog'], [aria-modal='true']");
    if (!dialog) return false;
    var heading = dialog.querySelector("[role='heading'], h1, h2");
    return /\breply\b/i.test((dialog.getAttribute("aria-label") || "") + " " + (heading ? heading.textContent || "" : ""));
  }

  function threadsRecord(element) {
    return { element: element, isReply: threadsIsReply(element), maxLength: 500, urlWeight: false, enterBehavior: "newline" };
  }

  function threadsDialog(element) {
    return element && element.closest ? element.closest("[role='dialog'], [aria-modal='true']") : null;
  }

  function threadsBoxes(root) {
    return composersIn(root).filter(threadsComposer);
  }

  function threadsPreferred(list) {
    var filled = list.filter(function (item) { return readComposerText(item).trim().length > 0; });
    var pool = filled.length ? filled : list;
    return pool[pool.length - 1] || null;
  }

  function threadsButton(element) {
    if (!isButton(element)) return false;
    if (exactSubmit(accessibleName(element))) return true;
    return exactSubmit(String(element.innerText || element.textContent || ""));
  }

  function threadsFor(button, focus) {
    var focused = focus ? (editable(focus) || focus) : null;
    var name = cleanLabel(accessibleName(button)).toLowerCase();
    if (focused && threadsComposer(focused) && near(button, focused)) {
      var focusDialog = threadsDialog(focused);
      if (threadsIsReply(focused) || name === "reply" || !focusDialog) return focused;
      var posts = threadsBoxes(focusDialog).filter(function (item) { return !threadsIsReply(item); });
      return posts.length <= 1 ? focused : threadsPreferred(posts);
    }
    var dialog = threadsDialog(button) || (focused && near(button, focused) ? threadsDialog(focused) : null);
    if (dialog) {
      var all = threadsBoxes(dialog);
      var nonReply = all.filter(function (item) { return !threadsIsReply(item); });
      var chosen = threadsPreferred(nonReply.length ? nonReply : all);
      if (chosen) return chosen;
    }
    return nearestComposer(button, threadsComposer, focused);
  }

  register({
    id: "threads",
    label: "Threads",
    hosts: ["threads.net", "threads.com"],
    findComposer: function (ctx) {
      var node = first(pathFrom(ctx.event, ctx.element || ctx.lastFocused), threadsComposer);
      if (!node) return null;
      var dialog = threadsDialog(node);
      if (!dialog) return threadsRecord(node);
      var list = threadsBoxes(dialog);
      var same = list.filter(function (item) { return threadsIsReply(item) === threadsIsReply(node); });
      return threadsRecord(threadsPreferred(same.length ? same : [node]) || node);
    },
    findSubmit: function (ctx) {
      var button = first(pathFrom(ctx.event, ctx.element), threadsButton);
      if (!button || isDisabled(button)) return null;
      var box = threadsFor(button, ctx.lastFocused);
      if (!box) return null;
      var record = threadsRecord(box);
      if (cleanLabel(accessibleName(button)).toLowerCase() === "reply") record.isReply = true;
      return { button: button, composer: record };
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
    var region = element.closest && element.closest("[role='dialog'], [aria-modal='true'], [class*='compose' i], [data-testid*='compose' i], [aria-label*='compose' i], [aria-label*='Write' i]");
    if (element instanceof HTMLTextAreaElement) {
      if (!isUsableTextarea(element)) return false;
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

  function truthIsReply(element, button) {
    if (!element) return false;
    var dialog = element.closest && element.closest("[role='dialog'], [aria-modal='true']");
    if (!dialog) return false;
    if (button && dialog.contains(button) && /^truth$/i.test(cleanLabel(accessibleName(button)))) return true;
    var buttons = dialog.querySelectorAll("button, [role='button']");
    for (var i = 0; i < buttons.length; i += 1) {
      if (/^truth$/i.test(cleanLabel(accessibleName(buttons[i])))) return true;
    }
    return false;
  }

  function truthRecord(element, button) {
    return {
      element: element,
      isReply: truthIsReply(element, button),
      maxLength: truthCap(element) || 1000,
      urlWeight: false,
      enterBehavior: "newline"
    };
  }

  function truthForSubmit(button, focus) {
    var dialog = button.closest && button.closest("[role='dialog'], [aria-modal='true']");
    if (dialog) {
      var list = composersIn(dialog).filter(function (item) { return truthComposer(item, true); });
      var visible = list.filter(function (item) {
        if (focus && (item === focus || item.contains(focus) || focus.contains(item))) return true;
        return isUsableTextarea(item) || item.isContentEditable;
      });
      if (visible.length) return visible[visible.length - 1];
      if (list.length) return list[list.length - 1];
    }
    return nearestComposer(button, function (item) { return truthComposer(item, true); }, focus);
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
      var box = truthForSubmit(button, ctx.lastFocused);
      if (!box || truthIgnored(box)) return null;
      return { button: button, composer: truthRecord(box, button) };
    }
  });

  function commentHintBlob(element) {
    return (fieldBlob(element) + " " + accessibleName(element)).toLowerCase();
  }

  function richCommentBox(element, relaxed, banned) {
    if (!(element instanceof HTMLElement) || isSearch(element)) return false;
    var blob = commentHintBlob(element);
    var i;
    for (i = 0; i < banned.length; i += 1) if (blob.indexOf(banned[i]) >= 0) return false;
    if (element instanceof HTMLTextAreaElement) return isUsableTextarea(element) && !!relaxed;
    if (!element.isContentEditable) return false;
    if (/message|search|caption|upload/.test(blob)) return false;
    return (element.getAttribute("role") === "textbox" || element.getAttribute("data-lexical-editor") === "true") && !!relaxed;
  }

  // YouTube's comment and reply boxes are a bare contenteditable div
  // (#contenteditable-root) with no role, inside ytd-commentbox. Live chat uses
  // a different box and stays untouched.
  function youtubeBox(element) {
    if (!(element instanceof HTMLElement) || !element.isContentEditable) return false;
    if (element.closest && element.closest("ytd-live-chat-renderer, ytd-live-chat-frame, yt-live-chat-text-input-field-renderer, #chat")) return false;
    if (element.parentElement && element.parentElement.isContentEditable) return false;
    if (element.id === "contenteditable-root") return true;
    return !!(element.closest && element.closest("ytd-commentbox, ytd-comment-simplebox-renderer, ytd-comment-reply-dialog-renderer, ytd-comment-dialog-renderer"));
  }

  function pairedComment(element, maxLength, enterBehavior) {
    return { element: element, isReply: true, maxLength: maxLength, urlWeight: false, enterBehavior: enterBehavior || "newline" };
  }

  register({
    id: "instagram",
    label: "Instagram",
    hosts: ["instagram.com"],
    findComposer: function (ctx) {
      if (/^\/direct(\/|$)/i.test(location.pathname || "")) return null;
      var node = first(pathFrom(ctx.event, ctx.element || ctx.lastFocused), function (item) {
        return richCommentBox(item, true, ["message", "search"]);
      });
      return node ? pairedComment(node, 2200, "submit") : null;
    },
    findSubmit: function (ctx) {
      if (/^\/direct(\/|$)/i.test(location.pathname || "")) return null;
      var button = first(pathFrom(ctx.event, ctx.element), function (item) {
        return isButton(item) && (phraseSubmit(accessibleName(item)) || /^post$/i.test(cleanLabel(accessibleName(item))));
      });
      if (!button || isDisabled(button)) return null;
      var box = nearestComposer(button, function (item) { return richCommentBox(item, true, ["message", "search"]); }, ctx.lastFocused);
      if (!box) return null;
      return { button: button, composer: pairedComment(box, 2200, "submit") };
    }
  });

  register({
    id: "linkedin",
    label: "LinkedIn",
    hosts: ["linkedin.com"],
    findComposer: function (ctx) {
      if (/^\/messaging(\/|$)/i.test(location.pathname || "")) return null;
      var node = first(pathFrom(ctx.event, ctx.element || ctx.lastFocused), function (item) {
        return richCommentBox(item, true, ["message", "messaging", "search", "start a post"]);
      });
      return node ? pairedComment(node, 1250, "submit") : null;
    },
    findSubmit: function (ctx) {
      if (/^\/messaging(\/|$)/i.test(location.pathname || "")) return null;
      var button = first(pathFrom(ctx.event, ctx.element), function (item) {
        var name = cleanLabel(accessibleName(item));
        return isButton(item) && (phraseSubmit(name) || /^comment$/i.test(name));
      });
      if (!button || isDisabled(button)) return null;
      var box = nearestComposer(button, function (item) { return richCommentBox(item, true, ["message", "messaging", "search", "start a post"]); }, ctx.lastFocused);
      if (!box) return null;
      return { button: button, composer: pairedComment(box, 1250, "submit") };
    }
  });

  register({
    id: "tiktok",
    label: "TikTok",
    hosts: ["tiktok.com"],
    findComposer: function (ctx) {
      if (/^\/(messages|upload)(\/|$)/i.test(location.pathname || "")) return null;
      var node = first(pathFrom(ctx.event, ctx.element || ctx.lastFocused), function (item) {
        return richCommentBox(item, false, ["message", "search", "caption"]);
      });
      return node ? pairedComment(node, 150, "submit") : null;
    },
    findSubmit: function (ctx) {
      if (/^\/(messages|upload)(\/|$)/i.test(location.pathname || "")) return null;
      var button = first(pathFrom(ctx.event, ctx.element), function (item) {
        return isButton(item) && (phraseSubmit(accessibleName(item)) || /^post$/i.test(cleanLabel(accessibleName(item))));
      });
      if (!button || isDisabled(button)) return null;
      var box = nearestComposer(button, function (item) { return richCommentBox(item, true, ["message", "search", "caption"]); }, ctx.lastFocused);
      if (!box) return null;
      return { button: button, composer: pairedComment(box, 150, "submit") };
    }
  });

  register({
    id: "youtube",
    label: "YouTube",
    hosts: ["youtube.com"],
    findComposer: function (ctx) {
      var path = location.pathname || "";
      if (/^\/(live|gaming)(\/|$)/i.test(path) || /studio\.youtube\.com/.test(location.hostname || "")) return null;
      var node = first(pathFrom(ctx.event, ctx.element || ctx.lastFocused), function (item) {
        if (item.closest && item.closest("ytd-live-chat-renderer, ytd-live-chat-frame, #chat")) return false;
        return youtubeBox(item) || richCommentBox(item, false, ["message", "search", "live chat"]);
      });
      return node ? pairedComment(node, 10000, "newline") : null;
    },
    findSubmit: function (ctx) {
      var path = location.pathname || "";
      if (/^\/(live|gaming)(\/|$)/i.test(path)) return null;
      var button = first(pathFrom(ctx.event, ctx.element), function (item) {
        var name = cleanLabel(accessibleName(item));
        return isButton(item) && (phraseSubmit(name) || /^comment$/i.test(name));
      });
      if (!button || isDisabled(button)) return null;
      var box = nearestComposer(button, function (item) {
        if (item.closest && item.closest("ytd-live-chat-renderer, ytd-live-chat-frame, #chat")) return false;
        return youtubeBox(item) || richCommentBox(item, true, ["message", "search", "live chat"]);
      }, ctx.lastFocused);
      if (!box) return null;
      return { button: button, composer: pairedComment(box, 10000, "newline") };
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

  var attached = [];
  var disposed = false;

  function listen(type, handler) {
    window.addEventListener(type, handler, true);
    attached.push([type, handler]);
  }

  /* A newer copy of this script (after an update, or a re-injection into an
     open tab) calls this to switch the older copy off. */
  function dispose() {
    disposed = true;
    ready = false;
    attached.forEach(function (pair) {
      try { window.removeEventListener(pair[0], pair[1], true); } catch (err) {}
    });
    attached = [];
  }


  /* ---- X composer scope on the real reply box (private 1.4.3) ----
     On Richard's real X reply box (/compose/post, narrow layout) the editor is
     nested more than 16 levels deep and the file input sits outside the
     composer, so imgScope fell back to the editor's parent: a tiny scope that
     never held the picture. The picture still attached (by paste), but it was
     never "seen", so the description step and the reminder step both stopped.
     These helpers are used on X only; other sites keep imgScope. */
  function xEditorNodes() {
    return Array.prototype.filter.call(document.querySelectorAll("[data-testid^='tweetTextarea_']"), function (n) {
      return String(n.getAttribute("data-testid") || "").indexOf("dm") < 0;
    });
  }

  function xSameComposer(node, element) {
    return node === element || node.contains(element) || element.contains(node);
  }

  function xHasOtherEditor(root, element) {
    var eds = xEditorNodes();
    for (var i = 0; i < eds.length; i += 1) {
      if (root.contains(eds[i]) && !xSameComposer(eds[i], element)) return true;
    }
    return false;
  }

  /* Media that belongs to a post (the original post, the timeline), not to a composer. */
  function xInPost(node, element) {
    var art = node.closest && node.closest("article");
    return !!(art && !(element && art.contains(element)));
  }

  function xMediaSel() {
    return "[data-testid='attachments'], [data-testid='altTextWrapper'], [data-testid='removeMedia'], [aria-label*='Remove media' i], img, video";
  }

  function xIsComposerMedia(n, element) {
    if (xInPost(n, element)) return false;
    var tag = n.tagName;
    if (tag === "IMG" || tag === "VIDEO") {
      var src = n.currentSrc || "";
      var attr = n.getAttribute("src") || "";
      return /^(blob:|data:image)/i.test(src) || /^(blob:|data:image)/i.test(attr);
    }
    return true;
  }

  function xComposerMediaNodes(root, element) {
    var out = [];
    if (!root || !root.querySelectorAll) return out;
    var nodes = root.querySelectorAll(xMediaSel());
    for (var i = 0; i < nodes.length; i += 1) if (xIsComposerMedia(nodes[i], element)) out.push(nodes[i]);
    return out;
  }

  function xHasMedia(scope, element) {
    return xComposerMediaNodes(scope, element).length > 0;
  }

  /* Largest ancestor of the editor that holds no other composer. */
  function xComposerLimit(element) {
    var node = element;
    var limit = element;
    while (node && node !== document.body && node !== document.documentElement) {
      if (xHasOtherEditor(node, element)) break;
      limit = node;
      node = node.parentElement;
    }
    return limit;
  }

  function xComposeScope(element) {
    if (!element) return element;
    var limit = xComposerLimit(element);
    var node = element;
    var withInput = null;
    while (node) {
      if (xComposerMediaNodes(node, element).length) return node;
      if (!withInput && node.querySelector && node.querySelector("input[type='file']")) withInput = node;
      if (node === limit) break;
      node = node.parentElement;
    }
    return withInput || limit || element;
  }

  function xEditorDepth(element) {
    var d = 0;
    var n = element;
    while (n && n.parentElement) { d += 1; n = n.parentElement; }
    return d;
  }

  function xScopeFor(siteId, element) {
    return siteId === "x" ? xComposeScope(element) : imgScope(siteId, element);
  }

  function xVisibleEditors() {
    var eds = xEditorNodes();
    var live = [];
    for (var i = 0; i < eds.length; i += 1) {
      var e = eds[i];
      var box = e.isContentEditable ? e : e.querySelector("[contenteditable='true']");
      if (box && xVisible(box) && live.indexOf(box) < 0) live.push(box);
    }
    return live;
  }

  /* The composer he started in, remembered while its editor is still on the page:
     the dialog that holds it (pop-up reply) and its ancestors (inline reply). When
     X rebuilds the editor, the rebuilt one is looked for inside the nearest of
     those that is still on the page. */
  var xEditorHome = null;
  function xNoteEditorHome(ed) {
    if (!ed || !ed.isConnected) return;
    var dlg = ed.closest("[role='dialog'], [aria-modal='true']");
    if (dlg && dlg.id === "xar-hover-card") dlg = null;
    var chain = [];
    var n = ed.parentElement;
    while (n && n !== document.body && n !== document.documentElement) { chain.push(n); n = n.parentElement; }
    xEditorHome = { dialog: dlg, chain: chain };
  }

  function xEditorsIn(root, live) {
    var out = [];
    for (var i = 0; i < live.length; i += 1) if (root.contains(live[i])) out.push(live[i]);
    return out;
  }

  function xDialogOnTop(dialogs) {
    var best = null;
    var bestZ = -Infinity;
    for (var i = 0; i < dialogs.length; i += 1) {
      var z = 0;
      var n = dialogs[i];
      while (n && n !== document.documentElement) {
        var zi = parseInt(window.getComputedStyle(n).zIndex, 10);
        if (!isNaN(zi)) { z = zi; break; }
        n = n.parentElement;
      }
      /* later in the page wins a tie */
      if (z >= bestZ) { best = dialogs[i]; bestZ = z; }
    }
    return best;
  }

  /* Wide desktop: the reply pop-up sits over the post page, which has its own
     inline reply editors, so more than one editor is visible. The editor in the
     topmost open dialog wins; for an inline reply, the one in the composer he
     started in. If it is still ambiguous, null: nothing is touched. */
  function xLiveEditor(old) {
    if (old && old.isConnected) { xNoteEditorHome(old); return old; }
    /* While the description screen is up his reply box is off the page: any
       editor visible now belongs to another composer. */
    if (xAltScreenOpen()) return null;
    var live = xVisibleEditors();
    if (live.length === 1) { xNoteEditorHome(live[0]); return live[0]; }
    if (!live.length) return null;
    if (xEditorHome && xEditorHome.dialog) {
      if (!xEditorHome.dialog.isConnected || !xVisible(xEditorHome.dialog)) return null;
      var inOwn = xEditorsIn(xEditorHome.dialog, live);
      if (inOwn.length !== 1) return null;
      xNoteEditorHome(inOwn[0]);
      return inOwn[0];
    }
    var dialogs = [];
    var all = document.querySelectorAll("[role='dialog'], [aria-modal='true']");
    for (var d = 0; d < all.length; d += 1) {
      var dlg = all[d];
      if (dlg.id === "xar-hover-card" || !xVisible(dlg)) continue;
      if (xEditorsIn(dlg, live).length && dialogs.indexOf(dlg) < 0) dialogs.push(dlg);
    }
    if (dialogs.length) {
      /* Started in an inline reply: a dialog with an editor on top of it is not his. */
      if (xEditorHome) return null;
      var top = xDialogOnTop(dialogs);
      var inTop = xEditorsIn(top, live);
      for (var k = 0; k < dialogs.length; k += 1) if (dialogs[k] !== top && !top.contains(dialogs[k]) && !dialogs[k].contains(top)) return null;
      if (inTop.length !== 1) return null;
      xNoteEditorHome(inTop[0]);
      return inTop[0];
    }
    if (xEditorHome) {
      for (var c = 0; c < xEditorHome.chain.length; c += 1) {
        var anc = xEditorHome.chain[c];
        if (!anc.isConnected) continue;
        var inAnc = xEditorsIn(anc, live);
        if (inAnc.length === 1) { xNoteEditorHome(inAnc[0]); return inAnc[0]; }
        return null;
      }
    }
    return null;
  }

  function xLiveReplyButton(editor) {
    if (!editor) return null;
    var limit = xComposerLimit(editor);
    var btns = limit.querySelectorAll("[data-testid='tweetButton'], [data-testid='tweetButtonInline']");
    for (var i = 0; i < btns.length; i += 1) if (xVisible(btns[i])) return btns[i];
    return null;
  }

  /* The description screen replaces the reply box; afterwards the editor is a
     new node. Tie this composer's image mark to the new nodes so the picture
     is never attached a second time. */
  function xRetieMarks(oldElement, live) {
    if (!live) return;
    var scope = xComposeScope(live);
    for (var i = 0; i < imgMarks.length; i += 1) {
      var m = imgMarks[i];
      if (m.element === oldElement || (oldElement && !m.element.isConnected && m.state !== "skipped-user-media" && !imgMarkFor(live, scope))) {
        m.element = live;
        m.scope = scope;
      }
    }
  }

  function xRelinkMatch(match) {
    try {
      if (!match || !match.composer || !xOnX()) return;
      var old = match.composer.element;
      if (old && old.isConnected && (!match.button || match.button === old || match.button.isConnected)) return;
      var live = xLiveEditor(old);
      if (!live) return;
      if (live !== old) {
        xRetieMarks(old, live);
        match.composer.element = live;
      }
      if (match.button && match.button !== old && !match.button.isConnected) {
        var btn = xLiveReplyButton(live);
        if (btn) match.button = btn;
      }
    } catch (err) {}
  }

  /* ---- Signature images (private 1.4.0) ----
     When a reply/comment is signed at submit time, the signature image is
     attached to the same composer through the site's own file input, and the
     user's submit is held until the picture preview shows (or a time limit
     passes). The text signature never depends on this: any image problem is
     swallowed and the post goes out as it did before. */
  var IMGAPI = globalThis.SMSImages;
  var images = IMGAPI ? IMGAPI.normalizeImages(null) : { same: null, sites: {} };
  var IMG_WAIT_MS = 6000;
  var imgMarks = [];

  function imgScope(siteId, element) {
    if (siteId === "facebook" && element && !element.isConnected) {
      var live = document.querySelectorAll("[contenteditable='true']");
      var only = null;
      var count = 0;
      for (var k = 0; k < live.length; k += 1) {
        if (facebookKind(live[k]) === "comment") { only = live[k]; count += 1; }
      }
      if (count === 1) element = only;
      else return element;
    }
    var node = element;
    var fallback = null;
    for (var depth = 0; node && depth < 16; depth += 1) {
      if (node.querySelector && node.querySelector("input[type='file']")) {
        if (!fallback) fallback = node;
        if (node.querySelector("[role='button'], button")) return node;
      }
      if (node.getAttribute && (node.getAttribute("role") === "dialog" || node.tagName === "FORM")) return fallback || node;
      node = node.parentElement;
    }
    return fallback || (element.closest && element.closest("article, section")) || element.parentElement || element;
  }

  function imgHasMedia(scope) {
    if (!scope || !scope.querySelector) return false;
    if (scope.querySelector("[data-testid='attachments'], [data-testid='removeMedia'], [aria-label*='Remove media' i], [aria-label*='Remove photo' i], [aria-label*='Remove image' i], [aria-label*='Remove attachment' i]")) return true;
    var media = scope.querySelectorAll("img, video");
    for (var i = 0; i < media.length; i += 1) {
      var src = media[i].currentSrc || "";
      var attr = media[i].getAttribute("src") || "";
      if (/^(blob:|data:image)/i.test(src) || /^(blob:|data:image)/i.test(attr)) return true;
    }
    return false;
  }

  function imgMarkFor(element, scope) {
    for (var i = 0; i < imgMarks.length; i += 1) {
      var m = imgMarks[i];
      if (m.element === element || (scope && m.scope === scope)) return m;
    }
    return null;
  }

  function imgDataUrlToFile(rec) {
    var comma = rec.dataUrl.indexOf(",");
    var bin = atob(rec.dataUrl.slice(comma + 1));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    var ext = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "image/gif": "gif" }[rec.type] || "png";
    var base = String(rec.name || "signature-image").replace(/\.[a-z0-9]+$/i, "") || "signature-image";
    return new File([bytes], base + "." + ext, { type: rec.type });
  }

  function imgFindInput(scope, element) {
    var inputs = scope && scope.querySelectorAll ? scope.querySelectorAll("input[type='file']") : [];
    var best = null;
    for (var i = 0; i < inputs.length; i += 1) {
      var accept = String(inputs[i].getAttribute("accept") || "").toLowerCase();
      if (inputs[i].disabled) continue;
      if (!accept || accept.indexOf("image") >= 0) { best = inputs[i]; break; }
    }
    return best;
  }

  function imgPutFile(input, file) {
    var dt = new DataTransfer();
    dt.items.add(file);
    input.files = dt.files;
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  function imgPaste(element, file) {
    var dt = new DataTransfer();
    dt.items.add(file);
    var ev;
    try {
      ev = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt });
    } catch (err) {
      ev = new Event("paste", { bubbles: true, cancelable: true });
    }
    if (!ev.clipboardData) {
      try { Object.defineProperty(ev, "clipboardData", { value: dt }); } catch (err2) {}
    }
    element.dispatchEvent(ev);
  }

  async function imgWaitMedia(scope, maxMs) {
    var until = Date.now() + maxMs;
    while (Date.now() < until) {
      if (imgHasMedia(scope)) return true;
      await sleep(100);
    }
    return imgHasMedia(scope);
  }

  async function imgWaitIdle(button, maxMs) {
    var until = Date.now() + maxMs;
    await sleep(150);
    while (button && button.isConnected && isDisabled(button) && Date.now() < until) await sleep(100);
  }

  /* Returns true when the user's submit must be replayed by us. */
  async function imgAttach(adapter, composer, button, event, viaKeyboard, restoreText) {
    try {
      if (!IMGAPI || !adapter || !composer || !composer.element) return false;
      if (!composer.isReply) return false;
      if (!SMS.shouldApply(state, adapter.id, true)) return false;
      if (foreignGuardFor(composer, adapter).action !== "allow") {
        await stripSignatureForForeignLink(adapter, composer);
        return false;
      }
      var rec = IMGAPI.imageFor(state, images, adapter.id);
      if (!rec) return false;
      var element = composer.element;
      var onX = adapter.id === "x";
      if (onX && !element.isConnected) { var liveEl = xLiveEditor(element); if (liveEl) { xRetieMarks(element, liveEl); element = liveEl; composer.element = liveEl; } }
      var scope = xScopeFor(adapter.id, element);
      var hasMedia = function (sc) { return onX ? xHasMedia(sc, element) : imgHasMedia(sc); };
      var mark = imgMarkFor(element, scope);
      /* 1.4.4 review fix: a signature picture the link guard took out may come
         back once the foreign link is gone. A picture the user removed stays out. */
      if (mark && mark.state === "removed-by-link" && !hasMedia(scope)) {
        imgMarks.splice(imgMarks.indexOf(mark), 1);
        mark = null;
      }
      if (!mark && onX && xHasMedia(scope, element)) {
        for (var mi = 0; mi < imgMarks.length; mi += 1) {
          if (!imgMarks[mi].element.isConnected && imgMarks[mi].state === "attached") { imgMarks[mi].element = element; imgMarks[mi].scope = scope; mark = imgMarks[mi]; break; }
        }
      }
      if (mark) {
        if (mark.state === "removed") return false;
        if (hasMedia(scope)) return false;
        if (mark.seen) { mark.state = "removed"; return false; }
        return false;
      }
      if (hasMedia(scope)) {
        imgMarks.push({ element: element, scope: scope, state: "skipped-user-media", seen: true });
        return false;
      }
      var file;
      try { file = imgDataUrlToFile(rec); } catch (err) { return false; }
      var held = false;
      if (event) {
        event.preventDefault();
        event.stopPropagation();
        held = true;
        if (button) arm(button);
      }
      var newMark = { element: element, scope: scope, state: "attached", seen: false };
      imgMarks.push(newMark);
      if (imgMarks.length > 40) imgMarks.shift();
      var input = imgFindInput(scope, element);
      var shown = false;
      var waitMedia = async function (ms) {
        if (!onX) return imgWaitMedia(scope, ms);
        var until = Date.now() + ms;
        while (Date.now() < until) {
          if (xHasMedia(xComposeScope(xLiveEditor(element) || element), element)) return true;
          await sleep(100);
        }
        return xHasMedia(xComposeScope(xLiveEditor(element) || element), element);
      };
      try {
        if (input) imgPutFile(input, file);
        else imgPaste(element, file);
        shown = await waitMedia(input ? IMG_WAIT_MS : 2500);
        if (!shown && input && adapter.id !== "facebook") {
          imgPaste(element, file);
          shown = await waitMedia(2000);
        }
        if (onX && shown) scope = xComposeScope(xLiveEditor(element) || element);
      } catch (err) {
        diag("image-error", { adapter: adapter.id, message: String(err && err.message || err) });
      }
      newMark.seen = shown;
      if (adapter.id === "facebook" && restoreText) {
        await sleep(250);
        var fbBox = fbBoxFor(scope, element);
        var fbMark = imgMarkFor(element, scope) || imgMarkFor(fbBox, scope);
        if (fbBox && !readComposerText(fbBox).trim() && !(fbMark && fbMark.userCleared)) await fbRestoreText(scope, element, restoreText);
        newMark.element = fbBoxFor(scope, element) || element;
      }
      if (shown) await imgWaitIdle(button, 4000);
      if (shown && adapter.id === "x") {
        var altResult = await xAddDescription(adapter, composer, rec);
        /* Only when the description screen was opened and could not be saved.
           "unavailable" (no Add description on the picture) leaves the reminder
           step to add the description, as 1.4.2 did. */
        if (altResult === "failed") {
          var failMark = imgMarkFor(composer.element, xComposeScope(composer.element));
          if (failMark) failMark.altFailed = true;
          if (button && !button.isConnected) { var lb = xLiveReplyButton(xLiveEditor(composer.element)); if (lb) button = lb; }
        }
      }
      diag("image", { adapter: adapter.id, via: input ? "file-input" : "paste", shown: shown });
      if (button) disarm(button);
      return held;
    } catch (err) {
      try { if (button) disarm(button); } catch (ignore) {}
      diag("image-error", { message: String(err && err.message || err) });
      return !!event;
    }
  }

  function imgReplay(event, viaKeyboard, match) {
    xRelinkMatch(match);
    xReminderArm(match, event, viaKeyboard);
    if (viaKeyboard) {
      var again = new KeyboardEvent("keydown", {
        key: event.key, code: event.code, bubbles: true, cancelable: true,
        ctrlKey: event.ctrlKey, metaKey: event.metaKey, shiftKey: event.shiftKey, altKey: event.altKey
      });
      again.__smsBypass = true;
      match.composer.element.dispatchEvent(again);
    } else if (match.button && match.button !== match.composer.element) {
      replayClick(match.button, match.composer.element);
    }
  }
  /* ---- end signature images ---- */


  /* Facebook may rebuild the whole comment box while a picture uploads, so
     the old button is gone. Find the Comment button of the live comment box. */
  function fbLiveButton(old, element) {
    try {
      var boxes = document.querySelectorAll("[contenteditable='true']");
      var live = [];
      for (var i = 0; i < boxes.length; i += 1) if (facebookKind(boxes[i]) === "comment") live.push(boxes[i]);
      var box = element && element.isConnected ? element : (live.length === 1 ? live[0] : null);
      if (!box) return null;
      var name = cleanLabel(accessibleName(old)).toLowerCase();
      var scope = imgScope("facebook", box);
      var buttons = scope && scope.querySelectorAll ? scope.querySelectorAll("[role='button'], button") : [];
      for (var j = 0; j < buttons.length; j += 1) {
        if (name && cleanLabel(accessibleName(buttons[j])).toLowerCase() === name && !isDisabled(buttons[j])) return buttons[j];
      }
      return null;
    } catch (err) {
      return null;
    }
  }

  /* ---- Facebook early image attach (private 1.4.1) ----
     On Facebook, attaching the picture at submit time made Facebook replace
     the comment editor, which dropped the typed text, and the replayed click
     then posted the picture alone. So on Facebook the picture is attached
     once the user has typed into a comment box, and if Facebook drops the
     text while the picture goes in, the text is put back. The user's own
     click then posts text, signature and picture together. */
  var FB_EARLY = { facebook: true };
  var fbBusy = [];

  function fbBoxFor(scope, element) {
    if (element && element.isConnected) return element;
    var boxes = scope && scope.querySelectorAll ? scope.querySelectorAll("[contenteditable='true']") : [];
    for (var i = 0; i < boxes.length; i += 1) {
      if (facebookKind(boxes[i]) === "comment") return boxes[i];
    }
    return boxes.length === 1 ? boxes[0] : null;
  }

  function fbBusyFor(scope) {
    for (var i = 0; i < fbBusy.length; i += 1) if (fbBusy[i].scope === scope) return fbBusy[i];
    return null;
  }

  function fbSame(a, b) {
    return squashText(a) === squashText(b);
  }

  async function fbRestoreText(scope, element, saved) {
    var box = fbBoxFor(scope, element);
    if (!box || !saved.trim()) return false;
    if (fbSame(readComposerText(box), saved)) return true;
    if (readComposerText(box).trim()) return false;
    try {
      box.focus();
      placeCaretAtEnd(box);
      await typeLines(box, saved);
      await sleep(150);
      box = fbBoxFor(scope, box) || box;
      if (!readComposerText(box).trim()) {
        placeCaretAtEnd(box);
        await runStrategy("paste", box, saved);
        await sleep(200);
      }
    } catch (err) {
      diag("fb-restore-error", { message: String(err && err.message || err) });
    }
    box = fbBoxFor(scope, box) || box;
    var ok = fbSame(readComposerText(box), saved);
    diag("fb-restore", { ok: ok, savedLength: saved.length, nowLength: readComposerText(box).length });
    return ok;
  }

  async function fbEarlyAttach(adapter, composer) {
    var entry = null;
    try {
      if (!IMGAPI || !adapter || !FB_EARLY[adapter.id] || !composer || !composer.element) return;
      if (!composer.isReply || !SMS.shouldApply(state, adapter.id, true)) return;
      if (foreignGuardFor(composer, adapter).action !== "allow") {
        await stripSignatureForForeignLink(adapter, composer);
        return;
      }
      var rec = IMGAPI.imageFor(state, images, adapter.id);
      if (!rec) return;
      var element = composer.element;
      var saved = readComposerText(element);
      if (!saved.trim()) return;
      var scope = imgScope(adapter.id, element);
      if (fbBusyFor(scope)) return;
      var mark = imgMarkFor(element, scope);
      if (mark && mark.state === "removed-by-link" && !imgHasMedia(scope)) {
        imgMarks.splice(imgMarks.indexOf(mark), 1);
        mark = null;
      }
      if (mark) {
        if (mark.state === "removed" || mark.state === "skipped-user-media") return;
        if (imgHasMedia(scope)) return;
        if (mark.seen) { mark.state = "removed"; return; }
        return;
      }
      if (imgHasMedia(scope)) {
        imgMarks.push({ element: element, scope: scope, state: "skipped-user-media", seen: true });
        return;
      }
      var file;
      try { file = imgDataUrlToFile(rec); } catch (err) { return; }
      var newMark = { element: element, scope: scope, state: "attached", seen: false };
      imgMarks.push(newMark);
      if (imgMarks.length > 40) imgMarks.shift();
      entry = { scope: scope, done: false };
      fbBusy.push(entry);
      var input = imgFindInput(scope, element);
      var shown = false;
      try {
        if (input) imgPutFile(input, file);
        else imgPaste(element, file);
        shown = await imgWaitMedia(scope, input ? IMG_WAIT_MS : 2500);
        if (!shown && input && adapter.id !== "facebook") {
          imgPaste(element, file);
          shown = await imgWaitMedia(scope, 2000);
        }
      } catch (err) {
        diag("image-error", { adapter: adapter.id, message: String(err && err.message || err) });
      }
      newMark.seen = shown;
      await sleep(250);
      var box = fbBoxFor(scope, element);
      if (box && !readComposerText(box).trim() && !newMark.userCleared) await fbRestoreText(scope, element, saved);
      newMark.element = fbBoxFor(scope, element) || element;
      diag("image-early", { adapter: adapter.id, shown: shown });
    } catch (err) {
      diag("image-error", { message: String(err && err.message || err) });
    } finally {
      if (entry) {
        entry.done = true;
        fbBusy = fbBusy.filter(function (item) { return item !== entry; });
      }
    }
  }

  async function fbWaitEarly(adapter, composer) {
    try {
      if (!adapter || !FB_EARLY[adapter.id] || !composer || !composer.element) return;
      var scope = imgScope(adapter.id, composer.element);
      var until = Date.now() + IMG_WAIT_MS + 4000;
      while (Date.now() < until) {
        var entry = fbBusyFor(scope);
        if (!entry || entry.done) return;
        await sleep(100);
      }
    } catch (err) {}
  }

  var fbTypingTimer = 0;
  var fbTypingTarget = null;

  function fbEarlyFromEvent(event) {
    try {
      var adapter = currentAdapter();
      if (!adapter || !FB_EARLY[adapter.id] || !ready) return;
      var target = event.target;
      if (!(target instanceof HTMLElement)) return;
      fbTypingTarget = target;
      if (event.isTrusted !== false) {
        try {
          var c0 = adapter.findComposer({ element: target, lastFocused: target });
          if (c0 && c0.element && !readComposerText(c0.element).trim()) {
            var sc0 = imgScope(adapter.id, c0.element);
            var m0 = imgMarkFor(c0.element, sc0);
            if (m0 && m0.state === "attached") m0.userCleared = true;
          }
        } catch (err) {}
      }
      window.clearTimeout(fbTypingTimer);
      fbTypingTimer = window.setTimeout(function () {
        try {
          var t = fbTypingTarget;
          if (!t || !t.isConnected) return;
          var composer = adapter.findComposer({ element: t, lastFocused: t });
          if (!composer) return;
          fbEarlyAttach(adapter, composer);
        } catch (err) {}
      }, 800);
    } catch (err) {}
  }

  /* Submit while the pause timer is still running: attach now, before signing. */
  async function fbAttachBeforeSubmit(adapter, composer) {
    try {
      if (!adapter || !FB_EARLY[adapter.id] || !composer) return;
      if (fbTypingTimer) { window.clearTimeout(fbTypingTimer); fbTypingTimer = 0; }
      await fbEarlyAttach(adapter, composer);
      await fbWaitEarly(adapter, composer);
    } catch (err) {}
  }
  /* ---- end Facebook early image attach ---- */


  /* ---- X image description (private 1.4.1, real-X layout in 1.4.3) ----
     After the signature image is attached on X and before the held Reply is
     released, the image description is filled through X's own controls:
     "Add description" on the picture, the description box, then Save.
     Real X (narrow /compose/post reply box, Dec 24): "Add description" is the
     link a[data-testid=altTextWrapper]; pressing it opens "Edit image
     description" at /compose/post/media, which is NOT a dialog, holds
     textarea[data-testid=altTextInput], Save button[data-testid=endEditingButton]
     and Back button[data-testid=app-bar-back], and replaces the reply box, so
     the editor and Reply button are new nodes afterwards.
     Anything missing or slow: back out of the description screen (never leave
     it open) and carry on as before. Never throws. */
  var X_ALT_STEP_MS = 2500;

  function xVisible(node) {
    if (!node || !node.isConnected) return false;
    var rect = node.getBoundingClientRect ? node.getBoundingClientRect() : null;
    return !rect || rect.width > 0 || rect.height > 0;
  }

  function xLabelOf(node) {
    return cleanLabel(accessibleName(node)).toLowerCase();
  }

  /* The picture's own "Add description" control inside this composer's scope.
     Never searches the whole page, so the reminder's button, another composer
     or a post is never pressed here. */
  function xFindAddDescription(scope, element) {
    if (!scope || !scope.querySelectorAll) return null;
    var wrappers = scope.querySelectorAll("[data-testid='altTextWrapper']");
    for (var w = 0; w < wrappers.length; w += 1) {
      var a = wrappers[w];
      if (xInPost(a, element)) continue;
      if (xVisible(a)) return a;
    }
    var nodes = scope.querySelectorAll("[aria-label*='description' i], [role='button'], button, a, span, div");
    for (var i = 0; i < nodes.length; i += 1) {
      var n = nodes[i];
      if (xInPost(n, element)) continue;
      var label = xLabelOf(n);
      var text = cleanLabel(n.textContent || "").toLowerCase();
      var altBadge = /^\+\s*alt$/i.test(label) || /^\+\s*alt$/i.test(text) || /^(add|edit) alt text$/.test(label);
      if (/^(add|edit) description$/.test(label) || /^(add|edit) description$/.test(text) || n.getAttribute("data-testid") === "addDescription" || altBadge) {
        var clickable = n.closest("[role='button'], button, a") || n;
        if (xVisible(clickable)) return clickable;
      }
    }
    return null;
  }

  /* The description already saved on this composer's picture, if any. */
  function xExistingDescription(scope, element, alt) {
    if (!scope || !scope.querySelectorAll) return "";
    var wrappers = scope.querySelectorAll("[data-testid='altTextWrapper']");
    for (var w = 0; w < wrappers.length; w += 1) {
      var a = wrappers[w];
      if (xInPost(a, element)) continue;
      var label = cleanLabel(a.getAttribute("aria-label") || "");
      var text = cleanLabel(a.textContent || "");
      var shown = label || text;
      if (!shown) continue;
      if (/^(add|edit) description$/i.test(shown)) continue;
      return shown;
    }
    var media = xComposerMediaNodes(scope, element);
    for (var i = 0; i < media.length; i += 1) {
      var imgs = media[i].tagName === "IMG" ? [media[i]] : media[i].querySelectorAll("img");
      for (var j = 0; j < imgs.length; j += 1) {
        var ia = cleanLabel(imgs[j].getAttribute("alt") || "");
        if (ia && ia !== cleanLabel(alt || "")) return ia;
        if (ia && alt) return ia;
      }
    }
    return "";
  }

  /* altTextInput first, dialog or not. The returned dialog is the description
     screen: its dialog if it is in one, otherwise the screen around the box. */
  function xFindAltBox() {
    var inputs = document.querySelectorAll("textarea[data-testid='altTextInput'], textarea[name='altTextInput']");
    for (var k = 0; k < inputs.length; k += 1) {
      var t = inputs[k];
      if (!xVisible(t)) continue;
      var dlg = t.closest("[role='dialog'], [aria-modal='true']");
      var screen = dlg || null;
      if (!screen) {
        var save = document.querySelector("[data-testid='endEditingButton']");
        var back = document.querySelector("[data-testid='app-bar-back']");
        screen = t.closest("main, [role='main']") || document.body;
        if (save && !screen.contains(save)) screen = document.body;
        if (back && !screen.contains(back)) screen = document.body;
      }
      return { box: t, dialog: screen, real: true };
    }
    var dialogs = document.querySelectorAll("[role='dialog'], [aria-modal='true']");
    for (var d = dialogs.length - 1; d >= 0; d -= 1) {
      if (!xVisible(dialogs[d])) continue;
      if (dialogs[d].id === "xar-hover-card") continue;
      var boxes = dialogs[d].querySelectorAll("textarea, [contenteditable='true']");
      for (var i = 0; i < boxes.length; i += 1) {
        var b = boxes[i];
        if (b.closest("[data-testid^='tweetTextarea_']")) continue;
        if (xVisible(b)) return { box: b, dialog: dialogs[d] };
      }
    }
    return null;
  }

  function xFindSave(dialog) {
    var roots = [];
    if (dialog && dialog.querySelectorAll) roots.push(dialog);
    roots.push(document);
    for (var r = 0; r < roots.length; r += 1) {
      var end = roots[r].querySelector("[data-testid='endEditingButton']");
      if (end && xVisible(end) && !isDisabled(end)) return end;
    }
    if (!dialog || !dialog.querySelectorAll) return null;
    var nodes = dialog.querySelectorAll("[role='button'], button");
    for (var i = 0; i < nodes.length; i += 1) {
      var label = xLabelOf(nodes[i]);
      if (/^(save|done)$/.test(label) && xVisible(nodes[i]) && !isDisabled(nodes[i])) return nodes[i];
    }
    return null;
  }

  function xPress(node) {
    trustedClick(node);
  }

  async function xWaitFor(fn, maxMs) {
    var until = Date.now() + maxMs;
    while (Date.now() < until) {
      var v = fn();
      if (v) return v;
      await sleep(80);
    }
    return fn();
  }

  function xSetBoxText(box, text) {
    box.focus();
    if (box instanceof HTMLTextAreaElement || box instanceof HTMLInputElement) {
      setNativeValue(box, text);
      return box.value === text;
    }
    try {
      placeCaretAtEnd(box);
      document.execCommand("insertText", false, text);
    } catch (err) {}
    return (box.innerText || box.textContent || "").trim() === text.trim();
  }

  function xAltScreenOpen() {
    var t = document.querySelector("textarea[data-testid='altTextInput'], textarea[name='altTextInput']");
    if (t && xVisible(t)) return true;
    return false;
  }

  function xBoxText(box) {
    if (!box) return "";
    if (box instanceof HTMLTextAreaElement || box instanceof HTMLInputElement) return String(box.value || "").trim();
    return String(box.innerText || box.textContent || "").trim();
  }

  async function xCloseDialog(dialog) {
    try {
      if (!dialog || !dialog.isConnected) return true;
      var close = dialog.querySelector("[aria-label='Close' i], [data-testid='app-bar-close']");
      if (close) xPress(close);
      await sleep(200);
      if (dialog.isConnected && xVisible(dialog)) {
        var target = document.activeElement || dialog;
        target.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
        await sleep(200);
      }
      return !(dialog.isConnected && xVisible(dialog));
    } catch (err) {
      return false;
    }
  }

  /* Leave the description screen without saving, and make sure it is gone.
     Only while the description box is on screen, and only with the Back button
     of the description screen. Never the composer's own X / Close (on the wide
     reply pop-up that closes the reply and X asks "Save post?"), and never
     anything in "Save post?" itself. If the description box is not on screen,
     press nothing. */
  function xAltBackButton(box) {
    var backs = document.querySelectorAll("[data-testid='app-bar-back']");
    for (var i = 0; i < backs.length; i += 1) {
      var b = backs[i];
      if (!xVisible(b)) continue;
      var scope = box.parentElement;
      while (scope && scope !== document.body && !scope.contains(b)) scope = scope.parentElement;
      if (!scope || scope === document.body) scope = document.body;
      if (scope.querySelector("[data-testid^='tweetTextarea_']")) continue;
      return b;
    }
    return null;
  }

  async function xLeaveAltScreen(found) {
    try {
      if (found && !found.real) {
        /* Older dialog-style description box (no altTextInput): close only that
           dialog, and only while it still holds the description box and no reply box. */
        var od = found.dialog;
        if (!(od && od.isConnected && xVisible(od) && found.box && od.contains(found.box) && xVisible(found.box))) return true;
        if (od.querySelector("[data-testid^='tweetTextarea_'], [data-testid='altTextWrapper']")) return false;
        var oclose = od.querySelector("[aria-label='Close' i], [data-testid='app-bar-close']");
        if (oclose && xVisible(oclose)) xPress(oclose);
        else found.box.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
        return !!(await xWaitFor(function () { return !(found.box.isConnected && xVisible(found.box)); }, X_ALT_STEP_MS));
      }
      if (!xAltScreenOpen()) return true;
      var altBox = document.querySelector("textarea[data-testid='altTextInput'], textarea[name='altTextInput']");
      var back = altBox ? xAltBackButton(altBox) : null;
      if (back) xPress(back);
      var gone = await xWaitFor(function () { return !xAltScreenOpen(); }, X_ALT_STEP_MS);
      if (!gone && altBox && altBox.isConnected && xAltScreenOpen()) {
        altBox.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }));
        gone = await xWaitFor(function () { return !xAltScreenOpen(); }, 1200);
      }
      return !!gone;
    } catch (err) {
      return false;
    }
  }

  /* The description saved on this composer's picture, read from the page: the
     "Add description" link's label/text once it shows the description, or the ALT badge. */
  function xSavedDescriptionOnPage(live, alt) {
    if (!live || !live.isConnected) return "";
    var scope = xComposeScope(live);
    var had = xExistingDescription(scope, live, alt);
    if (had) return had;
    var media = xComposerMediaNodes(scope, live);
    for (var i = 0; i < media.length; i += 1) {
      var holder = media[i].closest("[data-testid='attachments']") || media[i].parentElement;
      if (!holder) continue;
      var nodes = holder.querySelectorAll("*");
      for (var j = 0; j < nodes.length; j += 1) {
        if (nodes[j].children.length === 0 && cleanLabel(nodes[j].textContent || "") === "ALT" && xVisible(nodes[j])) return "ALT badge";
      }
    }
    return "";
  }

  function xAltScreenClosed(found) {
    if (xAltScreenOpen()) return false;
    if (found && found.box && found.box.isConnected && xVisible(found.box)) return false;
    if (found && !found.real && found.dialog && found.dialog.isConnected && xVisible(found.dialog) && found.box && found.dialog.contains(found.box)) return false;
    return true;
  }

  /* Returns "saved", "kept" (a description was already there), "unavailable"
     (no way to open the description from the picture) or "failed". */
  async function xAddDescription(adapter, composer, rec) {
    var found = null;
    var opened = false;
    try {
      if (!adapter || adapter.id !== "x" || !rec || !composer || !composer.element) return "skipped";
      var alt = typeof rec.alt === "string" ? rec.alt.trim() : "";
      if (!alt) return "skipped";
      var element = xLiveEditor(composer.element) || composer.element;
      var scope = xComposeScope(element);
      if (!xHasMedia(scope, element)) { diag("x-alt", { result: "picture-not-seen" }); return "unavailable"; }
      var existing = xExistingDescription(scope, element, alt);
      if (existing) { diag("x-alt", { result: "description-already-there" }); return "kept"; }
      var add = await xWaitFor(function () { return xFindAddDescription(xComposeScope(xLiveEditor(element) || element), element); }, X_ALT_STEP_MS);
      if (!add) { diag("x-alt", { result: "no-add-description" }); return "unavailable"; }
      xPress(add);
      opened = true;
      found = await xWaitFor(xFindAltBox, X_ALT_STEP_MS);
      if (!found) {
        diag("x-alt", { result: "no-description-box" });
        await xLeaveAltScreen(null);
        return "failed";
      }
      var keepTyped = !!xBoxText(found.box);
      if (keepTyped) diag("x-alt", { result: "description-typed-already, kept as typed" });
      if (!keepTyped && !xSetBoxText(found.box, alt)) {
        diag("x-alt", { result: "could-not-type" });
        await xLeaveAltScreen(found);
        return "failed";
      }
      var save = await xWaitFor(function () { return xFindSave(found.dialog); }, X_ALT_STEP_MS);
      if (!save) {
        diag("x-alt", { result: "no-save" });
        await xLeaveAltScreen(found);
        return "failed";
      }
      xPress(save);
      var closed = await xWaitFor(function () { return xAltScreenClosed(found) && !!xLiveEditor(null); }, found.real ? X_ALT_STEP_MS + 1500 : X_ALT_STEP_MS);
      if (!closed) {
        var ok = await xLeaveAltScreen(found);
        diag("x-alt", { result: "description-screen-stuck", closed: ok });
        return "failed";
      }
      var live = await xWaitFor(function () {
        var l = xLiveEditor(composer.element);
        return l && l.isConnected && xSavedDescriptionOnPage(l, alt) ? l : null;
      }, X_ALT_STEP_MS);
      if (!live) {
        var backLive = xLiveEditor(composer.element);
        if (backLive && backLive !== composer.element) {
          xRetieMarks(composer.element, backLive);
          composer.element = backLive;
        }
        diag("x-alt", { result: "description-not-confirmed" });
        return "failed";
      }
      if (live !== composer.element) {
        xRetieMarks(composer.element, live);
        composer.element = live;
      }
      var doneMark = imgMarkFor(live, xComposeScope(live));
      if (doneMark) doneMark.altSaved = true;
      diag("x-alt", { result: "saved" });
      return "saved";
    } catch (err) {
      diag("x-alt-error", { message: String(err && err.message || err) });
      if (opened) await xLeaveAltScreen(found);
      return "failed";
    }
  }
  /* ---- end X image description ---- */

  /* ---- X image description reminder (private 1.4.2) ----
     On Richard's real X reply with 1.4.1, X showed its own reminder
     "Don't forget to make your image accessible" after Reply was pressed, so
     the description had not been added before the press. When that reminder
     appears shortly after SMS released the Reply, and the picture in the
     composer is the signature image SMS attached and a description is saved,
     SMS presses the reminder's "Add description", fills the description,
     saves, waits for the composer to come back, and presses Reply once more.
     X holds the post while the reminder is open, so nothing is posted twice.
     If any step fails, X's reminder or description view is left as it is so
     Richard can finish by hand. With no saved description, or when the
     picture is one he attached himself, the reminder is left alone. */
  var xReminderPending = null;
  var xReminderObserver = null;
  var xReminderTimer = 0;
  var xReminderBusy = false;
  var X_REMINDER_WINDOW_MS = 6000;

  function xOnX() { return /(^|\.)(x|twitter)\.com$/.test(location.hostname || ""); }

  function xReminderArm(match, event, viaKeyboard) {
    try {
      if (!xOnX() || !IMGAPI || !match || !match.composer || !match.composer.element) return;
      if (xReminderBusy) return;
      var element = xLiveEditor(match.composer.element) || match.composer.element;
      var scope = xComposeScope(element);
      var mark = imgMarkFor(element, scope);
      if (!mark) {
        for (var mj = 0; mj < imgMarks.length; mj += 1) {
          if (!imgMarks[mj].element.isConnected && imgMarks[mj].state === "attached") { imgMarks[mj].element = element; imgMarks[mj].scope = scope; mark = imgMarks[mj]; break; }
        }
      }
      if (!mark || mark.state !== "attached" || !mark.seen) return;
      if (mark.altSaved) return;
      var altFailed = !!mark.altFailed;
      var rec = IMGAPI.imageFor(state, images, "x");
      var alt = rec && typeof rec.alt === "string" ? rec.alt.trim() : "";
      if (!alt) return;
      if (!xHasMedia(scope, element)) return;
      xReminderPending = { altFailed: altFailed, match: match, element: element, scope: scope, alt: alt, event: event, viaKeyboard: !!viaKeyboard, until: Date.now() + X_REMINDER_WINDOW_MS };
      if (!xReminderObserver) {
        xReminderObserver = new MutationObserver(function () { xReminderCheck(); });
        xReminderObserver.observe(document.documentElement, { childList: true, subtree: true });
      }
      window.clearTimeout(xReminderTimer);
      xReminderTimer = window.setTimeout(xReminderDisarm, X_REMINDER_WINDOW_MS + 50);
      window.setTimeout(xReminderCheck, 0);
    } catch (err) {}
  }

  function xReminderDisarm() {
    xReminderPending = null;
    window.clearTimeout(xReminderTimer);
    if (xReminderObserver) { xReminderObserver.disconnect(); xReminderObserver = null; }
  }

  function xReminderCheck() {
    try {
      var p = xReminderPending;
      if (!p || xReminderBusy) return;
      if (Date.now() > p.until) { xReminderDisarm(); return; }
      var modal = xFindReminder();
      if (!modal) return;
      xReminderDisarm();
      xReminderBusy = true;
      xHandleReminder(p, modal).then(function () { xReminderBusy = false; }, function (err) {
        xReminderBusy = false;
        diag("x-reminder-error", { message: String(err && err.message || err) });
      });
    } catch (err) {}
  }

  function xText(node) { return cleanLabel((node && node.textContent) || "").toLowerCase().replace(/[\u2018\u2019]/g, "'"); }

  function xButtonByText(root, re) {
    var nodes = root.querySelectorAll("[role='button'], button, a");
    for (var i = 0; i < nodes.length; i += 1) {
      var n = nodes[i];
      if ((re.test(xText(n)) || re.test(xLabelOf(n))) && xVisible(n)) return n;
    }
    return null;
  }

  function xFindReminder() {
    var dialogs = document.querySelectorAll("[role='dialog'], [role='alertdialog'], [aria-modal='true']");
    for (var d = dialogs.length - 1; d >= 0; d -= 1) {
      var dlg = dialogs[d];
      if (xText(dlg).indexOf("don't forget to make your image accessible") === -1) continue;
      if (!xVisible(dlg)) continue;
      var add = xButtonByText(dlg, /^add description$/);
      var later = xButtonByText(dlg, /^not this time$/);
      if (add && later) return { dialog: dlg, add: add };
    }
    return null;
  }

  function xAltBoxOutside(modal) {
    var found = xFindAltBox();
    if (found && modal && (modal === found.dialog || modal.contains(found.box))) return null;
    return found;
  }

  function xLiveComposer(element, scope) {
    if (element && element.isConnected) return element;
    var live = xLiveEditor(element);
    if (live) return live;
    if (scope && scope.isConnected) return scope.querySelector("[data-testid^='tweetTextarea_'][contenteditable='true'], [contenteditable='true']");
    return null;
  }

  async function xHandleReminder(p, modal) {
    var found = null;
    diag("x-reminder", { step: "found" });
    if (p.altFailed) {
      var laterBtn = xButtonByText(modal.dialog, /^not this time$/);
      if (laterBtn) { diag("x-reminder", { result: "description failed earlier, reply once as before" }); xPress(laterBtn); }
      return;
    }
    xPress(modal.add);
    found = await xWaitFor(function () { return xAltBoxOutside(modal.dialog); }, 4000);
    if (!found) { diag("x-reminder", { result: "no-description-box" }); return; }
    {
      if (xBoxText(found.box)) diag("x-reminder", { result: "description-typed-already, kept as typed" });
      var fail = "";
      if (!xSetBoxText(found.box, p.alt)) fail = "could-not-type";
      var save = fail ? null : await xWaitFor(function () { return xFindSave(found.dialog); }, 3000);
      if (!fail && !save) fail = "no-save";
      if (!fail) {
        xPress(save);
        var back = await xWaitFor(function () {
          var gone = xAltScreenClosed(found) && !(modal.dialog.isConnected && xVisible(modal.dialog));
          var box = xLiveComposer(p.element, p.scope);
          return gone && !xFindReminder() && box && !!readComposerText(box).trim();
        }, 5000);
        if (!back) fail = "composer-not-back";
      }
      if (fail) {
        diag("x-reminder", { result: fail });
        await xLeaveAltScreen(found);
        var backBox = await xWaitFor(function () { var b = xLiveComposer(p.element, p.scope); return !xAltScreenOpen() && !xFindReminder() && b && readComposerText(b).trim() ? b : null; }, 2500);
        if (!backBox && !xAltScreenOpen()) {
          var againModal = await xWaitFor(xFindReminder, 3000);
          var lateBox = xLiveComposer(p.element, p.scope);
          if (againModal && (!lateBox || readComposerText(lateBox).trim())) {
            var later = xButtonByText(againModal.dialog, /^not this time$/);
            if (later) { diag("x-reminder", { result: "backed out, reminder still up, reply once as before" }); xPress(later); }
          }
        }
        if (backBox && xHasMedia(xComposeScope(backBox), backBox)) {
          diag("x-reminder", { result: "backed out, reply once as before" });
          xReminderBusy = true;
          xReplayOnce(p, backBox);
        }
        return;
      }
    }
    if (xAltScreenOpen()) { await xLeaveAltScreen(found); }
    await sleep(150);
    var box = xLiveComposer(p.element, p.scope);
    if (!box || !readComposerText(box).trim()) { diag("x-reminder", { result: "text-gone" }); return; }
    xRetieMarks(p.element, box);
    var scope = xComposeScope(box);
    if (!xHasMedia(scope, box)) { diag("x-reminder", { result: "image-gone" }); return; }
    if (xFindReminder()) { diag("x-reminder", { result: "reminder-still-open" }); return; }
    if (xAltScreenOpen()) { diag("x-reminder", { result: "description-screen-still-open" }); return; }
    diag("x-reminder", { result: "saved, reply once" });
    xReplayOnce(p, box);
  }

  function xReplayOnce(p, box) {
    var m = p.match;
    if (p.viaKeyboard) {
      var ev = p.event || {};
      var again = new KeyboardEvent("keydown", { key: ev.key || "Enter", code: ev.code || "Enter", bubbles: true, cancelable: true,
        ctrlKey: !!ev.ctrlKey, metaKey: !!ev.metaKey, shiftKey: !!ev.shiftKey, altKey: !!ev.altKey });
      again.__smsBypass = true;
      box.dispatchEvent(again);
      return;
    }
    var btn = m.button && m.button !== m.element && m.button.isConnected ? m.button : xLiveReplyButton(box);
    if (btn) replayClick(btn, box);
    else diag("x-reminder", { result: "no-reply-button" });
  }

  /* ---- end X image description reminder ---- */


  function start() {
    if (location.protocol === "chrome-extension:" || location.protocol === "moz-extension:") return;
    try {
      if (typeof globalThis.__SMS_EVICT__ === "function") globalThis.__SMS_EVICT__();
    } catch (err) {}
    globalThis.__SMS_EVICT__ = dispose;
    listen("pointerdown", onPointerDown);
    listen("click", onClick);
    listen("keydown", function (event) {
      if (disposed) return;
      if (state.toggleShortcutFallback && SMS.shortcutMatches(event, state.toggleShortcutFallback)) {
        event.preventDefault();
        event.stopPropagation();
        try { SMS.api().runtime.sendMessage({ type: "toggle-extension" }); } catch (err) {}
        return;
      }
      if (!__smsSkip(event)) onKeyDown(event);
    });
    listen("focusin", onFocusIn);
    listen("input", fbEarlyFromEvent);
    listen("input", onDraftInput);
    listen("paste", onDraftInput);
    boot = (async function () {
      try {
        state = await SMS.loadSettings();
      } catch (err) {
        console.error("[Social Media Signature] Could not read saved settings.", err);
        state = SMS.defaultSettings();
      }
      if (IMGAPI) images = await IMGAPI.fillMissingAlts(await IMGAPI.loadImages());
      ready = true;
      log("startup", { adapter: (currentAdapter() || {}).id || "none" });
      try {
        var here = currentAdapter();
        var isTop = window.top === window;
        if (isTop && here) {
          diag("startup", {
            adapter: here.id,
            globalEnabled: state.globalEnabled !== false,
            applyWhen: SMS.resolveApplyWhen(state, here.id),
            signatureLength: SMS.signatureFor(state, here.id).length,
            useSameSignature: state.useSameSignature,
            settingsVersion: state.version
          });
        }
      } catch (err) {}
      try {
        SMS.api().storage.onChanged.addListener(function (changes, area) {
          if (IMGAPI && area === "local" && changes[IMGAPI.IMAGES_KEY]) {
            images = IMGAPI.normalizeImages(changes[IMGAPI.IMAGES_KEY].newValue);
          }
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
        replaceEditorText: replaceEditorText,
        typeLines: typeLines,
        runStrategy: runStrategy,
        dispose: dispose,
        replayClick: replayClick,
        judgeInsertion: SMS.judgeInsertion,
        linkGuard: SMS.linkGuard,
        extractUrlKeys: SMS.extractUrlKeys,
        stripSignature: SMS.stripSignature,
        collectLinkHrefs: collectLinkHrefs,
        stripSignatureForForeignLink: stripSignatureForForeignLink,
        verifyAndRepair: verifyAndRepair,
        finishLater: finishLater,
        strategyOrder: strategyOrder,
        editorKind: editorKind,
        xIsReply: xIsReply,
        xNoteFocus: xNoteFocus,
        threadsIsReply: threadsIsReply
      };
    }
  } catch (err) {}
})();
