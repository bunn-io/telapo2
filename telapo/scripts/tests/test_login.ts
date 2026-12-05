import { verifyPassword } from "better-auth/crypto";
import prisma from "../../utils/connect";
async function main() {
  const user = await prisma.user.findFirstOrThrow({
    where: { email: "boldizsarpal@invenshure.com" },
  });
  const account = await prisma.account.findFirst({
    where: { userId: user.id, providerId: "credential" },
  });
  if (
    account?.password &&
    (await verifyPassword({ hash: account.password, password: "123" }))
  ) {
    console.log("Password is correct");
  } else {
    console.error("Password is incorrect");
  }
}
main();
