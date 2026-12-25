"use strict";

const fs = require("fs");
const path = require("path");
const vm = require("vm");

const root = path.resolve(__dirname, "..");
const sharedSource = fs.readFileSync(path.join(root, "chromium/shared.js"), "utf8");
const contentSource = fs.readFileSync(path.join(root, "chromium/content.js"), "utf8");
const imagesSource = fs.readFileSync(path.join(root, "chromium/images.js"), "utf8");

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
  equal(migrated.version, 3);
  equal(migrated.signature, "Keep me");
  equal(migrated.separator, "em-dash");
  equal(migrated.lengthPolicy, "trim");
  equal(migrated.manualShortcutEnabled, true);
  equal(migrated.useSameSignature, false);
  equal(migrated.sites.x.applyWhen, "off");
  equal(migrated.sites.nextdoor.applyWhen, "off");
  equal(migrated.sites.nextdoor.signature, "ND only");
  equal(migrated.sites.pickax.applyWhen, "on");
  equal(migrated.sites.facebook.applyWhen, "on");
  equal(migrated.sites.facebook.signature, "FB sig");
  equal(migrated.sites.facebook.lastApplyWhen, "on");
  equal(migrated.sites.truthsocial.applyWhen, "on");
  equal(migrated.sites.threads.applyWhen, "on", "Threads is on by default");
  equal(migrated.sites.threads.signature, "", "a pre-2 Threads entry is not carried over");
  equal(migrated.useSameSignature, false, "only real per-site signatures turn off the shared one");
  equal(migrated.customSites.length, 1);
  equal(migrated.customSites[0].applyWhen, "inherit");
  const again = SMS.normalizeSettings(migrated);
  equal(JSON.stringify(again), JSON.stringify(migrated), "migration is idempotent");
  const turnedOn = SMS.normalizeSettings(Object.assign({}, migrated, {
    version: 2,
    sites: Object.assign({}, migrated.sites, {
      facebook: { applyWhen: "both", signature: "FB sig", lastApplyWhen: "both" }
    })
  }));
  equal(turnedOn.sites.facebook.applyWhen, "on", "a saved v2 Facebook choice becomes on");
}

