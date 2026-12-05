"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, toast } from "@heroui/react";
import { deleteSeed, type SeedDTO } from "@/server/admin";
import { adminCard, adminMuted, familyColorMap, type FamilyLite } from "./palette";

export function SeedLibrary({ seeds, families }: { seeds: SeedDTO[]; families: FamilyLite[] }) {
  const router = useRouter();
  const colorOf = familyColorMap(families);
  const [armed, setArmed] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function remove(id: string) {
    if (armed !== id) {
      setArmed(id);
      return;
    }
    setBusy(id);
    try {
      await deleteSeed(id);
      toast.success("Seed deleted.");
      setArmed(null);
      router.refresh();
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : "Could not delete the seed.");
    } finally {
      setBusy(null);
    }
  }

  if (!seeds.length) {
    return (
      <div className={adminCard + " text-center"}>
        <p className={adminMuted}>No seeds yet.</p>
        <Link href="/admin/seeds/new" className="mt-3 inline-block text-[#e82f30] hover:underline">
          Build the first seed →
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {seeds.map((s) => {
        const slots = s.groups.reduce((a, g) => a + g.size, 0);
        return (
          <article key={s.id} className={adminCard + " flex flex-col gap-3"}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg">{s.name}</h2>
                <p className={adminMuted + " text-xs"}>
                  {slots} slots · {s.edges.length} links · created {s.createdAt.slice(0, 10)}
                </p>
              </div>
              <span
                className={
                  "shrink-0 rounded-full px-2 py-0.5 text-xs " +
                  (s.usedCount ? "bg-[#2e8b57]/25 text-[#7ee0a5]" : "bg-white/10 text-[#b9a89a]")
                }
              >
                {s.usedCount ? `${s.usedCount}× used` : "unused"}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {s.groups.map((g, i) => {
                const fam = families.find((f) => f.id === g.preferredFamilyGroupId);
                return (
                  <span
                    key={g.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2 py-0.5 text-xs"
                    title={`Family-${i + 1} prefers ${fam?.displayName ?? "unknown"}`}
                  >
                    <span className="h-2 w-2 rounded-full" style={{ background: colorOf.get(g.preferredFamilyGroupId) }} />
                    Family-{i + 1} · {g.size}
                  </span>
                );
              })}
            </div>

            <div className="mt-auto flex flex-wrap gap-2 pt-2">
              <Link
                href={`/admin/seeds/${s.id}`}
                className="rounded-xl border border-white/20 px-3 py-1.5 text-sm hover:border-white/40"
              >
                Load
              </Link>
              <Link
                href={`/admin/seeds/${s.id}?regen=1`}
                className="rounded-xl border border-white/20 px-3 py-1.5 text-sm hover:border-white/40"
              >
                Regenerate links
              </Link>
              <Link
                href={`/admin/draw?seed=${s.id}`}
                className="rounded-xl bg-[#b22734] px-3 py-1.5 text-sm hover:bg-[#e82f30]"
              >
                Draw with it
              </Link>
              <Button
                size="sm"
                variant={armed === s.id ? "danger" : "danger-soft"}
                className="ml-auto"
                isPending={busy === s.id}
                onPress={() => remove(s.id)}
              >
                {armed === s.id ? "Really delete?" : "Delete"}
              </Button>
            </div>
          </article>
        );
      })}
    </div>
  );
}
