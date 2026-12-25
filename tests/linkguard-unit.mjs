/* Node unit tests for the 1.4.4 link guard in chromium/shared.js.
   Run: node test/linkguard-unit.mjs   (no browser needed) */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
globalThis.chrome = { runtime: { getManifest: () => ({ version: "1.4.4" }) } };
eval(fs.readFileSync(path.join(here, "..", "chromium", "shared.js"), "utf8"));
const SMS = globalThis.SMS;
const SIG = "\u2014 Me veteranprepper.org";
let passed = 0, failed = 0;
function test(name, fn) {
  try { fn(); passed++; console.log("  PASS:", name); }
  catch (e) { failed++; console.log("  FAIL:", name, "\n   ", e && e.message); }
}
const guard = (body, sig = SIG, extra) => SMS.linkGuard(body, sig, extra);
const plan = (body, sig = SIG, extra) => SMS.planInsertion({ body, signature: sig, separator: "blank-line", extraUrls: extra });

console.log("\n=== extractUrlKeys ===");
test("scheme URL", () => assert.deepEqual(SMS.extractUrlKeys("see https://example.com/x"), ["example.com/x"]));
test("www URL", () => assert.deepEqual(SMS.extractUrlKeys("see www.example.com"), ["example.com"]));
test("bare domain", () => assert.deepEqual(SMS.extractUrlKeys("see example.com today"), ["example.com"]));
test("bare domain with path", () => assert.deepEqual(SMS.extractUrlKeys("example.com/p/games.html now"), ["example.com/p/games.html"]));
test("bare subdomain", () => assert.deepEqual(SMS.extractUrlKeys("guides.veteranprepper.org"), ["guides.veteranprepper.org"]));
test("trailing punctuation trimmed", () => assert.deepEqual(SMS.extractUrlKeys("(see example.com/x)."), ["example.com/x"]));
test("mention is not a link", () => assert.deepEqual(SMS.extractUrlKeys("hi @VeteranPrepper"), []));
test("hashtag is not a link", () => assert.deepEqual(SMS.extractUrlKeys("hi #BuildingInPublic"), []));
test("hashtag with dot is not a link", () => assert.deepEqual(SMS.extractUrlKeys("#foo.bar baz"), []));
test("email is not a link", () => assert.deepEqual(SMS.extractUrlKeys("mail me at richard@example.com"), []));
test("file name is not a link", () => assert.deepEqual(SMS.extractUrlKeys("run monthly_rain.py please"), []));
test("version number is not a link", () => assert.deepEqual(SMS.extractUrlKeys("version 1.4.4 ships"), []));
test("plain sentence dots are not links", () => assert.deepEqual(SMS.extractUrlKeys("Hello there. General reply here."), []));
test("link split by line break after dot rejoins", () => assert.deepEqual(SMS.extractUrlKeys("see example.\ncom/x"), ["example.com/x"]));
test("zero-width split rejoins", () => assert.deepEqual(SMS.extractUrlKeys("see exam\u200bple.com"), ["example.com"]));
test("tracking params ignored in key", () => assert.equal(SMS.normalizeUrlKey("https://www.example.com/x?utm_source=a&b=1"), "example.com/x?b=1"));
test("www and scheme ignored in key", () => assert.equal(SMS.normalizeUrlKey("http://www.example.com/"), SMS.normalizeUrlKey("example.com")));

console.log("\n=== linkGuard decisions ===");
test("no link allows", () => assert.equal(guard("hello there").action, "allow"));
test("mention + hashtag allows", () => assert.equal(guard("hi @bob #news").action, "allow"));
test("foreign scheme link suppresses", () => assert.equal(guard("read https://example.com/x").action, "suppress"));
test("foreign bare domain suppresses", () => assert.equal(guard("read example.com").action, "suppress"));
test("own signature link alone allows", () => assert.equal(guard("my site veteranprepper.org").action, "allow"));
test("own link with www/scheme allows", () => assert.equal(guard("my site https://www.veteranprepper.org/").action, "allow"));
test("subpath of own host is foreign", () => assert.equal(guard("see veteranprepper.org/p/games.html").action, "suppress"));
test("subdomain of own host is foreign", () => assert.equal(guard("see guides.veteranprepper.org").action, "suppress"));
test("href hint counts (split/shortened link)", () => assert.equal(guard("see this", SIG, ["https://example.com/x"]).action, "suppress"));
test("own href hint allows", () => assert.equal(guard("see this", SIG, ["https://veteranprepper.org/"]).action, "allow"));
test("signature present + foreign link removes", () => {
  const g = guard("read example.com\n\n" + SIG);
  assert.equal(g.action, "remove-signature");
  assert.equal(g.cleanedBody, "read example.com");
});
test("signature present, own link only, allows", () => assert.equal(guard("hello\n\n" + SIG).action, "allow"));
test("link deleted returns to allow", () => assert.equal(guard("read this\n\n" + SIG).action, "allow"));

console.log("\n=== stripSignature ===");
test("blank-line separator comes off", () => assert.equal(SMS.stripSignature("hi\n\n" + SIG, SIG).text, "hi"));
test("flattened whitespace signature comes off", () => assert.equal(SMS.stripSignature("hi " + SIG, SIG).text, "hi"));
test("em-dash separator comes off", () => assert.equal(SMS.stripSignature("hi example.com \u2014 Me", "Me").text, "hi example.com"));
test("user dash on own line stays", () => assert.equal(SMS.stripSignature("hi \u2014\n\nMe", "Me").text, "hi \u2014"));
test("user text and media words stay", () => assert.equal(SMS.stripSignature("my photo of Fred\n\n" + SIG, SIG).text, "my photo of Fred"));
test("no signature, no removal", () => assert.equal(SMS.stripSignature("hi there", SIG).removed, false));
test("signature words mid-draft stay", () => assert.equal(SMS.stripSignature(SIG + " and more", SIG).removed, false));

console.log("\n=== planInsertion integration ===");
test("foreign link skips insertion", () => {
  const p = plan("read example.com");
  assert.equal(p.action, "skip"); assert.equal(p.reason, "foreign-link");
});
test("foreign link + signature plans removal", () => {
  const p = plan("read example.com\n\n" + SIG);
  assert.equal(p.action, "remove-signature"); assert.equal(p.cleanedBody, "read example.com");
});
test("mention/hashtag draft still signs", () => assert.equal(plan("hi @bob #news").action, "insert"));
test("own-link draft still signs", () => assert.equal(plan("my site veteranprepper.org").action, "insert"));
test("already signed, no foreign link, already-present", () => assert.equal(plan("hi\n\n" + SIG).reason, "already-present"));
test("href hint skips insertion", () => assert.equal(plan("see this", SIG, ["https://example.com"]).reason, "foreign-link"));

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
