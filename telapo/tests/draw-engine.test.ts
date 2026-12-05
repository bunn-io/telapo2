// Run with: npx tsx tests/draw-engine.test.ts
import assert from "node:assert/strict";
import {
  assignSlots,
  autoMatchFamilies,
  generateEdges,
  pairsOf,
  Person,
  repeatIndexes,
  SeedGroup,
  SeedShape,
  trySwitch,
  validateAssignment,
  validateSeed,
  HistoryPair,
  Rng,
} from "../utils/draw-engine";

// Small deterministic PRNG so failures can be reproduced.
function rngFrom(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const randInt = (rng: Rng, lo: number, hi: number) => lo + Math.floor(rng() * (hi - lo + 1));

/** Random groups whose sizes sum to a random total. */
function randomGroups(rng: Rng, familyIds: string[]): SeedGroup[] {
  const count = randInt(rng, 2, 6);
  return Array.from({ length: count }, (_, i) => ({
    id: `G${i + 1}`,
    preferredFamilyGroupId: familyIds[randInt(rng, 0, familyIds.length - 1)],
    size: randInt(rng, 1, 8),
  }));
}

/**
 * Build a population that exactly fills the groups: split each group's size
 * into whole families, so a complete match is known to exist.
 */
function randomPopulation(rng: Rng, groups: SeedGroup[]) {
  const families: { id: string; size: number }[] = [];
  const people: Person[] = [];
  let next = 0;
  for (const g of groups) {
    let remaining = g.size;
    while (remaining > 0) {
      const size = randInt(rng, 1, remaining);
      remaining -= size;
      const famId = `F${families.length + 1}`;
      families.push({ id: famId, size });
      for (let i = 0; i < size; i++) people.push({ id: `P${next++}`, familyId: famId });
    }
  }
  return { families, people };
}

function randomHistory(rng: Rng, people: Person[], rounds: number): HistoryPair[] {
  const out: HistoryPair[] = [];
  for (let r = 0; r < rounds; r++) {
    // Random derangement-ish pairs ignoring families: good enough as "past draws".
    const shuffled = people.map((p) => p.id).sort(() => rng() - 0.5);
    people.forEach((_, i) =>
      out.push({ giverId: people[i].id, receiverId: shuffled[i], year: 2024 - r })
    );
  }
  return out;
}

const cases: [string, () => void][] = [];
const test = (name: string, fn: () => void) => cases.push([name, fn]);

test("generated seeds are structurally valid", () => {
  for (let run = 0; run < 400; run++) {
    const rng = rngFrom(run + 1);
    const groups = randomGroups(rng, ["F1", "F2", "F3"]);
    const edges = generateEdges(groups, rng);
    if (!edges) continue; // a few shapes are infeasible (one group too large)
    const errors = validateSeed({ groups, edges });
    assert.deepEqual(errors, [], `run ${run}: ${errors.join("; ")}`);
  }
});

test("validateSeed rejects same-group links and missing links", () => {
  const groups: SeedGroup[] = [
    { id: "G1", preferredFamilyGroupId: "F1", size: 2 },
    { id: "G2", preferredFamilyGroupId: "F2", size: 2 },
  ];
  const bad = {
    groups,
    edges: [
      { from: "G1-0", to: "G1-1" },
      { from: "G1-1", to: "G2-0" },
      { from: "G2-0", to: "G1-0" },
    ],
  };
  const errors = validateSeed(bad);
  assert.ok(errors.some((e) => e.includes("stays inside one group")));
  assert.ok(errors.some((e) => e.includes("links for 4 slots")));
});

test("full family-preserving draw never gives within a family", () => {
  for (let run = 0; run < 400; run++) {
    const rng = rngFrom(10_000 + run);
    const groups = randomGroups(rng, ["F1", "F2", "F3", "F4"]);
    const edges = generateEdges(groups, rng);
    if (!edges) continue;
    const seed: SeedShape = { groups, edges };
    const { families, people } = randomPopulation(rng, groups);
    const match = autoMatchFamilies(families, groups);
    assert.equal(match.complete, true, `run ${run}: expected complete match`);
    const assignment = assignSlots(seed, match.map, people, rng);
    assert.deepEqual(validateAssignment(seed, assignment, people), [], `run ${run}`);
    // Everyone gives once and is drawn once.
    const pairs = pairsOf(seed, assignment);
    assert.equal(new Set(pairs.map((p) => p.giverId)).size, people.length);
    assert.equal(new Set(pairs.map((p) => p.receiverId)).size, people.length);
  }
});

test("autoMatch keeps families whole and honours preferences when possible", () => {
  const groups: SeedGroup[] = [
    { id: "G1", preferredFamilyGroupId: "A", size: 4 },
    { id: "G2", preferredFamilyGroupId: "B", size: 3 },
  ];
  const families = [
    { id: "A", size: 4 },
    { id: "B", size: 3 },
  ];
  const m = autoMatchFamilies(families, groups);
  assert.equal(m.complete, true);
  assert.deepEqual(m.map, { A: "G1", B: "G2" });
});

test("autoMatch reports unplaced families when coverage is incomplete", () => {
  const groups: SeedGroup[] = [{ id: "G1", preferredFamilyGroupId: "A", size: 4 }];
  const m = autoMatchFamilies([{ id: "A", size: 3 }, { id: "B", size: 2 }], groups);
  assert.equal(m.complete, false);
  assert.equal(m.unplaced.length, 1);
});

test("switch place removes a repeat and never creates one or breaks families", () => {
  let switched = 0;
  for (let run = 0; run < 300; run++) {
    const rng = rngFrom(50_000 + run);
    const groups = randomGroups(rng, ["F1", "F2", "F3", "F4"]);
    const edges = generateEdges(groups, rng);
    if (!edges) continue;
    const seed: SeedShape = { groups, edges };
    const { families, people } = randomPopulation(rng, groups);
    const match = autoMatchFamilies(families, groups);
    const assignment = assignSlots(seed, match.map, people, rng);
    const history = randomHistory(rng, people, 2);

    for (const idx of repeatIndexes(seed, assignment, history)) {
      const next = trySwitch(seed, assignment, idx, people, history, rng);
      if (!next) continue;
      switched++;
      assert.deepEqual(validateAssignment(seed, next, people), [], `run ${run}`);
      const after = repeatIndexes(seed, next, history);
      assert.equal(after.has(idx), false, `run ${run}: repeat still present`);
      const before = repeatIndexes(seed, assignment, history);
      for (const i of after) assert.ok(before.has(i), `run ${run}: switch created a repeat`);
    }
  }
  assert.ok(switched > 100, `expected many successful switches, got ${switched}`);
});

let failed = 0;
for (const [name, fn] of cases) {
  try {
    fn();
    console.log(`ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${name}\n     ${(e as Error).message}`);
  }
}
console.log(failed === 0 ? "\nAll draw-engine tests passed." : `\n${failed} test(s) failed.`);
process.exitCode = failed === 0 ? 0 : 1;
