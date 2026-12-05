// Pure draw logic for seed-based draws. No database access here, so it can be
// shared by server actions, client previews and the test script.

export type Rng = () => number;

export type SeedGroup = {
  id: string; // e.g. "G1"
  preferredFamilyGroupId: string; // FamilyGroup.id the group prefers
  size: number;
};
export type SeedEdge = { from: string; to: string }; // slot ids, e.g. "G1-0"
export type SeedShape = { groups: SeedGroup[]; edges: SeedEdge[] };

export type Person = { id: string; familyId: string };
export type FamilyInput = { id: string; size: number };
export type HistoryPair = { giverId: string; receiverId: string; year: number };
// slot id -> person id
export type Assignment = Record<string, string>;
export type Pair = { slot: string; giverId: string; receiverId: string };

export const defaultRng: Rng = Math.random;

export function shuffle<T>(items: readonly T[], rng: Rng = defaultRng): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export const slotsOfGroup = (g: SeedGroup): string[] =>
  Array.from({ length: g.size }, (_, i) => `${g.id}-${i}`);
export const allSlots = (seed: SeedShape): string[] =>
  seed.groups.flatMap(slotsOfGroup);
export const groupOfSlot = (slot: string): string =>
  slot.slice(0, slot.lastIndexOf("-"));

/** Structural checks: unique ids, every slot linked once in and once out, no same-group link. */
export function validateSeed(seed: SeedShape): string[] {
  const errors: string[] = [];
  const groupIds = new Set<string>();
  for (const g of seed.groups) {
    if (groupIds.has(g.id)) errors.push(`Group ${g.id} appears twice`);
    groupIds.add(g.id);
    if (!Number.isInteger(g.size) || g.size < 1)
      errors.push(`Group ${g.id} needs at least one slot`);
  }
  const slots = allSlots(seed);
  const slotSet = new Set(slots);
  if (seed.edges.length !== slots.length)
    errors.push(`${seed.edges.length} links for ${slots.length} slots`);
  const outCount: Record<string, number> = {};
  const inCount: Record<string, number> = {};
  for (const e of seed.edges) {
    if (!slotSet.has(e.from) || !slotSet.has(e.to)) {
      errors.push(`Unknown slot in link ${e.from} -> ${e.to}`);
      continue;
    }
    if (groupOfSlot(e.from) === groupOfSlot(e.to))
      errors.push(`Link ${e.from} -> ${e.to} stays inside one group`);
    outCount[e.from] = (outCount[e.from] ?? 0) + 1;
    inCount[e.to] = (inCount[e.to] ?? 0) + 1;
  }
  for (const s of slots) {
    if (outCount[s] !== 1) errors.push(`${s} must give to exactly one slot`);
    if (inCount[s] !== 1) errors.push(`${s} must be drawn by exactly one slot`);
  }
  return errors;
}

/** Random cross-group permutation (slot -> slot). Returns null if none is found. */
export function generateEdges(groups: SeedGroup[], rng: Rng = defaultRng): SeedEdge[] | null {
  const slots = groups.flatMap(slotsOfGroup);
  const total = slots.length;
  if (total < 2) return null;
  const sizeOf = Object.fromEntries(groups.map((g) => [g.id, g.size]));
  if (Math.max(...groups.map((g) => g.size)) * 2 > total) return null;
  for (let attempt = 0; attempt < 200; attempt++) {
    const order = shuffle(slots, rng).sort(
      (a, b) => sizeOf[groupOfSlot(b)] - sizeOf[groupOfSlot(a)]
    );
    const taken = new Set<string>();
    const result: Record<string, string> = {};
    let steps = 0;
    const go = (i: number): boolean => {
      if (i === order.length) return true;
      if (++steps > 20000) return false;
      const from = order[i];
      for (const to of shuffle(
        slots.filter((t) => !taken.has(t) && groupOfSlot(t) !== groupOfSlot(from)),
        rng
      )) {
        taken.add(to);
        result[from] = to;
        if (go(i + 1)) return true;
        taken.delete(to);
        delete result[from];
        if (steps > 20000) return false;
      }
      return false;
    };
    if (go(0)) return slots.map((from) => ({ from, to: result[from] }));
  }
  return null;
}

/**
 * Match whole families to seed groups. A family is never split.
 * Prefers each group's preferred family. Returns the best complete match if one
 * exists, otherwise a greedy partial match with the leftovers listed as unplaced.
 */
