"use client";

import Link from "next/link";
import { Menu } from "lucide-react";
import { useState } from "react";
import { Button, Drawer } from "@heroui/react";
import { buttonVariants } from "@heroui/styles";
import { SignOutButton } from "@/components/buttons/signOut";

const menuLink = buttonVariants({ variant: "secondary", fullWidth: true });

export const MenuButton = ({ loggedIn, isAdmin = false }: { loggedIn: boolean; isAdmin?: boolean }) => {
  const [isOpen, setIsOpen] = useState(false);
  const close = () => setIsOpen(false);
  const links = loggedIn
    ? [
        { href: "/", label: "Home" },
        ...(isAdmin ? [{ href: "/admin", label: "Admin" }] : []),
        { href: "/profile/wishlist", label: "My Wishlist" },
        { href: "/secret", label: "Secret" },
        { href: "/profile", label: "Profile" },
      ]
    : [
        { href: "/reset", label: "Reset Password" },
        { href: "/login", label: "Login" },
      ];

  return (
    <>
      <Button
        isIconOnly
        aria-label="Open menu"
        variant="ghost"
        className="md:hidden text-red-600"
        onPress={() => setIsOpen(true)}
      >
        <Menu />
      </Button>
      <Drawer.Backdrop isOpen={isOpen} onOpenChange={setIsOpen}>
        <Drawer.Content placement="right">
          <Drawer.Dialog>
            <Drawer.CloseTrigger />
            <Drawer.Header>
              <Drawer.Heading className="christmas-font text-3xl text-red-600">
                Santa
              </Drawer.Heading>
            </Drawer.Header>
            <Drawer.Body>
              <nav className="flex flex-col gap-2">
                {links.map((link) => (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={menuLink}
                    onClick={close}
                  >
                    {link.label}
                  </Link>
                ))}
                {loggedIn && (
                  <SignOutButton variant="primary" fullWidth onSignOut={close}>
                    Logout
                  </SignOutButton>
                )}
              </nav>
            </Drawer.Body>
          </Drawer.Dialog>
        </Drawer.Content>
      </Drawer.Backdrop>
    </>
  );
};
