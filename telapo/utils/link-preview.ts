// Pure helpers for link previews. No network access here, so everything is unit-testable.
import { isIP } from "node:net";
import { isHttpUrl, LIMITS } from "@/components/wishlist/schema";

// ---------- address safety ----------

function parseV4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
  return nums.some((n) => !(n >= 0 && n <= 255)) ? null : nums;
}

function isPublicV4([a, b, c]: number[]): boolean {
  if (a === 0) return false; // "this" network
  if (a === 10) return false; // private
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
  if (a === 127) return false; // loopback
  if (a === 169 && b === 254) return false; // link-local, includes cloud metadata 169.254.169.254
  if (a === 172 && b >= 16 && b <= 31) return false; // private
  if (a === 192 && b === 0 && (c === 0 || c === 2)) return false; // IETF protocol + documentation
  if (a === 192 && b === 168) return false; // private
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a === 198 && b === 51 && c === 100) return false; // documentation
  if (a === 203 && b === 0 && c === 113) return false; // documentation
  if (a >= 224) return false; // multicast, reserved, broadcast
  return true;
}

/** Expands an IPv6 literal into 8 groups of 16 bits. Returns null for anything malformed. */
function parseV6(ip: string): number[] | null {
  if (ip.includes("%")) return null; // zone ids are never public
  let tail: number[] = [];
  let text = ip;
  const lastColon = text.lastIndexOf(":");
  if (text.slice(lastColon + 1).includes(".")) {
    const v4 = parseV4(text.slice(lastColon + 1));
    if (!v4) return null;
    tail = [(v4[0] << 8) | v4[1], (v4[2] << 8) | v4[3]];
    text = text.slice(0, lastColon + 1) + "0:0"; // placeholder groups, replaced below
  }
  const halves = text.split("::");
  if (halves.length > 2) return null;
  const toGroups = (s: string) => (s === "" ? [] : s.split(":"));
  const left = toGroups(halves[0]);
  const right = halves.length === 2 ? toGroups(halves[1]) : [];
  const missing = 8 - left.length - right.length;
  if (halves.length === 1 ? missing !== 0 : missing < 1) return null;
  const all = [...left, ...Array(halves.length === 2 ? missing : 0).fill("0"), ...right];
  if (all.length !== 8) return null;
  const groups = all.map((g) => (/^[0-9a-f]{1,4}$/i.test(g) ? parseInt(g, 16) : NaN));
  if (groups.some((g) => Number.isNaN(g))) return null;
  if (tail.length) {
    groups[6] = tail[0];
    groups[7] = tail[1];
  }
  return groups;
}

function isPublicV6(ip: string): boolean {
  const g = parseV6(ip);
  if (!g) return false;
  const first96Zero = g.slice(0, 6).every((x) => x === 0);
  if (first96Zero) return false; // ::, ::1 and deprecated IPv4-compatible addresses
  const mapped = g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff;
  if (mapped) return isPublicV4([g[6] >> 8, g[6] & 255, g[7] >> 8, g[7] & 255]); // ::ffff:a.b.c.d
  if ((g[0] & 0xe000) !== 0x2000) return false; // only global unicast 2000::/3; blocks fc00::/7, fe80::/10, ff00::/8, NAT64, ...
  if (g[0] === 0x2001 && g[1] === 0x0db8) return false; // documentation
  if (g[0] === 0x2001 && g[1] === 0) return false; // Teredo, embeds an IPv4 address
  if (g[0] === 0x3fff && (g[1] & 0xf000) === 0) return false; // documentation
  if (g[0] === 0x2002) return isPublicV4([g[1] >> 8, g[1] & 255, g[2] >> 8, g[2] & 255]); // 6to4 embeds IPv4
  return true;
}

/** True only for addresses on the public internet. Anything unparseable counts as not public. */
export function isPublicAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) {
    const v4 = parseV4(ip);
    return !!v4 && isPublicV4(v4);
  }
  if (kind === 6) return isPublicV6(ip);
  return false;
}

// ---------- URL validation ----------

export type UrlCheck = { ok: true; url: URL } | { ok: false; error: string };

const BLOCKED_SUFFIXES = [".localhost", ".local", ".internal", ".lan", ".home", ".corp", ".intranet"];

/**
 * Checks a user-supplied link before the server is allowed to open it.
 * DNS results are checked again at connect time, this only covers what can be judged from the text.
 */
export function checkPreviewUrl(raw: string): UrlCheck {
  const value = raw.trim();
  if (!value || value.length > LIMITS.url) return { ok: false, error: "That link is not valid" };
  if (!isHttpUrl(value)) return { ok: false, error: "Links must start with http:// or https://" };
  const url = new URL(value);
  if (url.username || url.password) return { ok: false, error: "Links with a login are not allowed" };
  if (url.port && url.port !== "80" && url.port !== "443") {
    return { ok: false, error: "Only the standard web ports are allowed" };
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (!host) return { ok: false, error: "That link is not valid" };
  if (isIP(host)) {
    if (!isPublicAddress(host)) return { ok: false, error: "That address is not reachable from here" };
  } else {
    if (host === "localhost" || BLOCKED_SUFFIXES.some((s) => host.endsWith(s)) || !host.includes(".")) {
      return { ok: false, error: "That address is not reachable from here" };
    }
  }
  return { ok: true, url };
}

// ---------- Open Graph parsing ----------

export type LinkPreview = { title?: string; imageUrl?: string; siteName?: string };

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  hellip: "…",
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, body: string) => {
    if (body[0] === "#") {
      const code = body[1].toLowerCase() === "x" ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      const ok = Number.isFinite(code) && code >= 0x20 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff);
      return ok ? String.fromCodePoint(code) : "";
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? m;
  });
}

/** Collapses whitespace and drops control characters. The result is plain text. */
function toText(s: string, max: number): string | undefined {
  const text = decodeEntities(s).replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (!text) return undefined;
  return text.length > max ? text.slice(0, max - 1).trimEnd() + "…" : text;
}

function parseAttributes(tag: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tag))) attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return attrs;
}

/** Reads the title, picture and site name from a page. `pageUrl` resolves relative image links. */
export function parseLinkPreview(html: string, pageUrl: string): LinkPreview {
  const source = html.replace(/<!--[\s\S]*?-->/g, "");
  const meta: Record<string, string> = {};
  for (const tag of source.match(/<meta\b[^>]*>/gi) ?? []) {
    const a = parseAttributes(tag);
    const key = (a.property ?? a.name ?? "").toLowerCase();
    if (key && a.content !== undefined && !(key in meta)) meta[key] = a.content;
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(source)?.[1];
  const title = toText(meta["og:title"] ?? meta["twitter:title"] ?? titleTag ?? "", LIMITS.title);

  let imageUrl: string | undefined;
  const rawImage = meta["og:image:secure_url"] ?? meta["og:image"] ?? meta["twitter:image"];
  if (rawImage) {
    try {
      const resolved = new URL(decodeEntities(rawImage).trim(), pageUrl).toString();
      if (isHttpUrl(resolved) && resolved.length <= LIMITS.url) imageUrl = resolved;
    } catch {
      /* ignore a broken image link */
    }
  }

  const host = (() => {
    try {
      return new URL(pageUrl).hostname.replace(/^www\./, "");
    } catch {
      return undefined;
    }
  })();
  const siteName = toText(meta["og:site_name"] ?? host ?? "", LIMITS.siteName);
  return { title, imageUrl, siteName };
}
