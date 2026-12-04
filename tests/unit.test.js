"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const sharedSource = fs.readFileSync(path.join(root, "chromium/shared.js"), "utf8");
const contentSource = fs.readFileSync(path.join(root, "chromium/content.js"), "utf8");

function assert(condition, message) {
  if (!condition) throw new Error(message || "assertion failed");
}

function equal(actual, expected, message) {
  if (actual !== expected) {
    throw new Error((message || "not equal") + "\n  actual: " + JSON.stringify(actual) + "\n  expected: " + JSON.stringify(expected));
  }
}

function loadShared() {
  const context = { globalThis: {}, console: console };
  context.globalThis = context;
  vm.createContext(context);
  vm.runInContext(sharedSource, context);
  return context.SMS;
}

const SMS = loadShared();

function testMigrationKeepsSignatureAndTurnsFacebookOff() {
  const migrated = SMS.normalizeSettings({
    version: 1,
    globalEnabled: true,
    signature: "Keep me",
    separator: "em-dash",
    customSeparator: " ~ ",
    replyPolicy: "all",
    lengthPolicy: "trim",
    manualShortcutEnabled: true,
    debug: false,
    sites: {
      x: { enabled: true, overrideSignature: "", replyPolicy: "skip-replies" },
      nextdoor: { enabled: false, overrideSignature: "ND only", replyPolicy: "inherit" },
      pickax: { enabled: true, overrideSignature: "", replyPolicy: "replies-only" },
      facebook: { enabled: true, overrideSignature: "FB sig", replyPolicy: "all" },
      threads: { enabled: true, overrideSignature: "do not keep", replyPolicy: "all" }
    },
    customSites: [{
      id: "c-example-com",
      label: "example.com",
      host: "example.com",
      matchPatterns: ["*://example.com/*"],
      enabled: true,
      overrideSignature: "",
      replyPolicy: "inherit",
      enterSubmits: false,
      maxLength: null
    }]
  });
  equal(migrated.version, 2);
  equal(migrated.signature, "Keep me");
  equal(migrated.separator, "em-dash");
  equal(migrated.lengthPolicy, "trim");
  equal(migrated.manualShortcutEnabled, true);
  equal(migrated.useSameSignature, false);
  equal(migrated.sites.x.applyWhen, "posts");
  equal(migrated.sites.nextdoor.applyWhen, "off");
  equal(migrated.sites.nextdoor.signature, "ND only");
  equal(migrated.sites.pickax.applyWhen, "replies");
  equal(migrated.sites.facebook.applyWhen, "off");
  equal(migrated.sites.facebook.signature, "FB sig");
  equal(migrated.sites.facebook.lastApplyWhen, "both");
  equal(migrated.sites.truthsocial.applyWhen, "off");
  equal(migrated.sites.threads.applyWhen, "both", "Threads is on by default");
  equal(migrated.sites.threads.signature, "", "a pre-2 Threads entry is not carried over");
  equal(migrated.useSameSignature, false, "only real per-site signatures turn off the shared one");
  equal(migrated.customSites.length, 1);
  equal(migrated.customSites[0].applyWhen, "inherit");
  const again = SMS.normalizeSettings(migrated);
  equal(JSON.stringify(again), JSON.stringify(migrated), "migration is idempotent");
  const turnedOn = SMS.normalizeSettings(Object.assign({}, migrated, {
    sites: Object.assign({}, migrated.sites, {
      facebook: { applyWhen: "both", signature: "FB sig", lastApplyWhen: "both" }
    })
  }));
  equal(turnedOn.sites.facebook.applyWhen, "both", "a saved v2 Facebook choice stays on");
}

function testSameSignatureDefaultAndGarbage() {
  const plain = SMS.normalizeSettings({
    version: 1,
    signature: "Hello",
    sites: {
      x: { enabled: true, overrideSignature: "", replyPolicy: "inherit" },
      threads: { enabled: true }
    }
  });
  equal(plain.useSameSignature, true);
  equal(plain.signature, "Hello");
  equal(plain.sites.x.applyWhen, "both");
  equal(plain.sites.facebook.applyWhen, "off");
  equal(plain.sites.truthsocial.applyWhen, "off");
  const junk = [null, undefined, "nope", 4, [], { sites: null, customSites: "bad", threads: { enabled: true } }];
  junk.forEach(function (value) {
    const settings = SMS.normalizeSettings(value);
    equal(settings.version, 2);
    assert(settings.sites.facebook, "facebook record exists");
    assert(settings.sites.threads, "threads record exists");
  });
  equal(SMS.getSite("facebook").id, "facebook");
  equal(SMS.getSite("threads").label, "Threads");
  equal(SMS.findBuiltin("www.threads.com").id, "threads");
  equal(SMS.findBuiltin("threads.net").id, "threads");
  equal(SMS.parseHost("threads.net").error.indexOf("already in the built-in list") >= 0, true);
  equal(SMS.getSite("truthsocial").id, "truthsocial");
}

