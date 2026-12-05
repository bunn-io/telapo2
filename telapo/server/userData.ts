"use server";

import { auth } from "@/server/auth";
import prisma from "@/utils/connect";
import type { Prisma } from "@/generated/prisma/client";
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
export const getDrewUserWishlist = async () => {
  const sessionUser = await getSessionUser();
  if (!sessionUser) throw Error();
  const user = await prisma.user.findFirstOrThrow({
    where: { email: sessionUser.email },
    select: {
      id: true,
      latestDrew: {
        select: {
          whoWasDrawn: { select: { wishlists: { select: { data: true } } } },
        },
      },
    },
  });
  return user.latestDrew?.whoWasDrawn?.wishlists?.data;
};

export const getWishlist = async () => {
  const sessionUser = await getSessionUser();
  if (!sessionUser) throw Error();
  const user = await prisma.user.findFirstOrThrow({
    where: { email: sessionUser.email },
    select: { id: true },
  });
  if (!user) throw Error();
  const wishlist = await prisma.wishlist.findFirst({
    where: { userId: user.id },
  });
  return wishlist;
};

export const getSessionUser = async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  const user = session?.user;
  if (!user) return false;
  return { id: user.id, email: user.email };
};

export const saveWishlist = async (data: Prisma.InputJsonValue) => {
  const sessionUser = await getSessionUser();
  if (!sessionUser) throw Error();
  const user = await prisma.user.findFirstOrThrow({
    where: { email: sessionUser.email },
    select: { id: true },
    });
  await prisma.wishlist.upsert({
    where: { userId: user.id },
    update: { data },
    create: { userId: user.id, data },
  });
  return {
    success: true,
  };
};

export const confirmDataCorrect = async () => {
  const sessionUser = await getSessionUser();
  if (!sessionUser) throw Error();
  await prisma.user.update({
    where: { email: sessionUser.email },
    data: { dataConfirmedAt: new Date() },
  });
  return { success: true };
};
