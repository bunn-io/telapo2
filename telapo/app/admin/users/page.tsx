import { requireAdmin } from "@/server/admin";
import { listFamilies, listUsers } from "@/server/users";
import { UserManager } from "@/components/admin/UserManager";
import { adminEyebrow, adminMuted } from "@/components/admin/palette";

export const metadata = { title: "Secret Santa - Users" };

export default async function UsersPage() {
  const [me, users, families] = await Promise.all([requireAdmin(), listUsers(), listFamilies()]);
  return (
    <div className="space-y-6">
      <div>
        <p className={adminEyebrow}>Admin · User management</p>
        <h1 className="text-3xl">Users</h1>
        <p className={adminMuted + " mt-1 max-w-2xl text-sm"}>
          Add people, fix their details, move them between families, reset passwords, and make admins. Accounts can&apos;t
          be created by visitors, so this is the place to onboard someone new.
        </p>
      </div>
      <UserManager users={users} families={families} currentUserId={me.id} />
    </div>
  );
}
