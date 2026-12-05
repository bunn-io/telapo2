"use server";

import { randomBytes } from "node:crypto";
import { z } from "zod";
import prisma from "@/utils/connect";
import { requireAdmin } from "@/server/admin";
import { setUserPassword } from "@/server/credentials";
import { sendPasswordResetEmail } from "@/server/mailer";

// ---------- types ----------

export type UserRow = {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  familyGroupId: string;
  familyName: string;
  isAdmin: boolean;
  isActive: boolean;
  dataConfirmedAt: string | null;
  hasWishlist: boolean;
  /** True when the person appears in any draw. They can be deactivated but not deleted. */
  hasDrawHistory: boolean;
  lastSeenAt: string | null;
  createdAt: string;
};

export type FamilyRow = { id: string; displayName: string; memberCount: number };

/** Mutations return a result instead of throwing, because thrown messages are hidden in production. */
export type ActionResult<T extends object = object> =
  | ({ ok: true } & T)
  | { ok: false; error: string };

const fail = (error: string) => ({ ok: false as const, error });

// ---------- shared helpers ----------

const userSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  familyGroupId: true,
  isAdmin: true,
  isActive: true,
  dataConfirmedAt: true,
  createdAt: true,
  drawsId: true,
  familyGroupObj: { select: { displayName: true } },
  wishlists: { select: { userId: true } },
  sessions: { select: { updatedAt: true }, orderBy: { updatedAt: "desc" as const }, take: 1 },
  latestDrew: { select: { whoDrewId: true } },
  latestDrawn: { select: { whoWasDrawnId: true } },
  _count: {
    select: {
      drewHistory: true,
      drawnByHistory: true,
      drawsGiven: true,
      drawsReceived: true,
      drawnBy: true,
    },
  },
};

type UserPayload = NonNullable<Awaited<ReturnType<typeof loadUser>>>;

const loadUser = (id: string) =>
  prisma.user.findUnique({ where: { id }, select: userSelect });

function toRow(u: UserPayload): UserRow {
  const c = u._count;
  const hasDrawHistory =
    c.drewHistory + c.drawnByHistory + c.drawsGiven + c.drawsReceived + c.drawnBy > 0 ||
    !!u.latestDrew ||
    !!u.latestDrawn ||
    !!u.drawsId;
  return {
    id: u.id,
    email: u.email,
    firstName: u.firstName,
    lastName: u.lastName,
    familyGroupId: u.familyGroupId,
    familyName: u.familyGroupObj.displayName,
    isAdmin: u.isAdmin,
    isActive: u.isActive,
    dataConfirmedAt: u.dataConfirmedAt ? u.dataConfirmedAt.toISOString() : null,
    hasWishlist: !!u.wishlists,
    hasDrawHistory,
    lastSeenAt: u.sessions[0] ? u.sessions[0].updatedAt.toISOString() : null,
    createdAt: u.createdAt.toISOString(),
  };
}

const emailSchema = z.string().trim().toLowerCase().pipe(z.email("Enter a valid email address"));
const nameSchema = (label: string) =>
  z.string().trim().min(1, `${label} is required`).max(80, `${label} is too long`);
const passwordSchema = z.string().min(8, "The password needs at least 8 characters").max(128);

const needsFamily = (v: { familyGroupId?: string; newFamilyName?: string }) =>
  !!v.newFamilyName || !!v.familyGroupId;
const FAMILY_REQUIRED = { message: "Choose a family" };

const baseFields = {
  email: emailSchema,
  firstName: nameSchema("First name"),
  lastName: nameSchema("Last name"),
  isAdmin: z.boolean(),
  familyGroupId: z.string().optional(),
  newFamilyName: z.string().trim().max(60).optional(),
};

const createInput = z
  .object({ ...baseFields, password: passwordSchema.optional().or(z.literal("")) })
  .refine(needsFamily, FAMILY_REQUIRED);