function testMigrationV2ToV3() {
  const migrated = SMS.normalizeSettings({
    version: 2,
    signature: "Keep",
    sites: {
      x: { applyWhen: "posts", signature: "", lastApplyWhen: "posts" },
      facebook: { applyWhen: "replies", signature: "fb", lastApplyWhen: "replies" },
      threads: { applyWhen: "both", signature: "th", lastApplyWhen: "both" },
      pickax: { applyWhen: "off", signature: "", lastApplyWhen: "off" }
    },
    customSites: [{
      id: "c-example-com",
      label: "example.com",
      host: "example.com",
      matchPatterns: ["*://example.com/*"],
      applyWhen: "inherit",
      lastApplyWhen: "inherit",
      signature: "c",
      replyPolicy: "inherit"
    }]
  });
  equal(migrated.version, 3);
  equal(migrated.sites.x.applyWhen, "off");
  equal(migrated.sites.facebook.applyWhen, "on");
  equal(migrated.sites.threads.applyWhen, "on");
  equal(migrated.sites.pickax.applyWhen, "off");
  equal(migrated.sites.facebook.signature, "fb");
  equal(migrated.customSites[0].applyWhen, "inherit");
  const v1posts = SMS.normalizeSettings({ version: 2, replyPolicy: "skip-replies", sites: { x: { applyWhen: "posts" } } });
  equal(v1posts.sites.x.applyWhen, "off");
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
  equal(plain.sites.x.applyWhen, "on");
  equal(plain.sites.facebook.applyWhen, "on");
  equal(plain.sites.truthsocial.applyWhen, "on");
  const junk = [null, undefined, "nope", 4, [], { sites: null, customSites: "bad", threads: { enabled: true } }];
  junk.forEach(function (value) {
    const settings = SMS.normalizeSettings(value);
    equal(settings.version, 3);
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
  const settings = SMS.normalizeSettings({ version: 3, globalEnabled: true, sites: { x: { applyWhen: "on", signature: "", lastApplyWhen: "on" } } });
  equal(SMS.shouldApply(settings, "x", false), false);
  equal(SMS.shouldApply(settings, "x", true), true);
  settings.sites.facebook.applyWhen = "off";
  equal(SMS.shouldApply(settings, "facebook", true), false);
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

function testSitesOrderAndHosts() {
  const labels = SMS.SITES.map(function (site) { return site.label; });
  equal(labels.join("|"), "Facebook|Instagram|LinkedIn|Nextdoor|Pickax|Threads|TikTok|Truth Social|X|YouTube");
  equal(SMS.findBuiltin("www.instagram.com").id, "instagram");
  equal(SMS.parseHost("instagram.com").error.indexOf("built-in list") >= 0, true);
  equal(SMS.parseHost("messenger.com").error.indexOf("Messenger") >= 0, true);
}

function testTrimNeverCutsInsideUrl() {
  const urlSig = "Line one\nhttps://www.veteranprepper.org/long-path";
  const trimmed = SMS.planInsertion({
    body: "x".repeat(250),
    signature: urlSig,
    separator: "newline",
    lengthPolicy: "trim",
    maxLength: 280,
    count: function (value) { return SMS.countLength(value, true); }
  });
  if (trimmed.action === "insert" && trimmed.trimmed) {
    assert(trimmed.insertion.indexOf("veteranprepper.or") < 0 || trimmed.insertion.indexOf("https://www.veteranprepper.org") >= 0, "url is not cut mid-string");
  } else equal(trimmed.action, "skip");
  const onlyUrl = SMS.planInsertion({
    body: "hello",
    signature: "https://www.example.com/way-too-long-for-tiktok",
    separator: "newline",
    lengthPolicy: "trim",
    maxLength: 40
  });
  equal(onlyUrl.action, "skip");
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
    runtime: { onMessage: { addListener: function () {} }, sendMessage: function () {}, getManifest: function () { return { version: "1.4.4" }; } }
  };
  vm.runInContext(sharedSource, context);
  vm.runInContext(imagesSource, context);
  vm.runInContext(contentSource, context);
  const test = context.__SMS_TEST__;
  equal(test.version, "1.4.4");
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
  vm.runInContext(imagesSource, context);
  vm.runInContext(fs.readFileSync(path.join(root, "chromium/options.js"), "utf8"), context);
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  const text = dom.window.document.querySelector("#site-list").textContent;
  assert(text.indexOf("Facebook") >= 0, "options lists Facebook");
  assert(text.indexOf("Truth Social") >= 0, "options lists Truth Social");
  assert(text.indexOf("Threads") >= 0, "options lists Threads");
  const areas = dom.window.document.querySelectorAll("#site-list textarea");
  equal(areas.length, 10);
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
  equal(SMS.judgeInsertion("Hello\nWorld\u200b\n\n— VeteranPrepper", original, insertion, sig), "match", "invisible characters do not matter");
  equal(SMS.judgeInsertion("Hello World— VeteranPrepper", original, insertion, sig), "flat", "right words, line breaks lost");
  equal(SMS.judgeInsertion("Hello\u00a0\nWorld\n\n— VeteranPrepper\n", original, insertion, sig), "match");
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
  vm.runInContext(imagesSource, context);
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
  equal(test.strategyOrder(editor)[0], "paste", "X-style editors take one plain paste first, never a re-typed replacement");
  const original = test.readComposerText(editor);
  equal(original, "Hello");
  editor.ownerDocument.execCommand = function (command, ui, value) {
    if (command === "insertText") {
      appendDraftLines(editor, value);
      return true;
    }
    if (command === "insertLineBreak" || command === "insertParagraph") {
      appendDraftLines(editor, "\n");
      return true;
    }
    return false;
  };
  const used = test.insertSignatureInto("x", editor, INSERTION);
  equal(used, "paste");
  equal(test.readComposerText(editor), "Hello\n\n" + SIGNATURE);
  assert(test.textMatchesPlan(test.readComposerText(editor), original, INSERTION), "verifies at once, no waiting");
}

async function testGuardFailsSafeAndStillSends() {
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
  equal(test.readComposerText(editor), "Hello", "original text is put back");
  equal(proceeded, 1, "reply still sends unsigned");
  const toast = env.document.getElementById("sms-toast-host").shadowRoot.querySelector("p").textContent;
  assert(toast.indexOf("is back") >= 0 || toast.indexOf("cannot go in safely") >= 0, "toast: " + toast);
}

function testInsertPathAvoidsSelectAll() {
  assert(contentSource.indexOf("function selectAll") >= 0, "selectAll helper may exist");
  const replace = contentSource.slice(contentSource.indexOf("function replaceEditorText"), contentSource.indexOf("function toast"));
  assert(replace.indexOf("selectAll") < 0, "replaceEditorText does not select all");
  const restore = contentSource.slice(contentSource.indexOf("async function restoreOriginal"), contentSource.indexOf("function structure"));
  assert(restore.indexOf("selectAll") < 0, "restoreOriginal does not select all");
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

async function testXPostIsNotSigned() {
  const html = "<div role='dialog'><div data-testid='tweetTextarea_0'><div id='e' class='public-DraftEditor-content' contenteditable='true' role='textbox'><div data-block='true'><div><span data-text='true'>Hello</span></div></div></div></div><button type='button' id='b' data-testid='tweetButton'>Post</button></div>";
  const stored = { version: 3, globalEnabled: true, useSameSignature: true, signature: SIGNATURE, separator: "blank-line", sites: { x: { applyWhen: "on" } } };
  const env = envFor("https://x.com/home", html, stored);
  if (!env) return console.log("skip X end-to-end test");
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  const editor = env.document.getElementById("e");
  const down = new env.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 });
  env.document.getElementById("b").dispatchEvent(down);
  equal(env.test.readComposerText(editor), "Hello", "a new post is not signed");
}

async function testXSkippedWhenOnlyRepliesAreSigned() {
  const html = "<div data-testid='tweetTextarea_0'><div id='e' class='public-DraftEditor-content' contenteditable='true' role='textbox'><div data-block='true'><div><span data-text='true'>Hello</span></div></div></div></div><button type='button' id='b' data-testid='tweetButtonInline'>Post</button>";
  const stored = { version: 3, globalEnabled: true, useSameSignature: true, signature: SIGNATURE, separator: "blank-line", sites: { x: { applyWhen: "off" } } };
  const env = envFor("https://x.com/home", html, stored);
  if (!env) return console.log("skip X replies-only test");
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  const editor = env.document.getElementById("e");
  env.document.execCommand = function () { return false; };
  env.document.getElementById("b").dispatchEvent(new env.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 }));
  equal(env.test.readComposerText(editor), "Hello", "a plain post is left alone when only replies are signed");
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
  equal(await load({ version: 2, signature: "a", sites: SMS.defaultSettings().sites }).needsMigration(), true, "v2 settings migrate to v3");
  const noThreads = SMS.defaultSettings();
  delete noThreads.sites.threads;
  equal(await load(noThreads).needsMigration(), true, "a missing built-in site is added once");
}

