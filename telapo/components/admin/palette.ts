// Family colours used across the admin screens. Same palette as the mockups.
export const FAMILY_COLORS = [
  "#f7a35c", // amber
  "#4cc9f0", // sky
  "#b5e48c", // lime
  "#c77dff", // violet
  "#ff7eb6", // pink
  "#f4e285", // butter
  "#5eead4", // teal
];

export type FamilyLite = { id: string; displayName: string };

/** Stable colour per family, based on its position in the (sorted) family list. */
export function familyColorMap(families: FamilyLite[]): Map<string, string> {
  return new Map(
    families.map((f, i) => [f.id, FAMILY_COLORS[i % FAMILY_COLORS.length]])
  );
}

export const adminCard = "rounded-2xl border border-white/10 bg-[rgba(24,9,12,0.86)] p-5";
export const adminInput =
  "w-full rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-white placeholder:text-white/40 focus:border-[#e82f30] focus:outline-none";
export const adminEyebrow = "text-xs font-semibold uppercase tracking-[0.14em] text-[#e82f30]";
export const adminMuted = "text-[#b9a89a]";
// Native <option> popups ignore the select's dark colours on some browsers and paint white on white.
// Setting the colours on each option makes the list readable everywhere.
export const adminOption = "bg-[#1a0a0d] text-white";