function testPlanInsertionAndApplyWhen() {
  const present = SMS.planInsertion({ body: "Hello\n\nSign off", signature: "Sign off", separator: "blank-line", lengthPolicy: "warn" });
  equal(present.action, "skip");
  equal(present.reason, "already-present");
  const empty = SMS.planInsertion({ body: "   ", signature: "Sign", separator: "blank-line", lengthPolicy: "warn" });
  equal(empty.reason, "empty-body");
  const warn = SMS.planInsertion({
    body: "x".repeat(270),
    signature: "signature text",
    separator: "newline",
    lengthPolicy: "warn",
    maxLength: 280,
    count: function (value) { return SMS.countLength(value, true); }
  });
  equal(warn.action, "insert");
  assert(warn.warning && warn.warning.indexOf("280") >= 0, "warn mentions the limit");
  const skipped = SMS.planInsertion({
    body: "x".repeat(270),
    signature: "signature text",
    separator: "newline",
    lengthPolicy: "skip",
    maxLength: 280
  });
  equal(skipped.action, "skip");
  equal(skipped.reason, "too-long");
  const trimmed = SMS.planInsertion({
    body: "x".repeat(270),
    signature: "signature text",
    separator: "newline",
    lengthPolicy: "trim",
    maxLength: 280
  });
  equal(trimmed.action, "insert");
  equal(trimmed.trimmed, true);
  assert(SMS.countLength(trimmed.combined, false) <= 280, "trimmed post fits");
  const settings = SMS.normalizeSettings({ version: 2, globalEnabled: true, sites: { x: { applyWhen: "posts", signature: "", lastApplyWhen: "posts" } } });
  equal(SMS.shouldApply(settings, "x", false), true);
  equal(SMS.shouldApply(settings, "x", true), false);
  settings.sites.facebook.applyWhen = "replies";
  equal(SMS.shouldApply(settings, "facebook", true), true);
  equal(SMS.shouldApply(settings, "facebook", false), false);
  settings.globalEnabled = false;
  equal(SMS.shouldApply(settings, "x", false), false);
  settings.globalEnabled = true;
  settings.useSameSignature = true;
  settings.signature = "Global";
  settings.sites.x.signature = "Local";
  equal(SMS.signatureFor(settings, "x"), "Global");
  settings.useSameSignature = false;
  equal(SMS.signatureFor(settings, "x"), "Local");
  settings.sites.nextdoor.signature = "   ";
  equal(SMS.signatureFor(settings, "nextdoor"), "Global");
}

function testQuotaDoesNotDropSignatures() {
  const long = "S".repeat(1500);
  const settings = SMS.defaultSettings();
  settings.signature = long;
  settings.useSameSignature = false;
  Object.keys(settings.sites).forEach(function (id) { settings.sites[id].signature = long; });
  const part = SMS.partitionForStorage(settings);
  equal(part.storedLocally, true);
  equal(part.settings.signature, "");
  equal(part.settings.sites.x.signature, "");
  equal(part.local.signature, long);
  equal(part.local.sites.facebook, long);
  equal(part.local.sites.truthsocial, long);
  const restored = SMS.normalizeSettings(part.settings);
  restored.signature = part.local.signature;
  Object.keys(part.local.sites).forEach(function (id) { restored.sites[id].signature = part.local.sites[id]; });
  equal(restored.signature.length, 1500);
  equal(restored.sites.x.signature, long);
  const small = SMS.defaultSettings();
  small.signature = "short";
  const fitted = SMS.partitionForStorage(small);
  equal(fitted.storedLocally, false);
  equal(fitted.settings.signature, "short");
  equal(fitted.local, null);
}

function testVerifyRejectsLastLineOnly() {
  const original = "Hello\nWorld";
  const insertion = "\n\n— VeteranPrepper\nhttps://example.com/sig";
  const combined = original + insertion;
  assert(SMS.textMatchesPlan(combined, original, insertion), "full multiline signature matches");
  assert(SMS.textMatchesPlan(combined + "\n", original, insertion), "a trailing break still matches");
  assert(!SMS.textMatchesPlan("https://example.com/sig", original, insertion), "last line only is rejected");
  assert(!SMS.textMatchesPlan(original, original, insertion), "unchanged editor is rejected");
  assert(!SMS.textMatchesPlan("— VeteranPrepper\nhttps://example.com/sig", original, insertion), "dropped body is rejected");
}