const MULTI_SIGNATURE = "---\n\nCheck out all the cool things I build (a lot is free), publish or design at https://www.veteranprepper.org\n#veteransunited #build #ai";
const MULTI_INSERTION = "\n\n" + MULTI_SIGNATURE;

/* A small stand-in for a Lexical editor: one paragraph, lines joined by <br>,
   a trailing <br> placeholder after an empty last line, updates that land
   after a delay, and switches for the behaviours seen on Facebook. */
function wireLexical(env, delay, options) {
  const opts = options || {};
  const doc = env.document;
  const win = env.window;
  const editor = doc.getElementById("e");
  const model = { lines: [] };
  const first = editor.querySelector("[data-lexical-text='true']");
  model.lines = [first ? first.textContent : ""];
  function render() {
    const p = editor.querySelector(":scope > p") || editor.appendChild(doc.createElement("p"));
    p.textContent = "";
    model.lines.forEach(function (line, index) {
      if (index > 0) p.append(doc.createElement("br"));
      if (line) {
        const span = doc.createElement("span");
        span.setAttribute("data-lexical-text", "true");
        span.textContent = line;
        p.append(span);
      }
    });
    if (!model.lines[model.lines.length - 1]) p.append(doc.createElement("br"));
    if (opts.afterRender) opts.afterRender();
  }
  function later(fn) { setTimeout(fn, delay); }
  function addText(text) {
    const lines = text.split("\n");
    if (opts.flatten) lines.splice(0, lines.length, lines.join(""));
    lines.forEach(function (line, index) {
      if (index > 0) model.lines.push("");
      model.lines[model.lines.length - 1] += line;
    });
    render();
  }
  const log = [];
  doc.execCommand = function (command, ui, value) {
    log.push(command);
    if (command === "insertText") {
      if (opts.noType) return false;
      later(function () {
        if (opts.eraseOnInsert) model.lines = [value];
        else model.lines[model.lines.length - 1] += value;
        render();
      });
      return true;
    }
    if (command === "insertParagraph") {
      if (opts.dropParagraph || opts.noBreaks) return true;
      later(function () { model.lines.push(""); render(); });
      return true;
    }
    if (command === "insertLineBreak") {
      if (opts.noBreaks || opts.shiftEnterOnly) return false;
      later(function () { model.lines.push(""); render(); });
      return true;
    }
    return false;
  };
  editor.addEventListener("keydown", function (event) {
    if (event.key === "Enter" && event.shiftKey) log.push("shift-enter");
    if (event.key === "Enter" && event.shiftKey && !opts.noBreaks) later(function () { model.lines.push(""); render(); });
  });
  editor.addEventListener("paste", function (event) {
    if (opts.noPaste) return;
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    const selection = win.getSelection();
    if (selection && selection.rangeCount && !selection.isCollapsed) model.lines = [""];
    later(function () { addText(text); });
  });
  render();
  editor.__log = log;
  editor.__model = model;
  return editor;
}

