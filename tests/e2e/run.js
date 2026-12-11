
const puppeteer = require("puppeteer-core");
const fs = require("fs");
const path = require("path");
const SRC = process.argv[2];
const only = process.argv[3] ? process.argv[3].split(",") : null;
const SIG = "\u2014 VeteranPrepper";
const SETTINGS = { version: 3, globalEnabled: true, useSameSignature: true, signature: SIG, separator: "blank-line", sites: {} };
const STUB = "window.chrome={storage:{sync:{get:function(k,cb){cb({settings:" + JSON.stringify(SETTINGS) + "});}},local:{get:function(k,cb){cb({});}},onChanged:{addListener:function(){}}},runtime:{onMessage:{addListener:function(){}},sendMessage:function(){}}};";
const LEX = "<div id='box' contenteditable='true' role='textbox' style='min-height:40px;width:300px;border:1px solid #888' ";
const SCEN = {
  x: { url: "https://x.com/i/status/1", bundle: "draft", cfg: {}, body: "<div id='root'></div>", editor: "[data-testid=tweetTextarea_0] .public-DraftEditor-content", button: "[data-testid=tweetButtonInline]" },
  tiktok: { url: "https://www.tiktok.com/@u/video/1", bundle: "draft", cfg: { wrapAttrs: { "data-e2e": "comment-input" }, btnTag: "div", btnAttrs: { role: "button", "data-e2e": "comment-post" }, btnText: "Post", placeholder: "Add comment...", rerender: true }, body: "<div id='root'></div>", editor: "[data-e2e=comment-input] .public-DraftEditor-content", button: "[data-e2e=comment-post]" },
  facebook: { url: "https://www.facebook.com/photo/1", bundle: "lexical", body: "<div role='article'>" + LEX + "aria-label='Write a comment'></div><div id='btn' role='button' aria-label='Comment' aria-disabled='true' tabindex='0' style='display:inline-block;padding:6px;border:1px solid #888'>Comment</div></div>", editor: "#box", button: "#btn" },
  threads: { url: "https://www.threads.com/@u/post/abc", bundle: "lexical", body: "<div>" + LEX + "aria-placeholder='Reply to u...'></div><button id='btn' type='button' aria-disabled='true'>Reply</button></div>", editor: "#box", button: "#btn" },
  instagram: { url: "https://www.instagram.com/p/abc/", bundle: "insta", body: "<div id='root'></div>", editor: "textarea", button: "[role=button]" },
  truthsocial: { url: "https://truthsocial.com/home", bundle: "rerender", cfg: { kind: "textarea", dialog: true, heading: "Reply to Truth", rerender: true, btnText: "Truth", boxAttrs: { placeholder: "What's on your mind?" } }, body: "<div id='root'></div>", editor: "textarea", button: "button" },
  linkedin: { url: "https://www.linkedin.com/feed/", bundle: "rerender", cfg: { kind: "ce", rerender: true, btnText: "Comment", boxAttrs: { role: "textbox", "aria-label": "Text editor for creating content", className: "ql-editor" } }, body: "<div id='root'></div>", editor: "[contenteditable]", button: "button" },
  nextdoor: { url: "https://nextdoor.com/p/abc", bundle: "rerender", cfg: { kind: "textarea", rerender: true, btnText: "Reply", btnAttrs: { "data-testid": "inline-composer-reply-button", type: "button" }, boxAttrs: { "data-testid": "comment-add-reply-input", placeholder: "Write a comment" } }, body: "<div id='root'></div>", editor: "textarea", button: "[data-testid=inline-composer-reply-button]" },
  youtube: { url: "https://www.youtube.com/watch?v=abc", bundle: "rerender", cfg: { kind: "ce", rerender: false, wrapperTag: "ytd-commentbox", btnWrapTag: "ytd-button-renderer", btnText: "Comment", btnAttrs: { "aria-label": "Comment", type: "button" }, boxAttrs: { id: "contenteditable-root", "aria-label": "Add a comment..." } }, body: "<div id='root'></div>", editor: "#contenteditable-root", button: "ytd-button-renderer button" },
  pickax: { url: "https://pickax.com/post/1", bundle: "rerender", cfg: { kind: "ce", rerender: false, btnText: "Reply", btnAttrs: { "data-testid": "inline-composer-reply-button", type: "button" }, boxAttrs: { role: "textbox", "data-placeholder": "Write a reply" }, wrapperClass: "px-inline-editor" }, body: "<div id='root'></div>", editor: "[contenteditable]", button: "[data-testid=inline-composer-reply-button]" }
};
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", userDataDir: "/tmp/sms-e2e-profile-" + process.pid, args: ["--no-sandbox", "--disable-gpu", "--no-first-run", "--no-default-browser-check"] });
  let failed = 0;
  const rows = [];
  for (const name of Object.keys(SCEN)) {
    if (only && only.indexOf(name) < 0) continue;
    const sc = SCEN[name];
    const page = await browser.newPage();
    const logs = [];
    page.on("console", (m) => { const t = m.text(); if (t.indexOf("[SMS]") >= 0 || t.indexOf("Social Media Signature") >= 0 || t.indexOf("ERR") >= 0) logs.push(t.slice(0, 1800)); });
    page.on("pageerror", (e) => logs.push("PAGEERROR " + String(e).slice(0, 200)));
    await page.setRequestInterception(true);
    page.on("request", (req) => {
      const u = new URL(req.url());
      if (u.pathname === "/sms/shared.js") return req.respond({ status: 200, contentType: "text/javascript; charset=utf-8", body: fs.readFileSync(path.join(SRC, "shared.js")) });
      if (u.pathname === "/sms/content.js") return req.respond({ status: 200, contentType: "text/javascript; charset=utf-8", body: fs.readFileSync(path.join(SRC, "content.js")) });
      if (u.pathname === "/sms/bundle.js") return req.respond({ status: 200, contentType: "text/javascript; charset=utf-8", body: fs.readFileSync(path.join(__dirname, "dist", sc.bundle + ".js")) });
      if (u.href === sc.url) return req.respond({ status: 200, contentType: "text/html; charset=utf-8", body: "<!DOCTYPE html><html><head><meta charset='utf-8'><script>" + STUB + "window.__cfg=" + JSON.stringify(sc.cfg || {}) + ";<\/script><script src='/sms/shared.js'><\/script><script src='/sms/content.js'><\/script></head><body>" + sc.body + "<script src='/sms/bundle.js'><\/script></body></html>" });
      return req.respond({ status: 204, body: "" });
    });
    await page.goto(sc.url, { waitUntil: "load" });
    await page.waitForSelector(sc.editor, { timeout: 4000 }).catch(() => console.log("NO EDITOR " + name + " " + logs.join(" | ")));
    await new Promise((r) => setTimeout(r, 400));
    await page.click(sc.editor);
    const MULTI = !!process.env.MULTI;
    if (MULTI) { await page.keyboard.type("Line one", { delay: 15 }); await page.keyboard.down("Shift"); await page.keyboard.press("Enter"); await page.keyboard.up("Shift"); await page.keyboard.type("Line two", { delay: 15 }); }
    else await page.keyboard.type("Hello there", { delay: 15 });
    await new Promise((r) => setTimeout(r, 300));
    await page.click(sc.button);
    await new Promise((r) => setTimeout(r, 3500));
    const res = await page.evaluate(() => ({ text: window.__editorText, submitted: window.__submitted }));
    const first = res.submitted[0];
    const okText = first === (MULTI ? "Line one\nLine two" : "Hello there") + "\n\n" + SIG;
    const once = res.submitted.length === 1;
    const pass = okText && once;
    rows.push((pass ? "PASS " : "FAIL ") + name.padEnd(12) + "submitted=" + JSON.stringify(res.submitted) + (pass ? "" : " editor=" + JSON.stringify(res.text)));
    if (!pass) { failed += 1; if (process.env.SHOWLOGS) console.log(logs.join("\n")); }
    await page.close();
  }
  console.log(rows.join("\n"));
  await browser.close();
  console.log(failed ? failed + " FAILED" : "ALL PASSED");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("HARNESS ERROR", e); process.exit(2); });

