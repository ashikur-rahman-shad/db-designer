import type { DummyAction } from "@/domain/types";
import { ACTION_BADGE } from "../organisms/dummyStyles";

/** A dummy row's action (create / update / delete) as a small coloured tag. */
export function ActionBadge({ action, className = "" }: { action: DummyAction; className?: string }) {
  return (
    <span className={`inline-block rounded px-1 text-[10px] font-semibold uppercase leading-4 tracking-wide ring-1 ring-inset ${ACTION_BADGE[action]} ${className}`}>
      {action}
    </span>
  );
}
