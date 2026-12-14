"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Checkbox, toast } from "@heroui/react";
import {
  clearAllWishlists,
  clearUserWishlist,
  createUser,
  deleteUser,
  resetUserPassword,
  sendResetLink,
  updateUser,
} from "@/server/users";
import type { FamilyRow, UserRow } from "@/server/users";
import { adminCard, adminInput, adminMuted, familyColorMap, adminOption } from "./palette";

type Panel = { mode: "create" } | { mode: "edit"; id: string } | null;
type StatusFilter = "all" | "admin" | "inactive" | "unconfirmed";

const NEW_FAMILY = "__new__";

const fullName = (u: Pick<UserRow, "firstName" | "lastName">) => `${u.firstName} ${u.lastName}`;

export function UserManager({
  users,
  families,
  currentUserId,
}: {
  users: UserRow[];
  families: FamilyRow[];
  currentUserId: string;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [familyFilter, setFamilyFilter] = useState("all");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [panel, setPanel] = useState<Panel>(null);

  const colorOf = useMemo(() => familyColorMap(families), [families]);

  const stats = useMemo(
    () => ({
      total: users.length,
      active: users.filter((u) => u.isActive).length,
      admins: users.filter((u) => u.isAdmin).length,
      unconfirmed: users.filter((u) => !u.dataConfirmedAt).length,
      withWishlist: users.filter((u) => u.hasWishlist).length,
    }),
    [users]
  );

  const visible = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return users.filter((u) => {
      if (familyFilter !== "all" && u.familyGroupId !== familyFilter) return false;
      if (status === "admin" && !u.isAdmin) return false;
      if (status === "inactive" && u.isActive) return false;
      if (status === "unconfirmed" && u.dataConfirmedAt) return false;
      if (!needle) return true;
      return `${fullName(u)} ${u.email} ${u.familyName}`.toLowerCase().includes(needle);
    });
  }, [users, q, familyFilter, status]);

  const editing = panel?.mode === "edit" ? users.find((u) => u.id === panel.id) : undefined;

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="People" value={stats.total} />
        <Stat label="Active" value={stats.active} />
        <Stat label="Admins" value={stats.admins} />
        <Stat label="Data not confirmed" value={stats.unconfirmed} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          className={adminInput + " max-w-xs"}
          placeholder="Search name, email or family…"
          aria-label="Search users"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          aria-label="Filter by family"
          className={adminInput.replace("w-full", "w-auto")}
          value={familyFilter}
          onChange={(e) => setFamilyFilter(e.target.value)}
        >
          <option className={adminOption} value="all">All families</option>
          {families.map((f) => (
            <option className={adminOption} key={f.id} value={f.id}>
              {f.displayName} ({f.memberCount})
            </option>
          ))}
        </select>
        <select
          aria-label="Filter by status"
          className={adminInput.replace("w-full", "w-auto")}
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
        >
          <option className={adminOption} value="all">Everyone</option>
          <option className={adminOption} value="admin">Admins</option>
          <option className={adminOption} value="inactive">Inactive</option>
          <option className={adminOption} value="unconfirmed">Data not confirmed</option>
        </select>
        <Link
          href="/admin/users/print"
          target="_blank"
          className="ml-auto rounded-xl border border-white/20 px-4 py-2 text-sm font-semibold hover:border-white/40"
        >
          Print participants
        </Link>
        <Button variant="primary" onPress={() => setPanel({ mode: "create" })}>
          + Add user
        </Button>
      </div>

      <div className={adminCard + " p-0"}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="text-left text-xs uppercase tracking-wider text-[#b9a89a]">
              <tr>
                <th className="px-4 py-3">Person</th>
                <th className="px-4 py-3">Family</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Last seen</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {visible.map((u) => (
                <tr
                  key={u.id}
                  className={"cursor-pointer border-t border-white/10 hover:bg-white/5 " + (u.isActive ? "" : "opacity-60")}
                  onClick={() => setPanel({ mode: "edit", id: u.id })}
                >
                  <td className="px-4 py-3">
                    <div className="font-semibold">{fullName(u)}</div>
                    <div className={adminMuted + " text-xs"}>{u.email}</div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-2">
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: colorOf.get(u.familyGroupId) }} />
                      {u.familyName}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {u.id === currentUserId && <Badge tone="blue">You</Badge>}
                      {u.isAdmin && <Badge tone="amber">Admin</Badge>}
                      {!u.isActive && <Badge tone="gray">Inactive</Badge>}
                      {!u.dataConfirmedAt && <Badge tone="gray">Data not confirmed</Badge>}
                    </div>
                  </td>
                  <td className={adminMuted + " px-4 py-3 text-xs"}>
                    {u.lastSeenAt ? u.lastSeenAt.slice(0, 10) : "Never"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Button
                      size="sm"
                      variant="ghost"
                      onPress={() => setPanel({ mode: "edit", id: u.id })}
                      aria-label={`Edit ${fullName(u)}`}
                    >
                      Edit
                    </Button>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={5} className={adminMuted + " px-4 py-8 text-center"}>
                    No one matches these filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
      <p className={adminMuted + " text-xs"}>
        Showing {visible.length} of {users.length}.
      </p>

      <ClearAllWishlists count={stats.withWishlist} onChanged={() => router.refresh()} />

      {panel?.mode === "create" && (
        <UserPanel
          key="create"
          mode="create"
          families={families}
          currentUserId={currentUserId}
          onClose={() => setPanel(null)}
          onChanged={() => router.refresh()}
        />
      )}
      {panel?.mode === "edit" && editing && (
        <UserPanel
          key={editing.id}
          mode="edit"
          user={editing}
          families={families}
          currentUserId={currentUserId}
          onClose={() => setPanel(null)}
          onChanged={() => router.refresh()}
        />
      )}
    </div>
  );
}

