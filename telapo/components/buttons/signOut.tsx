"use client";

import { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Button, type ButtonProps } from "@heroui/react";
import { authClient } from "@/utils/auth-client";

export const SignOutButton = ({
  children = "Logout",
  variant = "secondary",
  onSignOut,
  ...props
}: Omit<ButtonProps, "onPress" | "children"> & {
  children?: ReactNode;
  onSignOut?: () => void;
}) => {
  const router = useRouter();
  return (
    <Button
      variant={variant}
      {...props}
      onPress={async () => {
        await authClient.signOut();
        onSignOut?.();
        router.push("/");
        router.refresh();
      }}
    >
      {children}
    </Button>
  );
};
