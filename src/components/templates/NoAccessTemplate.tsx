import Link from "next/link";

/**
 * Shown instead of a folder or design the visitor may not open (e.g. a shared link without permission). Visitors who
 * are not logged in are offered to log in first, since the item may be shared with their account.
 */
export function NoAccessTemplate({ loggedIn, next }: { loggedIn: boolean; /** The page to come back to after logging in. */ next: string }) {
  const q = `?next=${encodeURIComponent(next)}`;
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-100 text-amber-700" aria-hidden>
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <rect x="5" y="11" width="14" height="10" rx="2" />
            <path d="M8 11V7.5a4 4 0 0 1 8 0V11" />
          </svg>
        </div>
        <h1 className="text-xl font-semibold text-slate-900">You don’t have permission to open this</h1>
        <p className="mt-2 text-sm text-slate-600">
          {loggedIn
            ? "This folder or design has not been shared with your account. Ask its owner to share it with you."
            : "This folder or design is not public. If it was shared with you, log in to open it."}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {!loggedIn && (
            <Link href={`/login${q}`} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700">Log in</Link>
          )}
          <Link href="/" className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">Go to the home page</Link>
        </div>
      </div>
    </main>
  );
}
