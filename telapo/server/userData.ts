"use server";

import { auth } from "@/server/auth";
import prisma from "@/utils/connect";
import { headers } from "next/headers";

export const getCurrentUser = async () => {
  const user = await getSessionUser();
  if (!user || !user.email) throw Error();
  return await prisma.user.findFirstOrThrow({
    where: { email: user.email },
    select: {
      firstName: true,
      email: true,
      lastName: true,
      dataConfirmedAt: true,
      latestDrew: {
        select: {
          whoWasDrawn: {
            select: { firstName: true, lastName: true, familyGroup: true },
          },
        },
      },
      familyGroup: true,
    },
  });
};

export const getSessionUser = async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  const user = session?.user;
  if (!user) return false;
  return { id: user.id, email: user.email };
};

// Wishlist reads and writes live in server/wishlist.ts.

export const confirmDataCorrect = async () => {
  const sessionUser = await getSessionUser();
  if (!sessionUser) throw Error();
  await prisma.user.update({
    where: { email: sessionUser.email },
    data: { dataConfirmedAt: new Date() },
  });
  return { success: true };
};
