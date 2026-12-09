"use client";
import { useState } from "react";
import type { SessionUser } from "@/domain/access";
import { Button } from "../atoms/Button";
import { TextInput } from "../atoms/TextInput";
import { Field } from "../molecules/Field";

/** Your account: who you are, and changing your password (the super admin's is in the env). */
export function AccountTemplate({ user }: { user: SessionUser }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (next !== confirm) { setMsg({ ok: false, text: "The new passwords do not match." }); return; }
    setBusy(true);
    setMsg(null);
    const res = await fetch("/api/auth/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ currentPassword: current, newPassword: next }),
    });
    setBusy(false);
    if (res.ok) {
      setCurrent(""); setNext(""); setConfirm("");
      setMsg({ ok: true, text: "Your password was changed. Other devices were logged out." });
    } else {
      setMsg({ ok: false, text: (await res.json().catch(() => null))?.error ?? res.statusText });
    }
  };

  return (
    <div className="grid gap-6 md:grid-cols-2">
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="mb-3 font-semibold">Profile</h2>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
          <dt className="text-slate-500">Name</dt><dd>{user.name}</dd>
          <dt className="text-slate-500">Email</dt><dd>{user.email}</dd>
          <dt className="text-slate-500">User id</dt><dd>{user.id}{user.isAdmin && " (super admin)"}</dd>
        </dl>
      </section>
      <section className="rounded-lg border border-slate-200 bg-white p-5">
        <h2 className="mb-3 font-semibold">Change password</h2>
        {user.isAdmin ? (
          <p className="text-sm text-slate-600">
            The super admin’s login is set in the server’s environment (<code>ADMIN_EMAIL</code>, <code>ADMIN_PASSWORD</code>).
            Change <code>ADMIN_PASSWORD</code> there and restart the server. You can set new passwords for users on the Admin page.
          </p>
        ) : (
          <form onSubmit={submit} className="space-y-3">
            {msg && <p role="status" className={`rounded-md border px-3 py-2 text-sm ${msg.ok ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-red-200 bg-red-50 text-red-700"}`}>{msg.text}</p>}
            <Field label="Current password"><TextInput type="password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required /></Field>
            <Field label="New password (at least 8 characters)"><TextInput type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" minLength={8} required /></Field>
            <Field label="Confirm new password"><TextInput type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" minLength={8} required /></Field>
            <Button type="submit" variant="primary" disabled={busy}>{busy ? "Saving…" : "Change password"}</Button>
          </form>
        )}
      </section>
    </div>
  );
}