function testRichInsertDoesNotUseHtmlPaste() {
  const start = contentSource.indexOf("function insertRichText");
  const end = contentSource.indexOf("function setNativeValue");
  const body = contentSource.slice(start, end);
  assert(start > 0 && end > start, "insertRichText exists");
  assert(body.indexOf("innerHTML") < 0, "insertRichText does not touch innerHTML");
  assert(body.indexOf("textContent") < 0, "insertRichText does not assign textContent");
  assert(body.indexOf("ClipboardEvent") < 0, "insertRichText does not paste");
  assert(body.indexOf("text/html") < 0, "insertRichText does not build HTML");
  assert(body.indexOf("insertText") >= 0, "insertRichText uses insertText");
  assert(contentSource.indexOf('new ClipboardEvent("paste"') < 0 || contentSource.indexOf("text/html") < 0, "no HTML clipboard paste remains");
  assert(contentSource.indexOf("text/html") < 0, "HTML clipboard payload is gone");
  assert(contentSource.indexOf('id: "threads"') >= 0, "threads adapter is registered");
}

async function testJsdomInsertKeepsEveryLine() {
  let JSDOM;
  try {
    JSDOM = require("jsdom").JSDOM;
  } catch (err) {
    console.log("skip jsdom insert test (jsdom not installed)");
    return;
  }
  const dom = new JSDOM("<!DOCTYPE html><body><div id='editor' contenteditable='true' data-lexical-editor='true' role='textbox'><p><span data-lexical-text='true'>Hello</span></p></div></body>", { url: "https://facebook.com/", runScripts: "outside-only" });
  const editor = dom.window.document.getElementById("editor");
  let htmlWrites = 0;
  const descriptor = Object.getOwnPropertyDescriptor(dom.window.Element.prototype, "innerHTML");
  Object.defineProperty(editor, "innerHTML", {
    configurable: true,
    get: function () { return descriptor.get.call(this); },
    set: function (value) { htmlWrites += 1; descriptor.set.call(this, value); }
  });
  const paragraphs = function () {
    return Array.from(editor.querySelectorAll(":scope > p"));
  };
  editor.ownerDocument.execCommand = function (command, ui, value) {
    if (command === "insertText") {
      let blocks = paragraphs();
      let last = blocks[blocks.length - 1];
      if (!last) {
        last = editor.ownerDocument.createElement("p");
        editor.append(last);
      }
      let span = last.querySelector("[data-lexical-text='true']");
      if (!span) {
        span = editor.ownerDocument.createElement("span");
        span.setAttribute("data-lexical-text", "true");
        last.append(span);
      }
      span.append(editor.ownerDocument.createTextNode(value));
      return true;
    }
    if (command === "insertParagraph" || command === "insertLineBreak") {
      const paragraph = editor.ownerDocument.createElement("p");
      editor.append(paragraph);
      return true;
    }
    return false;
  };
  const context = dom.getInternalVMContext();
  context.globalThis = context;
  context.__SMS_ALLOW_TEST__ = true;
  context.chrome = {
    storage: {
      sync: { get: function (key, cb) { cb({}); } },
      local: { get: function (key, cb) { cb({}); } },
      onChanged: { addListener: function () {} }
    },
    runtime: { onMessage: { addListener: function () {} }, sendMessage: function () {} }
  };
  vm.runInContext(sharedSource, context);
  vm.runInContext(contentSource, context);
  const test = context.__SMS_TEST__;
  equal(test.version, "1.2.1");
  equal(test.getSite("threads").label, "Threads");
  equal(test.getSite("facebook").label, "Facebook");
  assert(test.listAdapters().indexOf("threads") >= 0, "threads is listed");
  assert(test.listAdapters().indexOf("facebook") >= 0, "facebook is listed");
  assert(test.listAdapters().indexOf("truthsocial") >= 0, "truth social is listed");
  const original = test.readComposerText(editor);
  const insertion = "\n\n— VeteranPrepper\nhttps://example.com/sig";
  test.insertRichText(editor, insertion);
  const actual = test.readComposerText(editor);
  assert(test.textMatchesPlan(actual, original, insertion), "every line of the signature survived, got: " + JSON.stringify(actual));
  equal(htmlWrites, 0, "the editor innerHTML setter was not used");
  editor.ownerDocument.execCommand = function (command, ui, value) {
    if (command === "insertText") {
      editor.textContent = value;
      return true;
    }
    return true;
  };
  const brokenOriginal = "Hello\nWorld";
  editor.textContent = brokenOriginal;
  test.insertRichText(editor, insertion);
  assert(!test.textMatchesPlan(test.readComposerText(editor), brokenOriginal, insertion), "a last-line editor does not pass verification");
}

