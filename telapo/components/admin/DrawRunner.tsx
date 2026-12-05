"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Button, Checkbox, toast } from "@heroui/react";
import {
  confirmDraw,
  drawAssignment,
  publishDraw,
  type SeedDTO,
} from "@/server/admin";
import {
  assignSlots,
  autoMatchFamilies,
  repeatIndexes,
  repeatYears,
  trySwitch,
  validateAssignment,
  type Assignment,
  type HistoryPair,
  type Person,
} from "@/utils/draw-engine";
import { adminCard, adminEyebrow, adminMuted, familyColorMap, type FamilyLite, adminOption } from "./palette";
import { ParticipantPicker, type BuilderPerson } from "./SeedBuilder";

type CurrentDraw = { id: string; year: number; publishedAt: string | null; pairs: number } | null;

type Props = {
  year: number;
  families: FamilyLite[];
  people: BuilderPerson[];
  history: HistoryPair[];
  seeds: SeedDTO[];
  initialSeedId: string | null;
  currentDraw: CurrentDraw;
};

const STEPS = ["Select seed", "Select participants", "Match families", "Draw"] as const;
const ROLL_MS = 1600;
const famNameOf = (families: FamilyLite[], id: string) =>
  families.find((f) => f.id === id)?.displayName ?? "Unknown";
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function DrawRunner({ year, families, people, history, seeds, initialSeedId, currentDraw }: Props) {
  const colorOf = useMemo(() => familyColorMap(families), [families]);
  const famName = (id: string) => famNameOf(families, id);
  const personById = useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [seedId, setSeedId] = useState<string | null>(
    initialSeedId && seeds.some((s) => s.id === initialSeedId) ? initialSeedId : null
  );
  const [picked, setPicked] = useState<Set<string>>(() => new Set(people.map((p) => p.id)));
  const [q, setQ] = useState("");
  // null = use the automatic match; otherwise the admin's own placement.
  const [override, setOverride] = useState<Record<string, string> | null>(null);
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [preview, setPreview] = useState<Assignment | null>(null);
  const [rolling, setRolling] = useState(false);
  const [undo, setUndo] = useState<Assignment[]>([]);
  const [flash, setFlash] = useState<Set<string>>(new Set());
  const [blind, setBlind] = useState(false);
  const [sendEmails, setSendEmails] = useState(false);
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [drawInfo, setDrawInfo] = useState<{ id: string; publishedAt: string | null; pairs: number } | null>(
    currentDraw ? { id: currentDraw.id, publishedAt: currentDraw.publishedAt, pairs: currentDraw.pairs } : null
  );

  const seed = seeds.find((s) => s.id === seedId) ?? null;
  const shape = useMemo(
    () => (seed ? { groups: seed.groups, edges: seed.edges } : null),
    [seed]
  );
  const totalSlots = seed ? seed.groups.reduce((a, g) => a + g.size, 0) : 0;
  const participants = useMemo(() => people.filter((p) => picked.has(p.id)), [people, picked]);
  const persons: Person[] = useMemo(
    () => participants.map((p) => ({ id: p.id, familyId: p.familyId })),
    [participants]
  );
  const famSizes = useMemo(() => {
    const m = new Map<string, number>();
    participants.forEach((p) => m.set(p.familyId, (m.get(p.familyId) ?? 0) + 1));
    return m;
  }, [participants]);
  const famInputs = useMemo(
    () => families.filter((f) => famSizes.has(f.id)).map((f) => ({ id: f.id, size: famSizes.get(f.id)! })),
    [families, famSizes]
  );
  const auto = useMemo(
    () => (seed ? autoMatchFamilies(famInputs, seed.groups) : { map: {}, unplaced: [], complete: false }),
    [seed, famInputs]
  );
  const familyMap = override ?? auto.map;

  const coverage = useMemo(() => {
    if (!seed) return null;
    const perGroup = seed.groups.map((g) => {
      const fams = Object.entries(familyMap)
        .filter(([, gid]) => gid === g.id)
        .map(([f]) => f);
      const have = fams.reduce((a, f) => a + (famSizes.get(f) ?? 0), 0);
      return { g, fams, have };
    });
    const unplaced = famInputs.filter((f) => !familyMap[f.id]).map((f) => f.id);
    const countOk = participants.length === totalSlots;
    const ok = countOk && unplaced.length === 0 && perGroup.every((c) => c.have === c.g.size);
    const filled = perGroup.reduce((a, c) => a + Math.min(c.have, c.g.size), 0);
    const problems: string[] = [];
    if (!countOk) problems.push(`${participants.length} people for ${totalSlots} slots`);
    unplaced.forEach((f) => problems.push(`${famNameOf(families, f)} is not placed`));
    perGroup.forEach((c) => {
      if (c.have < c.g.size) problems.push(`Group ${c.g.id} is missing ${c.g.size - c.have}`);
      if (c.have > c.g.size) problems.push(`Group ${c.g.id} is over by ${c.have - c.g.size}`);
    });
    return { perGroup, unplaced, ok, filled, problems, countOk };
  }, [seed, familyMap, famSizes, famInputs, families, participants.length, totalSlots]);

  const shown = preview ?? assignment;
  const repeats = useMemo(
    () => (shape && assignment && !rolling ? repeatIndexes(shape, assignment, history) : new Set<number>()),
    [shape, assignment, rolling, history]
  );
  const locked = !!drawInfo;

  // ----- step 3 actions -----
  function setFamilyGroup(familyId: string, groupId: string) {
    const next = { ...familyMap };
    if (groupId) next[familyId] = groupId;
    else delete next[familyId];
    setOverride(next);
    setAssignment(null);
  }

  // ----- step 4 actions -----
  async function roll() {
    if (!seed || !coverage?.ok) return;
    setRolling(true);
    setAssignment(null);
    setUndo([]);
    setFlash(new Set());
    const started = Date.now();
    const timer = setInterval(() => {
      try {
        setPreview(assignSlots(shape!, familyMap, persons, Math.random));
      } catch {
        // cosmetic frames only, the real draw reports problems below
      }
    }, 80);
    try {
      const result = await drawAssignment({
        seedId: seed.id,
        participantIds: [...picked],
        familyMap,
      });
      await sleep(Math.max(0, ROLL_MS - (Date.now() - started)));
      setAssignment(result);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : "The draw failed.");
    } finally {
      clearInterval(timer);
      setPreview(null);
      setRolling(false);
    }
  }

  function switchPlace(edgeIndex: number) {
    if (!shape || !assignment) return;
    const next = trySwitch(shape, assignment, edgeIndex, persons, history);
    if (!next) {
      toast.danger("No one in the same family can switch with them without creating another repeat.");
      return;
    }
    const changed = Object.keys(next).filter((k) => next[k] !== assignment[k]);
    setUndo((u) => [...u, assignment]);
    setAssignment(next);
    setFlash(new Set(changed));
    setTimeout(() => setFlash(new Set()), 2000);
    toast.success("Switched places. Repeat resolved.");
  }

  function undoSwitch() {
    const prev = undo[undo.length - 1];
    if (!prev) return;
    setUndo((u) => u.slice(0, -1));
    setAssignment(prev);
    setFlash(new Set());
  }

  async function confirm() {
    if (!seed || !assignment || busy) return;
    if (!armed) {
      setArmed(true);
      return;
    }
    const errors = validateAssignment(shape!, assignment, persons);
    if (errors.length) {
      toast.danger(errors[0]);
      setArmed(false);
      return;
    }
    setBusy(true);
    try {
      const res = await confirmDraw({ seedId: seed.id, assignment, sendEmails });
      setDrawInfo({ id: res.drawId, publishedAt: null, pairs: seed.edges.length });
      toast.success(
        `Draw for ${res.year} saved.${res.emailed ? ` ${res.emailed} email${res.emailed > 1 ? "s" : ""} sent.` : ""}`
      );
      if (res.failed.length) toast.warning(`Could not email: ${res.failed.join(", ")}`);
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : "Could not save the draw.");
    } finally {
      setBusy(false);
      setArmed(false);
    }
  }

  async function publish() {
    if (!drawInfo || busy) return;
    setBusy(true);
    try {
      await publishDraw(drawInfo.id);
      setDrawInfo({ ...drawInfo, publishedAt: new Date().toISOString() });
      toast.success("Published. Participants can now reveal their giftee.");
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : "Could not publish the draw.");
    } finally {
      setBusy(false);
    }
  }

  // ----- chrome -----
  const canStep2 = !!seed;
  const canStep3 = !!seed && participants.length > 0;
  const canStep4 = !!coverage?.ok;

  function goto(n: 1 | 2 | 3 | 4) {
    setStep(n);
    window.scrollTo({ top: 0 });
  }

  return (
    <div className="space-y-6">
      <div>
        <p className={adminEyebrow}>Admin · Draw {year}</p>
        <h1 className="text-3xl">Run the draw</h1>
        <p className={adminMuted + " mt-1 max-w-3xl text-sm"}>
          Pick a seed, pick who is playing, match families to the seed’s groups, then draw. The seed decides who gives to whom by group. The draw decides which real person sits in which slot.
        </p>
      </div>

      {drawInfo && (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#2e8b57]/60 bg-[#2e8b57]/15 p-4 text-sm">
          <span className="text-xl">✅</span>
          <div className="min-w-0 grow">
            <b>Draw for {year} is confirmed</b> ({drawInfo.pairs} pairs).{" "}
            {drawInfo.publishedAt
              ? "It is published. Participants can see their giftee on the My secret page."
              : "It is not published yet. Nobody can see their giftee until you publish."}
          </div>
          {!drawInfo.publishedAt && (
            <Button variant="primary" isPending={busy} onPress={publish}>
              Publish draw
            </Button>
          )}
        </div>
      )}

      <ol className="flex flex-wrap gap-2" aria-label="Steps">
        {STEPS.map((label, i) => {
          const n = (i + 1) as 1 | 2 | 3 | 4;
          const active = n === step;
          const done = n < step;
          return (
            <li key={label}>
              <button
                type="button"
                onClick={() => {
                  if (n === 2 && !canStep2) return;
                  if (n === 3 && !canStep3) return;
                  if (n === 4 && !canStep4) return;
                  goto(n);
                }}
                className={
                  "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm " +
                  (active
                    ? "border-[#e82f30] bg-[#e82f30]/20 text-white"
                    : done
                      ? "border-[#2e8b57]/60 text-[#7ee0a5]"
                      : "border-white/15 text-[#b9a89a] hover:border-white/30")
                }
              >
                <span
                  className={
                    "grid h-5 w-5 place-items-center rounded-full text-xs " +
                    (done ? "bg-[#2e8b57] text-white" : active ? "bg-[#e82f30] text-white" : "bg-white/10")
                  }
                >
                  {done ? "✓" : n}
                </span>
                {label}
              </button>
            </li>
          );
        })}
      </ol>

      <section className={adminCard}>
        {step === 1 && (
          <div className="space-y-5">
            <h2 className="text-xl">1 · Select a seed</h2>
            {seeds.length === 0 ? (
              <p className={adminMuted}>
                No seeds yet. <Link className="text-[#e82f30] underline" href="/admin/seeds/new">Build one first</Link>.
              </p>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {seeds.map((s) => {
                  const on = s.id === seedId;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setSeedId(s.id);
                        setOverride(null);
                        setAssignment(null);
                      }}
                      className={
                        "flex flex-col gap-2 rounded-2xl border p-4 text-left transition " +
                        (on
                          ? "border-[#e82f30] bg-[#e82f30]/10 shadow-[0_0_0_3px_rgba(232,47,48,0.18)]"
                          : "border-white/15 bg-white/5 hover:border-white/30")
                      }
                    >
                      <div className="flex items-start justify-between gap-2">
                        <b>{s.name}</b>
                        <span className={"text-xs " + (s.usedCount ? "text-[#7ee0a5]" : adminMuted)}>
                          {s.usedCount ? `${s.usedCount}× used` : "unused"}
                        </span>
                      </div>
                      <span className={adminMuted + " text-xs"}>
                        {s.groups.reduce((a, g) => a + g.size, 0)} slots · {s.groups.length} groups
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {s.groups.map((g, i) => (
                          <span
                            key={g.id}
                            className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-2 py-0.5 text-xs"
                          >
                            <span className="h-2 w-2 rounded-full" style={{ background: colorOf.get(g.preferredFamilyGroupId) }} />
                            Family-{i + 1} · {g.size}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
            <div className="flex justify-end">
              <Button isDisabled={!canStep2} onPress={() => goto(2)}>
                Select participants →
              </Button>
            </div>
          </div>
        )}

        {step === 2 && seed && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl">2 · Who is playing?</h2>
              <span className={adminMuted + " text-sm"}>
                Seed “{seed.name}” has {totalSlots} slots
              </span>
            </div>
            <div
              className={
                "rounded-xl border p-3 text-sm " +
                (participants.length === totalSlots
                  ? "border-[#2e8b57]/50 bg-[#2e8b57]/15"
                  : "border-[#ffc15a]/40 bg-[#ffc15a]/10")
              }
            >
              <b>{participants.length}</b> selected for <b>{totalSlots}</b> slots.{" "}
              {participants.length === totalSlots
                ? "Counts match."
                : participants.length < totalSlots
                  ? `Select ${totalSlots - participants.length} more, or pick a smaller seed.`
                  : `Deselect ${participants.length - totalSlots}, or pick a larger seed.`}
            </div>
            <ParticipantPicker
              families={families}
              people={people}
              selected={picked}
              q={q}
              setQ={setQ}
              colorOf={colorOf}
              onChange={(next) => {
                setPicked(next);
                setOverride(null);
                setAssignment(null);
              }}
            />
            <div className="flex justify-between">
              <Button variant="ghost" onPress={() => goto(1)}>
                ← Back
              </Button>
              <Button isDisabled={!canStep3} onPress={() => goto(3)}>
                Match families →
              </Button>
            </div>
          </div>
        )}

        {step === 3 && seed && coverage && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="text-xl">3 · Match families to groups</h2>
              <span className={adminMuted + " text-sm"}>Everyone from one family sits in the same group.</span>
              <Button
                size="sm"
                variant="outline"
                className="ml-auto"
                onPress={() => {
                  setOverride(null);
                  setAssignment(null);
                }}
              >
                ↻ Auto-match
              </Button>
            </div>

            <div
              className={
                "flex flex-wrap items-center gap-4 rounded-xl border p-4 text-sm " +
                (coverage.ok
                  ? "border-[#2e8b57]/50 bg-[#2e8b57]/15"
                  : "border-[#ffc15a]/40 bg-[#ffc15a]/10")
              }
            >
              <span className="text-xl">{coverage.ok ? "✅" : "⚠️"}</span>
              <div className="min-w-0 grow">
                <b>
                  {coverage.filled} / {totalSlots}
                </b>{" "}
                slots covered
                {coverage.ok ? ". Everyone has a place, ready to draw." : null}
                {!coverage.ok && (
                  <div className="text-xs text-[#b9a89a]">{coverage.problems.join(" · ")}</div>
                )}
              </div>
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <div>
                <p className="mb-2 text-xs uppercase tracking-wider text-[#b9a89a]">Participating families</p>
                <div className="divide-y divide-white/10 rounded-xl border border-white/10">
                  {famInputs
                    .slice()
                    .sort((a, b) => b.size - a.size)
                    .map((f) => {
                      const gid = familyMap[f.id];
                      const group = seed.groups.find((g) => g.id === gid);
                      const preferred = !!group && group.preferredFamilyGroupId === f.id;
                      return (
                        <div key={f.id} className="flex flex-wrap items-center gap-3 p-3">
                          <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorOf.get(f.id) }} />
                          <div className="min-w-[120px] grow">
                            <b className="text-sm">{famName(f.id)}</b>
                            <div className={adminMuted + " text-xs"}>{f.size} people</div>
                          </div>
                          <select
                            aria-label={`Group for ${famName(f.id)}`}
                            className="max-w-[220px] rounded-xl border border-white/15 bg-white/5 px-2 py-1.5 text-sm"
                            value={gid ?? ""}
                            onChange={(e) => setFamilyGroup(f.id, e.target.value)}
                          >
                            <option className={adminOption} value="">— not placed —</option>
                            {seed.groups.map((g, i) => (
                              <option className={adminOption} key={g.id} value={g.id}>
                                Family-{i + 1} · {g.size} slots
                                {g.preferredFamilyGroupId === f.id ? " · preferred" : ""}
                              </option>
                            ))}
                          </select>
                          <span
                            className="w-5 text-center"
                            title={preferred ? "Placed in its preferred group" : gid ? "Not the preferred group" : "Not placed"}
                          >
                            {preferred ? "⭐" : gid ? "↔" : "❗"}
                          </span>
                        </div>
                      );
                    })}
                  {!famInputs.length && <div className="p-4 text-sm text-[#b9a89a]">No participants selected.</div>}
                </div>
                <p className={adminMuted + " mt-2 text-xs"}>⭐ preferred group · ↔ other group · ❗ not placed</p>
              </div>

              <div>
                <p className="mb-2 text-xs uppercase tracking-wider text-[#b9a89a]">Seed groups</p>
                <div className="grid gap-3 sm:grid-cols-2">
                  {coverage.perGroup.map((c, i) => {
                    const full = c.have === c.g.size;
                    return (
                      <div
                        key={c.g.id}
                        className={
                          "space-y-2 rounded-xl border p-3 " +
                          (full ? "border-[#2e8b57]/70" : "border-[#ffc15a]/70")
                        }
                      >
                        <div className="flex items-center gap-2 text-sm">
                          <b>Family-{i + 1}</b>
                          <span className="h-2 w-2 rounded-full" style={{ background: colorOf.get(c.g.preferredFamilyGroupId) }} />
                          <span className={adminMuted + " text-xs"}>prefers {famName(c.g.preferredFamilyGroupId)}</span>
                          <span className={"ml-auto text-xs " + (full ? "text-[#7ee0a5]" : "text-[#ffc15a]")}>
                            {c.have}/{c.g.size}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {c.fams.length ? (
                            c.fams.map((f) => (
                              <span key={f} className="rounded-full border border-white/10 px-2 py-0.5 text-xs">
                                {famName(f)} · {famSizes.get(f)}
                              </span>
                            ))
                          ) : (
                            <span className={adminMuted + " text-xs"}>No family placed yet</span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex justify-between">
              <Button variant="ghost" onPress={() => goto(2)}>
                ← Back
              </Button>
              <Button isDisabled={!canStep4} onPress={() => goto(4)}>
                Continue to draw →
              </Button>
            </div>
          </div>
        )}

        {step === 4 && seed && shape && (
          <div className="space-y-5">
            {!shown && !rolling && !locked && (
              <div className="flex flex-col items-center gap-4 py-10 text-center">
                <div className="text-6xl">🎲</div>
                <h2 className="text-2xl">Ready to draw with “{seed.name}”</h2>
                <p className={adminMuted + " max-w-xl text-sm"}>
                  {participants.length} participants fill {totalSlots} slots across {seed.groups.length} groups. Within each group the order is shuffled, then the seed’s links decide who gives to whom.
                </p>
                <Button size="lg" onPress={roll} className="mt-2 shadow-[0_10px_30px_rgba(178,39,52,0.45)]">
                  🎁 Draw!
                </Button>
              </div>
            )}

            {!shown && !rolling && locked && (
              <div className="py-6 text-center text-sm text-[#b9a89a]">
                The draw for {year} is saved. Review it on the{" "}
                <a className="text-[#e82f30] underline" href="/admin/history">
                  history page
                </a>
                .
              </div>
            )}

            {(shown || rolling) && (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <h2 className="text-xl">4 · Result</h2>
                  <span className={adminMuted + " text-sm"}>
                    {shape.edges.length} pairs · “{seed.name}”
                  </span>
                  <div className="ml-auto">
                    <Checkbox isSelected={blind} onChange={setBlind}>
                      <Checkbox.Content>
                        <Checkbox.Control>
                          <Checkbox.Indicator />
                        </Checkbox.Control>
                        Blind mode (blur names)
                      </Checkbox.Content>
                    </Checkbox>
                  </div>
                </div>

                {!rolling && assignment && (
                  <div className="flex flex-wrap gap-2 text-xs">
                    <span className="rounded-full bg-[#2e8b57]/25 px-3 py-1 text-[#7ee0a5]">✓ nobody gives inside their family</span>
                    <span className="rounded-full bg-[#2e8b57]/25 px-3 py-1 text-[#7ee0a5]">✓ everyone drawn exactly once</span>
                    {repeats.size ? (
                      <span className="rounded-full bg-[#ffc15a]/20 px-3 py-1 text-[#ffc15a]">
                        ⚠ {repeats.size} repeat pairing{repeats.size > 1 ? "s" : ""} from past years
                      </span>
                    ) : (
                      <span className="rounded-full bg-[#2e8b57]/25 px-3 py-1 text-[#7ee0a5]">✓ no repeats from past years</span>
                    )}
                    {undo.length > 0 && !locked && (
                      <Button size="sm" variant="ghost" onPress={undoSwitch}>
                        ↶ Undo last switch
                      </Button>
                    )}
                  </div>
                )}

                <div className="overflow-x-auto rounded-xl border border-white/10">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="bg-white/5 text-left text-xs uppercase tracking-wider text-[#b9a89a]">
                      <tr>
                        <th className="px-3 py-2">Slot</th>
                        <th className="px-3 py-2">Gives</th>
                        <th className="px-3 py-2" />
                        <th className="px-3 py-2">Receives</th>
                        <th className="px-3 py-2">Slot</th>
                        <th className="px-3 py-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {shape.edges.map((e, idx) => {
                        const giver = shown ? shown[e.from] : undefined;
                        const receiver = shown ? shown[e.to] : undefined;
                        const gp = giver ? personById.get(giver) : undefined;
                        const rp = receiver ? personById.get(receiver) : undefined;
                        const isRepeat = repeats.has(idx);
                        const years =
                          isRepeat && assignment
                            ? repeatYears({ slot: e.from, giverId: assignment[e.from], receiverId: assignment[e.to] }, history)
                            : [];
                        const changed = flash.has(e.from) || flash.has(e.to);
                        return (
                          <tr
                            key={`${e.from}-${e.to}`}
                            className={
                              (isRepeat ? "bg-[#ffc15a]/10 " : "") + (changed ? "animate-pulse " : "") + "border-t border-white/10"
                            }
                          >
                            <td className="px-3 py-2 font-mono text-xs text-[#b9a89a]">{e.from}</td>
                            <td className="px-3 py-2">
                              <NameCell person={gp} color={gp ? colorOf.get(gp.familyId) : undefined} blur={blind && !rolling} />
                            </td>
                            <td className="px-3 py-2 text-[#b9a89a]">→</td>
                            <td className="px-3 py-2">
                              <NameCell person={rp} color={rp ? colorOf.get(rp.familyId) : undefined} blur={blind && !rolling} />
                            </td>
                            <td className="px-3 py-2 font-mono text-xs text-[#b9a89a]">{e.to}</td>
                            <td className="whitespace-nowrap px-3 py-2">
                              {isRepeat && !rolling && (
                                <span className="mr-2 rounded-full bg-[#ffc15a]/20 px-2 py-0.5 text-xs text-[#ffc15a]">
                                  repeat of {years.join(", ")}
                                </span>
                              )}
                              {isRepeat && !rolling && !locked && (
                                <Button size="sm" variant="ghost" onPress={() => switchPlace(idx)}>
                                  ⇄ Switch place
                                </Button>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {!rolling && assignment && !locked && (
                  <div className="space-y-4 border-t border-white/10 pt-4">
                    <Checkbox isSelected={sendEmails} onChange={setSendEmails}>
                      <Checkbox.Content>
                        <Checkbox.Control>
                          <Checkbox.Indicator />
                        </Checkbox.Control>
                        <span className="text-sm">
                          Email each participant their giftee
                          <span className={adminMuted + " block text-xs"}>Uses the existing “drew” email template.</span>
                        </span>
                      </Checkbox.Content>
                    </Checkbox>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <Button variant="ghost" onPress={roll}>
                        ↻ Draw again
                      </Button>
                      <div className="flex items-center gap-3">
                        <span className={adminMuted + " text-xs"}>
                          Nothing is saved until you confirm. Publish afterwards to reveal.
                        </span>
                        <Button
                          variant={armed ? "danger" : "primary"}
                          isPending={busy}
                          onPress={confirm}
                        >
                          {armed ? `Really save the ${year} draw?` : "Confirm & save to history"}
                        </Button>
                      </div>
                    </div>
                  </div>
                )}

                {locked && drawInfo && !drawInfo.publishedAt && (
                  <div className="flex justify-end border-t border-white/10 pt-4">
                    <Button isPending={busy} onPress={publish}>
                      Publish draw
                    </Button>
                  </div>
                )}
              </>
            )}

            {rolling && (
              <p className={adminMuted + " text-center text-sm"}>Drawing…</p>
            )}

            {!rolling && (
              <div className="flex justify-start">
                <Button variant="ghost" onPress={() => goto(3)} isDisabled={locked}>
                  ← Back
                </Button>
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

function NameCell({
  person,
  color,
  blur,
}: {
  person: BuilderPerson | undefined;
  color: string | undefined;
  blur: boolean;
}) {
  return (
    <div className={"flex items-center gap-2 " + (blur ? "select-none blur-[6px]" : "")}>
      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: color }} />
      <span>{person ? `${person.firstName} ${person.lastName}` : "—"}</span>
    </div>
  );
}
