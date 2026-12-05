import { getCurrentDraw, listSeeds, loadDrawInputs } from "@/server/admin";
import { DrawRunner } from "@/components/admin/DrawRunner";

export const metadata = { title: "Secret Santa - Draw" };

export default async function DrawPage({
  searchParams,
}: {
  searchParams: Promise<{ seed?: string }>;
}) {
  const { seed } = await searchParams;
  const [inputs, seeds, current] = await Promise.all([loadDrawInputs(), listSeeds(), getCurrentDraw()]);
  return (
    <DrawRunner
      year={new Date().getFullYear()}
      families={inputs.families}
      people={inputs.people.map((p) => ({
        id: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        familyId: p.familyId,
      }))}
      history={inputs.history}
      seeds={seeds}
      initialSeedId={seed ?? null}
      currentDraw={current}
    />
  );
}