async function testOptionsPageRendersSites() {
  let JSDOM;
  try {
    JSDOM = require("jsdom").JSDOM;
  } catch (err) {
    console.log("skip options render test");
    return;
  }
  const html = fs.readFileSync(path.join(root, "chromium/options.html"), "utf8");
  const dom = new JSDOM(html, { url: "https://example.com/options.html", runScripts: "outside-only" });
  const context = dom.getInternalVMContext();
  const stored = {};
  function storeGet(key, cb) {
    const out = {};
    out[key] = stored[key];
    cb(out);
  }
  context.chrome = {
    storage: {
      sync: {
        get: storeGet,
        set: function (payload, cb) { Object.assign(stored, payload); if (cb) cb(); }
      },
      local: {
        get: storeGet,
        set: function (payload, cb) { Object.assign(stored, payload); if (cb) cb(); },
        remove: function (key, cb) { delete stored[key]; if (cb) cb(); }
      },
      onChanged: { addListener: function () {} }
    },
    runtime: {
      sendMessage: function () {},
      lastError: null,
      onMessage: { addListener: function () {} }
    },
    commands: {
      getAll: function (cb) {
        const list = [
          { name: "toggle-extension", shortcut: "Alt+Shift+O" },
          { name: "insert-signature", shortcut: "Alt+Shift+S" }
        ];
        if (cb) cb(list);
        return Promise.resolve(list);
      }
    }
  };
  vm.runInContext(sharedSource, context);
  vm.runInContext(fs.readFileSync(path.join(root, "chromium/options.js"), "utf8"), context);
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  const text = dom.window.document.querySelector("#site-list").textContent;
  assert(text.indexOf("Facebook") >= 0, "options lists Facebook");
  assert(text.indexOf("Truth Social") >= 0, "options lists Truth Social");
  assert(text.indexOf("Threads") >= 0, "options lists Threads");
  const areas = dom.window.document.querySelectorAll("#site-list textarea");
  equal(areas.length, 6);
  dom.window.document.querySelector("#use-same").checked = true;
  dom.window.document.querySelector("#use-same").dispatchEvent(new dom.window.Event("change"));
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  const disabled = Array.from(dom.window.document.querySelectorAll("#site-list textarea")).every(function (node) { return node.disabled; });
  assert(disabled, "use-same greys out per-site signatures");
  assert(dom.window.document.querySelector("#toggle-shortcut").textContent.indexOf("Alt+Shift+O") >= 0, "options shows the on/off binding");
}

function testJudgeInsertion() {
  const original = "Hello\nWorld";
  const insertion = "\n\n— VeteranPrepper";
  const sig = "— VeteranPrepper";
  equal(SMS.judgeInsertion(original + insertion, original, insertion, sig), "match");
  equal(SMS.judgeInsertion("Hello World\u200b\n— VeteranPrepper", original, insertion, sig), "match", "line structure and invisible characters do not matter");
  equal(SMS.judgeInsertion("Hello\u00a0\nWorld\n\n\n— VeteranPrepper\n", original, insertion, sig), "match");
  equal(SMS.judgeInsertion(original, original, insertion, sig), "unchanged");
  equal(SMS.judgeInsertion("Hello World ", original, insertion, sig), "unchanged");
  equal(SMS.judgeInsertion("Hello\nWorld\n— VeteranPrepper — VeteranPrepper", original, insertion, sig), "preserved");
  equal(SMS.judgeInsertion("— VeteranPrepper", original, insertion, sig), "lost");
  equal(SMS.judgeInsertion("", original, insertion, sig), "lost");
  equal(SMS.judgeInsertion("Hello", original, insertion, sig), "lost");
}

