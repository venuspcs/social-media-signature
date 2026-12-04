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
  equal(migrated.sites.threads, undefined);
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
    assert(!settings.sites.threads, "threads is not a site");
  });
  equal(SMS.getSite("facebook").id, "facebook");
  equal(SMS.getSite("threads"), null);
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
  assert(contentSource.indexOf('id: "threads"') < 0, "threads adapter is not registered");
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
  equal(test.version, "1.2.0");
  equal(test.getSite("threads"), null);
  equal(test.getSite("facebook").label, "Facebook");
  assert(test.listAdapters().indexOf("threads") < 0, "threads is not listed");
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
  assert(text.indexOf("Threads") < 0, "options does not list Threads");
  const areas = dom.window.document.querySelectorAll("#site-list textarea");
  equal(areas.length, 5);
  dom.window.document.querySelector("#use-same").checked = true;
  dom.window.document.querySelector("#use-same").dispatchEvent(new dom.window.Event("change"));
  await new Promise(function (resolve) { setTimeout(resolve, 30); });
  const disabled = Array.from(dom.window.document.querySelectorAll("#site-list textarea")).every(function (node) { return node.disabled; });
  assert(disabled, "use-same greys out per-site signatures");
  assert(dom.window.document.querySelector("#toggle-shortcut").textContent.indexOf("Alt+Shift+O") >= 0, "options shows the on/off binding");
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
    testOptionsPageRendersSites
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
