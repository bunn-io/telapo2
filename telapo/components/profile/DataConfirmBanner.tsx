"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, toast } from "@heroui/react";
import { confirmDataCorrect } from "@/server/userData";

export function DataConfirmBanner() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onConfirm() {
    setBusy(true);
    try {
      await confirmDataCorrect();
      toast.success("Thanks, your details are confirmed.");
      router.refresh();
    } catch {
      toast.danger("Could not save your confirmation. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-[#ffc15a]/50 bg-[#ffc15a]/10 p-4">
      <span className="text-2xl" aria-hidden>
        🧐
      </span>
      <div className="min-w-0 grow">
        <p className="font-semibold">Is your data correct?</p>
        <p className="text-sm text-[#b9a89a]">
          Check your name and family below. Confirm once it is right so the organiser knows.
        </p>
      </div>
      <Button isPending={busy} onPress={onConfirm}>
        Yes, it is correct
      </Button>
    </div>
  );
}
