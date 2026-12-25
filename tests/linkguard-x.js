/* Link-guard cases on the mock X composer, inline and pop-up.
   Needs Chromium + puppeteer-core (Chief runs this; Doc's machine has no
   Chromium binary). Usage: node test/linkguard-x.js <ext-dir> [chrome-path]
   Signature carries its own link so own-vs-foreign is exercised. */
const puppeteer = require("puppeteer-core");
const fs = require("fs"); const http = require("http"); const path = require("path");
const EXT = process.argv[2] || path.join(__dirname, "..", "chromium");
const CHROME = process.argv[3] || process.env.CHROME_PATH || "/usr/bin/google-chrome";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SIG = "\u2014 Me veteranprepper.org";
const server = http.createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  let html = fs.readFileSync(path.join(__dirname, "linkguard", "mockx.html"), "utf8");
  if (req.url.includes("popup=1")) html = html.replace('<section id="composer">', '<div role="dialog" aria-modal="true"><article data-testid="tweet">orig</article><section id="composer">').replace('</section>\n<script>', '</section></div>\n<script>');
  res.end(html);
});
const rows = []; let failed = 0;
function check(name, cond, info) { rows.push((cond ? "PASS " : "FAIL ") + name + (cond ? "" : "  " + JSON.stringify(info))); if (!cond) failed++; }
(async () => {
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const port = server.address().port;
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: false, userDataDir: "/tmp/sms144-linkguard-" + process.pid, pipe: true, ignoreDefaultArgs: ["--disable-extensions"],
    args: ["--no-sandbox", "--disable-gpu", "--enable-unsafe-extension-debugging", "--host-resolver-rules=MAP x.com 127.0.0.1"] });
  const c = await browser.target().createCDPSession();
  await c.send("Extensions.loadUnpacked", { path: EXT });
  const t = await browser.waitForTarget((t) => t.type() === "service_worker" && t.url().startsWith("chrome-extension://"));
  const w = await t.worker();
  await w.evaluate((SIG) => chrome.storage.sync.set({ settings: { version: 3, globalEnabled: true, useSameSignature: true, signature: SIG, separator: "blank-line", sites: {} } }), SIG);
  await w.evaluate(() => chrome.storage.local.set({ "sms-images": { same: null, sites: {} } }));

  async function run(label, q, setup) {
    const page = await browser.newPage();
    await page.goto("http://x.com:" + port + "/status/1" + q, { waitUntil: "load" });
    await page.waitForSelector("#ed");
    await sleep(800);
    await page.click("#ed");
    await setup(page);
    await sleep(900); // link-guard watcher debounce is 350ms
    const before = await page.evaluate(() => document.getElementById("ed").innerText);
    await page.click("#reply");
    await sleep(2500);
    const r = await page.evaluate(() => ({ submitted: window.__submitted, files: window.__files.length, composer: document.getElementById("ed").innerText }));
    r.before = before;
    await page.close();
    return r;
  }
  const type = (text) => async (page) => { await page.keyboard.type(text, { delay: 8 }); };
  const setHtml = (html) => async (page) => {
    await page.evaluate((h) => { const ed = document.getElementById("ed"); ed.innerHTML = h; ed.dispatchEvent(new InputEvent("input", { bubbles: true })); }, html);
  };
  const once = (r) => r.submitted.length === 1;
  const noSig = (r) => once(r) && r.submitted[0].text.indexOf("veteranprepper.org") < 0 && r.submitted[0].files.length === 0;
  const signed = (r) => once(r) && r.submitted[0].text.replace(/\n+/g, "\n").trim().endsWith(SIG);

  for (const [label, q] of [["inline", "?ui=real"], ["pop-up", "?ui=real&popup=1"]]) {
    let r = await run(label, q, type("Read this https://example.com/x"));
    check(label + " foreign scheme link: posts unsigned, no image", noSig(r) && /example\.com/.test(r.submitted[0].text), r);
    r = await run(label, q, type("Read example.com today"));
    check(label + " foreign bare domain: posts unsigned", noSig(r), r);
    r = await run(label, q, type("Hi @bob #news"));
    check(label + " mention + hashtag: signature returns", signed(r), r);
    r = await run(label, q, type("My site veteranprepper.org"));
    check(label + " own signature link only: still signs", signed(r), r);
    r = await run(label, q, setHtml("Read example.com<br><br>" + SIG));
    check(label + " signature already in + foreign link: signature removed at submit, user text kept", noSig(r) && /Read example\.com/.test(r.submitted[0].text), r);
    r = await run(label, q, async (page) => {
      await page.evaluate((sig) => { document.getElementById("ed").innerHTML = "Hello <br><br>" + sig; }, SIG);
      await page.evaluate(() => {
        const ed = document.getElementById("ed"); ed.focus();
        const sel = getSelection(); const range = document.createRange();
        range.setStart(ed.firstChild, 6); range.collapse(true);
        sel.removeAllRanges(); sel.addRange(range);
      });
      await page.keyboard.type("example.com ", { delay: 8 });
    });
    check(label + " link typed after signature: watcher removes signature before submit", noSig(r) && r.before.indexOf(SIG) < 0, r);
    r = await run(label, q, async (page) => {
      await page.keyboard.type("Read example.com", { delay: 8 });
      await sleep(600);
      await page.evaluate(() => { const ed = document.getElementById("ed"); ed.innerHTML = "Read this"; ed.dispatchEvent(new InputEvent("input", { bubbles: true })); });
    });
    check(label + " link deleted before sending: signature returns", signed(r), r);
    r = await run(label, q, setHtml('See <a href="https://example.com/x"><span>exam</span><span>ple.com</span></a>'));
    check(label + " link split across elements (href hint): posts unsigned", noSig(r), r);
  }
  console.log(rows.join("\n"));
  await browser.close();
  server.close();
  console.log(failed ? failed + " FAILED" : "ALL PASSED");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error("HARNESS ERROR", e); process.exit(2); });
