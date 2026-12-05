import { getHistory, loadDrawInputs } from "@/server/admin";
import { HistoryView } from "@/components/admin/HistoryView";
import { adminEyebrow, adminMuted } from "@/components/admin/palette";

export const metadata = { title: "Secret Santa - History" };

export default async function HistoryPage() {
  const [rows, inputs] = await Promise.all([getHistory(), loadDrawInputs()]);
  return (
    <div className="space-y-6">
      <div>
        <p className={adminEyebrow}>Admin · History</p>
        <h1 className="text-3xl">Draw history</h1>
        <p className={adminMuted + " mt-1 max-w-2xl text-sm"}>
          Every past pairing. The draw reads this to avoid repeats.
        </p>
      </div>
      <HistoryView rows={rows} families={inputs.families} />
    </div>
  );
}
