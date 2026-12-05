import { ProfileEdit } from "@/components/profile/profileClient";
import { getCurrentUser } from "@/server/userData";
import { redirect } from "next/navigation";
export const metadata = {
  title: "Secret Santa - Profile",
  description: "Profile",
};
export default async function Page() {
  let user: Awaited<ReturnType<typeof getCurrentUser>>;
  try {
    user = await getCurrentUser();
  } catch {
    return redirect("/");
  }
  return (
    <div className="flex w-full justify-center px-4 py-10">
      <ProfileEdit
        email={user.email}
        firstName={user.firstName}
        lastName={user.lastName}
        familyGroup={user.familyGroup}
        dataConfirmed={!!user.dataConfirmedAt}
      />
    </div>
  );
}
