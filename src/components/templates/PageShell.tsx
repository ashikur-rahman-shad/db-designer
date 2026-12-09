import Link from "next/link";
import type { ReactNode } from "react";
import type { SessionUser } from "@/domain/access";
import { UserMenu } from "../organisms/UserMenu";

/** Top bar + centred content, for the account, admin and "shared with me" pages. */
export function PageShell({ user, title, children }: { user: SessionUser | null; title: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="flex h-11 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3">
        <Link href="/" className="mr-2 text-sm font-bold">DB Designer</Link>
        {user && <Link href={`/files/${user.id}`} className="rounded px-2 py-1 text-sm text-slate-600 hover:bg-slate-100">My files</Link>}
        {user && <Link href="/shared" className="rounded px-2 py-1 text-sm text-slate-600 hover:bg-slate-100">Shared with me</Link>}
        {user?.isAdmin && <Link href="/admin" className="rounded px-2 py-1 text-sm text-slate-600 hover:bg-slate-100">Admin</Link>}
        <div className="ml-auto" />
        <UserMenu user={user} />
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        <h1 className="mb-6 text-2xl font-bold text-slate-900">{title}</h1>
        {children}
      </main>
    </div>
  );
}
