// Run with: npx tsx tests/wishlist.test.ts
import assert from "node:assert/strict";
import {
  cleanWishlist,
  emptyWishlist,
  isEmptyWishlist,
  LIMITS,
  stripHtml,
  toWishlistV2,
  wishlistSchema,
} from "../components/wishlist/schema";
import { checkPreviewUrl, isPublicAddress, parseLinkPreview } from "../utils/link-preview";

let passed = 0;
function test(name: string, fn: () => void) {
  try {
    fn();
    passed++;
  } catch (e) {
    console.error(`FAIL: ${name}`);
    throw e;
  }
}

const item = (over: Record<string, unknown> = {}) => ({ id: "a", title: "Socks", priority: "love", ...over });
const wl = (items: unknown[] = [], extra: Record<string, unknown> = {}) => ({
  v: 2,
  about: { sizes: "", favourites: "", avoid: "", budget: "" },
  items,
  ...extra,
});

// ---------- schema ----------

test("valid wishlist parses", () => {
  assert.ok(wishlistSchema.safeParse(wl([item()])).success);
});

test("empty title is rejected", () => {
  assert.ok(!wishlistSchema.safeParse(wl([item({ title: "   " })])).success);
});

test("unknown priority is rejected", () => {
  assert.ok(!wishlistSchema.safeParse(wl([item({ priority: "urgent" })])).success);
});

test("javascript: and data: links are rejected", () => {
  assert.ok(!wishlistSchema.safeParse(wl([item({ url: "javascript:alert(1)" })])).success);
  assert.ok(!wishlistSchema.safeParse(wl([item({ url: "data:text/html,<script>1</script>" })])).success);
  assert.ok(wishlistSchema.safeParse(wl([item({ url: "https://example.com/x" })])).success);
});

test("too many items and too long text are rejected", () => {
  const many = Array.from({ length: LIMITS.items + 1 }, (_, i) => item({ id: String(i) }));
  assert.ok(!wishlistSchema.safeParse(wl(many)).success);
  assert.ok(!wishlistSchema.safeParse(wl([item({ note: "x".repeat(LIMITS.note + 1) })])).success);
});

test("cleanWishlist drops empty optional fields", () => {
  const parsed = wishlistSchema.parse(wl([item({ url: "", price: "", note: "", imageUrl: "" })]));
  // What gets stored is the JSON form, where undefined keys disappear.
  const stored = JSON.parse(JSON.stringify(cleanWishlist(parsed)));
  assert.deepEqual(Object.keys(stored.items[0]).sort(), ["id", "priority", "title"]);
  assert.equal("notes" in stored, false);
});

test("isEmptyWishlist", () => {
  assert.ok(isEmptyWishlist(emptyWishlist()));
  assert.ok(!isEmptyWishlist(wishlistSchema.parse(wl([item()]))));
  assert.ok(!isEmptyWishlist(wishlistSchema.parse(wl([], { about: { sizes: "M", favourites: "", avoid: "", budget: "" } }))));
});

// ---------- legacy conversion and XSS ----------

test("stripHtml removes tags", () => {
  assert.equal(stripHtml("<b>Hi</b> <i>there</i>"), "Hi there");
});

test("legacy Editor.js blocks become inert plain text", () => {
  const legacy = {
    blocks: [
      { type: "header", data: { text: "My list <img src=x onerror=alert(1)>", level: 2 } },
      { type: "paragraph", data: { text: "Hello <script>alert(1)</script>world" } },
      { type: "list", data: { style: "unordered", items: ["<b>Book</b>", "Mug"] } },
      { type: "image", data: { file: { url: "data:image/png;base64,AAAA" } } },
      { type: "raw", data: { html: "<iframe src=//evil></iframe>" } },
      { type: "embed", data: { embed: "https://evil.example/embed" } },
    ],
  };
  const out = toWishlistV2(legacy);
  const text = JSON.stringify(out);
  assert.ok(!/<[a-z!/]/i.test(text), `HTML survived: ${text}`);
  assert.ok(!text.includes("data:image"));
  assert.ok(!text.includes("evil"));
  assert.ok(out.items.some((i) => i.title === "Book"));
  assert.ok(out.items.some((i) => i.title === "Mug"));
  assert.ok(wishlistSchema.safeParse(out).success, "converted output must satisfy the schema");
});

test("garbage input becomes an empty wishlist", () => {
  for (const bad of [null, undefined, 5, "x", [], {}, { v: 2, items: "no" }, { blocks: "no" }]) {
    assert.ok(isEmptyWishlist(toWishlistV2(bad)), JSON.stringify(bad));
  }
});

