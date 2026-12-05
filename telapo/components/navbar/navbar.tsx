import { getSessionUser } from "@/server/userData";
import { currentIsAdmin } from "@/server/admin";
import Link from "next/link";
import { buttonVariants } from "@heroui/styles";
import { SignOutButton } from "@/components/buttons/signOut";

import { MenuButton } from "./component/MenuButton";

const navLink = buttonVariants({ variant: "secondary", size: "lg" });

export const NavBar = async () => {
  const user = await getSessionUser();
  const loggedIn = user || undefined;
  const isAdmin = loggedIn ? await currentIsAdmin() : false;
  return (
    <header className="sticky top-0 z-40 print:hidden">
      <div className="w-full h-20 flex justify-between items-center bg-black px-4 md:px-8 text-[#e82f30]">
        <Link href="/" className="christmas-font text-5xl hidden md:block">
          Secret Santa
        </Link>
        <Link className="christmas-font text-3xl md:hidden" href={"/"}>
          Santa
        </Link>
        <div className="gap-2 md:gap-4 hidden md:flex">
          {loggedIn ? (
            <>
              {isAdmin && (
                <Link className={navLink} href={"/admin"}>
                  Admin
                </Link>
              )}
              <Link className={navLink} href={"/profile/wishlist"}>
                My Wishlist
              </Link>
              <Link className={navLink} href={"/secret"}>
                Secret
              </Link>
              <Link className={navLink} href={"/profile"}>
                Profile
              </Link>
              <SignOutButton size="lg" variant="primary">
                Logout
              </SignOutButton>
            </>
            ) : (
            <>
              <Link className={navLink} href={"/reset"}>
                Reset Password
              </Link>
              <Link href="/login" className={navLink}>
                Login
              </Link>
            </>
          )}
        </div>
        <MenuButton loggedIn={!!loggedIn} isAdmin={isAdmin} />
      </div>
      <div className="candy-stripe h-1.5 w-full" aria-hidden />
    </header>
  );
};
