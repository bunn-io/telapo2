"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button, toast } from "@heroui/react";
import { fetchLinkPreview } from "@/server/linkPreview";
import { saveWishlist } from "@/server/wishlist";
import { adminCard, adminEyebrow, adminInput, adminMuted } from "@/components/admin/palette";
import { PRIORITY_TONE, WishlistView } from "./WishlistView";
import {
  isHttpUrl,
  LIMITS,
  PRIORITIES,
  PRIORITY_LABEL,
  wishlistSchema,
  type Priority,
  type WishlistItem,
  type WishlistV2,
} from "./schema";

type AboutKey = keyof WishlistV2["about"];

const ABOUT_FIELDS: { key: AboutKey; label: string; placeholder: string }[] = [
  { key: "sizes", label: "Sizes", placeholder: "Clothes M, shoes 43, ring size 54 ..." },
  { key: "favourites", label: "Favourite colours, brands and shops", placeholder: "Anything green, the corner bookshop ..." },
  { key: "avoid", label: "Please avoid", placeholder: "Allergies, things I already own, no candles ..." },
  { key: "budget", label: "About the budget", placeholder: "No pressure, around 20 to 30 EUR is perfect." },
];

const EXAMPLES: Omit<WishlistItem, "id">[] = [
  { title: "Warm wool socks", priority: "love", note: "Size 42, any colour" },
  { title: "The board game I keep talking about", priority: "must", note: "Paste a link so your Santa finds the exact one." },
  { title: "Something from my favourite bakery", priority: "surprise" },
];

const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