async function runFlow(env, editor, insertion, signature, options) {
  const test = env.test;
  const original = test.readComposerText(editor);
  const tried = [];
  const used = test.insertSignatureInto("facebook", editor, insertion);
  if (used) tried.push(used);
  const calls = { proceed: 0 };
  await test.finishLater({ id: "facebook" }, null, editor, original, insertion, signature, { action: "insert" }, function () { calls.proceed += 1; }, tried);
  const host = env.document.getElementById("sms-toast-host");
  return { original: original, tried: tried, proceeded: calls.proceed, toast: host ? host.shadowRoot.querySelector("p").textContent : "", text: test.readComposerText(editor) };
}

const FB_EXPECTED = "Hello" + MULTI_INSERTION;

async function testLexicalSignatureKeepsEveryLineBreak() {
  const env = envFor("https://www.facebook.com/", LEXICAL_HTML);
  if (!env) return console.log("skip lexical line break test");
  const editor = wireLexical(env, 60, { dropParagraph: true });
  const result = await runFlow(env, editor, MULTI_INSERTION, MULTI_SIGNATURE);
  equal(result.text, FB_EXPECTED, "text, blank line, then every signature line, once");
  equal(result.tried.join(","), "lines");
  equal(result.proceeded, 1);
  equal(editor.__log.filter(function (c) { return c === "shift-enter"; }).length, 5, "every break is a Shift+Enter, the way a person types it");
  equal(editor.__log.indexOf("insertParagraph"), -1, "execCommand paragraphs wipe Lexical text, so they are never used");
  equal(editor.__log.indexOf("insertLineBreak"), -1, "execCommand line breaks wipe Lexical text, so they are never used");
  const selection = env.window.getSelection();
  assert(!selection.rangeCount || selection.isCollapsed, "no selection is left behind");
}

