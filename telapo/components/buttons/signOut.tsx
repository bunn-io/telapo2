"use client";

import { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { authClient } from "@/utils/auth-client";

export const SignOutButton = ({
  className,
  children = "Logout",
}: {
  className?: string;
  children?: ReactNode;
}) => {
  const router = useRouter();
  return (
    <button
      className={className}
      onClick={async () => {
        await authClient.signOut();
        router.push("/");
        router.refresh();
      }}
    >
      {children}
    </button>
  );
};
