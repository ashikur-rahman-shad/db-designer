"use client";
import { MIN_REGION_POINTS, polygonArea, regionBbox, regionLabelLayout, regionPaint, regionPath } from "@/domain/region";
import type { Region } from "@/domain/types";
import { useEditor } from "@/store/editorStore";
import { Button } from "../atoms/Button";
import { Checkbox } from "../atoms/Checkbox";
import { TextArea } from "../atoms/TextArea";
import { TextInput } from "../atoms/TextInput";
import { ColorPicker } from "../molecules/ColorPicker";
import { Field } from "../molecules/Field";

/** A small preview of the region's own shape, in the colours the finished region has, so the sliders can be judged. */
function Preview({ region }: { region: Region }) {
  const b = regionBbox(region.points);
  const pad = Math.max(4, region.strokeWidth);
  const paint = regionPaint(region);
  return (
    <svg
      viewBox={`${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2}`}
      className="h-24 w-full rounded border border-slate-200"
      style={{ background: "var(--paper)" }}
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <path d={regionPath(region.points)} fill={paint.fill} stroke={paint.stroke} strokeWidth={region.strokeWidth} strokeLinejoin="round" />
    </svg>
  );
}

function Slider({ label, value, onChange, max = 1, step = 0.01, suffix = "%" }: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  max?: number;
  step?: number;
  suffix?: string;
}) {
  return (
    <Field label={`${label} — ${suffix === "%" ? Math.round(value * 100) : value}${suffix}`}>
      <input
        type="range" min={0} max={max} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-blue-600"
        aria-label={label}
      />
    </Field>
  );
}

/**
 * Properties of a background region: its label and description, the one colour its body and border share, how
 * translucent each of them is, and the paint order within the region layer.
 */
export function RegionPropertiesPanel({ region }: { region: Region }) {
  const st = useEditor.getState();
  const regions = useEditor((s) => s.data.regions);
  const settings = useEditor((s) => s.settings);
  const labelSide = regionLabelLayout(region, { gap: settings.regionLabelGap })?.side ?? null;
  const index = regions.findIndex((r) => r.id === region.id);
  const area = Math.round(polygonArea(region.points));

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <span className="rounded bg-slate-200 px-1.5 py-0.5 text-xs font-semibold text-slate-700">Region</span>
        <span className="h-3.5 w-3.5 rounded-sm border border-slate-300" style={{ background: region.color }} />
        <span className="ml-auto text-xs text-slate-400">
          {region.points.length} corners · {area.toLocaleString()} px²
        </span>
      </div>

      <Preview region={region} />

      <Field label="Label">
        <TextInput
          value={region.label}
          onChange={(e) => st.updateRegion(region.id, { label: e.target.value })}
          placeholder="e.g. Billing domain"
          autoFocus={!region.label}
        />
      </Field>
      <Field label="Description">
        <TextArea
          rows={4}
          value={region.description}
          onChange={(e) => st.updateRegion(region.id, { description: e.target.value })}
          placeholder="What does this area of the diagram stand for?"
        />
        <div className="mt-1.5">
          <Checkbox
            label="Show it on the diagram"
            checked={region.showDescription}
            onChange={(e) => st.updateRegion(region.id, { showDescription: e.target.checked })}
          />
        </div>
        <p className="mt-1 text-xs text-slate-400">
          The label and the description then sit together in a box on the region; on its own, the label floats unboxed.
        </p>
      </Field>

      <Field label="Colour (body and border)">
        <ColorPicker value={region.color} onChange={(color) => st.updateRegion(region.id, { color })} />
      </Field>
      <Slider label="Body strength" value={region.fillOpacity} onChange={(fillOpacity) => st.updateRegion(region.id, { fillOpacity })} />
      <Slider label="Border strength" value={region.strokeOpacity} onChange={(strokeOpacity) => st.updateRegion(region.id, { strokeOpacity })} />
      <Slider label="Border width" value={region.strokeWidth} onChange={(strokeWidth) => st.updateRegion(region.id, { strokeWidth })} max={12} step={0.5} suffix=" px" />
      <p className="-mt-1 text-xs text-slate-400">
        How much of the colour the region shows. It is see-through on the canvas while the grid is shown, or while the
        region layer is picked (so you can see what you are drawing over); with the grid off it is drawn solid behind
        the tables, in the same colour the SVG export uses.
      </p>

      <Field label="Label position">
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">
            {!region.labelPos ? "In the middle" : labelSide === "inside" ? "Inside the region" : "On the outline, outside the region"}
          </span>
          <Button
            size="sm" className="ml-auto" disabled={!region.labelPos}
            onClick={() => st.updateRegion(region.id, { labelPos: null })}
            title="Put the label back in the middle of the region"
          >Reset</Button>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Drag the label on the canvas: inside the region it goes wherever you drop it, and dragged out of the region it
          slides along the outline, held clear of the edge.
        </p>
      </Field>

      <Field label={`Paint order (${index + 1} of ${regions.length})`}>
        <div className="flex gap-1">
          <Button size="sm" disabled={index <= 0} onClick={() => st.moveRegionToEnd(region.id, "back")} title="Draw this region behind the others">Send to back</Button>
          <Button size="sm" disabled={index === regions.length - 1} onClick={() => st.moveRegionToEnd(region.id, "front")} title="Draw this region over the others">Bring to front</Button>
        </div>
      </Field>

      <div className="rounded bg-slate-50 px-2 py-1.5 text-xs text-slate-500">
        Drag the region to move it. Drag a dot to move a corner, a square to add one, and double-click a dot to remove it
        (a region keeps at least {MIN_REGION_POINTS} corners).
      </div>

      <div className="border-t border-slate-200 pt-3">
        <Button
          variant="danger" size="sm"
          onClick={() => confirm(`Delete the region${region.label ? ` “${region.label}”` : ""}? The tables inside it are not touched.`) && st.deleteRegion(region.id)}
        >Delete region</Button>
      </div>
    </div>
  );
}