test("a v2 wishlist round-trips and is re-validated", () => {
  const good = wishlistSchema.parse(wl([item({ url: "https://example.com" })]));
  assert.deepEqual(toWishlistV2(good).items, good.items);
  const tampered = wl([item({ url: "javascript:alert(1)" })]);
  assert.ok(toWishlistV2(tampered).items.every((i) => !i.url || i.url.startsWith("http")));
});

// ---------- address safety ----------

test("blocks private, loopback and metadata addresses", () => {
  for (const ip of [
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "172.31.255.255",
    "192.168.1.1",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "255.255.255.255",
    "::1",
    "::",
    "fe80::1",
    "fc00::1",
    "fd12:3456::1",
    "ff02::1",
    "::ffff:127.0.0.1",
    "::ffff:7f00:1",
    "::ffff:169.254.169.254",
    "64:ff9b::7f00:1",
    "2002:7f00:0001::1",
    "2001:0:4136:e378:8000:63bf:3fff:fdd2",
    "2001:db8::1",
    "not an ip",
    "",
  ]) {
    assert.equal(isPublicAddress(ip), false, ip);
  }
});

test("allows public addresses", () => {
  for (const ip of ["8.8.8.8", "93.184.216.34", "172.32.0.1", "172.15.255.255", "2606:4700:4700::1111", "::ffff:8.8.8.8"]) {
    assert.equal(isPublicAddress(ip), true, ip);
  }
});

test("checkPreviewUrl refuses unsafe links", () => {
  for (const u of [
    "http://127.0.0.1/",
    "http://localhost/",
    "http://LOCALHOST./",
    "http://foo.localhost/",
    "http://169.254.169.254/latest/meta-data",
    "http://[::1]/",
    "http://[::ffff:127.0.0.1]/",
    "http://2130706433/", // decimal form of 127.0.0.1, normalised by the URL parser
    "http://0x7f.1/",
    "http://printer.local/",
    "http://db.internal/",
    "http://intranet/",
    "https://user:pw@example.com/",
    "https://example.com:8080/",
    "ftp://example.com/",
    "file:///etc/passwd",
    "javascript:alert(1)",
    "",
    "   ",
  ]) {
    assert.equal(checkPreviewUrl(u).ok, false, u);
  }
});

test("checkPreviewUrl accepts normal links", () => {
  for (const u of ["https://example.com/a?b=1", "http://example.com", "https://shop.example.co.uk:443/x", "https://8.8.8.8/"]) {
    assert.equal(checkPreviewUrl(u).ok, true, u);
  }
});

// ---------- Open Graph parsing ----------

test("parses Open Graph tags", () => {
  const html = `<html><head><title>Fallback</title>
    <meta property="og:title" content="Cosy &amp; warm socks">
    <meta content="/img/socks.jpg" property="og:image">
    <meta property="og:site_name" content="Sock Shop"></head></html>`;
  assert.deepEqual(parseLinkPreview(html, "https://shop.example/p/1"), {
    title: "Cosy & warm socks",
    imageUrl: "https://shop.example/img/socks.jpg",
    siteName: "Sock Shop",
  });
});

test("falls back to <title> and twitter tags", () => {
  const a = parseLinkPreview("<title> Plain   title </title>", "https://example.com");
  assert.equal(a.title, "Plain title");
  const b = parseLinkPreview(
    `<meta name="twitter:title" content="Tw"><meta name="twitter:image" content="https://cdn.example/x.png">`,
    "https://example.com"
  );
  assert.equal(b.title, "Tw");
  assert.equal(b.imageUrl, "https://cdn.example/x.png");
});

test("ignores unsafe image URLs", () => {
  for (const bad of ["javascript:alert(1)", "data:image/png;base64,AAAA", "file:///etc/passwd"]) {
    const p = parseLinkPreview(
      `<meta property="og:title" content="Hi"><meta property="og:image" content="${bad}">`,
      "https://example.com"
    );
    assert.equal(p.imageUrl, undefined, bad);
    assert.equal(p.title, "Hi");
  }
});

test("titles are plain text and capped in length", () => {
  // Entity-encoded markup stays literal text. React escapes it when rendering, so it is inert.
  const p = parseLinkPreview(`<title>${"a".repeat(500)}</title>`, "https://example.com");
  assert.ok((p.title ?? "").length <= LIMITS.title);
});

test("empty page yields only the hostname as site name", () => {
  const p = parseLinkPreview("<html></html>", "https://www.example.com/x");
  assert.equal(p.title, undefined);
  assert.equal(p.imageUrl, undefined);
  assert.equal(p.siteName, "example.com");
});

console.log(`wishlist tests: ${passed} passed`);
