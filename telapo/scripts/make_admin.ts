// Usage:
//   yarn script scripts/make_admin.ts you@example.com
//   yarn script scripts/make_admin.ts you@example.com --revoke
import prisma from "../utils/connect";

async function main() {
  const [email, flag] = process.argv.slice(2);
  if (!email) throw Error("Usage: make_admin.ts <email> [--revoke]");
  const isAdmin = flag !== "--revoke";
  const user = await prisma.user.update({
    where: { email },
    data: { isAdmin },
    select: { email: true, firstName: true, lastName: true, isAdmin: true },
  });
  console.info(
    `${user.firstName} ${user.lastName} <${user.email}> isAdmin=${user.isAdmin}`
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
