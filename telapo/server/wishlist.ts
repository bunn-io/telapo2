"use server";

import { z } from "zod";
import prisma from "@/utils/connect";
import type { Prisma } from "@/generated/prisma/client";
import { requireAdmin } from "@/server/admin";
import { getSessionUser } from "@/server/userData";
import { checkPreviewUrl } from "@/utils/link-preview";
import {
  cleanWishlist,
  isEmptyWishlist,
  toWishlistV2,
  wishlistSchema,
  type WishlistV2,
} from "@/components/wishlist/schema";

export type SaveResult = { ok: true } | { ok: false; error: string };

async function currentUser() {
  const session = await getSessionUser();
  if (!session) throw Error("Not logged in");
  return prisma.user.findUniqueOrThrow({
    where: { email: session.email },
    select: { id: true },
  });
}

/**
 * The signed-in user's own wishlist, always in the safe v2 shape.
 * `converted` is true when it came from the old editor and has not been saved in the new format yet.
 */
export async function getMyWishlist(): Promise<{ wishlist: WishlistV2; converted: boolean }> {
  const user = await currentUser();
  const row = await prisma.wishlist.findUnique({ where: { userId: user.id }, select: { data: true } });
  const wishlist = toWishlistV2(row?.data);
  const stored = row?.data;
  const isV2 = typeof stored === "object" && stored !== null && !Array.isArray(stored) && stored.v === 2;
  return { wishlist, converted: !!row && !isV2 && !isEmptyWishlist(wishlist) };
}

/**
 * The wishlist of the person the signed-in user drew.
 * LatestDrew is only filled when an admin publishes the draw, so nothing leaks before that.
 */
export async function getGifteeWishlist(): Promise<{
  person: { firstName: string; lastName: string };
  wishlist: WishlistV2;
} | null> {
  const session = await getSessionUser();
  if (!session) throw Error("Not logged in");
  const me = await prisma.user.findUniqueOrThrow({
    where: { email: session.email },
    select: {
      latestDrew: {
        select: {
          whoWasDrawn: {
            select: { firstName: true, lastName: true, wishlists: { select: { data: true } } },
          },
        },
      },
    },
  });
  const giftee = me.latestDrew?.whoWasDrawn;
  if (!giftee) return null;
  return {
    person: { firstName: giftee.firstName, lastName: giftee.lastName },
    wishlist: toWishlistV2(giftee.wishlists?.data),
  };
}

export type AdminWishlist = {
  person: { firstName: string; lastName: string; familyName: string };
  wishlist: WishlistV2;
};

/**
 * Any person's wishlist, for an admin. Old rows are converted to the safe v2 shape.
 * Returns null when the id is not a real user.
 */
export async function getUserWishlistForAdmin(userId: string): Promise<AdminWishlist | null> {
  await requireAdmin();
  if (!z.guid().safeParse(userId).success) return null;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      firstName: true,
      lastName: true,
      familyGroupObj: { select: { displayName: true } },
      wishlists: { select: { data: true } },
    },
  });
  if (!user) return null;
  return {
    person: {
      firstName: user.firstName,
      lastName: user.lastName,
      familyName: user.familyGroupObj.displayName,
    },
    wishlist: toWishlistV2(user.wishlists?.data),
  };
}

/** Validates and stores the signed-in user's wishlist. Never trusts the shape the client sends. */
export async function saveWishlist(input: unknown): Promise<SaveResult> {
  const user = await currentUser();
  const parsed = wishlistSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid wishlist" };

  const cleaned = cleanWishlist(parsed.data);
  // A picture link that points inside a network (localhost, 192.168.x.x ...) would make the
  // giftee's browser call it, so such pictures are dropped. Hostnames are covered by the preview fetch.
  cleaned.items = cleaned.items.map((item) =>
    item.imageUrl && !checkPreviewUrl(item.imageUrl).ok ? { ...item, imageUrl: undefined } : item
  );

  // JSON round trip drops the undefined fields and gives Prisma a plain JSON value.
  const data = JSON.parse(JSON.stringify(cleaned)) as Prisma.InputJsonValue;
  await prisma.wishlist.upsert({
    where: { userId: user.id },
    update: { data },
    create: { userId: user.id, data },
  });
  return { ok: true };
}
