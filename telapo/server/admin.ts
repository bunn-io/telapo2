"use server";

import prisma from "@/utils/connect";
import { getSessionUser } from "@/server/userData";
import { getMailer, sendDrawEmail } from "@/server/mailer";
import {
  allSlots,
  assignSlots,
  defaultRng,
  pairsOf,
  Person,
  SeedEdge,
  SeedGroup,
  validateAssignment,
  validateSeed,
} from "@/utils/draw-engine";
import { z } from "zod";

// ---------- guards ----------

export async function requireAdmin() {
  const session = await getSessionUser();
  if (!session) throw Error("Not logged in");
  const user = await prisma.user.findUnique({
    where: { email: session.email },
    select: { id: true, isAdmin: true },
  });
  if (!user?.isAdmin) throw Error("Admins only");
  return user;
}

/** Used by layouts and the navbar to show admin-only UI without throwing. */
export async function currentIsAdmin(): Promise<boolean> {
  const session = await getSessionUser();
  if (!session) return false;
  const user = await prisma.user.findUnique({
    where: { email: session.email },
    select: { isAdmin: true },
  });
  return !!user?.isAdmin;
}

// ---------- seeds ----------

export type SeedDTO = {
  id: string;
  name: string;
  createdAt: string;
  usedCount: number;
  groups: SeedGroup[];
  edges: SeedEdge[];
};

const toSeedDTO = (row: {
  id: string;
  name: string;
  createdAt: Date;
  usedCount: number;
  groups: unknown;
  edges: unknown;
}): SeedDTO => ({
  id: row.id,
  name: row.name,
  createdAt: row.createdAt.toISOString(),
  usedCount: row.usedCount,
  groups: row.groups as SeedGroup[],
  edges: row.edges as SeedEdge[],
});

const seedInput = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(1).max(60),
  groups: z
    .array(
      z.object({
        id: z.string().min(1).max(10),
        preferredFamilyGroupId: z.uuid(),
        size: z.number().int().min(1).max(200),
      })
    )
    .min(2),
  edges: z.array(z.object({ from: z.string(), to: z.string() })),
});

export async function listSeeds(): Promise<SeedDTO[]> {
  await requireAdmin();
  const rows = await prisma.seed.findMany({ orderBy: { createdAt: "desc" } });
  return rows.map(toSeedDTO);
}

export async function getSeed(id: string): Promise<SeedDTO | null> {
  await requireAdmin();
  const row = await prisma.seed.findUnique({ where: { id } });
  return row ? toSeedDTO(row) : null;
}

/** Creates a seed, or replaces the shape of an existing one when `id` is given. */
export async function saveSeed(input: z.input<typeof seedInput>): Promise<SeedDTO> {
  await requireAdmin();
  const data = seedInput.parse(input);
  const errors = validateSeed({ groups: data.groups, edges: data.edges });
  if (errors.length) throw Error(errors.join("; "));

  const families = await prisma.familyGroup.findMany({
    where: { id: { in: data.groups.map((g) => g.preferredFamilyGroupId) } },
    select: { id: true },
  });
  if (families.length !== new Set(data.groups.map((g) => g.preferredFamilyGroupId)).size)
    throw Error("A preferred family group does not exist");

  const shape = { groups: data.groups, edges: data.edges };
  const row = data.id
    ? await prisma.seed.update({
        where: { id: data.id },
        data: { name: data.name, ...shape },
      })
    : await prisma.seed.create({ data: { name: data.name, ...shape } });
  return toSeedDTO(row);
}

export async function deleteSeed(id: string): Promise<void> {
  await requireAdmin();
  await prisma.seed.delete({ where: { id } });
}

// ---------- draw inputs ----------

