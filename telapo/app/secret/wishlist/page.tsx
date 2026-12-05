import { getCurrentUser } from "@/server/userData";
import { getGifteeWishlist } from "@/server/wishlist";
import { redirect } from "next/navigation";
import Link from "next/link";
import { Metadata } from "next";
import { WishlistView } from "@/components/wishlist/WishlistView";
import { adminCard, adminEyebrow, adminMuted } from "@/components/admin/palette";

export const metadata: Metadata = {
  title: "Secret Santa - Their Wishlist",
  description: "Your giftee's wishlist",
};

export default async function Page() {
  try {
    await getCurrentUser();
  } catch {
    return redirect("/");
  }
  const giftee = await getGifteeWishlist();

  return (
    <div className="dark mx-auto w-full max-w-3xl space-y-6 px-4 py-8">
      {giftee ? (
        <>
          <div>
            <p className={adminEyebrow}>Your giftee</p>
            <h1 className="text-3xl">
              {giftee.person.firstName} {giftee.person.lastName}&apos;s wishlist
            </h1>
            <p className={adminMuted + " mt-1 text-sm"}>
              You might get some inspiration from these ideas. Keep it a secret!
            </p>
          </div>
          <WishlistView wishlist={giftee.wishlist} emptyText="They have not written a wishlist yet." />
        </>
      ) : (
        <div className={adminCard + " space-y-2 text-center"}>
          <h1 className="text-2xl">Not yet</h1>
          <p className={adminMuted}>
            Your giftee will show up once the organiser publishes the draw.{" "}
            <Link href="/secret" className="underline">
              Back
            </Link>
          </p>
        </div>
      )}
    </div>
  );
}
