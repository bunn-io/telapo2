import { hashPassword } from "better-auth/crypto";
import prisma from "@/utils/connect";

// better-auth stores email/password logins as an Account row with
// providerId "credential" and accountId equal to the user id.
const CREDENTIAL_PROVIDER = "credential";

export async function setUserPassword(userId: string, password: string) {
  const hash = await hashPassword(password);
  const existing = await prisma.account.findFirst({
    where: { userId, providerId: CREDENTIAL_PROVIDER },
    select: { id: true },
  });

  if (existing) {
    await prisma.account.update({
      where: { id: existing.id },
      data: { password: hash },
    });
  } else {
    await prisma.account.create({
      data: {
        id: crypto.randomUUID(),
        accountId: userId,
        providerId: CREDENTIAL_PROVIDER,
        userId,
        password: hash,
      },
    });
  }
}
