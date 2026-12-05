import prisma from "../utils/connect";
import { setUserPassword } from "../server/credentials";
async function main() {
  const users = await prisma.user.findMany();

  try {
    Promise.all(
      users.map(async (user) => {
        if (user.email === process.env.ADMIN_EMAIL) return;
        await setUserPassword(user.id, "123");
      })
    );
  } catch (error) {
    throw Error("Some users have not been drawn");
  }
}
main()
  .then(async () => {
    await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    await prisma.$disconnect();
    process.exit(1);
  });
