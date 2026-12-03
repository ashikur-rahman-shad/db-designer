import { Fragment, type ReactNode } from "react";
import { nameParts } from "@/lib/friendlyNames";

/**
 * A name with break opportunities at its seams: after `_ - . / :` and at camelCase humps. `<wbr>` only *offers* the
 * browser a place to break, so a name wraps at its parts (`duplicate_check_` / `reference`) and never in the middle
 * of a word — unlike `break-all`, which would give `mat` / `ch`.
 */
export function smartBreak(name: string): ReactNode {
  const parts = nameParts(name);
  return parts.length < 2 ? name : parts.map((p, i) => <Fragment key={i}>{i > 0 && <wbr />}{p}</Fragment>);
}

/**
 * A column name as it is *shown* anywhere in the app: it wraps at its seams (see `smartBreak`), at a space when it
 * has one ("friendly names"), and only breaks a word when that word alone is wider than the line.
 *
 * `title` is left to the caller: what the tooltip should say depends on the place (the real name, the type, the
 * description …).
 */
export function ColumnName({ name, className = "" }: { name: string; className?: string }) {
  return <span className={`[overflow-wrap:break-word] ${className}`}>{smartBreak(name)}</span>;
}
