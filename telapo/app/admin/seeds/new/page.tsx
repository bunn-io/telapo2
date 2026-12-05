import { loadDrawInputs } from "@/server/admin";
import { SeedBuilder } from "@/components/admin/SeedBuilder";

export const metadata = { title: "Secret Santa - New seed" };

export default async function NewSeedPage() {
  const inputs = await loadDrawInputs();
  return (
    <SeedBuilder
      key="new"
      families={inputs.families}
      people={inputs.people.map((p) => ({
        id: p.id,
        firstName: p.firstName,
        lastName: p.lastName,
        familyId: p.familyId,
      }))}
      initial={null}
    />
  );
}