function envFor(url, html, stored) {
  let JSDOM;
  try {
    JSDOM = require("jsdom").JSDOM;
  } catch (err) {
    return null;
  }
  const dom = new JSDOM("<!DOCTYPE html><body>" + html + "</body>", { url: url, runScripts: "outside-only", pretendToBeVisual: true });
  const window = dom.window;
  const context = dom.getInternalVMContext();
  context.globalThis = context;
  context.__SMS_ALLOW_TEST__ = true;
  if (!("isContentEditable" in window.HTMLElement.prototype)) {
    Object.defineProperty(window.HTMLElement.prototype, "isContentEditable", {
      configurable: true,
      get: function () {
        const attr = this.closest("[contenteditable]");
        return !!attr && attr.getAttribute("contenteditable") !== "false";
      }
    });
  }
  if (!context.PointerEvent) context.PointerEvent = window.MouseEvent;
  context.DataTransfer = function () {
    this.data = {};
    this.setData = function (type, value) { this.data[type] = value; };
    this.getData = function (type) { return this.data[type] || ""; };
  };
  context.ClipboardEvent = class extends window.Event {
    constructor(type, init) {
      super(type, init);
      this.clipboardData = init && init.clipboardData;
    }
  };
  context.chrome = {
    storage: {
      sync: { get: function (key, cb) { cb(stored ? { settings: stored } : {}); } },
      local: { get: function (key, cb) { cb({}); } },
      onChanged: { addListener: function () {} }
    },
    runtime: { onMessage: { addListener: function () {} }, sendMessage: function () {} }
  };
  vm.runInContext(sharedSource, context);
  vm.runInContext(contentSource, context);
  return { dom: dom, window: window, document: window.document, test: context.__SMS_TEST__ };
}

const DRAFT_HTML = "<div id='e' class='public-DraftEditor-content' contenteditable='true' role='textbox' data-testid='tweetTextarea_0'><div data-block='true'><div><span data-text='true'>Hello</span></div></div></div>";
const LEXICAL_HTML = "<div id='e' contenteditable='true' data-lexical-editor='true' role='textbox'><p><span data-lexical-text='true'>Hello</span></p></div>";
const PLAIN_HTML = "<div id='e' contenteditable='true' role='textbox'>Hello</div>";
const SIGNATURE = "— VeteranPrepper";
const INSERTION = "\n\n" + SIGNATURE;

function appendDraftLines(editor, text) {
  const doc = editor.ownerDocument;
  const lines = text.split("\n");
  lines.forEach(function (line, index) {
    if (index === 0) {
      const blocks = editor.querySelectorAll("[data-block='true']");
      const span = blocks[blocks.length - 1].querySelector("[data-text='true']");
      span.textContent += line;
      return;
    }
    const block = doc.createElement("div");
    block.setAttribute("data-block", "true");
    const inner = doc.createElement("div");
    const span = doc.createElement("span");
    span.setAttribute("data-text", "true");
    span.textContent = line;
    inner.append(span);
    block.append(inner);
    editor.append(block);
  });
}

function appendLexicalLines(editor, text) {
  const doc = editor.ownerDocument;
  text.split("\n").forEach(function (line, index) {
    let paragraph;
    if (index === 0) {
      const all = editor.querySelectorAll(":scope > p");
      paragraph = all[all.length - 1];
    } else {
      paragraph = doc.createElement("p");
      editor.append(paragraph);
    }
    if (!line) {
      if (!paragraph.firstChild) paragraph.append(doc.createElement("br"));
      return;
    }
    const br = paragraph.querySelector("br");
    if (br) br.remove();
    let span = paragraph.querySelector("[data-lexical-text='true']");
    if (!span) {
      span = doc.createElement("span");
      span.setAttribute("data-lexical-text", "true");
      paragraph.append(span);
    }
    span.textContent += line;
  });
}

function wireLexical(env, delay, options) {
  const editor = env.document.getElementById("e");
  const opts = options || {};
  const queue = [];
  env.document.execCommand = function (command, ui, value) {
    if (opts.noType) return false;
    if (command === "insertText") {
      window_setTimeout(function () { appendLexicalLines(editor, value); }, delay);
      return true;
    }
    if (command === "insertParagraph" || command === "insertLineBreak") {
      window_setTimeout(function () { appendLexicalLines(editor, "\n"); }, delay);
      return true;
    }
    return false;
  };
  function window_setTimeout(fn, ms) { queue.push(setTimeout(fn, ms)); }
  editor.addEventListener("paste", function (event) {
    if (opts.noPaste) return;
    event.preventDefault();
    appendLexicalLines(editor, event.clipboardData.getData("text/plain"));
  });
  return editor;
}

async function testDraftEditorSignsThroughPlainPaste() {
  const env = envFor("https://x.com/home", DRAFT_HTML);
  if (!env) return console.log("skip draft test (jsdom not installed)");
  const editor = env.document.getElementById("e");
  env.document.execCommand = function () { return true; };
  editor.addEventListener("paste", function (event) {
    event.preventDefault();
    appendDraftLines(editor, event.clipboardData.getData("text/plain"));
  });
  const test = env.test;
  equal(test.editorKind(editor), "draft");
  equal(test.strategyOrder(editor)[0], "paste", "X-style editors take the plain paste first");
  const original = test.readComposerText(editor);
  equal(original, "Hello");
  const used = test.insertSignatureInto("x", editor, INSERTION);
  equal(used, "paste");
  equal(test.readComposerText(editor), "Hello\n\n" + SIGNATURE);
  assert(test.textMatchesPlan(test.readComposerText(editor), original, INSERTION), "verifies at once, no waiting");
}

