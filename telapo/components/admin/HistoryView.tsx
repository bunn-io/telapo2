"use client";

import { useMemo, useState } from "react";
import type { getHistory } from "@/server/admin";
import { adminCard, adminEyebrow, adminInput, adminMuted, familyColorMap, adminOption } from "./palette";

type Row = Awaited<ReturnType<typeof getHistory>>[number];
type Person = Row["giver"];

export function HistoryView({ rows, families }: { rows: Row[]; families: { id: string; displayName: string }[] }) {
  const years = useMemo(() => [...new Set(rows.map((r) => r.year))].sort((a, b) => b - a), [rows]);
  const colorOf = useMemo(() => familyColorMap(families), [families]);
  const [year, setYear] = useState<number | "all">(years[0] ?? "all");
  const [personId, setPersonId] = useState<string>("");

  const inYear = useMemo(() => rows.filter((r) => year === "all" || r.year === year), [rows, year]);

  const people = useMemo(() => {
    const m = new Map<string, Person>();
    rows.forEach((r) => {
      m.set(r.giver.id, r.giver);
      m.set(r.receiver.id, r.receiver);
    });
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name));
  }, [rows]);

  // Family matrix for the chosen year: giver family (rows) x receiver family (columns)
  const matrix = useMemo(() => {
    const cells = new Map<string, number>();
    inYear.forEach((r) => {
      const key = `${r.giver.familyId}>${r.receiver.familyId}`;
      cells.set(key, (cells.get(key) ?? 0) + 1);
    });
    const used = families.filter((f) => inYear.some((r) => r.giver.familyId === f.id || r.receiver.familyId === f.id));
    return { used, cells };
  }, [inYear, families]);

  // Pairs that came up in more than one year
  const repeats = useMemo(() => {
    const byPair = new Map<string, { giver: Person; receiver: Person; years: number[] }>();
    rows.forEach((r) => {
      const key = `${r.giver.id}>${r.receiver.id}`;
      const entry = byPair.get(key) ?? { giver: r.giver, receiver: r.receiver, years: [] };
      entry.years.push(r.year);
      byPair.set(key, entry);
    });
    return [...byPair.values()]
      .filter((e) => e.years.length > 1)
      .sort((a, b) => b.years.length - a.years.length || a.giver.name.localeCompare(b.giver.name));
  }, [rows]);

  const personRows = useMemo(() => {
    if (!personId) return [];
    return rows
      .filter((r) => r.giver.id === personId || r.receiver.id === personId)
      .sort((a, b) => b.year - a.year);
  }, [rows, personId]);

  if (!rows.length) {
    return (
      <div className={adminCard + " text-center text-sm " + adminMuted}>No draws in the history yet.</div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm text-[#b9a89a]" htmlFor="year-filter">
          Year
        </label>
        <select
          id="year-filter"
          className={adminInput.replace("w-full", "w-auto")}
          value={year}
          onChange={(e) => setYear(e.target.value === "all" ? "all" : Number(e.target.value))}
        >
          <option className={adminOption} value="all">All years</option>
          {years.map((y) => (
            <option className={adminOption} key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <span className={adminMuted + " text-sm"}>{inYear.length} pairs</span>
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <section className={adminCard}>
          <p className={adminEyebrow}>By person</p>
          <h2 className="mb-3 text-lg">Who drew whom</h2>
          <select
            aria-label="Person"
            className={adminInput + " mb-4"}
            value={personId}
            onChange={(e) => setPersonId(e.target.value)}
          >
            <option className={adminOption} value="">Choose a person…</option>
            {people.map((p) => (
              <option className={adminOption} key={p.id} value={p.id}>
                {p.name} ({p.familyName})
              </option>
            ))}
          </select>
          {personId ? (
            <ul className="divide-y divide-white/10 text-sm">
              {personRows.map((r) => (
                <li key={`${r.year}-${r.giver.id}-${r.receiver.id}`} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="w-12 font-mono text-[#b9a89a]">{r.year}</span>
                  <span>{r.giver.id === personId ? "Gave to" : "Drawn by"}</span>
                  <b>{r.giver.id === personId ? r.receiver.name : r.giver.name}</b>
                  <span className={adminMuted}>
                    ({r.giver.id === personId ? r.receiver.familyName : r.giver.familyName})
                  </span>
                </li>
              ))}
              {!personRows.length && <li className="py-2 text-[#b9a89a]">No history for this person.</li>}
            </ul>
          ) : (
            <p className={adminMuted + " text-sm"}>Pick someone to see every year they gave or received.</p>
          )}
        </section>

        <section className={adminCard}>
          <p className={adminEyebrow}>Family matrix</p>
          <h2 className="mb-3 text-lg">Giver family × receiver family</h2>
          {matrix.used.length ? (
            <div className="overflow-x-auto">
              <table className="text-sm">
                <thead>
                  <tr>
                    <th className="p-2 text-left text-xs text-[#b9a89a]">Gives ↓ / Receives →</th>
                    {matrix.used.map((f) => (
                      <th key={f.id} className="p-2 text-center text-xs">
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full" style={{ background: colorOf.get(f.id) }} />
                          {f.displayName}
                        </span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {matrix.used.map((g) => (
                    <tr key={g.id} className="border-t border-white/10">
                      <th className="p-2 text-left text-xs">
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full" style={{ background: colorOf.get(g.id) }} />
                          {g.displayName}
                        </span>
                      </th>
                      {matrix.used.map((r) => {
                        const n = matrix.cells.get(`${g.id}>${r.id}`) ?? 0;
                        const same = g.id === r.id;
                        return (
                          <td
                            key={r.id}
                            className={
                              "p-2 text-center font-mono " +
                              (same ? "bg-[#e82f30]/15 text-[#e82f30]" : n ? "text-white" : "text-white/20")
                            }
                            title={same && n ? "Same family. Should never happen." : undefined}
                          >
                            {n}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className={adminMuted + " mt-2 text-xs"}>
                Red cells are same-family pairs, which the draw never produces.
              </p>
            </div>
          ) : (
            <p className={adminMuted + " text-sm"}>No pairs in this view.</p>
          )}
        </section>
      </div>

      <section className={adminCard}>
        <p className={adminEyebrow}>Repeats</p>
        <h2 className="mb-3 text-lg">Pairs drawn more than once</h2>
        {repeats.length ? (
          <ul className="divide-y divide-white/10 text-sm">
            {repeats.map((e) => (
              <li key={`${e.giver.id}-${e.receiver.id}`} className="flex flex-wrap items-center gap-2 py-2">
                <b>{e.giver.name}</b> <span className={adminMuted}>→</span> <b>{e.receiver.name}</b>
                <span className="ml-auto rounded-full bg-[#ffc15a]/20 px-2 py-0.5 text-xs text-[#ffc15a]">
                  {e.years.sort((a, b) => b - a).join(", ")}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={adminMuted + " text-sm"}>No pair has come up twice.</p>
        )}
      </section>

      <section className={adminCard}>
        <p className={adminEyebrow}>All pairs</p>
        <h2 className="mb-3 text-lg">{year === "all" ? "Every year" : `Draw ${year}`}</h2>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[560px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-[#b9a89a]">
              <tr>
                <th className="py-2">Year</th>
                <th className="py-2">Gives</th>
                <th className="py-2">Receives</th>
              </tr>
            </thead>
            <tbody>
              {inYear.map((r) => (
                <tr key={`${r.year}-${r.giver.id}-${r.receiver.id}`} className="border-t border-white/10">
                  <td className="py-2 font-mono text-[#b9a89a]">{r.year}</td>
                  <td className="py-2">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ background: colorOf.get(r.giver.familyId) }} />
                      {r.giver.name} <span className={adminMuted}>({r.giver.familyName})</span>
                    </span>
                  </td>
                  <td className="py-2">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2 w-2 rounded-full" style={{ background: colorOf.get(r.receiver.familyId) }} />
                      {r.receiver.name} <span className={adminMuted}>({r.receiver.familyName})</span>
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
