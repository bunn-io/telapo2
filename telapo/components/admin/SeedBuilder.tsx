"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Button, Checkbox, TextField, Input, Label, toast } from "@heroui/react";
import { saveSeed, type SeedDTO } from "@/server/admin";
import {
  defaultRng,
  generateEdges,
  groupOfSlot,
  shuffle,
  validateSeed,
  type SeedShape,
} from "@/utils/draw-engine";
import {
  adminCard,
  adminEyebrow,
  adminInput,
  adminMuted,
  familyColorMap,
  type FamilyLite, adminOption } from "./palette";

export type BuilderPerson = {
  id: string;
  firstName: string;
  lastName: string;
  familyId: string;
};

type Group = { id: string; prefId: string; size: number };
type Edges = Record<string, string>; // slot -> slot

type Props = {
  families: FamilyLite[];
  people: BuilderPerson[];
  initial: SeedDTO | null;
  regenerate?: boolean;
};

// ---------- geometry (same numbers as the mockup) ----------
const C = 380;
const R = 285;
const UNDO_LIMIT = 60;

const slotsOf = (g: Group) => Array.from({ length: g.size }, (_, i) => `${g.id}-${i}`);
const groupIdOf = (slot: string) => groupOfSlot(slot);

/** Groups from the chosen people: one group per family, biggest first, prefers its own family. */
function groupsFromPeople(
  families: FamilyLite[],
  people: BuilderPerson[],
  selected: Set<string>
): Group[] {
  const counts = new Map<string, number>();
  for (const p of people) {
    if (selected.has(p.id)) counts.set(p.familyId, (counts.get(p.familyId) ?? 0) + 1);
  }
  return families
    .filter((f) => (counts.get(f.id) ?? 0) > 0)
    .map((f) => ({ prefId: f.id, size: counts.get(f.id)! }))
    .sort((a, b) => b.size - a.size)
    .map((g, i) => ({ id: `G${i + 1}`, ...g }));
}

/** Drop links whose slots no longer exist or now sit in the same group. */
function pruneEdges(edges: Edges, groups: Group[]): Edges {
  const slots = new Set(groups.flatMap(slotsOf));
  const out: Edges = {};
  for (const [a, b] of Object.entries(edges)) {
    if (slots.has(a) && slots.has(b) && groupIdOf(a) !== groupIdOf(b)) out[a] = b;
  }
  return out;
}

/** Random valid links for the given groups, or null when none exists. */
function randomEdges(groups: Group[]): Edges | null {
  const edges = generateEdges(toShapeGroups(groups), defaultRng);
  if (!edges) return null;
  return Object.fromEntries(edges.map((e) => [e.from, e.to]));
}

function toShapeGroups(groups: Group[]) {
  return groups.map((g) => ({ id: g.id, preferredFamilyGroupId: g.prefId, size: g.size }));
}

/** Fill only the missing links, keeping the existing ones. Backtracking, like the mockup. */
function fillGapsEdges(edges: Edges, groups: Group[]): Edges | null {
  const slots = groups.flatMap(slotsOf);
  const givers = slots.filter((s) => !edges[s]);
  const taken = new Set(Object.values(edges));
  const receivers = slots.filter((s) => !taken.has(s));
  const used = new Set<string>();
  const result: Edges = {};
  const go = (i: number): boolean => {
    if (i === givers.length) return true;
    const g = givers[i];
    for (const r of shuffle(receivers, defaultRng)) {
      if (used.has(r) || groupIdOf(r) === groupIdOf(g)) continue;
      used.add(r);
      result[g] = r;
      if (go(i + 1)) return true;
      used.delete(r);
      delete result[g];
    }
    return false;
  };
  if (!givers.length) return edges;
  return go(0) ? { ...edges, ...result } : null;
}