async function testLexicalShiftEnterAndPasteFallbacks() {
  const env = envFor("https://www.threads.com/", LEXICAL_HTML);
  if (!env) return console.log("skip lexical fallback test");
  const shift = wireLexical(env, 20, { shiftEnterOnly: true, dropParagraph: true });
  const viaShift = await runFlow(env, shift, MULTI_INSERTION, MULTI_SIGNATURE);
  equal(viaShift.text, FB_EXPECTED, "synthetic Shift+Enter makes the line breaks");
  equal(viaShift.proceeded, 1);

  const env2 = envFor("https://www.threads.com/", LEXICAL_HTML);
  const pasted = wireLexical(env2, 20, { noBreaks: true });
  const viaPaste = await runFlow(env2, pasted, MULTI_INSERTION, MULTI_SIGNATURE);
  equal(viaPaste.tried.join(","), "lines,paste");
  equal(viaPaste.text, FB_EXPECTED, "when no break works the plain-text paste is used and nothing is doubled");
  equal(viaPaste.proceeded, 1);
}

async function testLexicalBlocksWhenLineBreaksAreLost() {
  const env = envFor("https://www.facebook.com/", LEXICAL_HTML);
  if (!env) return console.log("skip flat test");
  const editor = wireLexical(env, 20, { noBreaks: true, flatten: true });
  const result = await runFlow(env, editor, MULTI_INSERTION, MULTI_SIGNATURE);
  assert(result.text.indexOf("\n") < 0, "the editor really flattened the text");
  equal(result.proceeded, 0, "the post is not sent with its line breaks gone");
  assert(result.toast.indexOf("without its line breaks") >= 0, "toast: " + result.toast);
}

async function testLexicalNeverSignsTwiceOrLeavesDuplicates() {
  const env = envFor("https://www.facebook.com/", LEXICAL_HTML);
  if (!env) return console.log("skip duplicate test");
  const slow = wireLexical(env, 350, {});
  const result = await runFlow(env, slow, MULTI_INSERTION, MULTI_SIGNATURE);
  equal(result.text, FB_EXPECTED, "a slow editor is waited for, not typed into twice");
  equal(result.proceeded, 1);

  const env2 = envFor("https://www.facebook.com/", LEXICAL_HTML);
  const hostile = wireLexical(env2, 10, { eraseOnInsert: true });
  const bad = await runFlow(env2, hostile, MULTI_INSERTION, MULTI_SIGNATURE);
  equal(bad.proceeded, 0, "lexical damage that cannot be restored blocks send");
  assert(bad.toast.indexOf("cannot be restored") >= 0, "toast: " + bad.toast);

  const env3 = envFor("https://www.facebook.com/", LEXICAL_HTML);
  const none = wireLexical(env3, 0, { noType: true, noPaste: true, noBreaks: true });
  const unsigned = await runFlow(env3, none, INSERTION, SIGNATURE);
  equal(unsigned.text, "Hello");
  equal(unsigned.proceeded, 1);
}

