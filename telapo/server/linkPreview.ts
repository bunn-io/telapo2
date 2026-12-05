"use server";

import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import zlib from "node:zlib";
import type { IncomingMessage } from "node:http";
import type { LookupFunction } from "node:net";
import type { Readable } from "node:stream";
import { getSessionUser } from "@/server/userData";
import {
  checkPreviewUrl,
  isPublicAddress,
  parseLinkPreview,
  type LinkPreview,
} from "@/utils/link-preview";

// The server opens a link a user typed in. That is a classic way to reach internal services
// (SSRF), so every step is restricted: public addresses only (checked when the connection is made,
// so DNS tricks do not help), standard ports, a few redirects, a time limit and a size limit.

const MAX_BYTES = 512 * 1024;
const DEADLINE_MS = 8000;
const MAX_REDIRECTS = 3;
const RATE_LIMIT = 20; // requests per user per minute
const RATE_WINDOW_MS = 60_000;
const USER_AGENT =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 SecretSantaLinkPreview/1.0";

const hits = new Map<string, number[]>();

/** DNS lookup that refuses to resolve to anything but public addresses. */
const safeLookup: LookupFunction = (hostname, options, callback) => {
  dns.lookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    // If even one answer is internal, refuse the whole name.
    if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address))) {
      return callback(new Error("blocked address"), "", 0);
    }
    if (options.all) return callback(null, addresses);
    return callback(null, addresses[0].address, addresses[0].family);
  });
};

function decode(buffer: Buffer, contentType: string | undefined): string {
  const charset = /charset=["']?([\w-]+)/i.exec(contentType ?? "")?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(buffer);
  } catch {
    return new TextDecoder("utf-8").decode(buffer);
  }
}

function readBody(res: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const encoding = String(res.headers["content-encoding"] ?? "").toLowerCase();
    let stream: Readable = res;
    if (encoding === "gzip" || encoding === "x-gzip") stream = res.pipe(zlib.createGunzip());
    else if (encoding === "deflate") stream = res.pipe(zlib.createInflate());
    else if (encoding === "br") stream = res.pipe(zlib.createBrotliDecompress());
    else if (encoding && encoding !== "identity") {
      res.destroy();
      return reject(new Error("unsupported encoding"));
    }
    const chunks: Buffer[] = [];
    let size = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      // Stop reading: the size cap also limits what a compressed bomb can expand to.
      stream.destroy();
      res.destroy();
      resolve(decode(Buffer.concat(chunks), String(res.headers["content-type"] ?? "")));
    };
    stream.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
      size += chunk.length;
      if (size >= MAX_BYTES) finish();
    });
    stream.on("end", finish);
    stream.on("error", (e) => {
      if (done) return;
      done = true;
      reject(e);
    });
  });
}

type Hop = { status: number; location?: string; html?: string };

function requestOnce(url: URL, deadline: number): Promise<Hop> {
  return new Promise((resolve, reject) => {
    const remaining = Math.max(500, deadline - Date.now());
    const mod = url.protocol === "https:" ? https : http;
    const req = mod.request(
      url,
      {
        method: "GET",
        lookup: safeLookup,
        agent: false,
        headers: {
          "user-agent": USER_AGENT,
          accept: "text/html,application/xhtml+xml",
          "accept-language": "en,hu;q=0.8",
          "accept-encoding": "gzip, deflate, br",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume();
          return resolve({ status, location: String(res.headers.location) });
        }
        if (status < 200 || status >= 300) {
          res.resume();
          return resolve({ status });
        }
        const type = String(res.headers["content-type"] ?? "").toLowerCase();
        if (!type.includes("text/html") && !type.includes("application/xhtml")) {
          res.destroy();
          return resolve({ status: 415 });
        }
        readBody(res).then((html) => resolve({ status, html }), reject);
      }
    );
    const timer = setTimeout(() => req.destroy(new Error("timeout")), remaining);
    req.on("close", () => clearTimeout(timer));
    req.on("error", reject);
    req.end();
  });
}

function friendlyError(e: unknown): string {
  const message = e instanceof Error ? e.message : "";
  const code = (e as NodeJS.ErrnoException | undefined)?.code ?? "";
  if (message.includes("blocked")) return "That address is not reachable from here";
  if (message.includes("timeout")) return "The site took too long to answer";
  if (code === "ENOTFOUND" || code === "EAI_AGAIN") return "We could not find that website";
  return "Could not open that link";
}

export type PreviewResult = { ok: true; preview: LinkPreview } | { ok: false; error: string };

/** Reads the title, picture and site name of a web page so a wishlist item can be filled in. */
export async function fetchLinkPreview(rawUrl: string): Promise<PreviewResult> {
  const session = await getSessionUser();
  if (!session) return { ok: false, error: "Please log in again" };

  const now = Date.now();
  const recent = (hits.get(session.id) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    return { ok: false, error: "Slow down a little and try again in a minute" };
  }
  recent.push(now);
  hits.set(session.id, recent);
  if (hits.size > 1000) {
    for (const [id, times] of hits) if (times.every((t) => now - t >= RATE_WINDOW_MS)) hits.delete(id);
  }

  const first = checkPreviewUrl(rawUrl);
  if (!first.ok) return { ok: false, error: first.error };

  const deadline = now + DEADLINE_MS;
  let url = first.url;
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const res = await requestOnce(url, deadline);
      if (res.location) {
        // Every redirect target goes through the same checks as the original link.
        const next = checkPreviewUrl(new URL(res.location, url).toString());
        if (!next.ok) return { ok: false, error: next.error };
        url = next.url;
        continue;
      }
      if (res.html === undefined) {
        return {
          ok: false,
          error: res.status === 415 ? "That link is not a web page" : "The site did not let us read that page",
        };
      }
      return { ok: true, preview: parseLinkPreview(res.html, url.toString()) };
    }
    return { ok: false, error: "That link redirects too many times" };
  } catch (e) {
    return { ok: false, error: friendlyError(e) };
  }
}