const updateInput = z
  .object({ ...baseFields, isActive: z.boolean() })
  .refine(needsFamily, FAMILY_REQUIRED);

const firstIssue = (e: z.ZodError) => e.issues[0]?.message ?? "Invalid input";

/** A readable one-time password, e.g. "k3Vb9xQ2mA7z". */
function generatePassword(): string {
  return randomBytes(9).toString("base64url");
}

async function resolveFamily(input: { familyGroupId?: string; newFamilyName?: string }) {
  const newName = input.newFamilyName?.trim();
  if (newName) {
    const existing = await prisma.familyGroup.findFirst({
      where: { displayName: { equals: newName, mode: "insensitive" } },
    });
    if (existing) return existing;
    return prisma.familyGroup.create({ data: { displayName: newName } });
  }
  if (!input.familyGroupId) return null;
  return prisma.familyGroup.findUnique({ where: { id: input.familyGroupId } });
}

async function emailTaken(email: string, exceptId?: string) {
  const other = await prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, ...(exceptId ? { id: { not: exceptId } } : {}) },
    select: { id: true },
  });
  return !!other;
}

/** Number of OTHER active admins, used to stop the last admin from being removed. */
async function otherActiveAdmins(exceptId: string) {
  return prisma.user.count({ where: { isAdmin: true, isActive: true, id: { not: exceptId } } });
}

// Any UUID-shaped id. Stricter RFC checks could reject legacy rows.
const uuid = z.guid();

// ---------- queries ----------

export async function listUsers(): Promise<UserRow[]> {
  await requireAdmin();
  const rows = await prisma.user.findMany({
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
    select: userSelect,
  });
  return rows.map(toRow);
}

export async function listFamilies(): Promise<FamilyRow[]> {
  await requireAdmin();
  const rows = await prisma.familyGroup.findMany({
    orderBy: { displayName: "asc" },
    select: { id: true, displayName: true, _count: { select: { users: true } } },
  });
  return rows.map((f) => ({ id: f.id, displayName: f.displayName, memberCount: f._count.users }));
}

// ---------- mutations ----------

export async function createUser(
  input: z.input<typeof createInput>
): Promise<ActionResult<{ user: UserRow; password: string }>> {
  await requireAdmin();
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;

  if (await emailTaken(v.email)) return fail("A user with this email already exists");
  const family = await resolveFamily(v);
  if (!family) return fail("That family does not exist");

  const password = v.password ? v.password : generatePassword();
  const created = await prisma.user.create({
    data: {
      email: v.email,
      firstName: v.firstName,
      lastName: v.lastName,
      familyGroupId: family.id,
      familyGroup: family.displayName,
      isAdmin: v.isAdmin,
    },
    select: { id: true },
  });
  try {
    await setUserPassword(created.id, password);
  } catch {
    // Do not leave an account that nobody can log in to.
    await prisma.user.delete({ where: { id: created.id } });
    return fail("Could not set the password, the user was not created");
  }
  const row = await loadUser(created.id);
  if (!row) return fail("The user was created but could not be loaded");
  return { ok: true, user: toRow(row), password };
}

export async function updateUser(
  id: string,
  input: z.input<typeof updateInput>
): Promise<ActionResult<{ user: UserRow }>> {
  const me = await requireAdmin();
  if (!uuid.safeParse(id).success) return fail("Unknown user");
  const parsed = updateInput.safeParse(input);
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const v = parsed.data;

  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, isAdmin: true, isActive: true },
  });
  if (!target) return fail("Unknown user");

  const losesAdmin = target.isAdmin && (!v.isAdmin || !v.isActive);
  if (me.id === id && (!v.isAdmin || !v.isActive)) {
    return fail("You can't remove your own admin access or deactivate yourself");
  }
  if (losesAdmin && (await otherActiveAdmins(id)) === 0) {
    return fail("There must be at least one active admin");
  }
  if (await emailTaken(v.email, id)) return fail("A user with this email already exists");
  const family = await resolveFamily(v);
  if (!family) return fail("That family does not exist");

  await prisma.user.update({
    where: { id },
    data: {
      email: v.email,
      firstName: v.firstName,
      lastName: v.lastName,
      familyGroupId: family.id,
      familyGroup: family.displayName,
      isAdmin: v.isAdmin,
      isActive: v.isActive,
    },
  });
  // A deactivated person is signed out everywhere.
  if (target.isActive && !v.isActive) await prisma.session.deleteMany({ where: { userId: id } });

  const row = await loadUser(id);
  if (!row) return fail("Unknown user");
  return { ok: true, user: toRow(row) };
}