export function autoMatchFamilies(
  families: FamilyInput[],
  groups: SeedGroup[]
): { map: Record<string, string>; unplaced: string[]; complete: boolean } {
  const totalPeople = families.reduce((a, f) => a + f.size, 0);
  const totalSlots = groups.reduce((a, g) => a + g.size, 0);
  const prefGroupOf = (familyId: string) =>
    groups.find((g) => g.preferredFamilyGroupId === familyId)?.id;
  const ordered = [...families].sort((a, b) => b.size - a.size);

  if (totalPeople === totalSlots && families.length > 0) {
    let best: { map: Record<string, string>; score: number } | null = null;
    const capacity: Record<string, number> = Object.fromEntries(groups.map((g) => [g.id, g.size]));
    const map: Record<string, string> = {};
    let steps = 0;
    const go = (i: number, score: number) => {
      if (++steps > 300000) return;
      if (i === ordered.length) {
        if (!best || score > best.score) best = { map: { ...map }, score };
        return;
      }
      const f = ordered[i];
      const pref = prefGroupOf(f.id);
      for (const g of groups.slice().sort((a, b) => Number(b.id === pref) - Number(a.id === pref))) {
        if (capacity[g.id] < f.size) continue;
        capacity[g.id] -= f.size;
        map[f.id] = g.id;
        go(i + 1, score + (g.id === pref ? 1 : 0));
        capacity[g.id] += f.size;
        delete map[f.id];
      }
    };
    go(0, 0);
    if (best) return { map: (best as { map: Record<string, string> }).map, unplaced: [], complete: true };
  }

  // Greedy fallback: place what fits, report the rest.
  const capacity: Record<string, number> = Object.fromEntries(groups.map((g) => [g.id, g.size]));
  const map: Record<string, string> = {};
  const unplaced: string[] = [];
  for (const f of ordered) {
    const pref = prefGroupOf(f.id);
    const candidates = groups
      .slice()
      .sort((a, b) => Number(b.id === pref) - Number(a.id === pref) || capacity[b.id] - capacity[a.id]);
    const g = candidates.find((c) => capacity[c.id] >= f.size);
    if (g) {
      map[f.id] = g.id;
      capacity[g.id] -= f.size;
    } else unplaced.push(f.id);
  }
  return { map, unplaced, complete: false };
}

/** Put people into slots: shuffle members of each group, then fill its slots in order. */
export function assignSlots(
  seed: SeedShape,
  familyMap: Record<string, string>,
  people: Person[],
  rng: Rng = defaultRng
): Assignment {
  const byGroup: Record<string, Person[]> = {};
  for (const p of people) {
    const gid = familyMap[p.familyId];
    if (!gid) throw Error(`Family ${p.familyId} is not placed in any group`);
    (byGroup[gid] = byGroup[gid] ?? []).push(p);
  }
  const assignment: Assignment = {};
  for (const g of seed.groups) {
    const members = shuffle(byGroup[g.id] ?? [], rng);
    if (members.length !== g.size)
      throw Error(`Group ${g.id} has ${members.length} people for ${g.size} slots`);
    slotsOfGroup(g).forEach((slot, i) => (assignment[slot] = members[i].id));
  }
  return assignment;
}

export function pairsOf(seed: SeedShape, assignment: Assignment): Pair[] {
  return seed.edges.map((e) => ({
    slot: e.from,
    giverId: assignment[e.from],
    receiverId: assignment[e.to],
  }));
}

/** Years in which this giver already drew this receiver. */
export function repeatYears(pair: Pair, history: HistoryPair[]): number[] {
  return history
    .filter((h) => h.giverId === pair.giverId && h.receiverId === pair.receiverId)
    .map((h) => h.year);
}

/** Indexes (into seed.edges) of pairs that repeat a past pairing. */
export function repeatIndexes(seed: SeedShape, assignment: Assignment, history: HistoryPair[]): Set<number> {
  const out = new Set<number>();
  seed.edges.forEach((e, i) => {
    const pair = { slot: e.from, giverId: assignment[e.from], receiverId: assignment[e.to] };
    if (repeatYears(pair, history).length > 0) out.add(i);
  });
  return out;
}

/** Full check before saving: everyone gives once, receives once, nobody gives within their family. */
export function validateAssignment(
  seed: SeedShape,
  assignment: Assignment,
  people: Person[]
): string[] {
  const errors: string[] = [];
  const slots = allSlots(seed);
  const byId = new Map(people.map((p) => [p.id, p]));
  if (people.length !== slots.length)
    errors.push(`${people.length} people for ${slots.length} slots`);
  const seen = new Set<string>();
  for (const s of slots) {
    const pid = assignment[s];
    if (!pid || !byId.has(pid)) {
      errors.push(`Slot ${s} has no participant`);
      continue;
    }
    if (seen.has(pid)) errors.push(`Participant placed twice`);
    seen.add(pid);
  }
  for (const e of seed.edges) {
    const a = byId.get(assignment[e.from]);
    const b = byId.get(assignment[e.to]);
    if (!a || !b) continue;
    if (a.familyId === b.familyId)
      errors.push(`Slot ${e.from} would give within their family`);
  }
  return errors;
}

/**
 * Try to fix one repeated pair (edge index) by swapping either of its two slots
 * with a same-family person in the same group. Accepts only if the repeat goes
 * away and no other pair starts repeating.
 */
export function trySwitch(
  seed: SeedShape,
  assignment: Assignment,
  edgeIndex: number,
  people: Person[],
  history: HistoryPair[],
  rng: Rng = defaultRng
): Assignment | null {
  const edge = seed.edges[edgeIndex];
  if (!edge) return null;
  const familyOf = new Map(people.map((p) => [p.id, p.familyId]));
  const before = repeatIndexes(seed, assignment, history);
  if (!before.has(edgeIndex)) return null;

  const candidates = shuffle([edge.from, edge.to], rng);
  for (const slot of candidates) {
    const group = seed.groups.find((g) => g.id === groupOfSlot(slot));
    if (!group) continue;
    const sameGroup = slotsOfGroup(group).filter((s) => s !== slot);
    for (const other of shuffle(sameGroup, rng)) {
      if (familyOf.get(assignment[slot]) !== familyOf.get(assignment[other])) continue;
      const next: Assignment = { ...assignment, [slot]: assignment[other], [other]: assignment[slot] };
      const after = repeatIndexes(seed, next, history);
      if (after.has(edgeIndex)) continue;
      const creates = [...after].some((i) => !before.has(i));
      if (creates) continue;
      return next;
    }
  }
  return null;
}