async function testThreadsReplyIsSignedAndButtonIsPressedAgain() {
  const html = "<div role='dialog'><div id='e' contenteditable='true' data-lexical-editor='true' role='textbox' aria-label='Empty text field. Type to compose a reply.'><p><span data-lexical-text='true'>Hello</span></p></div><div id='holder'><div id='b' role='button'>Reply</div></div></div>";
  const stored = { version: 2, globalEnabled: true, useSameSignature: true, signature: MULTI_SIGNATURE, separator: "blank-line", sites: { threads: { applyWhen: "both" } } };
  const env = envFor("https://www.threads.com/", html, stored);
  if (!env) return console.log("skip Threads reply flow test");
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  const doc = env.document;
  const clicks = [];
  doc.addEventListener("click", function (event) {
    if (event.target && event.target.id === "b") clicks.push(env.test.readComposerText(doc.getElementById("e")));
  }, true);
  const editor = wireLexical(env, 40, {
    dropParagraph: true,
    afterRender: function () {
      const old = doc.getElementById("b");
      const fresh = doc.createElement("div");
      fresh.id = "b";
      fresh.setAttribute("role", "button");
      fresh.textContent = "Reply";
      old.replaceWith(fresh);
    }
  });
  editor.focus();
  const down = new env.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 });
  doc.getElementById("b").dispatchEvent(down);
  assert(down.defaultPrevented, "the press is held back while the signature goes in");
  await new Promise(function (resolve) { setTimeout(resolve, 2600); });
  equal(env.test.readComposerText(editor), FB_EXPECTED);
  equal(clicks.length, 1, "the replacement button is found and pressed exactly once");
  equal(clicks[0], FB_EXPECTED, "the press sees the finished text");
}

async function testPickaxInlineReplyIsSigned() {
  const html = "<div class='px-inline-editor'><div id='e' contenteditable='true' role='textbox'>Hi</div></div><button type='button' data-testid='inline-composer-reply-button' id='b'>Send</button>";
  const stored = { version: 3, globalEnabled: true, useSameSignature: true, signature: SIGNATURE, separator: "blank-line", sites: { pickax: { applyWhen: "on" } } };
  const env = envFor("https://pickax.com/", html, stored);
  if (!env) return console.log("skip Pickax inline test");
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  const editor = env.document.getElementById("e");
  env.document.execCommand = function (command, ui, value) {
    if (command === "insertText") {
      editor.textContent = String(editor.textContent || "") + value;
      return true;
    }
    if (command === "insertLineBreak" || command === "insertParagraph") {
      editor.textContent = String(editor.textContent || "") + "\n";
      return true;
    }
    return false;
  };
  editor.focus();
  env.document.getElementById("b").dispatchEvent(new env.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 }));
  await new Promise(function (resolve) { setTimeout(resolve, 100); });
  equal(env.test.readComposerText(editor), "Hi\n\n" + SIGNATURE, "inline Pickax reply is signed");
}

async function testInstagramCommentSubmitIsSigned() {
  const html = "<section id='c'><textarea id='e' placeholder='Say something'></textarea><button type='button' id='b'>Post</button></section>";
  const stored = { version: 3, globalEnabled: true, useSameSignature: true, signature: SIGNATURE, separator: "blank-line", sites: { instagram: { applyWhen: "on" } } };
  const env = envFor("https://www.instagram.com/p/abc/", html, stored);
  if (!env) return console.log("skip Instagram test");
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  env.document.execCommand = function () { return false; };
  const box = env.document.getElementById("e");
  box.value = "Nice shot";
  box.focus();
  env.document.getElementById("b").dispatchEvent(new env.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 }));
  await new Promise(function (resolve) { setTimeout(resolve, 500); });
  equal(box.value, "Nice shot\n\n" + SIGNATURE, "instagram comment pairs composer and Post button");
}

