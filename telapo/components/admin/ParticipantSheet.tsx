"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Button } from "@heroui/react";
import { adminMuted } from "./palette";

export type SheetPerson = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  familyName: string;
};

const byName = (a: SheetPerson, b: SheetPerson) =>
  a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName);

const fullName = (p: SheetPerson) => `${p.firstName} ${p.lastName}`;

/** A small tick box that survives printing (no background colours needed). */
function TickBox() {
  return <span aria-hidden className="inline-block h-3.5 w-3.5 shrink-0 translate-y-0.5 border border-black" />;
}

function Toggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-white">
      <input
        type="checkbox"
        className="h-4 w-4 accent-[#e82f30]"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  );
}

export function ParticipantSheet({ people, date }: { people: SheetPerson[]; date: string }) {
  const [grouped, setGrouped] = useState(true);
  const [showEmail, setShowEmail] = useState(false);
  const [showTicks, setShowTicks] = useState(true);

  const families = useMemo(() => {
    const map = new Map<string, SheetPerson[]>();
    for (const p of people) {
      const list = map.get(p.familyName) ?? [];
      list.push(p);
      map.set(p.familyName, list);
    }
    return [...map.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([name, members]) => ({ name, members: [...members].sort(byName) }));
  }, [people]);

  const alphabetical = useMemo(() => [...people].sort(byName), [people]);
  const year = date.slice(0, 4);

  return (
    <div className="space-y-5">
      {/* Controls: on screen only */}
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 rounded-2xl border border-white/10 bg-[rgba(24,9,12,0.86)] p-4 print:hidden">
        <Link href="/admin/users" className={adminMuted + " text-sm hover:text-white"}>
          ← Back to users
        </Link>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <Toggle label="Group by family" checked={grouped} onChange={setGrouped} />
          <Toggle label="Tick boxes" checked={showTicks} onChange={setShowTicks} />
          <Toggle label="Emails" checked={showEmail} onChange={setShowEmail} />
        </div>
        <Button className="ml-auto" variant="primary" onPress={() => window.print()}>
          Print
        </Button>
      </div>

      {/* The sheet: white paper on screen, plain page when printed */}
      <article className="mx-auto max-w-3xl rounded-xl bg-white p-8 text-black shadow-lg print:max-w-none print:rounded-none print:p-0 print:shadow-none">
        <header className="border-b-2 border-black pb-3">
          <h1 className="text-3xl font-bold">Secret Santa {year}</h1>
          <p className="mt-1 text-lg">Participants</p>
          <p className="mt-1 text-sm text-black/60">
            {people.length} {people.length === 1 ? "person" : "people"} in {families.length}{" "}
            {families.length === 1 ? "family" : "families"} · {date}
          </p>
        </header>

        {people.length === 0 && <p className="mt-6 text-sm">No active people.</p>}

        {grouped ? (
          <div className="mt-6 columns-1 gap-10 sm:columns-2 print:columns-2">
            {families.map((f) => (
              <section key={f.name} className="mb-6 break-inside-avoid">
                <h2 className="flex items-baseline justify-between border-b border-black pb-1 text-base font-bold">
                  <span>{f.name}</span>
                  <span className="text-sm font-normal text-black/60">{f.members.length}</span>
                </h2>
                <ul>
                  {f.members.map((p) => (
                    <li key={p.id} className="flex items-baseline gap-2 border-b border-black/10 py-1.5 text-sm">
                      {showTicks && <TickBox />}
                      <span className="font-medium">{fullName(p)}</span>
                      {showEmail && <span className="ml-auto truncate text-xs text-black/60">{p.email}</span>}
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        ) : (
          <table className="mt-6 w-full text-sm">
            <thead>
              <tr className="border-b border-black text-left text-xs uppercase tracking-wider">
                {showTicks && <th className="w-8 py-2" />}
                <th className="py-2">Name</th>
                <th className="py-2">Family</th>
                {showEmail && <th className="py-2">Email</th>}
              </tr>
            </thead>
            <tbody>
              {alphabetical.map((p) => (
                <tr key={p.id} className="break-inside-avoid border-b border-black/10">
                  {showTicks && (
                    <td className="py-1.5">
                      <TickBox />
                    </td>
                  )}
                  <td className="py-1.5 font-medium">{fullName(p)}</td>
                  <td className="py-1.5">{p.familyName}</td>
                  {showEmail && <td className="py-1.5 text-xs text-black/60">{p.email}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </article>
    </div>
  );
}
