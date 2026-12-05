import { redirect } from "next/navigation";
import { currentIsAdmin } from "@/server/admin";
import { getSessionUser } from "@/server/userData";
import { AdminNav } from "@/components/admin/AdminNav";
import { adminCard, adminMuted } from "@/components/admin/palette";

export default async function AdminLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await getSessionUser();
  if (!session) redirect("/login");
  if (!(await currentIsAdmin())) {
    return (
      <div className="mx-auto flex w-full max-w-md justify-center px-4 py-20">
        <div className={adminCard + " text-center"}>
          <h1 className="text-2xl">Admins only</h1>
          <p className={adminMuted + " mt-2"}>
            This area is for the organiser. Ask them if you need access.
          </p>
        </div>
      </div>
    );
  }
  // The admin pages sit on dark cards. The root html is the light theme, so HeroUI text
  // (checkbox labels, etc.) would render dark-on-dark. Scope HeroUI's dark theme to this area.
  return (
    <div className="dark mx-auto w-full max-w-6xl space-y-6 px-4 py-8 print:max-w-none print:space-y-0 print:p-0">
      <AdminNav />
      {children}
    </div>
  );
}
