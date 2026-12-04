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

  function editorKind(element) {
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) return "field";
    var hasLexical = element.getAttribute && (element.getAttribute("data-lexical-editor") === "true" || element.querySelector("[data-lexical-text='true']"));
    if (hasLexical) return "lexical";
    var draft = (element.classList && element.classList.contains("public-DraftEditor-content")) || (element.querySelector && element.querySelector(".public-DraftEditor-content, [data-block='true']"));
    if (draft) return "draft";
    return "other";
  }

  /* Draft.js (X) takes a plain-text paste reliably and mishandles a native
     paragraph break, so paste goes first there. Lexical (Facebook, Threads,
     Truth) drops a plain paragraph break, so its lines are typed one at a
     time with every break checked, and a plain-text paste is the fallback.
     Other editors take typed text first and the paste second. */
  function strategyOrder(element) {
    var kind = editorKind(element);
    if (kind === "draft") return ["paste", "type"];
    if (kind === "lexical") return ["lines", "paste"];
    return ["type", "paste"];
  }

  function runSyncStrategy(name, element, text) {
    if (name === "paste") {
      placeCaretAtEnd(element);
      plainTextPaste(element, text);
      return;
    }
    insertRichText(element, text);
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
    var order = preferred ? [preferred].concat(BREAK_METHODS.filter(function (name) { return name !== preferred; })) : BREAK_METHODS;
    for (var i = 0; i < order.length; i += 1) {
      var beforeLines = lineCount(element);
      var beforeBreaks = breakCount(element);
      doBreak(element, order[i]);
      if (await waitFor(function () { return lineCount(element) > beforeLines || breakCount(element) > beforeBreaks; }, 700)) return order[i];
    }
    return null;
  }

  async function typeLines(element, text) {
    placeCaretAtEnd(element);
    await nextFrame();
    await nextFrame();
    var parts = String(text || "").split("\n");
    var method = null;
    for (var i = 0; i < parts.length; i += 1) {
      if (i > 0) {
        method = await verifiedBreak(element, method);
        if (!method) {
          diag("lines-break-failed", { line: i, of: parts.length, composer: composerHook(element) });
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
    }
    return true;
  }

  function squashText(value) {
    return String(value || "").replace(/[\u200b-\u200d\ufeff]/g, "").replace(/\u00a0/g, " ").replace(/\s+/g, "");
  }

  async function runStrategy(name, element, text) {
    if (name === "lines") return typeLines(element, text);
    if (name === "paste") {
      placeCaretAtEnd(element);
      await nextFrame();
      await nextFrame();
      plainTextPaste(element, text);
      return true;
    }
    insertRichText(element, text);
    return true;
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
    runSyncStrategy(first, element, text);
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
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      setNativeValue(element, text);
      return;
    }
    if (editorKind(element) === "draft" && text) {
      selectAll(element);
      plainTextPaste(element, text);
      if (normalizeLoose(readComposerText(element)) === normalizeLoose(text)) return;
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
    if (!SMS.shouldApply(state, adapter.id, !!composer.isReply)) {
      var when = SMS.resolveApplyWhen(state, adapter.id);
      var why = state.globalEnabled === false ? "extension-off" : when === "off" ? "site-off" : when === "posts" ? "posts-only-this-is-a-reply" : "replies-only-this-is-a-post";
      return { action: "ignore", reason: why, applyWhen: when };
    }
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

  /* Put the user's original text back without trusting a stale selection:
     select everything, tell the editor, wait, then paste over it. If the
     result is anything but the original, nothing more is tried. */
  async function restoreOriginal(element, original) {
    if (element instanceof HTMLTextAreaElement || element instanceof HTMLInputElement) {
      replaceEditorText(element, original);
      return SMS.judgeInsertion(readComposerText(element), original, "", "") !== "lost";
    }
    selectAll(element);
    try { element.ownerDocument.dispatchEvent(new Event("selectionchange")); } catch (err) {}
    await nextFrame();
    await nextFrame();
    if (original) plainTextPaste(element, original);
    await nextFrame();
    await nextFrame();
    var held = SMS.judgeInsertion(readComposerText(element), original, "", "");
    if (held === "lost") {
      replaceEditorText(element, original);
      await nextFrame();
      await nextFrame();
      held = SMS.judgeInsertion(readComposerText(element), original, "", "");
    }
    collapseCaret(element);
    return held === "match" || held === "unchanged";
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
      if (result.verdict === "match") {
        markPresent(element, signature);
        showPlanWarning(plan);
        collapseCaret(element);
        diag("guard", Object.assign({ outcome: "signed" }, guard));
        log("verify", { adapter: adapter.id, ok: true, restored: false, composer: composerHook(element), button: buttonHook(button) });
        proceed();
        return;
      }
      guard.structure = structure(element);
      if (result.verdict === "unchanged") {
        toast("The signature could not be added in this editor, so your post was sent as you wrote it.");
        diag("guard", Object.assign({ outcome: "sent-unsigned" }, guard));
        log("verify", { adapter: adapter.id, ok: false, restored: true, composer: composerHook(element), button: buttonHook(button) });
        proceed();
        return;
      }
      if (result.verdict === "flat") {
        collapseCaret(element);
        toast("The signature went in without its line breaks, so the post was not sent. Fix the lines, or press Post again to send it as it is.");
        diag("guard", Object.assign({ outcome: "blocked-flat" }, guard));
        return;
      }
      if (result.verdict === "preserved") {
        collapseCaret(element);
        toast("The signature did not go in cleanly. Your text is still in the box and the post was not sent. Check it, then press Post again.");
        diag("guard", Object.assign({ outcome: "blocked-preserved" }, guard));
        return;
      }
      var restored = await restoreOriginal(element, original);
      guard.restored = restored;
      guard.after = textInfo(readComposerText(element));
      if (restored) {
        toast("The signature was not added, because the editor would not accept it cleanly. Your post was sent as you wrote it.");
        diag("guard", Object.assign({ outcome: "restored-and-sent" }, guard));
        proceed();
      } else {
        toast("Post was stopped because adding the signature would have erased your text.");
        diag("guard", Object.assign({ outcome: "blocked-text-lost" }, guard));
      }
      log("verify", { adapter: adapter.id, ok: false, restored: restored, composer: composerHook(element), button: buttonHook(button) });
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
    if (!target) {
      diag("replay-failed", { reason: "no-button" });
      toast("The signature is in. Press the button to send.");
      return;
    }
    var before = readComposerText(element);
    trustedClick(target);
    diag("replay", { button: buttonHook(target) });
    await sleep(2200);
    if (element.isConnected && target.isConnected && !isDisabled(target) && before.trim() && readComposerText(element) === before) {
      diag("replay-retry", { button: buttonHook(target) });
      trustedClick(target);
    }
  }

  function makeProceed(event, viaKeyboard, element, button) {
    return function () {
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
    if (plan.action !== "insert") {
      showPlanWarning(plan);
      return;
    }
    var element = match.composer.element;
    var original = readComposerText(element);
    var signature = SMS.signatureFor(state, adapter.id);
    var tried = [];
    var threw = false;
    if (editorKind(element) === "lexical") {
      event.preventDefault();
      event.stopPropagation();
      finishLater(adapter, match.button, element, original, plan.insertion, signature, plan, makeProceed(event, viaKeyboard, element, match.button), tried);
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
    if (!threw && verdictFor(element, original, plan.insertion, signature) === "match") {
      markPresent(element, signature);
      showPlanWarning(plan);
      diag("guard", { adapter: adapter.id, outcome: "signed", sync: true, tried: tried.join(",") });
      log("verify", { adapter: adapter.id, ok: true, restored: false, composer: composerHook(element), button: buttonHook(match.button) });
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    finishLater(adapter, match.button, element, original, plan.insertion, signature, plan, makeProceed(event, viaKeyboard, element, match.button), tried);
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
    if (result.verdict === "match") {
      markPresent(element, signature);
      showPlanWarning(plan);
      log("verify", { adapter: adapter.id, ok: true, restored: false, composer: composerHook(element) });
      return { ok: true };
    }
    if (result.verdict === "lost") await restoreOriginal(element, original);
    collapseCaret(element);
    toast(result.verdict === "flat"
      ? "The signature went in without its line breaks. Your text was kept."
      : "The signature was not added, because the editor would not accept it. Your text was kept.");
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
    return { element: element, isReply: reply, maxLength: truthCap(element) || 1000, urlWeight: false, enterBehavior: "newline" };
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