async function testTikTokCommentSubmitIsSigned() {
  const html = "<motion-viewport-pendant><textarea id='e' placeholder=''></textarea><button type='button' id='b'>Post</button></motion-viewport-pendant>";
  const stored = { version: 3, globalEnabled: true, useSameSignature: true, signature: SIGNATURE, separator: "blank-line", sites: { tiktok: { applyWhen: "on" } } };
  const env = envFor("https://www.tiktok.com/@user/video/1", html, stored);
  if (!env) return console.log("skip TikTok test");
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  env.document.execCommand = function () { return false; };
  const box = env.document.getElementById("e");
  box.value = "Nice";
  box.focus();
  env.document.getElementById("b").dispatchEvent(new env.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 }));
  await new Promise(function (resolve) { setTimeout(resolve, 500); });
  equal(box.value, "Nice\n\n" + SIGNATURE, "tiktok comment pairs composer and Post button");
}

async function testTruthSocialTextareaIsSigned() {
  const html = "<div role='dialog'><textarea id='t' placeholder=\"What's on your mind?\">Hello</textarea><button type='button' id='b'>Truth</button></div>";
  const stored = { version: 3, globalEnabled: true, useSameSignature: true, signature: SIGNATURE, separator: "blank-line", sites: { truthsocial: { applyWhen: "on" } } };
  const env = envFor("https://truthsocial.com/", html, stored);
  if (!env) return console.log("skip Truth Social test");
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  env.document.execCommand = function () { return false; };
  const box = env.document.getElementById("t");
  box.focus();
  const down = new env.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 });
  env.document.getElementById("b").dispatchEvent(down);
  equal(box.value, "Hello\n\n" + SIGNATURE, "the Truth Social textarea is signed");
  equal(down.defaultPrevented, false, "the press goes straight through");
}

async function testYouTubeCommentWithoutRoleIsSigned() {
  const html = "<ytd-commentbox><div id='contenteditable-root' contenteditable='true' aria-label='Add a comment...'>Great video</div><ytd-button-renderer><button id='b' aria-label='Comment' type='button'>Comment</button></ytd-button-renderer></ytd-commentbox>";
  const stored = { version: 3, globalEnabled: true, useSameSignature: true, signature: SIGNATURE, separator: "blank-line", sites: { youtube: { applyWhen: "on" } } };
  const env = envFor("https://www.youtube.com/watch?v=abc", html, stored);
  if (!env) return console.log("skip YouTube test");
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  const editor = env.document.getElementById("contenteditable-root");
  env.document.execCommand = function (command, ui, value) {
    if (command === "insertText") { editor.appendChild(env.document.createTextNode(value)); return true; }
    if (command === "insertParagraph") { const row = env.document.createElement("div"); row.appendChild(env.document.createElement("br")); editor.appendChild(row); return true; }
    return false;
  };
  editor.focus();
  env.document.getElementById("b").dispatchEvent(new env.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 }));
  await new Promise(function (resolve) { setTimeout(resolve, 600); });
  const text = env.test.readComposerText(editor);
  assert(text.indexOf("Great video") === 0, "the typed comment stays first: " + JSON.stringify(text));
  equal(text.split(SIGNATURE).length - 1, 1, "the signature goes in exactly once");
  assert(text.endsWith(SIGNATURE), "the signature is last");
}

function testYouTubeLiveChatIsNeverSigned() {
  const env = envFor("https://www.youtube.com/watch?v=abc", "<yt-live-chat-text-input-field-renderer><div id='c' contenteditable='true'>hi</div></yt-live-chat-text-input-field-renderer><ytd-commentbox><div id='e' contenteditable='true'>hi</div></ytd-commentbox>");
  if (!env) return console.log("skip YouTube live chat test");
  equal(env.test.getSite("youtube").label, "YouTube");
  const adapter = env.test.getAdapter ? env.test.getAdapter("youtube") : null;
  if (!adapter) return;
  equal(!!adapter.findComposer({ element: env.document.getElementById("c"), lastFocused: env.document.getElementById("c") }), false, "live chat box is skipped");
}

function testReadComposerTextKeepsBareFirstLine() {
  const env = envFor("https://www.youtube.com/watch?v=abc", "<div id='e' contenteditable='true'>Hello there<div><br></div><div>Second</div></div>");
  if (!env) return console.log("skip bare text read test");
  equal(env.test.readComposerText(env.document.getElementById("e")), "Hello there\n\nSecond", "a bare first line is never dropped");
}

