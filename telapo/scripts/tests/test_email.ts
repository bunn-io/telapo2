import { sendPasswordResetEmail } from "@/server/mailer";
import prisma from "../../utils/connect";
async function main() {
  const basePath = process.env.BETTER_AUTH_URL ?? "random.link";
  sendPasswordResetEmail({
    email: "boldizsarpal@invenshure.com",
    link: basePath,
    displayName: "Your Balls",
  });
}

main()
  .then(async () => {
    // await prisma.$disconnect();
  })
  .catch(async (e) => {
    console.error(e);
    // await prisma.$disconnect();
    process.exit(1);
  });
