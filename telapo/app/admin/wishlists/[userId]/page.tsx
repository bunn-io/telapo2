import Link from "next/link";
import { getUserWishlistForAdmin } from "@/server/wishlist";
import { WishlistView } from "@/components/wishlist/WishlistView";
import { adminCard, adminEyebrow, adminMuted } from "@/components/admin/palette";

export const metadata = { title: "Secret Santa - Wishlist" };

export default async function AdminWishlistPage({ params }: { params: Promise<{ userId: string }> }) {
  const { userId } = await params;
  const result = await getUserWishlistForAdmin(userId);

  if (!result) {
    return (
      <div className={adminCard + " space-y-2 text-center"}>
        <h1 className="text-2xl">No such person</h1>
        <p className={adminMuted}>
          <Link href="/admin/wishlists" className="underline">
            Back to wishlists
          </Link>
        </p>
      </div>
    );
  }

  const { person, wishlist } = result;
  return (
    <div className="space-y-6">
      <div>
        <p className={adminEyebrow}>Admin · Wishlists</p>
        <h1 className="text-3xl">
          {person.firstName} {person.lastName}&apos;s wishlist
        </h1>
        <p className={adminMuted + " mt-1 text-sm"}>
          {person.familyName}.{" "}
          <Link href="/admin/wishlists" className="underline">
            All wishlists
          </Link>
        </p>
      </div>
      <WishlistView wishlist={wishlist} emptyText="They have not written a wishlist yet." />
    </div>
  );
}