function ClearAllWishlists({ count, onChanged }: { count: number; onChanged: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  async function clearAll() {
    setBusy(true);
    try {
      const res = await clearAllWishlists();
      if (!res.ok) {
        toast.danger(res.error);
        return;
      }
      toast.success(res.cleared === 1 ? "1 wishlist cleared" : `${res.cleared} wishlists cleared`);
      setConfirming(false);
      onChanged();
    } catch {
      toast.danger("Something went wrong. You may have lost your admin access.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={adminCard + " space-y-2"}>
      <h2 className="text-lg">Wishlists</h2>
      <p className={adminMuted + " text-sm"}>
        {count === 0
          ? "No one has saved a wishlist yet."
          : `${count} ${count === 1 ? "person has" : "people have"} a saved wishlist. Clear them all when a new Christmas starts, or clear a single person from their edit panel.`}
      </p>
      {count > 0 &&
        (confirming ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-[#ff9a9b]">This deletes every wishlist and can&apos;t be undone.</span>
            <Button size="sm" variant="danger" isPending={busy} onPress={clearAll}>
              Yes, clear {count === 1 ? "it" : `all ${count}`}
            </Button>
            <Button size="sm" variant="ghost" isDisabled={busy} onPress={() => setConfirming(false)}>
              Keep them
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="danger-soft" onPress={() => setConfirming(true)}>
            Clear all wishlists
          </Button>
        ))}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className={adminCard + " py-4"}>
      <div className="text-2xl font-semibold">{value}</div>
      <div className={adminMuted + " text-xs"}>{label}</div>
    </div>
  );
}

function Badge({ tone, children }: { tone: "amber" | "blue" | "gray"; children: React.ReactNode }) {
  const cls =
    tone === "amber"
      ? "bg-[#ffc15a]/20 text-[#ffc15a]"
      : tone === "blue"
        ? "bg-[#4cc9f0]/20 text-[#4cc9f0]"
        : "bg-white/10 text-[#b9a89a]";
  return <span className={"rounded-full px-2 py-0.5 text-xs " + cls}>{children}</span>;
}

function Field({ label, htmlFor, children }: { label: string; htmlFor: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <label htmlFor={htmlFor} className="text-xs font-semibold uppercase tracking-wider text-[#b9a89a]">
        {label}
      </label>
      {children}
    </div>
  );
}

type Secret = { heading: string; email: string; password: string };

function UserPanel({
  mode,
  user,
  families,
  currentUserId,
  onClose,
  onChanged,
}: {
  mode: "create" | "edit";
  user?: UserRow;
  families: FamilyRow[];
  currentUserId: string;
  onClose: () => void;
  onChanged: () => void;
}) {
  const isSelf = !!user && user.id === currentUserId;
  const [firstName, setFirstName] = useState(user?.firstName ?? "");
  const [lastName, setLastName] = useState(user?.lastName ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [familyId, setFamilyId] = useState(user?.familyGroupId ?? families[0]?.id ?? NEW_FAMILY);
  const [newFamily, setNewFamily] = useState("");
  const [isAdmin, setIsAdmin] = useState(user?.isAdmin ?? false);
  const [isActive, setIsActive] = useState(user?.isActive ?? true);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const familyPayload =
    familyId === NEW_FAMILY ? { newFamilyName: newFamily } : { familyGroupId: familyId };

  /** Runs a server action, shows its error inline and keeps the panel in a sane state. */
  async function run<T extends { ok: boolean }>(name: string, action: () => Promise<T>): Promise<T | null> {
    setBusy(name);
    setError(null);
    try {
      return await action();
    } catch {
      setError("Something went wrong. You may have lost your admin access.");
      return null;
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    if (mode === "create") {
      const res = await run("save", () =>
        createUser({ firstName, lastName, email, isAdmin, password, ...familyPayload })
      );
      if (!res) return;
      if (!res.ok) return setError(res.error);
      toast.success(`${fullName(res.user)} added`);
      setSecret({ heading: "Account created", email: res.user.email, password: res.password });
      onChanged();
      return;
    }
    if (!user) return;
    const res = await run("save", () =>
      updateUser(user.id, { firstName, lastName, email, isAdmin, isActive, ...familyPayload })
    );
    if (!res) return;
    if (!res.ok) return setError(res.error);
    toast.success("Saved");
    onChanged();
    onClose();
  }

  async function resetPassword() {
    if (!user) return;
    const res = await run("reset", () => resetUserPassword(user.id));
    if (!res) return;
    if (!res.ok) return setError(res.error);
    setSecret({ heading: "New password set", email: user.email, password: res.password });
    toast.success("Password reset");
    onChanged();
  }

  async function emailLink() {
    if (!user) return;
    const res = await run("link", () => sendResetLink(user.id, window.location.origin));
    if (!res) return;
    if (!res.ok) return setError(res.error);
    toast.success(`Reset link sent to ${user.email}`);
  }

  async function clearWishlist() {
    if (!user) return;
    const res = await run("clear", () => clearUserWishlist(user.id));
    setConfirmClear(false);
    if (!res) return;
    if (!res.ok) return setError(res.error);
    toast.success(`${user.firstName}'s wishlist cleared`);
    onChanged();
  }

  async function remove() {
    if (!user) return;
    const res = await run("delete", () => deleteUser(user.id));
    if (!res) return;
    if (!res.ok) {
      setConfirmDelete(false);
      return setError(res.error);
    }
    toast.success(`${fullName(user)} deleted`);
    onChanged();
    onClose();
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Copied");
    } catch {
      toast.warning("Copy failed, select the text instead");
    }
  }

  const title = mode === "create" ? "Add user" : user ? fullName(user) : "User";

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-black/60"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        role="dialog"
        aria-label={title}
        className="h-full w-full max-w-md space-y-5 overflow-y-auto border-l border-white/10 bg-[#1a0a0d] p-6"
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#e82f30]">
              {mode === "create" ? "New account" : "Edit user"}
            </p>
            <h2 className="text-2xl">{title}</h2>
          </div>
          <Button size="sm" variant="ghost" onPress={onClose} aria-label="Close">
            ✕
          </Button>
        </div>

        {secret && (
          <div className="space-y-2 rounded-xl border border-[#ffc15a]/40 bg-[#ffc15a]/10 p-4">
            <p className="text-sm font-semibold text-[#ffc15a]">{secret.heading}</p>
            <p className={adminMuted + " text-xs"}>
              Share this with {secret.email}. It is shown only now and is not stored in readable form.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 select-all rounded-lg bg-black/40 px-3 py-2 font-mono text-sm">
                {secret.password}
              </code>
              <Button size="sm" variant="outline" onPress={() => copy(secret.password)}>
                Copy
              </Button>
            </div>
            <div className="flex gap-2 pt-1">
              <Button size="sm" variant="ghost" onPress={() => setSecret(null)}>
                Hide
              </Button>
              {mode === "create" && (
                <Button size="sm" variant="ghost" onPress={onClose}>
                  Done
                </Button>
              )}
            </div>
          </div>
        )}

        {!(mode === "create" && secret) && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <div className="grid grid-cols-2 gap-3">
              <Field label="First name" htmlFor="u-first">
                <input id="u-first" className={adminInput} value={firstName} onChange={(e) => setFirstName(e.target.value)} required />
              </Field>
              <Field label="Last name" htmlFor="u-last">
                <input id="u-last" className={adminInput} value={lastName} onChange={(e) => setLastName(e.target.value)} required />
              </Field>
            </div>
            <Field label="Email" htmlFor="u-email">
              <input id="u-email" type="email" className={adminInput} value={email} onChange={(e) => setEmail(e.target.value)} required />
            </Field>
            <Field label="Family" htmlFor="u-family">
              <select id="u-family" className={adminInput} value={familyId} onChange={(e) => setFamilyId(e.target.value)}>
                {families.map((f) => (
                  <option className={adminOption} key={f.id} value={f.id}>
                    {f.displayName}
                  </option>
                ))}
                <option className={adminOption} value={NEW_FAMILY}>+ New family…</option>
              </select>
            </Field>
            {familyId === NEW_FAMILY && (
              <Field label="New family name" htmlFor="u-newfamily">
                <input
                  id="u-newfamily"
                  className={adminInput}
                  value={newFamily}
                  onChange={(e) => setNewFamily(e.target.value)}
                  placeholder="e.g. Kovacs Clan"
                  required
                />
              </Field>
            )}
            {mode === "create" && (
              <Field label="Password (optional)" htmlFor="u-password">
                <input
                  id="u-password"
                  className={adminInput}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Leave empty to generate one"
                  autoComplete="off"
                />
              </Field>
            )}

            <div className="space-y-2">
              <Checkbox isSelected={isAdmin} isDisabled={isSelf} onChange={(v: boolean) => setIsAdmin(v)}>
                <Checkbox.Content>
                  <Checkbox.Control>
                    <Checkbox.Indicator />
                  </Checkbox.Control>
                  <span className="text-sm">Admin (can use this admin area)</span>
                </Checkbox.Content>
              </Checkbox>
              {mode === "edit" && (
                <Checkbox isSelected={isActive} isDisabled={isSelf} onChange={(v: boolean) => setIsActive(v)}>
                  <Checkbox.Content>
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    <span className="text-sm">Active (can log in and take part in draws)</span>
                  </Checkbox.Content>
                </Checkbox>
              )}
              {isSelf && <p className={adminMuted + " text-xs"}>This is you, so these two can&apos;t be changed here.</p>}
            </div>

            {error && (
              <p role="alert" className="rounded-lg bg-[#e82f30]/15 px-3 py-2 text-sm text-[#ff9a9b]">
                {error}
              </p>
            )}

            <div className="flex gap-2">
              <Button type="submit" variant="primary" isPending={busy === "save"}>
                {mode === "create" ? "Create user" : "Save changes"}
              </Button>
              <Button variant="ghost" onPress={onClose}>
                Cancel
              </Button>
            </div>
          </form>
        )}

        {mode === "edit" && user && (
          <div className="space-y-4 border-t border-white/10 pt-5">
            <div className={adminMuted + " space-y-0.5 text-xs"}>
              <p>
                Created {user.createdAt.slice(0, 10)} · Last seen {user.lastSeenAt ? user.lastSeenAt.slice(0, 10) : "never"}
              </p>
              <p>
                Data {user.dataConfirmedAt ? `confirmed ${user.dataConfirmedAt.slice(0, 10)}` : "not confirmed"} · Wishlist{" "}
                {user.hasWishlist ? "saved" : "empty"}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#b9a89a]">Password</p>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" variant="outline" isPending={busy === "reset"} onPress={resetPassword}>
                  Set a new password
                </Button>
                <Button size="sm" variant="outline" isPending={busy === "link"} onPress={emailLink}>
                  Email a reset link
                </Button>
              </div>
              <p className={adminMuted + " text-xs"}>
                A new password signs the person out everywhere. The reset link goes to {user.email}.
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#b9a89a]">Wishlist</p>
              {!user.hasWishlist ? (
                <p className={adminMuted + " text-xs"}>{user.firstName} has no saved wishlist.</p>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/admin/wishlists/${user.id}`}
                    className="rounded-xl border border-white/20 px-3 py-1.5 text-sm hover:border-white/40"
                  >
                    View wishlist
                  </Link>
                  {confirmClear ? (
                    <>
                      <Button size="sm" variant="danger" isPending={busy === "clear"} onPress={clearWishlist}>
                        Yes, clear {user.firstName}&apos;s wishlist
                      </Button>
                      <Button size="sm" variant="ghost" onPress={() => setConfirmClear(false)}>
                        Keep
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" variant="danger-soft" onPress={() => setConfirmClear(true)}>
                      Clear wishlist
                    </Button>
                  )}
                </div>
              )}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#b9a89a]">Danger zone</p>
              {isSelf ? (
                <p className={adminMuted + " text-xs"}>You can&apos;t delete yourself.</p>
              ) : user.hasDrawHistory ? (
                <p className={adminMuted + " text-xs"}>
                  {user.firstName} appears in past draws, so they can&apos;t be deleted. Untick Active to remove them
                  from future draws and block their login.
                </p>
              ) : confirmDelete ? (
                <div className="flex items-center gap-2">
                  <Button size="sm" variant="danger" isPending={busy === "delete"} onPress={remove}>
                    Yes, delete {user.firstName}
                  </Button>
                  <Button size="sm" variant="ghost" onPress={() => setConfirmDelete(false)}>
                    Keep
                  </Button>
                </div>
              ) : (
                <Button size="sm" variant="danger-soft" onPress={() => setConfirmDelete(true)}>
                  Delete user
                </Button>
              )}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
