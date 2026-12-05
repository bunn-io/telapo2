import Link from "next/link";
import { listSeeds, loadDrawInputs } from "@/server/admin";
import { SeedLibrary } from "@/components/admin/SeedLibrary";
import { adminEyebrow, adminMuted } from "@/components/admin/palette";

export const metadata = { title: "Secret Santa - Seeds" };

export default async function SeedsPage() {
  const [seeds, inputs] = await Promise.all([listSeeds(), loadDrawInputs()]);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={adminEyebrow}>Admin · Seed library</p>
          <h1 className="text-3xl">Seeds</h1>
          <p className={adminMuted + " mt-1 max-w-2xl text-sm"}>
            A seed is an anonymous shape: groups and links between slots. Load one to edit it, regenerate its links, or draw with it.
          </p>
        </div>
        <Link
          href="/admin/seeds/new"
          className="rounded-xl bg-[#b22734] px-4 py-2 text-sm font-semibold hover:bg-[#e82f30]"
        >
          + New seed
        </Link>
      </div>
      <SeedLibrary seeds={seeds} families={inputs.families} />
    </div>
  );
}
