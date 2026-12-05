import { getCurrentUser } from "@/server/userData";
import { getMyWishlist } from "@/server/wishlist";
import { redirect } from "next/navigation";
import { Metadata } from "next";
import { WishlistMaker } from "@/components/wishlist/WishlistMaker";

export const metadata: Metadata = {
  title: "Secret Santa - My Wishlist",
  description: "My Wishlist",
};

export default async function Page() {
  try {
    await getCurrentUser();
  } catch {
    return redirect("/");
  }
  const { wishlist, converted } = await getMyWishlist();

  // HeroUI is on the light theme at the root; scope its dark theme to these dark cards.
  return (
    <div className="dark mx-auto w-full max-w-3xl px-4 py-8">
      <WishlistMaker initial={wishlist} converted={converted} />
    </div>
  );
}
