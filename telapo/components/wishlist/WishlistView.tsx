// Read-only wishlist. No hooks and no HTML injection: every value is plain text rendered by React,
// so it works in server and client components alike.
import { adminCard, adminMuted } from "@/components/admin/palette";
import {
  isEmptyWishlist,
  isHttpUrl,
  PRIORITIES,
  PRIORITY_LABEL,
  type Priority,
  type WishlistItem,
  type WishlistV2,
} from "./schema";

export const PRIORITY_TONE: Record<Priority, string> = {
  must: "bg-[#e82f30]/20 text-[#ff9a9b]",
  love: "bg-[#ffc15a]/20 text-[#ffc15a]",
  surprise: "bg-[#4cc9f0]/20 text-[#4cc9f0]",
};

const ABOUT_FIELDS = [
  { key: "sizes", label: "Sizes" },
  { key: "favourites", label: "Favourite colours, brands and shops" },
  { key: "avoid", label: "Please avoid" },
  { key: "budget", label: "About the budget" },
] as const;

function ItemCard({ item }: { item: WishlistItem }) {
  const link = item.url && isHttpUrl(item.url) ? item.url : undefined;
  const image = item.imageUrl && isHttpUrl(item.imageUrl) ? item.imageUrl : undefined;
  return (
    <li className="flex gap-4 rounded-xl border border-white/10 bg-white/5 p-3">
      {image && (
        // Pictures come from the shop's own site, so next/image can not optimise them.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={image}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          className="h-20 w-20 shrink-0 rounded-lg bg-white/10 object-cover"
        />
      )}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <span className="font-semibold break-words">{item.title}</span>
        </div>
        {item.siteName && <p className={adminMuted + " text-xs"}>{item.siteName}</p>}
        {item.note && <p className="whitespace-pre-wrap break-words text-sm text-[#e9ddd0]">{item.note}</p>}
        {link && (
          <a
            href={link}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="inline-block pt-1 text-sm font-semibold text-[#ff9a9b] underline-offset-2 hover:underline"
          >
            Open link ↗
          </a>
        )}
      </div>
    </li>
  );
}

export function WishlistView({
  wishlist,
  emptyText = "Nothing on this wishlist yet.",
}: {
  wishlist: WishlistV2;
  emptyText?: string;
}) {
  if (isEmptyWishlist(wishlist)) {
    return <div className={adminCard + " text-center " + adminMuted}>{emptyText}</div>;
  }
  const about = ABOUT_FIELDS.filter((f) => wishlist.about[f.key].trim());
  const notes = (wishlist.notes ?? "").trim();
  return (
    <div className="space-y-6">
      {PRIORITIES.map((p) => {
        const items = wishlist.items.filter((i) => i.priority === p);
        if (items.length === 0) return null;
        return (
          <section key={p} className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg">
              <span className={"rounded-full px-3 py-0.5 text-sm " + PRIORITY_TONE[p]}>{PRIORITY_LABEL[p]}</span>
              <span className={adminMuted + " text-sm"}>{items.length}</span>
            </h2>
            <ul className="space-y-2">
              {items.map((item) => (
                <ItemCard key={item.id} item={item} />
              ))}
            </ul>
          </section>
        );
      })}

      {about.length > 0 && (
        <section className={adminCard + " space-y-3"}>
          <h2 className="text-lg">A few things to know</h2>
          <dl className="space-y-3">
            {about.map((f) => (
              <div key={f.key}>
                <dt className="text-xs font-semibold uppercase tracking-wider text-[#b9a89a]">{f.label}</dt>
                <dd className="whitespace-pre-wrap break-words text-sm">{wishlist.about[f.key]}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {notes && (
        <section className={adminCard + " space-y-2"}>
          <h2 className="text-lg">More notes</h2>
          <p className="whitespace-pre-wrap break-words text-sm">{notes}</p>
        </section>
      )}
    </div>
  );
}