async function testLateLexicalUpdateIsWaitedFor() {
  const env = envFor("https://www.facebook.com/", LEXICAL_HTML);
  if (!env) return console.log("skip late-lexical test");
  const editor = wireLexical(env, 300);
  const test = env.test;
  const original = test.readComposerText(editor);
  const tried = [test.insertSignatureInto("facebook", editor, INSERTION)];
  equal(tried[0], "type");
  assert(test.judgeInsertion(test.readComposerText(editor), original, INSERTION, SIGNATURE) !== "match", "nothing has rendered yet");
  const result = await test.verifyAndRepair({ id: "facebook" }, editor, original, INSERTION, SIGNATURE, tried);
  equal(result.verdict, "match");
  equal(test.readComposerText(editor), "Hello\n\n" + SIGNATURE, "signed exactly once");
  equal(tried.join(","), "type", "the late render did not trigger a second insert");
}

async function testLexicalFallsBackToPlainPaste() {
  const env = envFor("https://www.facebook.com/", LEXICAL_HTML);
  if (!env) return console.log("skip lexical paste fallback test");
  const editor = wireLexical(env, 0, { noType: true });
  const test = env.test;
  const original = test.readComposerText(editor);
  const tried = [test.insertSignatureInto("facebook", editor, INSERTION)];
  const result = await test.verifyAndRepair({ id: "facebook" }, editor, original, INSERTION, SIGNATURE, tried);
  equal(result.verdict, "match");
  equal(tried.join(","), "type,paste");
  equal(test.readComposerText(editor), "Hello\n\n" + SIGNATURE);
}

async function testGuardKeepsPostWhenSignatureCannotBeAdded() {
  const env = envFor("https://www.facebook.com/", LEXICAL_HTML);
  if (!env) return console.log("skip unsignable test");
  const editor = wireLexical(env, 0, { noType: true, noPaste: true });
  const test = env.test;
  const original = test.readComposerText(editor);
  const tried = [test.insertSignatureInto("facebook", editor, INSERTION)];
  let proceeded = 0;
  await test.finishLater({ id: "facebook" }, null, editor, original, INSERTION, SIGNATURE, { action: "insert" }, function () { proceeded += 1; }, tried);
  equal(test.readComposerText(editor), "Hello", "the user's text is untouched");
  equal(proceeded, 1, "an untouched post is let through unsigned");
  const toast = env.document.getElementById("sms-toast-host").shadowRoot.querySelector("p").textContent;
  assert(toast.indexOf("sent as you wrote it") >= 0, "toast says so: " + toast);
}

async function testGuardRestoresAndStopsOnlyWhenTextIsReallyGone() {
  const env = envFor("https://www.facebook.com/", PLAIN_HTML);
  if (!env) return console.log("skip destructive editor test");
  const editor = env.document.getElementById("e");
  let restoreWorks = true;
  env.document.execCommand = function (command, ui, value) {
    if (command === "insertText") {
      editor.textContent = restoreWorks ? value : "";
      return true;
    }
    if (command === "delete") {
      editor.textContent = "";
      return true;
    }
    return false;
  };
  const test = env.test;
  const original = test.readComposerText(editor);
  const tried = [test.insertSignatureInto("facebook", editor, INSERTION)];
  equal(test.readComposerText(editor), SIGNATURE, "the editor replaced the text, as a hostile editor would");
  let proceeded = 0;
  await test.finishLater({ id: "facebook" }, null, editor, original, INSERTION, SIGNATURE, { action: "insert" }, function () { proceeded += 1; }, tried);
  equal(test.readComposerText(editor), "Hello", "the original text was restored");
  equal(proceeded, 1, "restored text is posted as written");
  env.document.getElementById("sms-toast-host").remove();

  restoreWorks = false;
  editor.textContent = "Hello";
  const tried2 = [test.insertSignatureInto("facebook", editor, INSERTION)];
  let proceeded2 = 0;
  await test.finishLater({ id: "facebook" }, null, editor, "Hello", INSERTION, SIGNATURE, { action: "insert" }, function () { proceeded2 += 1; }, tried2);
  equal(proceeded2, 0, "text really gone and not restorable: the post is stopped");
  const toast = env.document.getElementById("sms-toast-host").shadowRoot.querySelector("p").textContent;
  assert(toast.indexOf("Post was stopped") >= 0, "toast: " + toast);
}

