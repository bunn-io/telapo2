// Shared by the editor (client), the server actions and the giftee view.
// A wishlist is plain text only: nothing here is ever rendered as HTML.
import { z } from "zod";

export const PRIORITIES = ["must", "love", "surprise"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const PRIORITY_LABEL: Record<Priority, string> = {
  must: "Must have",
  love: "Would love",
  surprise: "Surprise me",
};

export const LIMITS = {
  items: 50,
  title: 120,
  url: 2048,
  price: 60,
  note: 500,
  siteName: 80,
  about: 500,
  notes: 2000,
} as const;

/** True for absolute http(s) URLs only. Rejects javascript:, data:, file: and friends. */
export function isHttpUrl(value: string): boolean {
  try {
    const u = new URL(value);
    return u.protocol === "http:" || u.protocol === "https:";
  } catch {
    return false;
  }
}

const optionalUrl = z
  .string()
  .trim()
  .max(LIMITS.url, "That link is too long")
  .refine((v) => v === "" || isHttpUrl(v), "Links must start with http:// or https://")
  .optional();

export const itemSchema = z.object({
  id: z.string().min(1).max(64),
  title: z.string().trim().min(1, "Every item needs a title").max(LIMITS.title, "That title is too long"),
  url: optionalUrl,
  price: z.string().trim().max(LIMITS.price, "That price is too long").optional(),
  priority: z.enum(PRIORITIES),
  note: z.string().trim().max(LIMITS.note, "That note is too long").optional(),
  imageUrl: optionalUrl,
  siteName: z.string().trim().max(LIMITS.siteName).optional(),
});

const aboutField = z.string().trim().max(LIMITS.about, "That text is too long");

export const wishlistSchema = z.object({
  v: z.literal(2),
  about: z.object({
    sizes: aboutField,
    favourites: aboutField,
    avoid: aboutField,
    budget: aboutField,
  }),
  items: z.array(itemSchema).max(LIMITS.items, `A wishlist can have at most ${LIMITS.items} items`),
  notes: z.string().trim().max(LIMITS.notes, "The notes are too long").optional(),
});

export type WishlistItem = z.infer<typeof itemSchema>;
export type WishlistV2 = z.infer<typeof wishlistSchema>;

export function emptyWishlist(): WishlistV2 {
  return { v: 2, about: { sizes: "", favourites: "", avoid: "", budget: "" }, items: [], notes: "" };
}

/** Drops empty optional strings so stored data stays small and tidy. */
export function cleanWishlist(w: WishlistV2): WishlistV2 {
  const blank = (v: string | undefined) => (v && v.trim() ? v.trim() : undefined);
  return {
    v: 2,
    about: w.about,
    notes: blank(w.notes),
    items: w.items.map((i) => ({
      id: i.id,
      title: i.title,
      priority: i.priority,
      url: blank(i.url),
      price: blank(i.price),
      note: blank(i.note),
      imageUrl: blank(i.imageUrl),
      siteName: blank(i.siteName),
    })),
  };
}

// ---------- legacy (Editor.js) data ----------

const ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
  "&nbsp;": " ",
};

/**
 * Turns the HTML that Editor.js stored into inert plain text.
 * Every tag is removed (script, img onerror, links and all), then a few entities are decoded.
 * The result is only ever rendered by React, which escapes it.
 */
export function stripHtml(html: unknown): string {
  if (typeof html !== "string") return "";
  return html
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6])>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(amp|lt|gt|quot|nbsp|#39|#x27);/g, (m) => ENTITIES[m] ?? m)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Flattens the list shapes used by @editorjs/list (plain strings, or nested { content, items }). */
function listEntries(items: unknown, out: string[] = []): string[] {
  if (!Array.isArray(items)) return out;
  for (const it of items) {
    if (typeof it === "string") out.push(stripHtml(it));
    else if (isRecord(it)) {
      if (typeof it.content === "string") out.push(stripHtml(it.content));
      listEntries(it.items, out);
    }
  }
  return out;
}

const truncate = (s: string, max: number) => (s.length > max ? s.slice(0, max - 1).trimEnd() + "…" : s);

function fromLegacyBlocks(blocks: unknown[]): WishlistV2 {
  const result = emptyWishlist();
  const notes: string[] = [];
  for (const block of blocks) {
    if (!isRecord(block) || !isRecord(block.data)) continue;
    const data = block.data;
    switch (block.type) {
      case "header":
      case "paragraph":
      case "quote": {
        const text = stripHtml(data.text);
        if (text) notes.push(text);
        break;
      }
      case "list":
      case "checklist": {
        const entries =
          block.type === "checklist"
            ? (Array.isArray(data.items) ? data.items : []).map((i) => (isRecord(i) ? stripHtml(i.text) : ""))
            : listEntries(data.items);
        for (const title of entries.filter(Boolean)) {
          if (result.items.length >= LIMITS.items) break;
          result.items.push({
            id: `legacy-${result.items.length + 1}`,
            title: truncate(title, LIMITS.title),
            priority: "love",
          });
        }
        break;
      }
      case "table": {
        const rows = Array.isArray(data.content) ? data.content : [];
        for (const row of rows) {
          if (!Array.isArray(row)) continue;
          const line = row.map((c) => stripHtml(c)).filter(Boolean).join(" | ");
          if (line) notes.push(line);
        }
        break;
      }
      // Images (base64), embeds, raw HTML and code blocks are dropped on purpose.
      default:
        break;
    }
  }
  const joined = notes.join("\n\n");
  result.notes = joined ? truncate(joined, LIMITS.notes) : "";
  return result;
}

/**
 * Accepts whatever is in Wishlist.data and always returns a valid, safe v2 wishlist.
 * - v2 data is validated again (so hand-edited rows can not smuggle anything in).
 * - Old Editor.js data ({ blocks: [...] }) is converted to plain text.
 * - Anything else gives an empty wishlist.
 */
export function toWishlistV2(data: unknown): WishlistV2 {
  if (isRecord(data) && data.v === 2) {
    const parsed = wishlistSchema.safeParse(data);
    return parsed.success ? parsed.data : emptyWishlist();
  }
  if (isRecord(data) && Array.isArray(data.blocks)) return fromLegacyBlocks(data.blocks);
  return emptyWishlist();
}

/** True when a wishlist has nothing worth showing. */
export function isEmptyWishlist(w: WishlistV2): boolean {
  const aboutEmpty = Object.values(w.about).every((v) => !v.trim());
  return w.items.length === 0 && aboutEmpty && !(w.notes ?? "").trim();
}