/** Apply a link a -> b the way the mockup does: moves an existing giver out of the way. */
function linkEdges(
  edges: Edges,
  a: string,
  b: string,
  label: (s: string) => string
): { edges: Edges; error?: string; info?: string } {
  if (a === b) return { edges, error: "A dot cannot give to itself." };
  if (groupIdOf(a) === groupIdOf(b))
    return { edges, error: `${label(a)} and ${label(b)} are in the same family. No link allowed.` };
  if (edges[a] === b) return { edges };
  const next = { ...edges };
  const oldTarget = edges[a];
  const oldGiver = Object.keys(edges).find((k) => edges[k] === b);
  let info: string | undefined;
  if (oldGiver && oldGiver !== a) {
    if (oldTarget && oldTarget !== oldGiver && groupIdOf(oldGiver) !== groupIdOf(oldTarget)) {
      next[oldGiver] = oldTarget;
      info = `Swapped: ${label(oldGiver)} now gives to ${label(oldTarget)}.`;
    } else {
      delete next[oldGiver];
      info = `${label(oldGiver)} lost their target. Give them a new one.`;
    }
  }
  next[a] = b;
  return { edges: next, info };
}

// ---------- component ----------

export function SeedBuilder({ families, people, initial, regenerate = false }: Props) {
  const router = useRouter();
  const colorOf = useMemo(() => familyColorMap(families), [families]);
  const seedMode = initial !== null;

  const [name, setName] = useState(initial?.name ?? "");
  const [selected, setSelected] = useState<Set<string>>(() => new Set(people.map((p) => p.id)));
  const [q, setQ] = useState("");
  const [prefs, setPrefs] = useState<Record<string, string>>(() =>
    Object.fromEntries((initial?.groups ?? []).map((g) => [g.id, g.preferredFamilyGroupId]))
  );

  const groups = useMemo<Group[]>(() => {
    if (initial) {
      return initial.groups.map((g) => ({ id: g.id, prefId: prefs[g.id] ?? g.preferredFamilyGroupId, size: g.size }));
    }
    return groupsFromPeople(families, people, selected);
  }, [initial, prefs, families, people, selected]);

  const [edges, setEdges] = useState<Edges>(() => {
    if (initial && regenerate) {
      const groupsNow = initial.groups.map((g) => ({ id: g.id, prefId: g.preferredFamilyGroupId, size: g.size }));
      return randomEdges(groupsNow) ?? {};
    }
    if (initial) return Object.fromEntries(initial.edges.map((e) => [e.from, e.to]));
    return {};
  });
  const [undo, setUndo] = useState<Edges[]>([]);
  const [sel, setSel] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [drag, setDrag] = useState<{ from: string; x: number; y: number; over: string | null } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const pointer = useRef<{ slot: string; x: number; y: number; moved: boolean } | null>(null);

  // ----- derived model -----
  const slotList = useMemo(() => groups.flatMap(slotsOf), [groups]);
  const groupIndex = useMemo(() => new Map(groups.map((g, i) => [g.id, i])), [groups]);
  const prefOfGroup = (gid: string) => groups.find((g) => g.id === gid)?.prefId ?? "";
  const colorOfSlot = (slot: string) => colorOf.get(prefOfGroup(groupIdOf(slot))) ?? "#ffffff";
  const label = (slot: string) => {
    const gi = groupIndex.get(groupIdOf(slot)) ?? 0;
    const idx = Number(slot.slice(slot.lastIndexOf("-") + 1));
    return `Family-${gi + 1} #${idx + 1}`;
  };
  const incomingOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const [a, b] of Object.entries(edges)) m.set(b, a);
    return m;
  }, [edges]);

  const shape: SeedShape = useMemo(
    () => ({
      groups: toShapeGroups(groups),
      edges: Object.entries(edges).map(([from, to]) => ({ from, to })),
    }),
    [groups, edges]
  );

  const n = slotList.length;
  const maxGroup = Math.max(0, ...groups.map((g) => g.size));
  const giveCount = Object.keys(edges).length;
  const receiveCount = new Set(Object.values(edges)).size;
  const enoughPeople = n >= 3 && groups.length >= 2;
  const feasible = enoughPeople && maxGroup * 2 <= n;
  const shapeErrors = useMemo(() => (n ? validateSeed(shape) : ["No participants"]), [shape, n]);
  // Links that stay inside one group. Only this is a hard "family" rule, the rest are counts that fill up as you link.
  const sameFamilyLinks = shapeErrors.some((e) => e.includes("stays inside one group"));
  const canSave = feasible && shapeErrors.length === 0 && name.trim().length > 0;

  // ----- geometry -----
  const r = Math.max(8, Math.min(17, ((2 * Math.PI * R) / Math.max(n, 1)) * 0.36));
  const pos = useMemo(() => {
    const out: Record<string, { x: number; y: number; ang: number }> = {};
    slotList.forEach((s, i) => {
      const ang = ((i + 0.5) / Math.max(slotList.length, 1)) * Math.PI * 2 - Math.PI / 2;
      out[s] = { x: C + R * Math.cos(ang), y: C + R * Math.sin(ang), ang };
    });
    return out;
  }, [slotList]);

  function edgePath(a: string, b: string) {
    const pa = pos[a], pb = pos[b];
    const dx = pb.x - pa.x, dy = pb.y - pa.y, len = Math.hypot(dx, dy) || 1;
    const ux = dx / len, uy = dy / len;
    const sx = pa.x + ux * (r + 2), sy = pa.y + uy * (r + 2);
    const ex = pb.x - ux * (r + 5), ey = pb.y - uy * (r + 5);
    const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2;
    const sign = a < b ? 1 : -1;
    const cx = C + (mx - C) * 0.32 - uy * sign * 12;
    const cy = C + (my - C) * 0.32 + ux * sign * 12;
    return `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${cx.toFixed(1)} ${cy.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  }

  // ----- edge mutations -----
  function commit(next: Edges) {
    setUndo((u) => [...u, edges].slice(-UNDO_LIMIT));
    setEdges(next);
  }
  function applyLink(a: string, b: string) {
    const res = linkEdges(edges, a, b, label);
    if (res.error) {
      toast.danger(res.error);
      return;
    }
    if (res.edges !== edges) {
      setUndo((u) => [...u, edges].slice(-UNDO_LIMIT));
      setEdges(res.edges);
    }
    if (res.info) toast.info(res.info);
  }
  function randomize() {
    const next = randomEdges(groups);
    if (!next) {
      toast.danger("No valid arrangement exists. One family is more than half of everyone.");
      return;
    }
    setSel(null);
    commit(next);
  }
  function fillGaps() {
    if (!n) return;
    if (giveCount === n) {
      toast.info("Nothing to fill. Every dot has a target.");
      return;
    }
    const next = fillGapsEdges(edges, groups);
    if (!next) {
      toast.danger("Cannot fill the gaps without changing existing links. Try Randomize.");
      return;
    }
    commit(next);
    toast.success("Filled the missing links.");
  }
  function clearLinks() {
    if (!giveCount) return;
    setSel(null);
    commit({});
  }
  function removeLink(slot: string) {
    if (!edges[slot]) return;
    const next = { ...edges };
    delete next[slot];
    commit(next);
  }
  function undoLast() {
    const prev = undo[undo.length - 1];
    if (!prev) return;
    setUndo((u) => u.slice(0, -1));
    setEdges(prev);
  }

  // ----- people (people mode only) -----
  function changeSelected(next: Set<string>) {
    const nextGroups = groupsFromPeople(families, people, next);
    setSelected(next);
    const pruned = pruneEdges(edges, nextGroups);
    const dropped = Object.keys(edges).length - Object.keys(pruned).length;
    setEdges(pruned);
    setUndo([]);
    setSel(null);
    if (dropped > 0) toast.warning(`${dropped} link${dropped > 1 ? "s" : ""} removed because the participants changed.`);
  }

  // ----- pointer interaction -----
  function svgPoint(e: { clientX: number; clientY: number }) {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    return pt.matrixTransform(svg.getScreenCTM()!.inverse());
  }
  function slotUnderPointer(e: { clientX: number; clientY: number }): string | null {
    const node = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-node]");
    return node?.getAttribute("data-node") ?? null;
  }
  function onNodeDown(e: React.PointerEvent<SVGGElement>, slot: string) {
    pointer.current = { slot, x: e.clientX, y: e.clientY, moved: false };
    svgRef.current?.setPointerCapture(e.pointerId);
  }
  function onSvgMove(e: React.PointerEvent<SVGSVGElement>) {
    const d = pointer.current;
    if (!d) return;
    if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) > 5) {
      d.moved = true;
    }
    if (d.moved) {
      const p = svgPoint(e);
      const over = slotUnderPointer(e);
      const valid = over && over !== d.slot && groupIdOf(over) !== groupIdOf(d.slot) ? over : null;
      setDrag({ from: d.slot, x: p.x, y: p.y, over: valid });
    }
  }
  function onSvgUp(e: React.PointerEvent<SVGSVGElement>) {
    const d = pointer.current;
    pointer.current = null;
    setDrag(null);
    if (!d) return;
    if (d.moved) {
      const target = slotUnderPointer(e);
      if (target && target !== d.slot) applyLink(d.slot, target);
      return;
    }
    // click: second click links the selected dot to this one
    if (sel && sel !== d.slot) {
      applyLink(sel, d.slot);
    } else {
      setSel(sel === d.slot ? null : d.slot);
    }
  }

  // ----- save -----
  async function save(mode: "update" | "copy") {
    if (!canSave) return;
    setSaving(true);
    try {
      const payload = {
        id: mode === "update" && initial ? initial.id : undefined,
        name: name.trim(),
        groups: toShapeGroups(groups).map((g) => ({
          id: g.id,
          preferredFamilyGroupId: g.preferredFamilyGroupId,
          size: g.size,
        })),
        edges: shape.edges,
      };
      const saved = await saveSeed(payload);
      toast.success(`Seed "${saved.name}" saved with ${saved.edges.length} links.`);
      if (!initial || mode === "copy") {
        router.push(`/admin/seeds/${saved.id}`);
      } else {
        router.refresh();
      }
    } catch (err) {
      toast.danger(err instanceof Error ? err.message : "Could not save the seed.");
    } finally {
      setSaving(false);
    }
  }

  // ----- render helpers -----
  const selectedSlot = sel && slotList.includes(sel) ? sel : null;
  const edgesToRender = Object.entries(edges);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className={adminEyebrow}>Admin · Seed builder</p>
          <h1 className="text-3xl">{initial ? `Seed "${initial.name}"` : "Create a seed"}</h1>
          <p className={adminMuted + " mt-1 max-w-2xl text-sm"}>
            {seedMode
              ? "Tweak links, change the preferred family of a group, or regenerate. The seed stores only anonymous slots and links."
              : "Choose who participates, connect the dots, then save. The seed stores only anonymous slots and links, never real people."}
          </p>
        </div>
        <Link href="/admin/seeds" className="text-sm text-[#b9a89a] hover:text-white">
          ← Seed library
        </Link>
      </div>

      <div className="grid gap-5 xl:grid-cols-[300px_minmax(0,1fr)_320px]">
        {/* 1: participants or groups */}
        <section className={adminCard}>
          <h2 className="mb-3 text-lg">{seedMode ? "Seed groups" : "1 · Participants"}</h2>
          {seedMode ? (
            <div className="space-y-3">
              <p className={adminMuted + " text-sm"}>
                {n} slots in {groups.length} groups. Pick the family each group should prefer. The draw uses this when it matches real families to groups.
              </p>
              <ul className="space-y-2">
                {groups.map((g, i) => (
                  <li key={g.id} className="flex items-center gap-2 rounded-xl border border-white/10 p-2">
                    <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: colorOf.get(g.prefId) }} />
                    <span className="text-sm">
                      <b>Family-{i + 1}</b> <span className={adminMuted}>· {g.size}</span>
                    </span>
                    <select
                      aria-label={`Preferred family for Family-${i + 1}`}
                      className={adminInput + " ml-auto max-w-[150px] py-1"}
                      value={g.prefId}
                      onChange={(e) => setPrefs((p) => ({ ...p, [g.id]: e.target.value }))}
                    >
                      {families.map((f) => (
                        <option className={adminOption} key={f.id} value={f.id}>
                          {f.displayName}
                        </option>
                      ))}
                    </select>
                  </li>
                ))}
              </ul>
              <Link href="/admin/seeds/new" className="inline-block text-sm text-[#e82f30] hover:underline">
                Start a new seed from people instead
              </Link>
            </div>
          ) : (
            <ParticipantPicker
              families={families}
              people={people}
              selected={selected}
              q={q}
              setQ={setQ}
              colorOf={colorOf}
              onChange={changeSelected}
            />
          )}
        </section>

        {/* 2: canvas */}
        <section className={adminCard}>
          <div className="mb-3 flex flex-wrap items-center gap-3 text-sm">
            <strong>
              {giveCount} / {n} linked
            </strong>
            <div className="h-2 min-w-[120px] flex-1 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-gradient-to-r from-[#2e8b57] to-[#7ee0a5] transition-[width] duration-300"
                style={{ width: n ? `${(giveCount / n) * 100}%` : "0%" }}
              />
            </div>
          </div>

          <div className="relative mx-auto aspect-square w-full max-w-[780px] select-none touch-none rounded-2xl border border-dashed border-white/15 bg-black/30">
            <svg
              ref={svgRef}
              viewBox="0 0 760 760"
              className="block h-full w-full"
              role="img"
              aria-label="Seed graph. Each dot is an anonymous slot."
              onPointerDown={(e) => {
                const t = e.target as Element;
                if (!t.closest("[data-node]") && !t.closest("[data-edge]")) setSel(null);
              }}
              onPointerMove={onSvgMove}
              onPointerUp={onSvgUp}
              onPointerCancel={() => {
                pointer.current = null;
                setDrag(null);
              }}
            >
              <defs>
                {families.map((f) => (
                  <marker
                    key={f.id}
                    id={`ah-${f.id}`}
                    viewBox="0 0 10 10"
                    refX={7}
                    refY={5}
                    markerWidth={6}
                    markerHeight={6}
                    orient="auto-start-reverse"
                  >
                    <path d="M0 0 L10 5 L0 10 z" fill={colorOf.get(f.id)} />
                  </marker>
                ))}
              </defs>

              {/* group arcs and labels */}
              {groups.map((g, gi) => {
                const slots = slotsOf(g);
                if (!slots.length) return null;
                const first = pos[slots[0]], last = pos[slots[slots.length - 1]];
                const a0 = first.ang - 0.05, a1 = last.ang + 0.05, rr = R + r + 14;
                const large = a1 - a0 > Math.PI ? 1 : 0;
                const am = (a0 + a1) / 2, lr = rr + 14;
                const lx = C + lr * Math.cos(am), ly = C + lr * Math.sin(am);
                const anchor = Math.cos(am) > 0.3 ? "start" : Math.cos(am) < -0.3 ? "end" : "middle";
                return (
                  <g key={g.id}>
                    <path
                      d={`M${C + rr * Math.cos(a0)} ${C + rr * Math.sin(a0)} A${rr} ${rr} 0 ${large} 1 ${C + rr * Math.cos(a1)} ${C + rr * Math.sin(a1)}`}
                      stroke={colorOf.get(g.prefId)}
                      strokeWidth={3}
                      fill="none"
                      strokeLinecap="round"
                      opacity={0.8}
                    />
                    <text
                      x={lx}
                      y={ly}
                      fill={colorOf.get(g.prefId)}
                      textAnchor={anchor}
                      dominantBaseline="central"
                      fontSize={12}
                      fontWeight={600}
                      pointerEvents="none"
                    >
                      {`Family-${gi + 1} · ${g.size}`}
                    </text>
                  </g>
                );
              })}

              {/* links */}
              {edgesToRender.map(([a, b]) => {
                const focus = selectedSlot && (selectedSlot === a || selectedSlot === b);
                const dim = selectedSlot && !focus;
                const d = edgePath(a, b);
                return (
                  <g key={`${a}>${b}`}>
                    <path
                      d={d}
                      fill="none"
                      stroke={colorOfSlot(a)}
                      strokeWidth={focus ? 2.8 : 1.8}
                      strokeLinecap="round"
                      markerEnd={`url(#ah-${prefOfGroup(groupIdOf(a))})`}
                      opacity={dim ? 0.1 : focus ? 1 : 0.62}
                      pointerEvents="none"
                    />
                    <path
                      d={d}
                      data-edge={a}
                      fill="none"
                      stroke="transparent"
                      strokeWidth={12}
                      style={{ cursor: "pointer" }}
                      onClick={() => setSel(a)}
                    />
                  </g>
                );
              })}

              {/* nodes */}
              {slotList.map((slot) => {
                const p = pos[slot];
                const gid = groupIdOf(slot);
                const isSel = selectedSlot === slot;
                const noGive = !edges[slot];
                const noRecv = !incomingOf.has(slot);
                const invalid = drag && drag.from !== slot && groupIdOf(drag.from) === gid;
                const isTarget = drag?.over === slot;
                const color = colorOfSlot(slot);
                const idx = Number(slot.slice(slot.lastIndexOf("-") + 1)) + 1;
                return (
                  <g
                    key={slot}
                    data-node={slot}
                    onPointerDown={(e) => onNodeDown(e, slot)}
                    style={{ cursor: "grab", opacity: invalid ? 0.28 : 1 }}
                  >
                    <title>
                      {`${label(slot)} · gives to: ${edges[slot] ? label(edges[slot]) : "nobody yet"} · drawn by: ${
                        incomingOf.has(slot) ? label(incomingOf.get(slot)!) : "nobody yet"
                      }`}
                    </title>
                    {noGive && (
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={r + 5}
                        fill="none"
                        stroke="#fff"
                        strokeWidth={1.6}
                        strokeDasharray="3 3"
                        opacity={0.85}
                      />
                    )}
                    {isSel && <circle cx={p.x} cy={p.y} r={r + 6} fill="none" stroke="#fff" strokeWidth={2.5} />}
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={r}
                      fill={color}
                      fillOpacity={noRecv ? 0.3 : 1}
                      stroke={isTarget ? "#fff" : "rgba(0,0,0,0.45)"}
                      strokeWidth={isTarget ? 3 : 2}
                    />
                    <text
                      x={p.x}
                      y={p.y}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontWeight={700}
                      fill="#15070a"
                      pointerEvents="none"
                      fontSize={Math.max(7, r * 0.66)}
                    >
                      {idx}
                    </text>
                  </g>
                );
              })}

              {drag && (
                <line
                  x1={pos[drag.from].x}
                  y1={pos[drag.from].y}
                  x2={drag.x}
                  y2={drag.y}
                  stroke="#fff"
                  strokeWidth={2}
                  strokeDasharray="5 4"
                  pointerEvents="none"
                />
              )}
            </svg>
          </div>

          <div className="mt-3 flex flex-wrap justify-center gap-4 text-xs text-[#b9a89a]">
            <span>● One dot = one anonymous slot, labelled by its family number</span>
            <span>Dashed ring: gives to nobody yet</span>
            <span>Faded dot: not drawn by anyone yet</span>
            <span>Drag a dot onto another, or click one then the other</span>
          </div>
        </section>

        {/* 3: controls, checks, save */}
        <div className="space-y-5">
          <section className={adminCard}>
            <h2 className="mb-3 text-lg">2 · Connect</h2>
            <div className="grid grid-cols-2 gap-2">
              <Button className="col-span-2" onPress={randomize} isDisabled={!n}>
                🎲 Randomize
              </Button>
              <Button variant="outline" onPress={fillGaps} isDisabled={!n}>
                Fill gaps
              </Button>
              <Button variant="outline" onPress={clearLinks} isDisabled={!giveCount}>
                Clear links
              </Button>
              <Button className="col-span-2" variant="ghost" onPress={undoLast} isDisabled={!undo.length}>
                ↶ Undo
              </Button>
            </div>
            <div className="my-4 h-px bg-white/10" />
            <p className="mb-2 text-xs uppercase tracking-wider text-[#b9a89a]">Selected dot</p>
            <div className="min-h-24 rounded-xl border border-dashed border-white/20 bg-white/5 p-3 text-sm">
              {!selectedSlot ? (
                <span className={adminMuted}>
                  Nothing selected. Click a dot to see its links, then click another dot to link them. Click a line to select its giver.
                </span>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full" style={{ background: colorOfSlot(selectedSlot) }} />
                    <b>{label(selectedSlot)}</b>
                  </div>
                  <div>
                    Gives to:{" "}
                    {edges[selectedSlot] ? (
                      <>
                        <b>{label(edges[selectedSlot])}</b>{" "}
                        <Button size="sm" variant="danger-soft" onPress={() => removeLink(selectedSlot)}>
                          Remove
                        </Button>
                      </>
                    ) : (
                      <span className={adminMuted}>nobody yet</span>
                    )}
                  </div>
                  <div>
                    Drawn by:{" "}
                    {incomingOf.has(selectedSlot) ? (
                      <b>{label(incomingOf.get(selectedSlot)!)}</b>
                    ) : (
                      <span className={adminMuted}>nobody yet</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>

          <section className={adminCard}>
            <h2 className="mb-3 text-lg">3 · Check &amp; save</h2>
            <ul className="space-y-2 text-sm">
              <CheckRow ok={enoughPeople} text={`${n} slot${n === 1 ? "" : "s"} in ${groups.length} famil${groups.length === 1 ? "y" : "ies"}`} why={enoughPeople ? "" : "Need 3+ people from at least 2 families"} />
              <CheckRow ok={feasible} text="Arrangement possible" why={feasible ? "" : `Largest group (${maxGroup}) is more than half of ${n}`} />
              <CheckRow ok={n > 0 && giveCount === n} text={giveCount === n ? "Everyone gives to someone" : `${n - giveCount} dot${n - giveCount === 1 ? "" : "s"} give to nobody`} />
              <CheckRow ok={n > 0 && receiveCount === n} text={receiveCount === n ? "Everyone is drawn exactly once" : `${n - receiveCount} dot${n - receiveCount === 1 ? "" : "s"} not drawn by anyone`} />
              <CheckRow
                ok={!sameFamilyLinks}
                text="No links inside a family"
                why={sameFamilyLinks ? "A link stays inside one group. Remove it." : ""}
              />
            </ul>

            <div className="mt-4">
              <TextField value={name} onChange={setName} isRequired>
                <Label>Seed name</Label>
                <Input placeholder="e.g. 2026-D" />
              </TextField>
            </div>

            <details className="mt-4 text-sm">
              <summary className="cursor-pointer text-[#b9a89a]">What gets stored</summary>
              <pre className="mt-2 max-h-48 overflow-auto rounded-xl bg-black/40 p-3 text-xs text-[#f4e285]">
                {JSON.stringify(
                  {
                    name: name || "…",
                    groups: toShapeGroups(groups).map((g) => ({ id: g.id, preferredFamilyGroupId: g.preferredFamilyGroupId, size: g.size })),
                    edges: shape.edges.slice(0, 4),
                  },
                  null,
                  2
                )}
              </pre>
              <p className={adminMuted + " mt-1 text-xs"}>
                Groups, slot ids and links only. People are placed at draw time.
              </p>
            </details>

            <div className="mt-4 flex flex-col gap-2">
              {seedMode ? (
                <>
                  <Button variant="primary" isDisabled={!canSave} isPending={saving} onPress={() => save("update")}>
                    Save changes
                  </Button>
                  <Button variant="outline" isDisabled={!canSave} isPending={saving} onPress={() => save("copy")}>
                    Save as a new seed
                  </Button>
                </>
              ) : (
                <Button variant="primary" isDisabled={!canSave} isPending={saving} onPress={() => save("update")}>
                  Save seed
                </Button>
              )}
              {!canSave && (
                <p className={adminMuted + " text-xs"}>
                  {!name.trim() ? "Give the seed a name. " : ""}
                  {!feasible || shapeErrors.length ? "Every dot needs one target, and nobody can give within their own family." : ""}
                </p>
              )}
              {seedMode && initial && (
                <Link href={`/admin/draw?seed=${initial.id}`} className="text-center text-sm text-[#e82f30] hover:underline">
                  Draw with this seed →
                </Link>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function CheckRow({ ok, text, why }: { ok: boolean; text: string; why?: string }) {
  return (
    <li className={ok ? "text-[#7ee0a5]" : "text-[#ffc15a]"}>
      <div>
        {ok ? "✓" : "○"} {text}
      </div>
      {why ? <div className="ml-5 text-xs text-[#b9a89a]">{why}</div> : null}
    </li>
  );
}

export function ParticipantPicker({
  families,
  people,
  selected,
  q,
  setQ,
  colorOf,
  onChange,
}: {
  families: FamilyLite[];
  people: BuilderPerson[];
  selected: Set<string>;
  q: string;
  setQ: (v: string) => void;
  colorOf: Map<string, string>;
  onChange: (next: Set<string>) => void;
}) {
  const needle = q.trim().toLowerCase();
  const fams = new Set(people.filter((p) => selected.has(p.id)).map((p) => p.familyId)).size;
  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <input
          className={adminInput}
          placeholder="Search people…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className="flex items-center gap-2 text-sm">
        <span className={adminMuted}>
          <b className="text-white">{selected.size}</b> selected · {fams} famil{fams === 1 ? "y" : "ies"}
        </span>
        <Button size="sm" variant="ghost" className="ml-auto" onPress={() => onChange(new Set(people.map((p) => p.id)))}>
          All
        </Button>
        <Button size="sm" variant="ghost" onPress={() => onChange(new Set())}>
          None
        </Button>
      </div>
      <div className="max-h-[440px] space-y-2 overflow-auto pr-1">
        {families.map((f) => {
          const members = people.filter((p) => p.familyId === f.id);
          const chosen = members.filter((p) => selected.has(p.id)).length;
          const visible = members.filter((p) => `${p.firstName} ${p.lastName}`.toLowerCase().includes(needle));
          if (!visible.length) return null;
          return (
            <div key={f.id} className="overflow-hidden rounded-xl border border-white/10 bg-white/5">
              <div className="flex items-center gap-2 px-3 py-2">
                <Checkbox
                  isSelected={chosen === members.length && members.length > 0}
                  isIndeterminate={chosen > 0 && chosen < members.length}
                  onChange={(v: boolean) => {
                    const next = new Set(selected);
                    members.forEach((m) => {
                      if (v) next.add(m.id);
                      else next.delete(m.id);
                    });
                    onChange(next);
                  }}
                >
                  <Checkbox.Content>
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    <span className="flex items-center gap-2 text-sm font-semibold">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorOf.get(f.id) }} />
                      {f.displayName}
                    </span>
                  </Checkbox.Content>
                </Checkbox>
                <span className="ml-auto text-xs text-[#b9a89a]">
                  {chosen}/{members.length}
                </span>
              </div>
              <div className="flex flex-col gap-1 px-3 pb-2 pl-9">
                {visible.map((p) => (
                  <Checkbox
                    key={p.id}
                    isSelected={selected.has(p.id)}
                    onChange={(v: boolean) => {
                      const next = new Set(selected);
                      if (v) next.add(p.id);
                      else next.delete(p.id);
                      onChange(next);
                    }}
                  >
                    <Checkbox.Content>
                      <Checkbox.Control>
                        <Checkbox.Indicator />
                      </Checkbox.Control>
                      <span className="text-sm">
                        {p.firstName} {p.lastName}
                      </span>
                    </Checkbox.Content>
                  </Checkbox>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
