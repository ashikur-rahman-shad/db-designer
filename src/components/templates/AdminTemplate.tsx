"use client";
import Link from "next/link";
import { useState } from "react";
import type { UserGroup } from "@/domain/access";
import { Button } from "../atoms/Button";
import { TextArea } from "../atoms/TextArea";
import { TextInput } from "../atoms/TextInput";
import { Field } from "../molecules/Field";
import { Modal } from "../molecules/Modal";

export interface AdminUser { id: number; name: string; email: string; createdAt: string; groupIds: number[] }

type Dialog =
  | { kind: "newUser" }
  | { kind: "password"; user: AdminUser }
  | { kind: "userGroups"; user: AdminUser }
  | { kind: "group"; group: UserGroup | null }
  | null;

const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
async function call<T = unknown>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? res.statusText);
  return (res.status === 204 ? null : await res.json()) as T;
}

/** Super admin: users (create, new password, groups, delete) and user groups (create, edit, members, delete). */
export function AdminTemplate({ initialUsers, initialGroups }: { initialUsers: AdminUser[]; initialGroups: UserGroup[] }) {
  const [users, setUsers] = useState(initialUsers);
  const [groups, setGroups] = useState(initialGroups);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  // Dialog fields.
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [description, setDescription] = useState("");
  const [picked, setPicked] = useState<Set<number>>(new Set());

  const reload = async () => {
    const [u, g] = await Promise.all([call<AdminUser[]>("/api/admin/users"), call<UserGroup[]>("/api/admin/groups")]);
    setUsers(u);
    setGroups(g);
  };
  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError("");
    try { await fn(); setDialog(null); await reload(); } catch (e) { setError(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const open = (d: NonNullable<Dialog>) => {
    setError("");
    setName(d.kind === "group" ? d.group?.name ?? "" : "");
    setEmail("");
    setPassword("");
    setDescription(d.kind === "group" ? d.group?.description ?? "" : "");
    setPicked(new Set(d.kind === "group" ? d.group?.memberIds ?? [] : d.kind === "userGroups" ? d.user.groupIds : []));
    setDialog(d);
  };
  const toggle = (id: number) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const groupName = (id: number) => groups.find((g) => g.id === id)?.name ?? `#${id}`;

  const removeUser = (u: AdminUser) => {
    if (!confirm(`Delete ${u.name} (${u.email})?\n\nTheir folders and designs are kept and pass to you, the super admin.`)) return;
    void run(() => call(`/api/admin/users/${u.id}`, { method: "DELETE" }));
  };
  const removeGroup = (g: UserGroup) => {
    if (!confirm(`Delete the group “${g.name}”? Everything shared with the group stops being shared with its members.`)) return;
    void run(() => call(`/api/admin/groups/${g.id}`, { method: "DELETE" }));
  };

  return (
    <div className="space-y-8">
      {error && !dialog && <p role="alert" className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <section>
        <div className="mb-3 flex items-center gap-3">
          <h2 className="text-lg font-semibold">Users <span className="text-sm font-normal text-slate-500">({users.length})</span></h2>
          <Button size="sm" variant="primary" className="ml-auto" onClick={() => open({ kind: "newUser" })}>+ New user</Button>
        </div>
        <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr><th className="px-3 py-2">Id</th><th className="px-3 py-2">Name</th><th className="px-3 py-2">Email</th><th className="px-3 py-2">Groups</th><th className="px-3 py-2 text-right">Actions</th></tr>
            </thead>
            <tbody>
              {users.length === 0 && <tr><td colSpan={5} className="px-3 py-6 text-center text-slate-500">No users have signed up yet.</td></tr>}
              {users.map((u) => (
                <tr key={u.id} className="border-t border-slate-100">
                  <td className="px-3 py-2 tabular-nums text-slate-500">{u.id}</td>
                  <td className="px-3 py-2 font-medium">{u.name}</td>
                  <td className="px-3 py-2 text-slate-600">{u.email}</td>
                  <td className="px-3 py-2">
                    <div className="flex flex-wrap gap-1">
                      {u.groupIds.length === 0 && <span className="text-xs text-slate-400">—</span>}
                      {u.groupIds.map((g) => <span key={g} className="rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-800">{groupName(g)}</span>)}
                    </div>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <Link href={`/files/${u.id}`} className="mr-1 rounded px-2 py-1 text-xs text-slate-600 hover:bg-slate-100">Files</Link>
                    <Button size="sm" variant="ghost" onClick={() => open({ kind: "userGroups", user: u })}>Groups…</Button>
                    <Button size="sm" variant="ghost" onClick={() => open({ kind: "password", user: u })}>Set password…</Button>
                    <Button size="sm" variant="danger" onClick={() => removeUser(u)}>Delete</Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <div className="mb-3 flex items-center gap-3">
          <h2 className="text-lg font-semibold">Groups <span className="text-sm font-normal text-slate-500">({groups.length})</span></h2>
          <Button size="sm" variant="primary" className="ml-auto" onClick={() => open({ kind: "group", group: null })}>+ New group</Button>
        </div>
        <p className="mb-3 text-sm text-slate-500">Only you can put people in groups. Owners can then share folders and designs with a whole group.</p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {groups.length === 0 && <p className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500 sm:col-span-2 lg:col-span-3">No groups yet.</p>}
          {groups.map((g) => (
            <div key={g.id} className="flex flex-col rounded-lg border border-slate-200 bg-white p-4">
              <p className="font-semibold">{g.name}</p>
              {g.description && <p className="mt-0.5 text-sm text-slate-600">{g.description}</p>}
              <p className="mt-2 text-xs text-slate-500">
                {g.memberIds.length ? g.memberIds.map((id) => users.find((u) => u.id === id)?.name ?? `#${id}`).join(", ") : "No members"}
              </p>
              <div className="mt-3 flex gap-2">
                <Button size="sm" onClick={() => open({ kind: "group", group: g })}>Edit & members…</Button>
                <Button size="sm" variant="danger" onClick={() => removeGroup(g)}>Delete</Button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {dialog && (
        <Modal
          title={dialog.kind === "newUser" ? "New user" : dialog.kind === "password" ? `New password for ${dialog.user.name}`
            : dialog.kind === "userGroups" ? `Groups of ${dialog.user.name}` : dialog.group ? `Edit group “${dialog.group.name}”` : "New group"}
          onClose={() => setDialog(null)}
          footer={<>
            <Button onClick={() => setDialog(null)}>Cancel</Button>
            <Button
              variant="primary"
              disabled={busy}
              onClick={() => void run(() => {
                if (dialog.kind === "newUser") return call("/api/admin/users", json("POST", { name, email, password }));
                if (dialog.kind === "password") return call(`/api/admin/users/${dialog.user.id}`, json("PATCH", { password }));
                if (dialog.kind === "userGroups") return call(`/api/admin/users/${dialog.user.id}`, json("PATCH", { groupIds: [...picked] }));
                const body = { name, description, memberIds: [...picked] };
                return dialog.group ? call(`/api/admin/groups/${dialog.group.id}`, json("PATCH", body)) : call("/api/admin/groups", json("POST", body));
              })}
            >
              Save
            </Button>
          </>}
        >
          {error && <p role="alert" className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
          {dialog.kind === "newUser" && (
            <div className="space-y-3">
              <Field label="Name"><TextInput value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
              <Field label="Email"><TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
              <Field label="Password (at least 8 characters)"><TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" /></Field>
            </div>
          )}
          {dialog.kind === "password" && (
            <div className="space-y-2">
              <Field label="New password (at least 8 characters)"><TextInput type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" autoFocus /></Field>
              <p className="text-xs text-slate-500">{dialog.user.name} is logged out everywhere and logs in with the new password.</p>
            </div>
          )}
          {dialog.kind === "group" && (
            <div className="space-y-3">
              <Field label="Group name"><TextInput value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
              <Field label="Description (optional)"><TextArea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} /></Field>
            </div>
          )}
          {(dialog.kind === "group" || dialog.kind === "userGroups") && (
            <fieldset className="mt-3">
              <legend className="mb-1 text-sm font-medium">{dialog.kind === "group" ? "Members" : "Member of"}</legend>
              <div className="scroll-thin max-h-64 space-y-1 overflow-y-auto rounded-md border border-slate-200 p-2">
                {(dialog.kind === "group" ? users.map((u) => ({ id: u.id, label: `${u.name} (${u.email})` })) : groups.map((g) => ({ id: g.id, label: g.name }))).map((o) => (
                  <label key={o.id} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-slate-50">
                    <input type="checkbox" className="accent-blue-600" checked={picked.has(o.id)} onChange={() => toggle(o.id)} />
                    {o.label}
                  </label>
                ))}
                {(dialog.kind === "group" ? users : groups).length === 0 && <p className="text-xs text-slate-500">{dialog.kind === "group" ? "No users yet." : "No groups yet."}</p>}
              </div>
            </fieldset>
          )}
        </Modal>
      )}
    </div>
  );
}
