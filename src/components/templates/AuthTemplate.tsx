"use client";
import Link from "next/link";
import { useState } from "react";
import { Button } from "../atoms/Button";
import { TextInput } from "../atoms/TextInput";
import { Field } from "../molecules/Field";

/** The login and sign-up pages (one form; sign-up adds the name). No email verification. */
export function AuthTemplate({ mode, next }: { mode: "login" | "signup"; /** Local page to go to afterwards. */ next: string }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const signup = mode === "signup";
  const q = next !== "/" ? `?next=${encodeURIComponent(next)}` : "";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (signup && password !== confirm) { setError("The passwords do not match."); return; }
    setBusy(true);
    setError("");
    try {
      const res = await fetch(signup ? "/api/auth/signup" : "/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(signup ? { name, email, password } : { email, password }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? res.statusText);
      // A full load, so every page renders for the new session.
      window.location.href = next;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <form onSubmit={submit} className="w-full max-w-sm rounded-xl border border-slate-200 bg-white p-8 shadow-sm">
        <p className="mb-1 text-sm font-bold text-slate-500">DB Designer</p>
        <h1 className="mb-6 text-2xl font-semibold text-slate-900">{signup ? "Create an account" : "Log in"}</h1>
        {error && <p role="alert" className="mb-4 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="space-y-4">
          {signup && (
            <Field label="Name">
              <TextInput value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" required autoFocus />
            </Field>
          )}
          <Field label="Email">
            <TextInput type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required autoFocus={!signup} />
          </Field>
          <Field label="Password">
            <TextInput
              type="password" value={password} onChange={(e) => setPassword(e.target.value)} required
              autoComplete={signup ? "new-password" : "current-password"} minLength={signup ? 8 : undefined}
            />
          </Field>
          {signup && (
            <Field label="Confirm password">
              <TextInput type="password" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="new-password" required minLength={8} />
            </Field>
          )}
        </div>
        {signup && <p className="mt-2 text-xs text-slate-500">At least 8 characters.</p>}
        <Button type="submit" variant="primary" className="mt-6 w-full" disabled={busy}>
          {busy ? "Please wait…" : signup ? "Create account" : "Log in"}
        </Button>
        <p className="mt-6 text-center text-sm text-slate-600">
          {signup
            ? <>Already have an account? <Link href={`/login${q}`} className="text-blue-600 hover:underline">Log in</Link></>
            : <>No account yet? <Link href={`/signup${q}`} className="text-blue-600 hover:underline">Sign up</Link></>}
        </p>
      </form>
    </main>
  );
}