function testXReplyDetection() {
  const home = envFor("https://x.com/home", "<div data-testid='tweetTextarea_0'><div id='e' contenteditable='true'></div></div>");
  if (!home) return console.log("skip X reply test");
  equal(home.test.xIsReply(home.document.getElementById("e")), false, "home composer is a post");
  const status = envFor("https://x.com/someone/status/1234567890", "<div id='e' contenteditable='true' aria-label='Post text'></div>");
  equal(status.test.xIsReply(status.document.getElementById("e")), true, "inline composer on a status page is a reply");
  const dialogReply = envFor("https://x.com/compose/post", "<div role='dialog'><article data-testid='tweet'>t</article><div id='e' contenteditable='true' aria-label='Post text'></div></div>");
  equal(dialogReply.test.xIsReply(dialogReply.document.getElementById("e")), true, "reply dialog shows the tweet");
  const dialogPost = envFor("https://x.com/compose/post", "<div role='dialog'><div id='e' contenteditable='true' aria-label='Post text'></div></div>");
  equal(dialogPost.test.xIsReply(dialogPost.document.getElementById("e")), false, "compose dialog is a post");
  const described = envFor("https://x.com/home", "<div id='p'>Post your reply</div><div id='e' contenteditable='true' aria-describedby='p'></div>");
  equal(described.test.xIsReply(described.document.getElementById("e")), true, "placeholder text marks a reply");
  const remembered = envFor("https://x.com/home", "<div id='p'>Post your reply</div><div id='e' contenteditable='true' aria-describedby='p'></div>");
  const box = remembered.document.getElementById("e");
  remembered.test.xNoteFocus(box);
  remembered.document.getElementById("p").remove();
  equal(remembered.test.xIsReply(box), true, "reply is remembered after the placeholder disappears");
}

async function testXPostIsSignedOnButtonPress() {
  const html = "<div role='dialog'><div data-testid='tweetTextarea_0'><div id='e' class='public-DraftEditor-content' contenteditable='true' role='textbox'><div data-block='true'><div><span data-text='true'>Hello</span></div></div></div></div><button type='button' id='b' data-testid='tweetButton'>Post</button></div>";
  const stored = { version: 2, globalEnabled: true, useSameSignature: true, signature: SIGNATURE, separator: "blank-line", sites: { x: { applyWhen: "both" } } };
  const env = envFor("https://x.com/home", html, stored);
  if (!env) return console.log("skip X end-to-end test");
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  const editor = env.document.getElementById("e");
  env.document.execCommand = function () { return false; };
  editor.addEventListener("paste", function (event) {
    event.preventDefault();
    appendDraftLines(editor, event.clipboardData.getData("text/plain"));
  });
  editor.focus();
  const down = new env.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 });
  env.document.getElementById("b").dispatchEvent(down);
  equal(env.test.readComposerText(editor), "Hello\n\n" + SIGNATURE, "the post button press signs the X post");
  equal(down.defaultPrevented, false, "the press itself is not blocked when the text verifies at once");
}

async function testXSkippedWhenOnlyRepliesAreSigned() {
  const html = "<div data-testid='tweetTextarea_0'><div id='e' class='public-DraftEditor-content' contenteditable='true' role='textbox'><div data-block='true'><div><span data-text='true'>Hello</span></div></div></div></div><button type='button' id='b' data-testid='tweetButtonInline'>Post</button>";
  const stored = { version: 2, globalEnabled: true, useSameSignature: true, signature: SIGNATURE, separator: "blank-line", sites: { x: { applyWhen: "replies" } } };
  const env = envFor("https://x.com/home", html, stored);
  if (!env) return console.log("skip X replies-only test");
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  const editor = env.document.getElementById("e");
  env.document.execCommand = function () { return false; };
  env.document.getElementById("b").dispatchEvent(new env.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 }));
  equal(env.test.readComposerText(editor), "Hello", "a plain post is left alone when only replies are signed");
}

async function testThreadsPostIsSignedAndPressIsReplayed() {
  const html = "<div role='dialog' aria-label='New thread'><div id='e' contenteditable='true' data-lexical-editor='true' role='textbox' aria-placeholder='What is new?'><p><span data-lexical-text='true'>Hello</span></p></div><div id='b' role='button'>Post</div></div>";
  const stored = { version: 2, globalEnabled: true, useSameSignature: true, signature: SIGNATURE, separator: "blank-line", sites: { threads: { applyWhen: "both" } } };
  const env = envFor("https://www.threads.com/", html, stored);
  if (!env) return console.log("skip Threads test");
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  const editor = wireLexical(env, 80);
  const button = env.document.getElementById("b");
  const clicks = [];
  button.addEventListener("click", function () { clicks.push(env.test.readComposerText(editor)); });
  editor.focus();
  button.dispatchEvent(new env.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 }));
  await new Promise(function (resolve) { setTimeout(resolve, 900); });
  equal(env.test.readComposerText(editor), "Hello\n\n" + SIGNATURE, "the Threads post is signed once");
  equal(clicks.length, 1, "the press is replayed exactly once, after the signature is in");
  equal(clicks[0], "Hello\n\n" + SIGNATURE, "the replayed press sees the signed text");
}

