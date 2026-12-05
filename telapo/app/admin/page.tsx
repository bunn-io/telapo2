import Link from "next/link";
import { getCurrentDraw, getOverview } from "@/server/admin";
import { adminCard, adminEyebrow, adminMuted } from "@/components/admin/palette";

export const metadata = { title: "Secret Santa - Admin" };

export default async function AdminOverviewPage() {
  const [stats, current] = await Promise.all([getOverview(), getCurrentDraw()]);
  const year = new Date().getFullYear();

  const tiles = [
    { label: "Active participants", value: stats.participants },
    { label: "Families", value: stats.families },
    { label: "Seeds", value: stats.seeds },
    { label: "Published draws", value: stats.publishedDraws },
  ];

  return (
    <div className="space-y-6">
      <div>
        <p className={adminEyebrow}>Admin · Overview</p>
        <h1 className="text-3xl">Organiser console</h1>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {tiles.map((t) => (
          <div key={t.label} className={adminCard}>
            <div className="text-3xl font-semibold">{t.value}</div>
            <div className={adminMuted + " text-sm"}>{t.label}</div>
          </div>
        ))}
      </div>

      <div className={adminCard}>
        <h2 className="text-lg">{year} draw</h2>
        <p className={adminMuted + " mt-1 text-sm"}>
          {!current
            ? "No draw has been confirmed for this year yet."
            : current.publishedAt
              ? `Confirmed with ${current.pairs} pairs and published. Participants can see their giftee.`
              : `Confirmed with ${current.pairs} pairs, not published. Nobody can see their giftee yet.`}
        </p>
        <div className="mt-4 flex flex-wrap gap-3">
          <Link href="/admin/draw" className="rounded-xl bg-[#b22734] px-4 py-2 text-sm font-semibold hover:bg-[#e82f30]">
            {current ? "Open the draw" : "Run the draw"}
          </Link>
          <Link href="/admin/seeds" className="rounded-xl border border-white/20 px-4 py-2 text-sm hover:border-white/40">
            Seed library
          </Link>
          <Link href="/admin/history" className="rounded-xl border border-white/20 px-4 py-2 text-sm hover:border-white/40">
            History
          </Link>
        </div>
      </div>

      <p className={adminMuted + " text-sm"}>
        Latest year on record: {stats.latestYear ?? "none"}
        {stats.latestYear !== null && !stats.latestPublished ? ". That draw is not published yet." : "."}
      </p>
    </div>
  );
}