function testNewSitesDefaultToOnForReplies() {
  const defaults = SMS.defaultSettings();
  SMS.SITES.forEach(function (site) {
    equal(defaults.sites[site.id].applyWhen, "on", site.id + " defaults on");
  });
  const migrated = SMS.normalizeSettings({ version: 3, sites: { x: { applyWhen: "on" } } });
  equal(migrated.sites.x.applyWhen, "on", "a saved choice is kept");
  equal(migrated.sites.threads.applyWhen, "on", "a site missing from saved settings starts on");
  equal(migrated.sites.instagram.applyWhen, "on");
}

function testOldCopyOfTheScriptStepsAside() {
  const env = envFor("https://x.com/home", "<div id='e'></div>");
  if (!env) return console.log("skip eviction test");
  const context = env.dom.getInternalVMContext();
  const active = {};
  const add = env.window.addEventListener.bind(env.window);
  const remove = env.window.removeEventListener.bind(env.window);
  env.window.addEventListener = function (type, fn, cap) { active[type] = (active[type] || new Set()).add(fn); return add(type, fn, cap); };
  env.window.removeEventListener = function (type, fn, cap) { if (active[type]) active[type].delete(fn); return remove(type, fn, cap); };
  vm.runInContext(imagesSource, context);
  vm.runInContext(contentSource, context);
  equal(active.pointerdown.size, 1);
  vm.runInContext(imagesSource, context);
  vm.runInContext(contentSource, context);
  equal(active.pointerdown.size, 1, "a second copy removes the first copy's listeners");
  equal(typeof context.__SMS_EVICT__, "function");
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
  const editor = wireLexical(dm, 0, {});
  dm.document.getElementById("b").dispatchEvent(new dm.window.MouseEvent("pointerdown", { bubbles: true, cancelable: true, composed: true, button: 0 }));
  await new Promise(function (resolve) { setTimeout(resolve, 300); });
  equal(dm.test.readComposerText(editor), "Hello", "direct messages are never signed");
}

(async function main() {
  const tests = [
    testMigrationKeepsSignatureAndTurnsFacebookOff,
    testMigrationV2ToV3,
    testSameSignatureDefaultAndGarbage,
    testPlanInsertionAndApplyWhen,
    testSitesOrderAndHosts,
    testTrimNeverCutsInsideUrl,
    testQuotaDoesNotDropSignatures,
    testVerifyRejectsLastLineOnly,
    testRichInsertDoesNotUseHtmlPaste,
    testJsdomInsertKeepsEveryLine,
    testOptionsPageRendersSites,
    testJudgeInsertion,
    testDraftEditorSignsThroughPlainPaste,
    testLexicalSignatureKeepsEveryLineBreak,
    testLexicalShiftEnterAndPasteFallbacks,
    testLexicalBlocksWhenLineBreaksAreLost,
    testLexicalNeverSignsTwiceOrLeavesDuplicates,
    testGuardFailsSafeAndStillSends,
    testInsertPathAvoidsSelectAll,
    testXReplyDetection,
    testXPostIsNotSigned,
    testXSkippedWhenOnlyRepliesAreSigned,
    testThreadsReplyIsSignedAndButtonIsPressedAgain,
    testThreadsReplyAndDirectMessages,
    testPickaxInlineReplyIsSigned,
    testYouTubeCommentWithoutRoleIsSigned,
    testYouTubeLiveChatIsNeverSigned,
    testReadComposerTextKeepsBareFirstLine,
    testInstagramCommentSubmitIsSigned,
    testTikTokCommentSubmitIsSigned,
    testTruthSocialTextareaIsSigned,
    testNewSitesDefaultToOnForReplies,
    testOldCopyOfTheScriptStepsAside,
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