async function testThreadsReplyAndDirectMessages() {
  const reply = envFor("https://www.threads.net/@bob/post/abc", "<div id='e' contenteditable='true' data-lexical-editor='true' role='textbox' aria-placeholder='Reply to bob'></div>");
  if (!reply) return console.log("skip Threads reply test");
  equal(reply.test.threadsIsReply(reply.document.getElementById("e")), true, "placeholder says reply");
  const post = envFor("https://www.threads.net/", "<div id='e' contenteditable='true' data-lexical-editor='true' role='textbox' aria-placeholder='What is new?'></div>");
  equal(post.test.threadsIsReply(post.document.getElementById("e")), false);
  const dialogReply = envFor("https://www.threads.net/", "<div role='dialog'><h2>Reply</h2><div id='e' contenteditable='true' data-lexical-editor='true' role='textbox'></div></div>");
  equal(dialogReply.test.threadsIsReply(dialogReply.document.getElementById("e")), true, "reply dialog heading");
  const stored = { version: 2, globalEnabled: true, useSameSignature: true, signature: SIGNATURE, separator: "blank-line", sites: { threads: { applyWhen: "both" } } };
  const dm = envFor("https://www.threads.com/messages/t/123", "<div id='e' contenteditable='true' data-lexical-editor='true' role='textbox'><p><span data-lexical-text='true'>Hello</span></p></div><div id='b' role='button'>Send</div>", stored);
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  const editor = wireLexical(dm, 0);
  dm.document.getElementById("b").dispatchEvent(new dm.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 }));
  await new Promise(function (resolve) { setTimeout(resolve, 200); });
  equal(dm.test.readComposerText(editor), "Hello", "direct messages are never signed");
}

async function testSettingsAreOnlyRewrittenWhenMigrationIsNeeded() {
  const writes = [];
  function load(raw) {
    const context = { chrome: { runtime: {}, storage: { sync: { get: function (key, cb) { cb(raw ? { settings: raw } : {}); }, set: function (payload, cb) { writes.push(payload); cb(); } }, local: { get: function (key, cb) { cb({}); }, set: function (p, cb) { cb(); }, remove: function (k, cb) { cb(); } } } } };
    context.globalThis = context;
    vm.createContext(context);
    vm.runInContext(sharedSource, context);
    return context.SMS;
  }
  equal(await load(null).needsMigration(), false, "fresh install has nothing to migrate");
  equal(await load({ version: 1, signature: "a", sites: {} }).needsMigration(), true, "v1 settings migrate");
  const current = SMS.defaultSettings();
  current.signature = "kept";
  equal(await load(current).needsMigration(), false, "current settings are left alone");
  const noThreads = SMS.defaultSettings();
  delete noThreads.sites.threads;
  equal(await load(noThreads).needsMigration(), true, "a missing built-in site is added once");
}

(async function main() {
  const tests = [
    testMigrationKeepsSignatureAndTurnsFacebookOff,
    testSameSignatureDefaultAndGarbage,
    testPlanInsertionAndApplyWhen,
    testQuotaDoesNotDropSignatures,
    testVerifyRejectsLastLineOnly,
    testRichInsertDoesNotUseHtmlPaste,
    testJsdomInsertKeepsEveryLine,
    testOptionsPageRendersSites,
    testJudgeInsertion,
    testDraftEditorSignsThroughPlainPaste,
    testLateLexicalUpdateIsWaitedFor,
    testLexicalFallsBackToPlainPaste,
    testGuardKeepsPostWhenSignatureCannotBeAdded,
    testGuardRestoresAndStopsOnlyWhenTextIsReallyGone,
    testXReplyDetection,
    testXPostIsSignedOnButtonPress,
    testXSkippedWhenOnlyRepliesAreSigned,
    testThreadsPostIsSignedAndPressIsReplayed,
    testThreadsReplyAndDirectMessages,
    testSettingsAreOnlyRewrittenWhenMigrationIsNeeded
  ];
  for (const test of tests) {
    await test();
    console.log("ok " + test.name);
  }
  console.log("all tests passed");
})().catch(function (err) {
  console.error(err);
  process.exit(1);
});
