import { useEditor } from "@/store/editorStore";

type View = { x: number; y: number; zoom: number };

const DURATION_MS = 400;
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
let running: number | null = null;

/**
 * Moves the canvas view to `target`: a smooth glide when the "Animations" setting is on (and the system does not ask
 * for reduced motion), otherwise at once. A new call replaces a glide in progress; the glide also stops as soon as
 * the view is changed by something else (the user panning or zooming).
 */
export function animateView(target: Partial<View>) {
  const st = useEditor.getState();
  if (running !== null) cancelAnimationFrame(running);
  running = null;
  const from = { ...st.view };
  const to = { ...from, ...target };
  const reduced = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!st.settings.animations || reduced || typeof requestAnimationFrame !== "function") return st.setView(to);

  const start = performance.now();
  let last = from;
  const step = (now: number) => {
    const cur = useEditor.getState().view;
    if (cur.x !== last.x || cur.y !== last.y || cur.zoom !== last.zoom) { running = null; return; } // taken over
    const k = easeOutCubic(Math.min(1, (now - start) / DURATION_MS));
    last = { x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, zoom: from.zoom + (to.zoom - from.zoom) * k };
    useEditor.getState().setView(last);
    running = k < 1 ? requestAnimationFrame(step) : null;
  };
  running = requestAnimationFrame(step);
}
