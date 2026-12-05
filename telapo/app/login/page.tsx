import { redirect } from "next/navigation";
import { getSessionUser } from "@/server/userData";
import { LoginForm } from "@/components/login/LoginForm";

export default async function LoginPage() {
  if (await getSessionUser()) redirect("/profile");
  return <LoginForm />;
}