/** Adds https:// to things like "shop.com/item" so people can paste half a link. */
function normalizeUrl(value: string): string {
  const v = value.trim();
  if (!v || /^https?:\/\//i.test(v)) return v;
  return /^[\w-]+(\.[\w-]+)+([/?#:]|$)/.test(v) && !/\s/.test(v) ? `https://${v}` : v;
}

/** Strict on purpose: "iPhone 15" and "book.pdf" are ideas, not links. */
function looksLikeLink(text: string): boolean {
  if (/\s/.test(text)) return false;
  return /^https?:\/\//i.test(text) || /^www\./i.test(text) || /^[\w-]+(\.[\w-]+)+\//.test(text);
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

const smallButton =
  "rounded-lg border border-white/15 px-2 py-1 text-xs text-white hover:border-white/40 disabled:cursor-not-allowed disabled:opacity-30";

/** Pointer left the browser window itself. A trip onto the scrollbar stays inside these bounds. */
function pointerLeftWindow(point: { clientX: number; clientY: number }, width: number, height: number): boolean {
  return point.clientY <= 0 || point.clientX <= 0 || point.clientX >= width || point.clientY >= height;
}

export function WishlistMaker({ initial, converted }: { initial: WishlistV2; converted: boolean }) {
  const [wl, setWl] = useState<WishlistV2>(initial);
  const [savedSnapshot, setSavedSnapshot] = useState(() => JSON.stringify(initial));
  const [quick, setQuick] = useState("");
  const [looking, setLooking] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [mode, setMode] = useState<"edit" | "preview">("edit");

  const dirty = useMemo(() => JSON.stringify(wl) !== savedSnapshot, [wl, savedSnapshot]);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const leaveOpenRef = useRef(false);
  const bannerRef = useRef<HTMLDivElement>(null);

  function dismissLeave() {
    leaveOpenRef.current = false;
    setLeaveOpen(false);
  }

  useEffect(() => {
    if (!dirty) return;
    const show = () => {
      if (leaveOpenRef.current) return;
      leaveOpenRef.current = true;
      setLeaveOpen(true);
    };
    const onPointerOut = (e: MouseEvent) => {
      if (e.relatedTarget instanceof Node && document.documentElement.contains(e.relatedTarget)) return;
      if (!pointerLeftWindow(e, window.innerWidth, window.innerHeight)) return;
      show();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") show();
    };
    const root = document.documentElement;
    root.addEventListener("mouseleave", onPointerOut);
    window.addEventListener("blur", show);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      root.removeEventListener("mouseleave", onPointerOut);
      window.removeEventListener("blur", show);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [dirty]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  useEffect(() => {
    if (dirty) return;
    if (!leaveOpenRef.current) return;
    leaveOpenRef.current = false;
    setLeaveOpen(false);
  }, [dirty]);

  useEffect(() => {
    if (!leaveOpen) return;
    bannerRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") dismissLeave();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [leaveOpen]);

  const patchItem = (id: string, patch: Partial<WishlistItem>) =>
    setWl((w) => ({ ...w, items: w.items.map((i) => (i.id === id ? { ...i, ...patch } : i)) }));

  const moveItem = (id: string, dir: -1 | 1) =>
    setWl((w) => {
      const from = w.items.findIndex((i) => i.id === id);
      const to = from + dir;
      if (from < 0 || to < 0 || to >= w.items.length) return w;
      const items = [...w.items];
      [items[from], items[to]] = [items[to], items[from]];
      return { ...w, items };
    });

  const removeItem = (id: string) => setWl((w) => ({ ...w, items: w.items.filter((i) => i.id !== id) }));

  const addItem = (item: Omit<WishlistItem, "id">): string | null => {
    if (wl.items.length >= LIMITS.items) {
      toast.warning(`A wishlist can have at most ${LIMITS.items} items`);
      return null;
    }
    const id = newId();
    setWl((w) => ({ ...w, items: [...w.items, { id, ...item }] }));
    return id;
  };

  /** Asks the server for the page title and picture and fills what is still empty. */
  async function lookup(id: string, url: string) {
    setLooking((s) => new Set(s).add(id));
    try {
      const res = await fetchLinkPreview(url);
      if (!res.ok) {
        toast.warning(res.error);
        return;
      }
      const { title, imageUrl, siteName } = res.preview;
      setWl((w) => ({
        ...w,
        items: w.items.map((i) =>
          i.id !== id
            ? i
            : {
                ...i,
                // Replace the placeholder title (the site name) but never something the person typed.
                title: !i.title.trim() || i.title === hostOf(url) ? (title ?? i.title) : i.title,
                imageUrl: imageUrl ?? i.imageUrl,
                siteName: siteName ?? i.siteName,
              }
        ),
      }));
    } catch {
      toast.warning("Could not look up that link, you can fill it in yourself");
    } finally {
      setLooking((s) => {
        const next = new Set(s);
        next.delete(id);
        return next;
      });
    }
  }

  function addQuick() {
    const text = quick.trim();
    if (!text) return;
    if (looksLikeLink(text)) {
      const url = normalizeUrl(text);
      const id = addItem({ title: hostOf(url) || "New item", url, priority: "love" });
      if (id) {
        setQuick("");
        void lookup(id, url);
      }
      return;
    }
    const id = addItem({
      title: text.slice(0, LIMITS.title),
      priority: "love",
      note: text.length > LIMITS.title ? text.slice(0, LIMITS.note) : undefined,
    });
    if (id) setQuick("");
  }

  function addExamples() {
    setWl((w) => ({
      ...w,
      items: [...w.items, ...EXAMPLES.map((e) => ({ id: newId(), ...e }))].slice(0, LIMITS.items),
    }));
  }

  async function save() {
    const parsed = wishlistSchema.safeParse(wl);
    if (!parsed.success) {
      toast.danger(parsed.error.issues[0]?.message ?? "Please check your wishlist");
      return;
    }
    setSaving(true);
    try {
      const res = await saveWishlist(wl);
      if (res.ok) {
        setSavedSnapshot(JSON.stringify(wl));
        toast.success("Wishlist saved");
      } else {
        toast.danger(res.error);
      }
    } catch {
      toast.danger("Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <p className={adminEyebrow}>My wishlist</p>
        <h1 className="text-3xl">What would make your Christmas?</h1>
        <p className={adminMuted + " mt-1 max-w-2xl text-sm"}>
          Only the person who drew you can see this. Add ideas one by one, paste a shop link to fill in the details, and
          tell them how much you want each thing.
        </p>
      </div>

      {converted && (
        <div className="rounded-xl border border-[#ffc15a]/40 bg-[#ffc15a]/10 p-4 text-sm text-[#ffc15a]">
          We moved your old wishlist into the new format. Have a look, then press Save. Pictures from the old editor
          were not carried over.
        </div>
      )}

      <div className="flex gap-2" role="tablist" aria-label="Wishlist view">
        {(["edit", "preview"] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={mode === m}
            onClick={() => setMode(m)}
            className={
              "rounded-full border px-4 py-1.5 text-sm transition " +
              (mode === m
                ? "border-[#e82f30] bg-[#e82f30]/20 text-white"
                : "border-white/15 text-[#b9a89a] hover:border-white/30 hover:text-white")
            }
          >
            {m === "edit" ? "Edit" : "Preview as your giftee sees it"}
          </button>
        ))}
      </div>

      {mode === "preview" ? (
        <WishlistView wishlist={wl} emptyText="Add something to see how it will look." />
      ) : (
        <>
          <div className={adminCard + " space-y-2"}>
            <label htmlFor="quick-add" className="text-sm font-semibold">
              Paste a link or type an idea
            </label>
            <div className="flex gap-2">
              <input
                id="quick-add"
                className={adminInput}
                placeholder="https://shop.example/cosy-socks   or   a new camping mug"
                value={quick}
                onChange={(e) => setQuick(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addQuick();
                  }
                }}
              />
              <Button variant="primary" onPress={addQuick} isDisabled={!quick.trim()}>
                Add
              </Button>
            </div>
            <p className={adminMuted + " text-xs"}>
              With a link we look up the title and picture for you. You can change everything afterwards.
            </p>
          </div>

          {wl.items.length === 0 ? (
            <div className={adminCard + " space-y-3 text-center"}>
              <p className="text-lg">Nothing here yet</p>
              <p className={adminMuted + " text-sm"}>
                Start with the box above, or drop in a few examples and change them.
              </p>
              <div>
                <Button variant="outline" onPress={addExamples}>
                  Add example items
                </Button>
              </div>
            </div>
          ) : (
            <ul className="space-y-3">
              {wl.items.map((item, index) => {
                const busy = looking.has(item.id);
                const badLink = !!item.url && !isHttpUrl(item.url);
                return (
                  <li key={item.id} className={adminCard + " space-y-3"}>
                    <div className="flex gap-3">
                      {item.imageUrl ? (
                        <div className="shrink-0 space-y-1 text-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={item.imageUrl}
                            alt=""
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            className="h-20 w-20 rounded-lg bg-white/10 object-cover"
                          />
                          <button
                            type="button"
                            className="text-xs text-[#b9a89a] underline"
                            onClick={() => patchItem(item.id, { imageUrl: undefined })}
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <div
                          aria-hidden
                          className="flex h-20 w-20 shrink-0 items-center justify-center rounded-lg bg-white/5 text-3xl"
                        >
                          🎁
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-2">
                        <input
                          aria-label={`Title of item ${index + 1}`}
                          className={adminInput + " font-semibold"}
                          placeholder="What is it?"
                          maxLength={LIMITS.title}
                          value={item.title}
                          onChange={(e) => patchItem(item.id, { title: e.target.value })}
                        />
                        {!item.title.trim() && <p className="text-xs text-[#ff9a9b]">Every item needs a title.</p>}
                        <div className="flex gap-2">
                          <input
                            aria-label={`Link for item ${index + 1}`}
                            className={adminInput}
                            placeholder="Link (optional)"
                            maxLength={LIMITS.url}
                            value={item.url ?? ""}
                            onChange={(e) => patchItem(item.id, { url: e.target.value })}
                            onBlur={(e) => {
                              const fixed = normalizeUrl(e.target.value);
                              if (fixed !== e.target.value) patchItem(item.id, { url: fixed });
                            }}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            isPending={busy}
                            isDisabled={!item.url || badLink}
                            onPress={() => item.url && lookup(item.id, item.url)}
                          >
                            Fetch details
                          </Button>
                        </div>
                        {badLink && (
                          <p className="text-xs text-[#ff9a9b]">Links must start with http:// or https://</p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex gap-1" role="group" aria-label={`Priority of item ${index + 1}`}>
                        {PRIORITIES.map((p: Priority) => (
                          <button
                            key={p}
                            type="button"
                            aria-pressed={item.priority === p}
                            onClick={() => patchItem(item.id, { priority: p })}
                            className={
                              "rounded-full px-3 py-1 text-xs transition " +
                              (item.priority === p
                                ? PRIORITY_TONE[p] + " ring-1 ring-current"
                                : "bg-white/5 text-[#b9a89a] hover:text-white")
                            }
                          >
                            {PRIORITY_LABEL[p]}
                          </button>
                        ))}
                      </div>
                      <div className="ml-auto flex gap-1">
                        <button
                          type="button"
                          className={smallButton}
                          aria-label={`Move item ${index + 1} up`}
                          disabled={index === 0}
                          onClick={() => moveItem(item.id, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className={smallButton}
                          aria-label={`Move item ${index + 1} down`}
                          disabled={index === wl.items.length - 1}
                          onClick={() => moveItem(item.id, 1)}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className={smallButton + " hover:border-[#e82f30] hover:text-[#ff9a9b]"}
                          aria-label={`Remove item ${index + 1}`}
                          onClick={() => removeItem(item.id)}
                        >
                          ✕
                        </button>
                      </div>
                    </div>

                    <textarea
                      aria-label={`Note for item ${index + 1}`}
                      className={adminInput + " resize-y"}
                      rows={2}
                      placeholder="A note: colour, size, which version ..."
                      maxLength={LIMITS.note}
                      value={item.note ?? ""}
                      onChange={(e) => patchItem(item.id, { note: e.target.value })}
                    />
                  </li>
                );
              })}
            </ul>
          )}

          <section className={adminCard + " space-y-4"}>
            <div>
              <h2 className="text-lg">A few things to know</h2>
              <p className={adminMuted + " text-sm"}>Short answers help your Santa pick well. Leave blank what does not matter.</p>
            </div>
            {ABOUT_FIELDS.map((f) => (
              <div key={f.key} className="space-y-1">
                <label htmlFor={`about-${f.key}`} className="text-xs font-semibold uppercase tracking-wider text-[#b9a89a]">
                  {f.label}
                </label>
                <textarea
                  id={`about-${f.key}`}
                  className={adminInput + " resize-y"}
                  rows={2}
                  placeholder={f.placeholder}
                  maxLength={LIMITS.about}
                  value={wl.about[f.key]}
                  onChange={(e) => {
                    const value = e.target.value;
                    setWl((w) => ({ ...w, about: { ...w.about, [f.key]: value } }));
                  }}
                />
              </div>
            ))}
            <div className="space-y-1">
              <label htmlFor="more-notes" className="text-xs font-semibold uppercase tracking-wider text-[#b9a89a]">
                Anything else?
              </label>
              <textarea
                id="more-notes"
                className={adminInput + " resize-y"}
                rows={3}
                maxLength={LIMITS.notes}
                value={wl.notes ?? ""}
                onChange={(e) => {
                  const value = e.target.value;
                  setWl((w) => ({ ...w, notes: value }));
                }}
              />
            </div>
          </section>
        </>
      )}

      <div className={"sticky bottom-4 z-10 " + (dirty ? "unsaved-bar-in" : "")}>
        <div className={dirty ? "candy-frame shadow-[0_16px_48px_rgba(232,47,48,0.45)]" : ""}>
          <div
            className={
              "flex flex-wrap items-center justify-between gap-3 " +
              (dirty
                ? "candy-inner px-5 py-4"
                : "rounded-2xl border border-white/10 bg-[#120609] px-4 py-3 shadow-lg")
            }
            role="status"
          >
            <p className={dirty ? "text-lg font-semibold text-[#ffc15a]" : "text-sm " + adminMuted}>
              {dirty ? "You have unsaved changes" : "All changes saved"}
            </p>
            <Button variant="primary" size={dirty ? "lg" : "md"} isPending={saving} isDisabled={!dirty} onPress={save}>
              Save wishlist
            </Button>
          </div>
        </div>
      </div>

      {leaveOpen &&
        createPortal(
          <div className="dark fixed inset-0 z-[80] print:hidden">
            <div className="absolute inset-0 bg-black/75" onClick={dismissLeave} />
            <div
              ref={bannerRef}
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="unsaved-leave-title"
              aria-describedby="unsaved-leave-desc"
              tabIndex={-1}
              className="unsaved-banner-in relative z-10 mx-auto w-full max-w-3xl px-4 pt-8 outline-none sm:pt-16"
            >
              <div className="candy-frame shadow-2xl">
                <div className="candy-inner space-y-5 p-6 sm:p-8">
                  <div>
                    <p className={adminEyebrow}>Unsaved changes</p>
                    <h2 id="unsaved-leave-title" className="mt-2 text-3xl text-[#f4e7d7] sm:text-4xl">
                      Wait — your wishlist is not saved
                    </h2>
                    <p id="unsaved-leave-desc" className={adminMuted + " mt-3 max-w-xl text-base"}>
                      You were about to leave this window with changes still on the page. Save them so your Santa sees
                      the latest list.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <Button variant="primary" isPending={saving} onPress={save}>
                      Save wishlist
                    </Button>
                    <Button variant="outline" onPress={dismissLeave}>
                      Keep editing
                    </Button>
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