export async function resetUserPassword(
  id: string,
  password?: string
): Promise<ActionResult<{ password: string }>> {
  const me = await requireAdmin();
  if (!uuid.safeParse(id).success) return fail("Unknown user");
  let next = generatePassword();
  if (password) {
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) return fail(firstIssue(parsed.error));
    next = parsed.data;
  }
  const target = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!target) return fail("Unknown user");

  await setUserPassword(id, next);
  // Sign the person out so the old password stops working. Keep the admin's own session.
  if (me.id !== id) await prisma.session.deleteMany({ where: { userId: id } });
  return { ok: true, password: next };
}

export async function sendResetLink(id: string, baseUrl: string): Promise<ActionResult> {
  await requireAdmin();
  if (!uuid.safeParse(id).success) return fail("Unknown user");
  const url = z.url().safeParse(baseUrl);
  if (!url.success || !/^https?:\/\//.test(baseUrl)) return fail("Invalid base URL");
  const target = await prisma.user.findUnique({
    where: { id },
    select: { id: true, email: true, firstName: true },
  });
  if (!target) return fail("Unknown user");

  const secret = crypto.randomUUID();
  await prisma.pWResetToken.deleteMany({ where: { userId: id } });
  await prisma.pWResetToken.create({ data: { userId: id, secret } });
  try {
    await sendPasswordResetEmail({
      email: target.email,
      displayName: target.firstName,
      link: baseUrl.replace(/\/+$/, "") + "/reset?token=" + secret,
    });
  } catch {
    return fail("Could not send the email. Check the mail settings.");
  }
  return { ok: true };
}

/** Removes one person's wishlist. They see the normal empty editor afterwards. */
export async function clearUserWishlist(id: string): Promise<ActionResult<{ cleared: number }>> {
  await requireAdmin();
  if (!uuid.safeParse(id).success) return fail("Unknown user");
  const target = await prisma.user.findUnique({ where: { id }, select: { id: true } });
  if (!target) return fail("Unknown user");
  const res = await prisma.wishlist.deleteMany({ where: { userId: id } });
  return { ok: true, cleared: res.count };
}

/** Removes every wishlist, for example when a new Christmas starts. */
export async function clearAllWishlists(): Promise<ActionResult<{ cleared: number }>> {
  await requireAdmin();
  const res = await prisma.wishlist.deleteMany({});
  return { ok: true, cleared: res.count };
}

export async function deleteUser(id: string): Promise<ActionResult> {
  const me = await requireAdmin();
  if (!uuid.safeParse(id).success) return fail("Unknown user");
  if (me.id === id) return fail("You can't delete yourself");

  const row = await loadUser(id);
  if (!row) return fail("Unknown user");
  if (toRow(row).hasDrawHistory) {
    return fail("This person appears in past draws. Deactivate them instead.");
  }
  if (row.isAdmin && (await otherActiveAdmins(id)) === 0) {
    return fail("There must be at least one active admin");
  }

  await prisma.$transaction([
    prisma.pWResetToken.deleteMany({ where: { userId: id } }),
    prisma.wishlist.deleteMany({ where: { userId: id } }),
    // Sessions and accounts are removed by their onDelete: Cascade.
    prisma.user.delete({ where: { id } }),
  ]);
  return { ok: true };
}
