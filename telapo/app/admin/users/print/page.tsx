import { listUsers } from "@/server/users";
import { ParticipantSheet } from "@/components/admin/ParticipantSheet";

// The document title becomes the default file name when saving as PDF.
export const metadata = { title: "Secret Santa - Participants" };

export default async function PrintParticipantsPage() {
  const users = (await listUsers()).filter((u) => u.isActive);
  const date = new Date().toISOString().slice(0, 10);
  return (
    <ParticipantSheet
      date={date}
      people={users.map((u) => ({
        id: u.id,
        firstName: u.firstName,
        lastName: u.lastName,
        email: u.email,
        familyName: u.familyName,
      }))}
    />
  );
}
