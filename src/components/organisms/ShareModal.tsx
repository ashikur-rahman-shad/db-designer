"use client";
import { useEffect, useMemo, useState } from "react";
import { describeEntries, type AccessLevel, type AclEntry, type NodeType, type SharingInfo, type UserGroup, type UserSummary } from "@/domain/access";
import { Button } from "../atoms/Button";
import { SelectInput } from "../atoms/SelectInput";
import { Modal } from "../molecules/Modal";

type Wide = "none" | AccessLevel;
interface Directory { users: UserSummary[]; groups: UserGroup[] }

/**
 * Who may open a folder or design. Either it follows the folder it is in, or it has settings of its own: access for
 * anyone with the link (public), for every logged-in user, and for chosen users and groups — each view or edit. With
 * nothing granted it is private. The owner can always do everything.
 */
export function ShareModal({
  nodeType, id, name, href, onClose, onSaved,
}: {
  nodeType: NodeType;
  id: string;
  name: string;
  /** The item's address, for "Copy link". */
  href: string;
  onClose: () => void;
  onSaved?: (info: SharingInfo) => void;
}) {
  const [info, setInfo] = useState<SharingInfo | null>(null);
  const [dir, setDir] = useState<Directory>({ users: [], groups: [] });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  /** Settings of its own (true) or inherit from the folder (false). */
  const [own, setOwn] = useState(false);
  const [entries, setEntries] = useState<AclEntry[]>([]);
  const [pick, setPick] = useState("");
  const [pickLevel, setPickLevel] = useState<AccessLevel>("view");

  useEffect(() => {
    const url = `/api/sharing/${nodeType}/${encodeURIComponent(id)}`;
    Promise.all([
      fetch(url).then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => null))?.error ?? r.statusText); return r.json() as Promise<SharingInfo>; }),
      fetch("/api/directory").then((r) => (r.ok ? r.json() as Promise<Directory> : { users: [], groups: [] })),
    ]).then(([i, d]) => {
      setInfo(i);
      setDir(d);
      setOwn(i.own !== null);
      setEntries(i.own ?? i.inherited);
    }).catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [nodeType, id]);

  const wide = (t: "public" | "registered"): Wide => entries.find((e) => e.subjectType === t)?.level ?? "none";
  const setWide = (t: "public" | "registered", v: Wide) =>
    setEntries((list) => [...list.filter((e) => e.subjectType !== t), ...(v === "none" ? [] : [{ subjectType: t, subjectId: 0, level: v }])]);
  const custom = entries.filter((e) => e.subjectType === "user" || e.subjectType === "group");
  const label = (e: AclEntry) => {
    if (e.subjectType === "user") { const u = dir.users.find((x) => x.id === e.subjectId); return u ? `${u.name} (${u.email})` : `User #${e.subjectId}`; }
    const g = dir.groups.find((x) => x.id === e.subjectId);
    return g ? `Group: ${g.name}` : `Group #${e.subjectId}`;
  };
  const candidates = useMemo(() => ({
    users: dir.users.filter((u) => u.id !== info?.ownerId && !custom.some((e) => e.subjectType === "user" && e.subjectId === u.id)),
    groups: dir.groups.filter((g) => !custom.some((e) => e.subjectType === "group" && e.subjectId === g.id)),
  }), [dir, custom, info]);

  const add = () => {
    const [t, n] = pick.split(":");
    if ((t !== "user" && t !== "group") || !n) return;
    setEntries((list) => [...list, { subjectType: t, subjectId: Number(n), level: pickLevel }]);
    setPick("");
  };
  const setLevel = (e: AclEntry, level: AccessLevel) => setEntries((list) => list.map((x) => (x === e ? { ...x, level } : x)));
  const removeEntry = (e: AclEntry) => setEntries((list) => list.filter((x) => x !== e));

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(`/api/sharing/${nodeType}/${encodeURIComponent(id)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ own: own ? entries : null }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? res.statusText);
      onSaved?.(await res.json());
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const copy = () => {
    const url = `${window.location.origin}${href}`;
    navigator.clipboard?.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1500); }, () => prompt("Copy this link:", url));
  };

  const what = nodeType === "folder" ? "folder" : "design";
  const inheritedText = info
    ? info.inheritedFrom
      ? <>Follows the folder <b>“{info.inheritedFrom.name}”</b>: {describeEntries(info.inherited).toLowerCase()}.</>
      : <>It is at the top of the files, so it is <b>private</b> (only the owner).</>
    : null;

  return (
    <Modal
      title={`Share “${name}”`}
      onClose={onClose}
      width="max-w-xl"
      footer={<><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={busy || !info} onClick={save}>Save</Button></>}
    >
      {error && <p className="mb-3 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {!info ? (
        !error && <p className="text-sm text-slate-500">Loading…</p>
      ) : (
        <div className="space-y-4 text-sm">
          <div className="flex items-center gap-2">
            <code className="min-w-0 flex-1 truncate rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs text-slate-600">{href}</code>
            <Button size="sm" onClick={copy}>{copied ? "Copied ✓" : "Copy link"}</Button>
          </div>

          <fieldset className="space-y-2">
            <legend className="mb-1 font-semibold text-slate-800">Who can open this {what}</legend>
            <label className="flex cursor-pointer items-start gap-2">
              <input type="radio" name="share-mode" className="mt-1 accent-blue-600" checked={!own} onChange={() => { setOwn(false); setEntries(info.inherited); }} />
              <span>
                <span className="font-medium">Same as {info.inheritedFrom ? "its folder" : "the default"}</span>
                <span className="block text-xs text-slate-500">{inheritedText}</span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-2">
              <input type="radio" name="share-mode" className="mt-1 accent-blue-600" checked={own} onChange={() => setOwn(true)} />
              <span>
                <span className="font-medium">Its own settings</span>
                <span className="block text-xs text-slate-500">
                  {nodeType === "folder" ? "Applies to everything inside that has no settings of its own." : "Only this design."}
                </span>
              </span>
            </label>
          </fieldset>

          <div className={own ? "" : "pointer-events-none opacity-50"} aria-disabled={!own}>
            <div className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 rounded-md border border-slate-200 p-3">
              <span>
                <b className="font-medium">Anyone with the link</b>
                <span className="block text-xs text-slate-500">Public — no login needed</span>
              </span>
              <WideSelect value={wide("public")} onChange={(v) => setWide("public", v)} disabled={!own} />
              <span>
                <b className="font-medium">Any logged-in user</b>
                <span className="block text-xs text-slate-500">Everyone with an account</span>
              </span>
              <WideSelect value={wide("registered")} onChange={(v) => setWide("registered", v)} disabled={!own} />
            </div>

            <div className="mt-3">
              <p className="mb-1 font-medium text-slate-800">People and groups</p>
              {custom.length === 0 ? (
                <p className="text-xs text-slate-500">No one added.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-md border border-slate-200">
                  {custom.map((e) => (
                    <li key={`${e.subjectType}:${e.subjectId}`} className="flex items-center gap-2 px-3 py-1.5">
                      <span className="min-w-0 flex-1 truncate">{label(e)}</span>
                      <SelectInput className="w-auto" value={e.level} onChange={(ev) => setLevel(e, ev.target.value as AccessLevel)} disabled={!own} aria-label="Access">
                        <option value="view">Can view</option>
                        <option value="edit">Can edit</option>
                      </SelectInput>
                      <Button size="sm" variant="ghost" onClick={() => removeEntry(e)} disabled={!own} aria-label={`Remove ${label(e)}`}>✕</Button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-2 flex items-center gap-2">
                <SelectInput value={pick} onChange={(e) => setPick(e.target.value)} disabled={!own} aria-label="Add a user or group">
                  <option value="">Add a user or group…</option>
                  {candidates.users.length > 0 && (
                    <optgroup label="Users">
                      {candidates.users.map((u) => <option key={u.id} value={`user:${u.id}`}>{u.name} ({u.email})</option>)}
                    </optgroup>
                  )}
                  {candidates.groups.length > 0 && (
                    <optgroup label="Groups">
                      {candidates.groups.map((g) => <option key={g.id} value={`group:${g.id}`}>{g.name}</option>)}
                    </optgroup>
                  )}
                </SelectInput>
                <SelectInput className="w-auto" value={pickLevel} onChange={(e) => setPickLevel(e.target.value as AccessLevel)} disabled={!own} aria-label="Access to give">
                  <option value="view">Can view</option>
                  <option value="edit">Can edit</option>
                </SelectInput>
                <Button size="sm" onClick={add} disabled={!own || !pick}>Add</Button>
              </div>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              Now: <b>{describeEntries(entries)}</b>. The owner can always open, edit, share and delete it.
            </p>
          </div>
        </div>
      )}
    </Modal>
  );
}

function WideSelect({ value, onChange, disabled }: { value: Wide; onChange: (v: Wide) => void; disabled?: boolean }) {
  return (
    <SelectInput className="w-auto" value={value} onChange={(e) => onChange(e.target.value as Wide)} disabled={disabled}>
      <option value="none">No access</option>
      <option value="view">Can view</option>
      <option value="edit">Can edit</option>
    </SelectInput>
  );
}
