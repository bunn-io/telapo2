import Link from "next/link";
import { requireAdmin } from "@/server/admin";
import { listUsers } from "@/server/users";
import { adminCard, adminEyebrow, adminMuted } from "@/components/admin/palette";

export const metadata = { title: "Secret Santa - Wishlists" };

export default async function WishlistsPage() {
  const [, users] = await Promise.all([requireAdmin(), listUsers()]);
  const saved = users.filter((u) => u.hasWishlist).length;

  return (
    <div className="space-y-6">
      <div>
        <p className={adminEyebrow}>Admin · Wishlists</p>
        <h1 className="text-3xl">Wishlists</h1>
        <p className={adminMuted + " mt-1 max-w-2xl text-sm"}>
          {saved === 0
            ? "No one has saved a wishlist yet."
            : `${saved} ${saved === 1 ? "person has" : "people have"} a saved wishlist. Open one to read it.`}
        </p>
      </div>

      <div className={adminCard + " p-0"}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-[#b9a89a]">
              <tr>
                <th className="px-4 py-3">Person</th>
                <th className="px-4 py-3">Family</th>
                <th className="px-4 py-3">Wishlist</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className={"border-t border-white/10 " + (u.isActive ? "" : "opacity-60")}>
                  <td className="px-4 py-3">
                    <div className="font-semibold">
                      {u.firstName} {u.lastName}
                    </div>
                    <div className={adminMuted + " text-xs"}>{u.email}</div>
                  </td>
                  <td className="px-4 py-3">{u.familyName}</td>
                  <td className={adminMuted + " px-4 py-3"}>{u.hasWishlist ? "Saved" : "Empty"}</td>
                  <td className="px-4 py-3 text-right">
                    {u.hasWishlist && (
                      <Link
                        href={`/admin/wishlists/${u.id}`}
                        className="rounded-xl border border-white/20 px-3 py-1.5 text-sm hover:border-white/40"
                      >
                        View
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
              {users.length === 0 && (
                <tr>
                  <td colSpan={4} className={adminMuted + " px-4 py-8 text-center"}>
                    No people yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