export async function loadDrawInputs() {
  await requireAdmin();
  const [families, users, history] = await Promise.all([
    prisma.familyGroup.findMany({ orderBy: { displayName: "asc" }, select: { id: true, displayName: true } }),
    prisma.user.findMany({
      where: { isActive: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      select: { id: true, firstName: true, lastName: true, familyGroupId: true },
    }),
    prisma.drawHistory.findMany({
      select: { whoDrewId: true, whoWasDrawnId: true, drewYear: true },
    }),
  ]);
  return {
    families,
    people: users.map((u) => ({
      id: u.id,
      firstName: u.firstName,
      lastName: u.lastName,
      familyId: u.familyGroupId,
    })),
    history: history.map((h) => ({
      giverId: h.whoDrewId,
      receiverId: h.whoWasDrawnId,
      year: h.drewYear,
    })),
  };
}

/** Random assignment of the chosen participants into the seed's slots. */
export async function drawAssignment(input: {
  seedId: string;
  participantIds: string[];
  familyMap: Record<string, string>; // familyId -> seed group id
}): Promise<Record<string, string>> {
  await requireAdmin();
  const seed = await prisma.seed.findUnique({ where: { id: input.seedId } });
  if (!seed) throw Error("Seed not found");
  const shape = { groups: seed.groups as SeedGroup[], edges: seed.edges as SeedEdge[] };
  const users = await prisma.user.findMany({
    where: { id: { in: input.participantIds }, isActive: true },
    select: { id: true, familyGroupId: true },
  });
  if (users.length !== input.participantIds.length) throw Error("Unknown participant");
  const people: Person[] = users.map((u) => ({ id: u.id, familyId: u.familyGroupId }));
  return assignSlots(shape, input.familyMap, people, defaultRng);
}

// ---------- confirm, publish ----------

export async function confirmDraw(input: {
  seedId: string;
  assignment: Record<string, string>;
  sendEmails: boolean;
}): Promise<{ drawId: string; year: number; emailed: number; failed: string[] }> {
  await requireAdmin();
  const seed = await prisma.seed.findUnique({ where: { id: input.seedId } });
  if (!seed) throw Error("Seed not found");
  const shape = { groups: seed.groups as SeedGroup[], edges: seed.edges as SeedEdge[] };
  const seedErrors = validateSeed(shape);
  if (seedErrors.length) throw Error(`Seed is invalid: ${seedErrors.join("; ")}`);

  const slots = allSlots(shape);
  const missing = slots.filter((s) => !input.assignment[s]);
  const extra = Object.keys(input.assignment).filter((s) => !slots.includes(s));
  if (missing.length || extra.length) throw Error("Assignment does not match the seed slots");

  const personIds = [...new Set(Object.values(input.assignment))];
  const users = await prisma.user.findMany({
    where: { id: { in: personIds }, isActive: true },
    select: { id: true, email: true, firstName: true, lastName: true, familyGroupId: true, familyGroupObj: { select: { displayName: true } } },
  });
  if (users.length !== personIds.length) throw Error("Unknown participant");
  const people: Person[] = users.map((u) => ({ id: u.id, familyId: u.familyGroupId }));
  const assignmentErrors = validateAssignment(shape, input.assignment, people);
  if (assignmentErrors.length) throw Error(assignmentErrors.join("; "));

  const year = new Date().getFullYear();
  const existing = await prisma.draw.findFirst({ where: { year } });
  if (existing) throw Error(`A draw for ${year} already exists`);

  const pairs = pairsOf(shape, input.assignment);
  const draw = await prisma.$transaction(async (tx) => {
    const created = await tx.draw.create({
      data: {
        year,
        seedId: seed.id,
        pairs: {
          create: pairs.map((p) => ({ slot: p.slot, giverId: p.giverId, receiverId: p.receiverId })),
        },
      },
    });
    await tx.drawHistory.createMany({
      data: pairs.map((p) => ({ whoDrewId: p.giverId, whoWasDrawnId: p.receiverId, drewYear: year })),
    });
    await tx.seed.update({ where: { id: seed.id }, data: { usedCount: { increment: 1 } } });
    return created;
  });

  let emailed = 0;
  const failed: string[] = [];
  if (input.sendEmails) {
    const byId = new Map(users.map((u) => [u.id, u]));
    const trans = await getMailer();
    for (const p of pairs) {
      const giver = byId.get(p.giverId)!;
      const receiver = byId.get(p.receiverId)!;
      try {
        await sendDrawEmail({
          displayName: giver.firstName,
          recipientName: `${receiver.firstName} ${receiver.lastName} (${receiver.familyGroupObj.displayName})`,
          email: giver.email,
          trans,
        });
        emailed++;
      } catch {
        failed.push(`${giver.firstName} ${giver.lastName}`);
      }
    }
  }
  return { drawId: draw.id, year, emailed, failed };
}

/**
 * Makes a confirmed draw the live one: copies its pairs into LatestDrew, which
 * the "My secret" page reads. Until this runs, nobody can see their giftee.
 */
export async function publishDraw(drawId: string): Promise<void> {
  await requireAdmin();
  const draw = await prisma.draw.findUnique({
    where: { id: drawId },
    select: { id: true, pairs: { select: { giverId: true, receiverId: true } } },
  });
  if (!draw) throw Error("Draw not found");
  await prisma.$transaction(async (tx) => {
    await tx.latestDrew.deleteMany({});
    await tx.latestDrew.createMany({
      data: draw.pairs.map((p) => ({ whoDrewId: p.giverId, whoWasDrawnId: p.receiverId })),
    });
    await tx.draw.update({ where: { id: drawId }, data: { publishedAt: new Date() } });
  });
}

/** The draw confirmed for the current year, if any, so the runner can resume after a reload. */
export async function getCurrentDraw(): Promise<{
  id: string;
  year: number;
  publishedAt: string | null;
  pairs: number;
} | null> {
  await requireAdmin();
  const year = new Date().getFullYear();
  const draw = await prisma.draw.findFirst({
    where: { year },
    select: { id: true, year: true, publishedAt: true, _count: { select: { pairs: true } } },
  });
  if (!draw) return null;
  return {
    id: draw.id,
    year: draw.year,
    publishedAt: draw.publishedAt ? draw.publishedAt.toISOString() : null,
    pairs: draw._count.pairs,
  };
}

// ---------- overview and history ----------

export async function getOverview() {
  await requireAdmin();
  const [participants, families, seeds, latest, published] = await Promise.all([
    prisma.user.count({ where: { isActive: true } }),
    prisma.familyGroup.count(),
    prisma.seed.count(),
    prisma.draw.findFirst({ orderBy: { year: "desc" }, select: { year: true, publishedAt: true } }),
    prisma.draw.count({ where: { publishedAt: { not: null } } }),
  ]);
  return { participants, families, seeds, latestYear: latest?.year ?? null, latestPublished: !!latest?.publishedAt, publishedDraws: published };
}

export async function getHistory() {
  await requireAdmin();
  const rows = await prisma.drawHistory.findMany({
    orderBy: [{ drewYear: "desc" }],
    select: {
      drewYear: true,
      whoDrew: { select: { id: true, firstName: true, lastName: true, familyGroupId: true, familyGroupObj: { select: { displayName: true } } } },
      whoWasDrawn: { select: { id: true, firstName: true, lastName: true, familyGroupId: true, familyGroupObj: { select: { displayName: true } } } },
    },
  });
  const person = (u: (typeof rows)[number]["whoDrew"]) => ({
    id: u.id,
    name: `${u.firstName} ${u.lastName}`,
    familyId: u.familyGroupId,
    familyName: u.familyGroupObj.displayName,
  });
  return rows.map((r) => ({ year: r.drewYear, giver: person(r.whoDrew), receiver: person(r.whoWasDrawn) }));
}
