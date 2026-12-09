"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SessionUser } from "@/domain/access";
import { MenuDropdown } from "../molecules/MenuDropdown";
import { ThemeToggle } from "../molecules/ThemeToggle";

/** Logs out and goes to the login page (a full load, so no page keeps the old user's data). */
export async function logout() {
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
  window.location.href = "/login";
}

/**
 * The account menu at the right of the top bars: a circle with the user's initial. Opening it shows who is logged in,
 * the day / night / system theme switch, and links to your files, what is shared with you, your account, the admin page
 * (super admin) and logging out. Visitors without a session get the theme switch and "Log in" / "Sign up" instead.
 */
export function UserMenu({ user }: { user: SessionUser | null }) {
  // Logging in comes back to this page.
  const pathname = usePathname();
  if (!user) {
    const q = pathname && pathname !== "/" ? `?next=${encodeURIComponent(pathname)}` : "";
    return (
      <div className="flex shrink-0 items-center gap-1">
        <ThemeToggle className="mr-1 hidden md:flex" />
        <Link href={`/login${q}`} className="rounded px-2 py-1 text-sm text-slate-700 hover:bg-slate-100">Log in</Link>
        <Link href={`/signup${q}`} className="rounded-md bg-blue-600 px-2.5 py-1 text-sm font-medium text-white hover:bg-blue-700">Sign up</Link>
      </div>
    );
  }
  const go = (href: string) => () => { window.location.href = href; };
  return (
    <MenuDropdown
      align="right"
      title={`${user.name} (${user.email})`}
      ariaLabel="Account menu"
      buttonClassName="flex shrink-0 items-center rounded-full p-0.5"
      label={
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-blue-600 text-xs font-semibold text-white" aria-hidden>
          {user.name.trim().charAt(0).toUpperCase() || "?"}
        </span>
      }
      header={
        <div className="mb-1 border-b border-slate-200 px-3 pb-2 pt-1.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white" aria-hidden>
              {user.name.trim().charAt(0).toUpperCase() || "?"}
            </span>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-slate-900">
                <span className="truncate">{user.name}</span>
                {user.isAdmin && <span className="shrink-0 rounded bg-amber-100 px-1 text-[10px] font-semibold uppercase text-amber-800">Admin</span>}
              </p>
              <p className="truncate text-xs text-slate-500">{user.email}</p>
            </div>
          </div>
          <div className="mt-2.5 flex items-center justify-between gap-3">
            <span className="text-xs text-slate-500">Theme</span>
            <ThemeToggle className="flex" />
          </div>
        </div>
      }
      entries={[
        { label: "My files", onClick: go(`/files/${user.id}`) },
        { label: "Shared with me", onClick: go("/shared") },
        { type: "separator" },
        { label: "Account & password…", onClick: go("/account") },
        ...(user.isAdmin ? [{ label: "Admin: users & groups…", onClick: go("/admin") }] : []),
        { type: "separator" as const },
        { label: "Log out", onClick: () => void logout() },
      ]}
    />
  );
}
