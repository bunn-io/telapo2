import { getCurrentUser } from "@/server/userData";
import { redirect } from "next/navigation";
import { Metadata } from "next";
import Link from "next/link";
import { linkVariants } from "@heroui/styles";

export const metadata: Metadata = {
  title: "Secret Santa - Secret",
  description: "Secret",
};

export default async function Page() {
  let user: Awaited<ReturnType<typeof getCurrentUser>>;
  try {
    user = await getCurrentUser();
  } catch {
    return redirect("/");
  }

  // A giftee only appears once the organiser has published the draw (LatestDrew is written on publish).
  const drawn = user.latestDrew?.whoWasDrawn;

  return (
    <div className="flex min-h-[calc(100vh-5rem)] items-center justify-center p-4">
      <section className="candy-frame w-full max-w-lg">
        <div className="candy-inner flex flex-col items-center gap-4 p-8 text-center">
          {drawn ? (
            <>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#e82f30]">
                Your giftee
              </p>
              <h1 className="christmas-font text-5xl text-white">You have drawn</h1>
              <div className="my-2 rounded-2xl border border-[#e82f30]/50 bg-[#e82f30]/10 px-6 py-4">
                <h2 className="text-3xl font-semibold text-white">
                  {drawn.firstName} {drawn.lastName}
                </h2>
                <p className="mt-1 text-sm text-[#b9a89a]">{drawn.familyGroup}</p>
              </div>
              <p className="text-sm text-[#b9a89a]">
                Take a look at what they would like for Christmas.
              </p>
              <Link href="/secret/wishlist" className={linkVariants().base() + " text-lg"}>
                View their wishlist →
              </Link>
            </>
          ) : (
            <>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#e82f30]">
                Oh the suspense!
              </p>
              <h1 className="christmas-font text-5xl text-white">Not yet</h1>
              <p className="max-w-sm text-[#b9a89a]">
                Your giftee will show up here once the organiser publishes the draw. Check back soon.
              </p>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
