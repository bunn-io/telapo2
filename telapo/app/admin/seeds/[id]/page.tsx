import { notFound } from "next/navigation";
import { z } from "zod";
import { getSeed, loadDrawInputs } from "@/server/admin";
import { SeedBuilder } from "@/components/admin/SeedBuilder";

export const metadata = { title: "Secret Santa - Edit seed" };

export default async function EditSeedPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ regen?: string }>;
}) {
  const { id } = await params;
  const { regen } = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();

  const [seed, inputs] = await Promise.all([getSeed(id), loadDrawInputs()]);
  if (!seed) notFound();

  const regenerate = regen === "1";
  return (
    <div className="space-y-4">
      {regenerate && (
        <div className="rounded-2xl border border-[#ffc15a]/40 bg-[#ffc15a]/10 p-4 text-sm">
          <b>Links regenerated.</b> The groups are unchanged and the links are new. Review them, then save if you want to keep them.
        </div>
      )}
      <SeedBuilder
        key={`${seed.id}-${regenerate ? "regen" : "stored"}`}
        families={inputs.families}
        people={inputs.people.map((p) => ({
          id: p.id,
          firstName: p.firstName,
          lastName: p.lastName,
          familyId: p.familyId,
        }))}
        initial={seed}
        regenerate={regenerate}
      />
    </div>
  );
}
