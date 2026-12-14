"use client";

import { useEffect, useState, useRef } from "react";
import { useSession } from "next-auth/react";
import { alertDialog } from "@/components/Dialogs";
import VenueDirectory from "./VenueDirectory";
import VenueSuggestions from "./VenueSuggestions";
import VenueShows from "./VenueShows";
import { VenueLogo, VenueGetInNotes } from "./VenueGetIn";
import NearbyMap from "@/components/NearbyMap"; // near a stop, 14 Dec 2026
import GoogleHotelSearch from "@/components/GoogleHotelSearch"; // find a venue on Google, 14 Dec 2026
import type { PlaceHotel } from "@/lib/googlePlacesCore";
import VenueOneDrive from "./VenueOneDrive";
import VenueOneDriveLinks from "./VenueOneDriveLinks";
import VenueOneDriveSyncAll from "./VenueOneDriveSyncAll";
import { venueMatches } from "@/lib/lookAlikeCore";
import { CONTACT_ROLES, DOC_KINDS, PERFORMANCE_TYPES, PLACE_TYPES, contactIsStale, groupDocs, isPlace } from "@/lib/venueDirectoryCore";

type VenueContact = { id: number; name: string; role: string | null; phone: string | null; email: string | null; notes: string | null; confirmedAt?: string | null; confirmedByName?: string | null };
type TechSpecs = {
  general?: Record<string, string | null>;
  loadIn?: Record<string, string | null>;
  stage?: Record<string, string | null>;
  rigging?: Record<string, string | null>;
  masking?: Record<string, string | null>;
  lighting?: Record<string, string | null>;
  sound?: Record<string, string | null>;
  wardrobe?: Record<string, string | null>;
  dressingRooms?: Record<string, string | null>;
  comms?: Record<string, string | null>;
  healthSafety?: Record<string, string | null>;
};
type VenueDoc = { id: number; name: string; mime: string; kind?: string; createdAt: string; sourceItemId?: string | null; sourceFolder?: string | null; sourceUrl?: string | null; aiReadAt?: string | null; aiResult?: string | null; aiError?: string | null };
// Drop-off details: Night Run and the Hub both edit these (shared venue directory, 6 Dec 2026)
type DropOff = {
  loadingAddress: string | null; loadingPostcode: string | null; what3words: string | null; accessTimes: string | null;
  maxVehicle: string | null; heightLimitMm: number | null; widthLimitMm: number | null; dockNotes: string | null;
  unloadingNotes: string | null; forkliftOnSite: boolean | null; parkingNotes: string | null; emissionZone: string | null;
  updatedAt: string;
};
export type Venue = {
  id: number; name: string; type: string; city: string | null; address: string | null; postcode: string | null;
  phone: string | null; email: string | null; website: string | null; techSpecUrl?: string | null; capacity: number | null;
  techNotes: string | null; techSpecs: string | null; techSpecName: string | null; notes: string | null;
  logoMime?: string | null; // has a logo (14 Dec 2026)
  aliases?: string | null; // other names (duplicate check, 14 Dec 2026)
  contacts: VenueContact[];
  dropOff?: DropOff | null;
  _count: { contacts: number };
  partial?: boolean; // from the list: its spec, notes and contacts haven't loaded yet
  sizesToCheckCount?: number; // tech spec sizes waiting for staff (venue directory part 2)
  supplierId?: number | null; supplier?: { id: number; name: string } | null; // supplier places: the Finance supplier
};

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
// Venue types, then supplier places (workshops, warehouses, suppliers' yards: Night Run only, 6 Dec 2026)
function TypeOptions() {
  return (<>
    {PERFORMANCE_TYPES.map(t => <option key={t} value={t}>{cap(t)}</option>)}
    <optgroup label="Supplier places (Night Run only)">{PLACE_TYPES.map(t => <option key={t} value={t}>{cap(t)}</option>)}</optgroup>
  </>);
}
// Tabs a supplier place has: no stage, rigging, LX, sound or dressing rooms
const PLACE_TABS = ["info", "getin", "hs", "docs"];
const inp = "w-full rounded px-3 py-2 text-sm text-white border focus:outline-none focus:ring-1 focus:ring-blue-500";
const inpStyle = { backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)" };

function F({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="block text-xs font-medium mb-1" style={{ color: "var(--psg-muted)" }}>{label}</label>
      {children}
    </div>
  );
}

// pct: 0-100 = upload progress, -1 = indeterminate AI processing
function UploadProgress({ pct, label }: { pct: number; label?: string }) {
  const indeterminate = pct === -1;
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs" style={{ color: "var(--psg-blue)" }}>
        <span>{indeterminate ? (label ?? "Analysing with AI…") : `Uploading… ${pct}%`}</span>
        {!indeterminate && <span>{pct}%</span>}
      </div>
      <div className="h-1.5 rounded-full overflow-hidden" style={{ backgroundColor: "rgba(61,68,212,0.2)" }}>
        {indeterminate ? (
          <div className="h-full w-1/3 rounded-full animate-[shimmer_1.2s_ease-in-out_infinite]" style={{ backgroundColor: "var(--psg-blue)" }} />
        ) : (
          <div className="h-full rounded-full transition-all duration-150" style={{ width: `${pct}%`, backgroundColor: "var(--psg-blue)" }} />
        )}
      </div>
    </div>
  );
}

function SpecRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value || value === "None" || value === "null") return null;
  return (
    <div className="flex gap-2 py-1.5 border-b last:border-0 text-sm" style={{ borderColor: "rgba(255,255,255,0.06)" }}>
      <span className="w-48 shrink-0 text-xs" style={{ color: "var(--psg-muted)" }}>{label}</span>
      <span className="flex-1 whitespace-pre-wrap">{value}</span>
    </div>
  );
}

const BLANK_VENUE = { name: "", type: "theatre", city: "", address: "", postcode: "", phone: "", email: "", website: "", techSpecUrl: "", capacity: "", techNotes: "", notes: "", supplierId: "" };
const BLANK_CONTACT = { name: "", role: "", phone: "", email: "", notes: "" };

const TYPE_COLORS: Record<string, string> = {
  theatre: "bg-purple-900/60 text-purple-300",
  arena: "bg-blue-900/60 text-blue-300",
  outdoor: "bg-green-900/60 text-green-300",
  club: "bg-pink-900/60 text-pink-300",
  conference: "bg-yellow-900/60 text-yellow-300",
  hotel: "bg-orange-900/60 text-orange-300",
  workshop: "bg-teal-900/60 text-teal-300",
  warehouse: "bg-teal-900/60 text-teal-300",
  supplier: "bg-teal-900/60 text-teal-300",
  other: "bg-white/10 text-white/50",
};

// The venue list arrives with the page (loaded on the server by page.tsx); reload() refreshes after edits
export default function VenuesView({ initialVenues, openId }: { initialVenues: Venue[] | null; openId?: number | null }) {
  const [venues, setVenues] = useState<Venue[]>(initialVenues ?? []);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [selected, setSelected] = useState<Venue | null>(null);
  const role = (useSession().data?.user as { role?: string } | undefined)?.role;
  const staffUser = role === "admin" || role === "member"; // logo and get-in notes (14 Dec 2026)
  const [detailTab, setDetailTab] = useState<"info" | "getin" | "stage" | "rigging" | "lx" | "sound" | "facilities" | "hs" | "docs">("info");
  const [showForm, setShowForm] = useState(false);
  const [editVenue, setEditVenue] = useState<Venue | null>(null);
  const [venueForm, setVenueForm] = useState(BLANK_VENUE);
  const [googling, setGoogling] = useState(false); // find the venue on Google (14 Dec 2026)
  const [pickedAt, setPickedAt] = useState<{ lat: number; lng: number } | null>(null); // where Google says it is
  // A new venue takes everything Google has; an existing one only fills its blank boxes
  const fromGoogle = (p: PlaceHotel) => {
    setVenueForm(f => {
      const fill = (now: string, g: string | null) => (editVenue ? now || g || "" : g || now);
      return { ...f, name: fill(f.name, p.name), address: fill(f.address, p.address), city: fill(f.city, p.city), postcode: fill(f.postcode, p.postcode), phone: fill(f.phone, p.phone), website: fill(f.website, p.website) };
    });
    if (p.lat != null && p.lng != null) setPickedAt({ lat: p.lat, lng: p.lng });
    setGoogling(false);
  };
  const [suppliers, setSuppliers] = useState<{ id: number; name: string }[] | null>(null);
  const formIsPlace = showForm && isPlace(venueForm.type);
  useEffect(() => {
    if (!formIsPlace || suppliers) return;
    fetch("/api/suppliers").then(r => r.ok ? r.json() : []).then(j => setSuppliers(Array.isArray(j) ? j.map((s: { id: number; name: string }) => ({ id: s.id, name: s.name })) : [])).catch(() => setSuppliers([]));
  }, [formIsPlace, suppliers]);
  const [showContactForm, setShowContactForm] = useState(false);
  const [editContact, setEditContact] = useState<VenueContact | null>(null);
  const [contactForm, setContactForm] = useState(BLANK_CONTACT);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState<number | null>(null); // null=idle, 0-100=uploading, -1=processing
  const [uploadStatus, setUploadStatus] = useState<{ parsed: boolean; error?: string } | null>(null);
  const [importing, setImporting] = useState(false);
  const [importPct, setImportPct] = useState<number | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResults, setImportResults] = useState<{ name: string; ok: boolean; error?: string }[] | null>(null);
  const [importDrag, setImportDrag] = useState(false);
  const [techSpecDrag, setTechSpecDrag] = useState(false);
  const [docsDrag, setDocsDrag] = useState(false);
  const [docs, setDocs] = useState<VenueDoc[]>([]);
  const [docsUploading, setDocsUploading] = useState(false);
  const [docsPct, setDocsPct] = useState<number | null>(null);
  const docsRef = useRef<HTMLInputElement>(null);
  const [dupDialog, setDupDialog] = useState<{ file: File; existing: { id: number; name: string; city: string | null }; extractedName: string } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  // Venue directory part 3: changes suggested from the apps, for PSG staff (null = not staff, so no button)
  const [suggestionCount, setSuggestionCount] = useState<number | null>(null);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [showOneDrive, setShowOneDrive] = useState(false);
  const [suggestionsVersion, setSuggestionsVersion] = useState(0);
  useEffect(() => {
    let live = true;
    fetch("/api/venues/suggestions").then(r => r.ok ? r.json() : null).then(j => { if (live) setSuggestionCount(j ? j.pending.length : null); }).catch(() => {});
    return () => { live = false; };
  }, [suggestionsVersion]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- opens the queue from a notification link (?suggestions=1)
    if (new URLSearchParams(window.location.search).get("suggestions") === "1") setShowSuggestions(true);
  }, []);

  // Fallback: the server couldn't load the list, so load it here
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!initialVenues) reload(); }, []);
  const selectedId = selected?.id;
  const selectedRef = useRef<number | undefined>(undefined);
  useEffect(() => { selectedRef.current = selectedId; }, [selectedId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- clears the document list when no venue is selected
    if (selectedId === undefined) { setDocs([]); return; }
    fetch(`/api/venues/${selectedId}/documents`).then(r => r.json()).then(setDocs).catch(() => {});
  }, [selectedId]);

  // The list has names and places only; a venue's spec, notes and contacts load when it's opened (round 4 audit)
  async function full(id: number): Promise<Venue | null> {
    const r = await fetch(`/api/venues/${id}`).catch(() => null);
    return r?.ok ? ((await r.json()) as Venue) : null;
  }
  async function openVenue(v: Venue) {
    setSelected(v);
    const f = await full(v.id);
    if (f) setSelected(prev => (prev?.id === v.id ? f : prev));
  }
  function setCheckCount(id: number, n: number) {
    setVenues(vs => vs.map(v => v.id === id && (v.sizesToCheckCount ?? 0) !== n ? { ...v, sizesToCheckCount: n } : v));
  }
  // ?open=<id> (duplicate check, 14 Dec 2026): open that venue once on arrival
  useEffect(() => {
    const v = openId ? initialVenues?.find(x => x.id === openId) : null;
    if (v) setTimeout(() => {
      void openVenue(v);
      // From a link (the map, Nearby, a duplicate check): bring the opened venue into view
      setTimeout(() => document.getElementById(`venue-${v.id}`)?.scrollIntoView({ block: "start" }), 50);
    }, 0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);
  async function reload() {
    const data = await fetch("/api/venues?list=1").then((r) => r.json()).catch(() => null);
    if (!Array.isArray(data)) return;
    setVenues(data);
    const openId = selectedRef.current;
    if (openId == null) return;
    if (!data.some((v: Venue) => v.id === openId)) { setSelected(null); return; }
    const f = await full(openId);
    setSelected(prev => (prev?.id === openId ? f ?? prev : prev));
  }

  async function saveVenue(e: React.FormEvent) {
    e.preventDefault();
    const body = JSON.stringify({ ...venueForm, supplierId: isPlace(venueForm.type) ? venueForm.supplierId : null, ...(pickedAt ?? {}) });
    setPickedAt(null);
    if (editVenue) {
      await fetch(`/api/venues/${editVenue.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body });
    } else {
      await fetch("/api/venues", { method: "POST", headers: { "Content-Type": "application/json" }, body });
    }
    setShowForm(false); setEditVenue(null); setVenueForm(BLANK_VENUE);
    await reload();
  }

  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  async function deleteVenue(id: number) {
    const res = await fetch(`/api/venues/${id}`, { method: "DELETE" });
    if (!res.ok) {
      const { error } = await res.json().catch(() => ({ error: "Couldn't delete venue" }));
      setConfirmDelete(null);
      alertDialog(error);
      return;
    }
    setSelected(null); setConfirmDelete(null); await reload();
  }

  async function saveContact(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    if (editContact) {
      await fetch(`/api/venue-contacts/${editContact.id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(contactForm) });
    } else {
      await fetch(`/api/venues/${selected.id}/contacts`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(contactForm) });
    }
    setShowContactForm(false); setEditContact(null); setContactForm(BLANK_CONTACT);
    await reload();
  }

  // "Still right" (14 Dec 2026)
  async function confirmContact(id: number) {
    await fetch(`/api/venue-contacts/${id}`, { method: "PATCH" });
    await reload();
  }

  async function deleteContact(id: number) {
    await fetch(`/api/venue-contacts/${id}`, { method: "DELETE" });
    await reload();
  }

  function xhrPost(url: string, fd: FormData, onProgress: (pct: number) => void): Promise<{ ok: boolean; status: number; data: unknown }> {
    return new Promise(resolve => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", url);
      xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress(Math.round(e.loaded / e.total * 100)); };
      xhr.onload = () => {
        let data: unknown = {};
        try { data = JSON.parse(xhr.responseText); } catch {}
        resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, data });
      };
      xhr.onerror = () => resolve({ ok: false, status: 0, data: { error: "Network error" } });
      xhr.send(fd);
    });
  }

  async function uploadTechSpecFile(file: File) {
    if (!selected) return;
    setUploading(true);
    setUploadPct(0);
    setUploadStatus(null);
    const fd = new FormData();
    fd.append("file", file);
    const { data } = await xhrPost(`/api/venues/${selected.id}/tech-spec`, fd, pct => {
      setUploadPct(pct < 100 ? pct : -1); // -1 = processing
    });
    const d = data as { parsed?: boolean; error?: string };
    setUploading(false);
    setUploadPct(null);
    setUploadStatus({ parsed: d.parsed ?? false, error: d.error });
    await reload();
    setTimeout(() => setUploadStatus(null), 6000);
  }

  async function uploadTechSpec(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files?.[0]) await uploadTechSpecFile(e.target.files[0]);
  }

  function onTechSpecDrop(e: React.DragEvent) {
    e.preventDefault();
    setTechSpecDrag(false);
    const file = Array.from(e.dataTransfer.files).find(f => f.type === "application/pdf");
    if (file) uploadTechSpecFile(file);
  }

  function onImportDrop(e: React.DragEvent) {
    e.preventDefault();
    setImportDrag(false);
    const files = Array.from(e.dataTransfer.files).filter(f => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".doc") || f.name.toLowerCase().endsWith(".docx"));
    if (files.length) doImport(files);
  }

  async function resolveDuplicate(action: "update" | "create") {
    if (!dupDialog) return;
    const { file, existing } = dupDialog;
    setDupDialog(null);
    setImporting(true);
    setImportError(null);
    const fd = new FormData();
    fd.append("file", file);
    if (action === "update") fd.append("updateId", String(existing.id));
    else fd.append("forceCreate", "true");
    const res = await fetch("/api/venues/import-pdf", { method: "POST", body: fd });
    const data = res.ok ? await res.json().catch(() => ({})) : {};
    setImporting(false);
    if (!res.ok) {
      setImportError(data.error ?? "Import failed");
      setTimeout(() => setImportError(null), 6000);
    } else {
      await reload();
      setSelected(data.venue);
      setDetailTab("stage");
    }
  }

  async function deleteTechSpec() {
    if (!selected) return;
    await fetch(`/api/venues/${selected.id}/tech-spec`, { method: "DELETE" });
    await reload();
  }

  async function uploadDoc(file: File) {
    if (!selected) return;
    setDocsUploading(true);
    setDocsPct(0);
    const fd = new FormData();
    fd.append("file", file);
    await xhrPost(`/api/venues/${selected.id}/documents`, fd, pct => setDocsPct(pct < 100 ? pct : -1));
    setDocsUploading(false);
    setDocsPct(null);
    const updated = await fetch(`/api/venues/${selected.id}/documents`).then(r => r.json());
    setDocs(updated);
  }

  async function setDocKind(docId: number, kind: string) {
    if (!selected) return;
    const r = await fetch(`/api/venues/${selected.id}/documents`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ docId, kind }) }).catch(() => null);
    if (r?.ok) setDocs(ds => ds.map(d => d.id === docId ? { ...d, kind } : d));
    else await alertDialog("Couldn't change what the file is. Try again.");
  }

  async function deleteDoc(docId: number) {
    const r = await fetch(`/api/venue-documents/${docId}`, { method: "DELETE" }).catch(() => null);
    if (!r?.ok) { const j = r ? await r.json().catch(() => null) : null; await alertDialog(j?.error ?? "Couldn't remove the file. Try again."); return; }
    setDocs(d => d.filter(x => x.id !== docId));
  }
  async function reloadDocs() {
    if (!selected) return;
    const r = await fetch(`/api/venues/${selected.id}/documents`).catch(() => null);
    if (r?.ok) setDocs(await r.json());
  }

  function onDocsDrop(e: React.DragEvent) {
    e.preventDefault();
    setDocsDrag(false);
    const file = Array.from(e.dataTransfer.files)[0];
    if (file) uploadDoc(file);
  }

  async function doImport(files: File[]) {
    if (!files.length) return;
    setImporting(true);
    setImportPct(0);
    setImportError(null);
    setImportResults(null);

    if (files.length === 1) {
      const fd = new FormData();
      fd.append("file", files[0]);
      const { ok, data } = await xhrPost("/api/venues/import-pdf", fd, pct => {
        setImportPct(pct < 100 ? pct : -1);
      });
      const d = data as { duplicate?: boolean; existing?: { id: number; name: string; city: string | null }; extractedName?: string; error?: string; venue?: Venue };
      setImporting(false);
      setImportPct(null);
      if (d.duplicate) {
        setDupDialog({ file: files[0], existing: d.existing!, extractedName: d.extractedName! });
      } else if (!ok) {
        setImportError(d.error ?? "Import failed");
        setTimeout(() => setImportError(null), 6000);
      } else {
        await reload();
        setSelected(d.venue!);
        setDetailTab("stage");
      }
    } else {
      const fd = new FormData();
      files.forEach(f => fd.append("files", f));
      const { ok, data } = await xhrPost("/api/venues/import-pdfs", fd, pct => {
        setImportPct(pct < 100 ? pct : -1);
      });
      const d = data as { results?: { ok: boolean; name: string; error?: string }[]; error?: string };
      setImporting(false);
      setImportPct(null);
      if (!ok) {
        setImportError(d.error ?? "Import failed");
        setTimeout(() => setImportError(null), 6000);
      } else {
        setImportResults((d.results ?? []).map(r => ({ name: r.name, ok: r.ok, error: r.error })));
        await reload();
      }
    }
  }

  async function importFromPDFs(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    doImport(files);
  }

  const filtered = venues.filter((v) => {
    const q = search.toLowerCase();
    const matchSearch = !search || v.name.toLowerCase().includes(q) || (v.city ?? "").toLowerCase().includes(q) || (v.address ?? "").toLowerCase().includes(q);
    return matchSearch && (typeFilter === "all" || (typeFilter === "check" ? (v.sizesToCheckCount ?? 0) > 0 : v.type === typeFilter));
  });

  const ts: TechSpecs = selected?.techSpecs ? JSON.parse(selected.techSpecs) : {};

  return (
    <div className="space-y-5">
      {/* Duplicate venue dialog */}
      {dupDialog && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="rounded-xl border p-6 max-w-md w-full space-y-4" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
            <h2 className="text-base font-semibold text-white">Possible duplicate venue</h2>
            <p className="text-sm" style={{ color: "var(--psg-muted)" }}>
              The PDF appears to be for <span className="text-white font-medium">{dupDialog.extractedName}</span>, but a venue called{" "}
              <span className="text-white font-medium">{dupDialog.existing.name}</span>
              {dupDialog.existing.city ? ` (${dupDialog.existing.city})` : ""} already exists.
            </p>
            <p className="text-sm" style={{ color: "var(--psg-muted)" }}>What would you like to do?</p>
            <div className="flex gap-3 pt-1">
              <button
                onClick={() => resolveDuplicate("update")}
                className="flex-1 px-4 py-2 rounded font-medium text-white text-sm"
                style={{ backgroundColor: "var(--psg-blue)" }}
              >
                Update existing venue
              </button>
              <button
                onClick={() => resolveDuplicate("create")}
                className="flex-1 px-4 py-2 rounded font-medium text-sm border"
                style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-text)" }}
              >
                Create new venue
              </button>
              <button
                onClick={() => setDupDialog(null)}
                className="px-3 py-2 rounded text-sm"
                style={{ color: "var(--psg-muted)" }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold">Venues</h1>
          <p className="text-sm mt-0.5" style={{ color: "var(--psg-muted)" }}>{venues.length} venue{venues.length !== 1 ? "s" : ""} in directory</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <input ref={importRef} type="file" accept=".pdf,.doc,.docx" multiple className="hidden" onChange={importFromPDFs} />
          <div
            onDragOver={e => { e.preventDefault(); setImportDrag(true); }}
            onDragLeave={() => setImportDrag(false)}
            onDrop={onImportDrop}
            onClick={() => !importing && importRef.current?.click()}
            className="flex items-center gap-2 px-4 py-2 rounded font-medium text-sm border cursor-pointer select-none transition-colors"
            style={{
              borderColor: importDrag ? "var(--psg-blue)" : "var(--psg-card-border)",
              borderStyle: "dashed",
              color: importing ? "var(--psg-muted)" : importDrag ? "var(--psg-blue)" : "var(--psg-text)",
              backgroundColor: importDrag ? "rgba(61,68,212,0.08)" : undefined,
            }}
          >
            {importing ? (importPct === -1 ? "Analysing with AI…" : importPct !== null ? `Uploading… ${importPct}%` : "Importing…") : importDrag ? "Drop file(s) here" : "⬆ Import PDF / Word"}
          </div>
          {importPct !== null && importing && (
            <div className="w-48"><UploadProgress pct={importPct} label="Analysing with AI…" /></div>
          )}
          {importError && <span className="text-xs" style={{ color: "#f87171" }}>{importError}</span>}
          {suggestionCount !== null && (
            <button onClick={() => setShowSuggestions(true)} className="px-3 py-2 rounded text-sm font-medium"
              style={suggestionCount ? { color: "#fbbf24", backgroundColor: "rgba(251,191,36,0.12)" } : { color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>
              Suggestions{suggestionCount ? ` (${suggestionCount})` : ""}
            </button>
          )}
          <a href="/fit-check" className="px-3 py-2 rounded text-sm font-medium" style={{ color: "var(--psg-text)", backgroundColor: "rgba(61,68,212,0.18)" }}>Fit check</a>
          <button onClick={() => setShowOneDrive(true)} className="px-3 py-2 rounded text-sm font-medium" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>OneDrive folders</button>
          <VenueOneDriveSyncAll onDone={() => { if (selected) reloadDocs(); }} />
          <a href="/look-alikes" className="px-4 py-2 rounded text-sm border hover:bg-white/5" style={{ borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }} title="Venues, suppliers and contacts that look like the same one">Look-alikes</a>
          <button onClick={() => { setEditVenue(null); setVenueForm(BLANK_VENUE); setPickedAt(null); setGoogling(false); setShowForm(true); }} className="px-4 py-2 rounded font-medium text-white text-sm" style={{ backgroundColor: "var(--psg-blue)" }}>+ Add Venue</button>
        </div>
      </div>

      {/* Bulk import results */}
      {importResults && (
        <div className="rounded-lg border p-4 space-y-2" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-card-border)" }}>
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-white">
              Import complete — {importResults.filter(r => r.ok).length} of {importResults.length} imported
            </span>
            <button onClick={() => setImportResults(null)} className="text-xs hover:text-white" style={{ color: "var(--psg-muted)" }}>Dismiss</button>
          </div>
          <div className="space-y-1">
            {importResults.map((r, i) => (
              <div key={i} className="flex items-center gap-2 text-xs">
                <span>{r.ok ? "✓" : "✕"}</span>
                <span style={{ color: r.ok ? "#10b981" : "#f87171" }}>{r.name}</span>
                {!r.ok && r.error && <span style={{ color: "var(--psg-muted)" }}>— {r.error}</span>}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex gap-3 flex-wrap">
        <input type="search" placeholder="Search name, city, address…" value={search} onChange={(e) => setSearch(e.target.value)} className={inp + " max-w-xs"} style={inpStyle} />
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={inp + " w-auto"} style={inpStyle}>
          <option value="all">All types</option>
            {venues.some(v => v.sizesToCheckCount) && <option value="check">Sizes to check ({venues.filter(v => v.sizesToCheckCount).length})</option>}
          <TypeOptions />
        </select>
      </div>

      <div className="space-y-2">
        {/* Venue list with inline detail panel */}
        {filtered.length === 0 ? (
          <div className="py-16 text-center rounded-lg border" style={{ color: "var(--psg-muted)", borderColor: "var(--psg-card-border)", backgroundColor: "var(--psg-card-bg)" }}>
            {venues.length === 0 ? "No venues yet — add your first." : "No venues match your search."}
          </div>
        ) : filtered.map((v) => (
          <div key={v.id} id={`venue-${v.id}`} style={{ scrollMarginTop: 72 }}>
            <button onClick={() => { if (selected?.id === v.id) setSelected(null); else void openVenue(v); setDetailTab("info"); }}
              className="w-full text-left border p-4 transition-all"
              style={{
                backgroundColor: selected?.id === v.id ? "rgba(59,130,246,0.1)" : "var(--psg-card-bg)",
                borderColor: selected?.id === v.id ? "var(--psg-blue)" : "var(--psg-card-border)",
                borderRadius: selected?.id === v.id ? "0.5rem 0.5rem 0 0" : "0.5rem",
              }}>
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-semibold">{v.name}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${TYPE_COLORS[v.type] ?? TYPE_COLORS.other}`}>{v.type}</span>
                    {v.techSpecName && <span className="text-xs px-2 py-0.5 rounded-full bg-green-900/40 text-green-400">Tech spec</span>}
                    {!!v.sizesToCheckCount && <span className="text-xs px-2 py-0.5 rounded-full" style={{ backgroundColor: "rgba(251,191,36,0.12)", color: "#fbbf24" }}>{v.sizesToCheckCount} size{v.sizesToCheckCount === 1 ? "" : "s"} to check</span>}
                  </div>
                  <div className="text-sm mt-0.5" style={{ color: "var(--psg-muted)" }}>
                    {[v.city, v.postcode].filter(Boolean).join(" · ")}
                    {v.capacity ? ` · Cap: ${v.capacity.toLocaleString()}` : ""}
                    {v._count.contacts > 0 ? ` · ${v._count.contacts} contact${v._count.contacts !== 1 ? "s" : ""}` : ""}
                  </div>
                </div>
                <span className="text-xs shrink-0 mt-0.5" style={{ color: "var(--psg-muted)" }}>{selected?.id === v.id ? "▲" : "▼"}</span>
              </div>
            </button>

            {/* Inline detail panel — opens below the selected venue */}
            {selected?.id === v.id && (
            <div className="rounded-b-lg border border-t-0 overflow-hidden" style={{ backgroundColor: "var(--psg-card-bg)", borderColor: "var(--psg-blue)" }}>
            {/* Panel header */}
            <div className="p-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
              <div className="flex items-start justify-between gap-2">
                {!selected.partial && staffUser && <VenueLogo venueId={selected.id} has={!!selected.logoMime} onChange={has => { const logoMime = has ? "image/png" : null; setSelected(v => (v && v.id === selected.id ? { ...v, logoMime } : v)); }} />}
                <div className="flex-1 min-w-0">
                  <h2 className="font-semibold text-sm">{selected.name}</h2>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${TYPE_COLORS[selected.type] ?? TYPE_COLORS.other}`}>{selected.type}</span>
                    {selected.capacity && <span className="text-xs" style={{ color: "var(--psg-muted)" }}>Cap: {selected.capacity.toLocaleString()}</span>}
                  </div>
                </div>
                <div className="flex gap-1 shrink-0">
                  <button disabled={!!selected.partial} title={selected.partial ? "Loading the venue…" : undefined} onClick={() => { if (selected.partial) return; setEditVenue(selected); setVenueForm({ name: selected.name, type: selected.type, city: selected.city ?? "", address: selected.address ?? "", postcode: selected.postcode ?? "", phone: selected.phone ?? "", email: selected.email ?? "", website: selected.website ?? "", techSpecUrl: selected.techSpecUrl ?? "", capacity: selected.capacity?.toString() ?? "", techNotes: selected.techNotes ?? "", notes: selected.notes ?? "", supplierId: selected.supplierId ? String(selected.supplierId) : "" }); setPickedAt(null); setGoogling(false); setShowForm(true); }}
                    className="text-xs px-2 py-1 rounded disabled:opacity-40" style={{ color: "var(--psg-blue)", backgroundColor: "rgba(59,130,246,0.1)" }}>Edit</button>
                  {confirmDelete === selected.id ? (
                    <span className="flex items-center gap-1">
                      <span className="text-xs" style={{ color: "#f87171" }}>{selected.dropOff ? "Night Run uses this venue for haulage. Sure?" : "Sure?"}</span>
                      <button onClick={() => deleteVenue(selected.id)} className="text-xs px-2 py-1 rounded" style={{ color: "#f87171", backgroundColor: "rgba(239,68,68,0.15)" }}>Yes, delete</button>
                      <button onClick={() => setConfirmDelete(null)} className="text-xs px-2 py-1 rounded" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>Cancel</button>
                    </span>
                  ) : (
                    <button onClick={() => setConfirmDelete(selected.id)} className="text-xs px-2 py-1 rounded" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>Delete</button>
                  )}
                </div>
              </div>
            </div>

            {/* Detail tabs */}
            <div className="flex flex-wrap border-b" style={{ borderColor: "var(--psg-card-border)" }}>
              {(["info", "getin", "stage", "rigging", "lx", "sound", "facilities", "hs", "docs"] as const).filter(t => !isPlace(selected.type) || PLACE_TABS.includes(t)).map((t) => (
                <button key={t} onClick={() => setDetailTab(t)}
                  className="px-3 py-2 text-xs font-medium whitespace-nowrap border-b-2 transition-colors"
                  style={detailTab === t ? { borderColor: "var(--psg-blue)", color: "var(--psg-text)" } : { borderColor: "transparent", color: "var(--psg-muted)" }}>
                  {t === "info" ? "Info" : t === "getin" ? "Get-in" : t === "stage" ? "Stage" : t === "rigging" ? "Rigging" : t === "lx" ? "LX" : t === "sound" ? "Sound" : t === "facilities" ? "Backstage" : t === "hs" ? "Safety & green" : `Documents${docs.length ? ` (${docs.length})` : ""}`}
                </button>
              ))}
            </div>

            <div>
              {/* INFO TAB */}
              {detailTab === "info" && (
                <div className="p-4 space-y-4">
                  {/* Contact details */}
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: "var(--psg-muted)" }}>Venue Details</div>
                    {selected.address && <div className="text-sm mb-1">{selected.address}{selected.postcode ? `, ${selected.postcode}` : ""}</div>}
                    {selected.city && <div className="text-sm mb-1" style={{ color: "var(--psg-muted)" }}>{selected.city}</div>}
                    {selected.phone && <div className="text-sm">{selected.phone}</div>}
                    {selected.email && <div className="text-sm">{selected.email}</div>}
                    {isPlace(selected.type) && <div className="text-xs mb-1" style={{ color: "var(--psg-muted)" }}>Supplier place: shared with Night Run only.{selected.supplier ? ` Supplier in Finance: ${selected.supplier.name}.` : ""}</div>}
                    {selected.website && <a href={selected.website} target="_blank" rel="noreferrer" className="text-sm underline" style={{ color: "var(--psg-blue)" }}>{selected.website.replace(/^https?:\/\//, "")}</a>}
                    {ts.general?.stageDoorAddress && <div className="text-xs mt-2" style={{ color: "var(--psg-muted)" }}>Stage door: {ts.general.stageDoorAddress}</div>}
                    {ts.general?.stageDoorTimes && <div className="text-xs" style={{ color: "var(--psg-muted)" }}>Hours: {ts.general.stageDoorTimes}</div>}
                    {ts.general?.loadInAddress && ts.general.loadInAddress !== ts.general.stageDoorAddress && <div className="text-xs" style={{ color: "var(--psg-muted)" }}>Load in: {ts.general.loadInAddress}</div>}
                  </div>

                  {/* Tech spec doc */}
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-widest mb-2" style={{ color: "var(--psg-muted)" }}>Technical Specification Document</div>
                    {selected.techSpecUrl && <a href={selected.techSpecUrl} target="_blank" rel="noreferrer" className="text-sm underline block mb-2" style={{ color: "var(--psg-blue)" }}>Tech spec online</a>}
                    <input ref={fileRef} type="file" accept=".pdf" className="hidden" onChange={uploadTechSpec} />
                    {selected.techSpecName ? (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 rounded p-2 text-sm" style={{ backgroundColor: "rgba(255,255,255,0.05)" }}>
                          <span className="flex-1 truncate">{selected.techSpecName}</span>
                          <a href={`/api/venues/${selected.id}/tech-spec`} target="_blank" rel="noreferrer" className="text-xs px-2 py-0.5 rounded font-medium" style={{ color: "var(--psg-blue)", backgroundColor: "rgba(59,130,246,0.1)" }}>Download</a>
                          <button onClick={() => fileRef.current?.click()} disabled={uploading} className="text-xs px-2 py-0.5 rounded font-medium" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>Re-import</button>
                          <button onClick={deleteTechSpec} className="text-xs px-1.5 py-0.5 rounded" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>✕</button>
                        </div>
                        {uploading && uploadPct !== null && <UploadProgress pct={uploadPct} />}
                        {uploadStatus && !uploading && (uploadStatus.parsed
                          ? <div className="text-xs py-1.5 px-3 rounded" style={{ backgroundColor: "rgba(16,185,129,0.1)", color: "#34d399" }}>✓ Tech spec parsed and fields populated</div>
                          : <div className="text-xs py-1.5 px-3 rounded" style={{ backgroundColor: "rgba(239,68,68,0.1)", color: "#f87171" }}>{uploadStatus.error ?? "File saved but could not be parsed — add ANTHROPIC_API_KEY to enable AI extraction"}</div>
                        )}
                      </div>
                    ) : (
                      <div className="space-y-2">
                        <div
                          onDragOver={e => { e.preventDefault(); setTechSpecDrag(true); }}
                          onDragLeave={() => setTechSpecDrag(false)}
                          onDrop={onTechSpecDrop}
                          onClick={() => !uploading && fileRef.current?.click()}
                          className="flex items-center justify-center text-xs px-3 py-4 rounded border border-dashed cursor-pointer transition-colors"
                          style={{
                            borderColor: techSpecDrag ? "var(--psg-blue)" : "var(--psg-card-border)",
                            color: uploading ? "var(--psg-muted)" : techSpecDrag ? "var(--psg-blue)" : "var(--psg-muted)",
                            backgroundColor: techSpecDrag ? "rgba(61,68,212,0.08)" : undefined,
                          }}
                        >
                          {uploading ? (uploadPct === -1 ? "Analysing with AI…" : "Uploading…") : techSpecDrag ? "Drop PDF here" : "⬆ Drag & drop or click to upload tech spec PDF"}
                        </div>
                        {uploading && uploadPct !== null && <UploadProgress pct={uploadPct} />}
                        {uploadStatus && !uploading && (uploadStatus.parsed
                          ? <div className="text-xs py-1.5 px-3 rounded" style={{ backgroundColor: "rgba(16,185,129,0.1)", color: "#34d399" }}>✓ Tech spec parsed and fields populated</div>
                          : <div className="text-xs py-1.5 px-3 rounded" style={{ backgroundColor: "rgba(239,68,68,0.1)", color: "#f87171" }}>{uploadStatus.error ?? "File saved but could not be parsed — add ANTHROPIC_API_KEY to enable AI extraction"}</div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Contacts */}
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <div className="text-xs font-semibold uppercase tracking-widest" style={{ color: "var(--psg-muted)" }}>Contacts</div>
                      <button onClick={() => { setEditContact(null); setContactForm(BLANK_CONTACT); setShowContactForm(true); }} className="text-xs px-2 py-0.5 rounded" style={{ color: "var(--psg-blue)", backgroundColor: "rgba(59,130,246,0.1)" }}>+ Add</button>
                    </div>
                    {selected.partial ? <div className="text-sm" style={{ color: "var(--psg-muted)" }}>Loading…</div> : selected.contacts.length === 0 ? <div className="text-sm" style={{ color: "var(--psg-muted)" }}>No contacts.</div> : (
                      <div className="space-y-2">
                        {selected.contacts.map((c) => (
                          <div key={c.id} className="rounded p-2 text-sm" style={{ backgroundColor: "rgba(255,255,255,0.04)" }}>
                            <div className="flex items-start justify-between gap-1">
                              <div>
                                <div className="font-medium">{c.name}{c.role ? <span className="font-normal text-xs ml-1" style={{ color: "var(--psg-muted)" }}>{c.role}</span> : ""}</div>
                                {c.phone && <div className="text-xs mt-0.5">{c.phone}</div>}
                                {c.email && <div className="text-xs">{c.email}</div>}
                                <div className="text-xs mt-0.5" style={{ color: contactIsStale(c.confirmedAt) ? "#fbbf24" : "var(--psg-muted)" }}>
                                  {c.confirmedAt ? `Confirmed ${new Date(c.confirmedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}${c.confirmedByName ? ` by ${c.confirmedByName}` : ""}${contactIsStale(c.confirmedAt) ? ": may be out of date" : ""}` : "Not confirmed yet"}
                                </div>
                              </div>
                              <div className="flex gap-1 shrink-0">
                                <button onClick={() => { setEditContact(c); setContactForm({ name: c.name, role: c.role ?? "", phone: c.phone ?? "", email: c.email ?? "", notes: c.notes ?? "" }); setShowContactForm(true); }} className="text-xs px-1.5 py-0.5 rounded" style={{ color: "var(--psg-blue)", backgroundColor: "rgba(59,130,246,0.1)" }}>Edit</button>
                                <button onClick={() => confirmContact(c.id)} className="text-xs px-1.5 py-0.5 rounded" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }} title="Mark it confirmed today without changing anything">✓ Still right</button>
                                <button onClick={() => deleteContact(c.id)} className="text-xs px-1.5 py-0.5 rounded" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>✕</button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {!selected.partial && <VenueShows venueId={selected.id} />}

                  <VenueDirectory venueId={selected.id} sections={["details"]} />

                  {/* General notes */}
                  {selected.notes && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-widest mb-1" style={{ color: "var(--psg-muted)" }}>Notes</div>
                      <div className="text-sm whitespace-pre-wrap">{selected.notes}</div>
                    </div>
                  )}
                </div>
              )}

              {/* GET-IN TAB (shared venue directory) */}
              {detailTab === "getin" && (
                <div className="p-4 space-y-4">
                  <VenueGetInNotes venueId={selected.id} />
                  {staffUser && <NearbyMap venueId={selected.id} title="Nearby: hotels, venues and suppliers" />}
                  <VenueDirectory venueId={selected.id} sections={["getin"]} onCheckCount={n => setCheckCount(selected.id, n)} />
                  {ts.loadIn && Object.values(ts.loadIn).some(Boolean) && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Load in: from the tech spec</div>
                      {Object.entries(ts.loadIn).map(([k, v]) => <SpecRow key={k} label={k} value={v as string} />)}
                    </div>
                  )}
                </div>
              )}

              {/* STAGE TAB */}
              {detailTab === "stage" && (
                <div className="p-4 space-y-4">
                  <VenueDirectory venueId={selected.id} sections={["stage"]} onCheckCount={n => setCheckCount(selected.id, n)} />
                  {ts.stage && Object.values(ts.stage).some(Boolean) && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Stage: from the tech spec</div>
                      {Object.entries(ts.stage).map(([k, v]) => <SpecRow key={k} label={k} value={v as string} />)}
                    </div>
                  )}
                </div>
              )}

              {/* RIGGING TAB */}
              {detailTab === "rigging" && (
                <div className="p-4 space-y-4">
                  <VenueDirectory venueId={selected.id} sections={["rigging"]} onCheckCount={n => setCheckCount(selected.id, n)} />
                  {ts.rigging && Object.values(ts.rigging).some(Boolean) && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Rigging</div>
                      {Object.entries(ts.rigging).map(([k, v]) => <SpecRow key={k} label={k} value={v as string} />)}
                    </div>
                  )}
                  {ts.masking && Object.values(ts.masking).some(Boolean) && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Masking</div>
                      {Object.entries(ts.masking).map(([k, v]) => <SpecRow key={k} label={k} value={v as string} />)}
                    </div>
                  )}
                </div>
              )}

              {/* LX TAB */}
              {detailTab === "lx" && (
                <div className="p-4 space-y-4">
                  {ts.lighting && Object.values(ts.lighting).some(Boolean) && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Lighting</div>
                      {Object.entries(ts.lighting).map(([k, v]) => <SpecRow key={k} label={k} value={v as string} />)}
                    </div>
                  )}
                  {!ts.lighting && <div className="text-sm" style={{ color: "var(--psg-muted)" }}>No lighting data — upload a tech spec PDF to populate.</div>}
                </div>
              )}

              {/* SOUND TAB */}
              {detailTab === "sound" && (
                <div className="p-4 space-y-4">
                  {ts.sound && Object.values(ts.sound).some(Boolean) && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Sound</div>
                      {Object.entries(ts.sound).map(([k, v]) => <SpecRow key={k} label={k} value={v as string} />)}
                    </div>
                  )}
                  {!ts.sound && <div className="text-sm" style={{ color: "var(--psg-muted)" }}>No sound data — upload a tech spec PDF to populate.</div>}
                </div>
              )}

              {/* FACILITIES TAB */}
              {detailTab === "facilities" && (
                <div className="p-4 space-y-4">
                  <VenueDirectory venueId={selected.id} sections={["backstage", "rooms"]} />
                  {ts.wardrobe && Object.values(ts.wardrobe).some(Boolean) && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Wardrobe: from the tech spec</div>
                      {Object.entries(ts.wardrobe).map(([k, v]) => <SpecRow key={k} label={k} value={v as string} />)}
                    </div>
                  )}
                  {ts.dressingRooms && Object.values(ts.dressingRooms).some(Boolean) && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Dressing rooms: from the tech spec</div>
                      {Object.entries(ts.dressingRooms).map(([k, v]) => <SpecRow key={k} label={k} value={v as string} />)}
                    </div>
                  )}
                  {ts.comms && Object.values(ts.comms).some(Boolean) && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Comms</div>
                      {Object.entries(ts.comms).map(([k, v]) => <SpecRow key={k} label={k} value={v as string} />)}
                    </div>
                  )}
                </div>
              )}

              {/* H&S TAB */}
              {detailTab === "hs" && (
                <div className="p-4 space-y-4">
                  <VenueDirectory venueId={selected.id} sections={["safety", "green"]} />
                  {ts.healthSafety && Object.values(ts.healthSafety).some(Boolean) && (
                    <div>
                      <div className="text-xs font-semibold uppercase tracking-widest mb-3" style={{ color: "var(--psg-muted)" }}>Health & safety: from the tech spec</div>
                      {Object.entries(ts.healthSafety).map(([k, v]) => <SpecRow key={k} label={k} value={v as string} />)}
                    </div>
                  )}
                </div>
              )}

              {/* DOCUMENTS TAB */}
              {detailTab === "docs" && (
                <div className="p-4 space-y-3">
                  <VenueOneDrive venueId={selected.id} onSynced={reloadDocs} />
                  <input ref={docsRef} type="file" className="hidden" onChange={e => { if (e.target.files?.[0]) { uploadDoc(e.target.files[0]); e.target.value = ""; } }} />
                  {groupDocs(docs).map(group => (
                    <div key={group.title} className="space-y-1">
                      <p className="text-xs font-semibold uppercase tracking-wide pt-1" style={{ color: "var(--psg-muted)" }}>{group.title} <span className="font-normal">({group.docs.length})</span></p>
                      {group.docs.map(doc => {
                        const icon = doc.mime === "application/pdf" ? "📄"
                          : doc.mime.startsWith("image/") ? "🖼️"
                          : doc.mime.startsWith("video/") ? "🎬"
                          : doc.mime.startsWith("audio/") ? "🎵"
                          : doc.mime.includes("spreadsheet") || doc.mime.includes("excel") || doc.mime.includes("csv") ? "📊"
                          : doc.mime.includes("presentation") || doc.mime.includes("powerpoint") ? "📽️"
                          : doc.mime.includes("zip") || doc.mime.includes("compressed") ? "🗜️"
                          : "📝";
                        const ext = doc.name.includes(".") ? doc.name.split(".").pop()?.toUpperCase() : null;
                        return (
                          <div key={doc.id} className="flex items-center gap-3 rounded-lg px-3 py-2.5 group" style={{ backgroundColor: "rgba(255,255,255,0.04)", border: "1px solid var(--psg-card-border)" }}>
                            <span className="text-xl shrink-0">{icon}</span>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm text-white truncate">{doc.name}</p>
                              <p className="text-xs" style={{ color: "var(--psg-muted)" }}>
                                {ext && <span className="mr-2">{ext}</span>}
                                {doc.sourceItemId && <span className="mr-2" title="Copied from the venue's OneDrive folder">OneDrive{doc.sourceFolder ? ` · ${doc.sourceFolder}` : ""} ·</span>}
                                {new Date(doc.createdAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}
                                <select aria-label="What this file is" value={doc.kind ?? "other"} onChange={e => setDocKind(doc.id, e.target.value)}
                                  className="ml-2 rounded px-1 py-0 text-xs border" style={{ backgroundColor: "var(--psg-dark-bg)", borderColor: "var(--psg-card-border)", color: "var(--psg-muted)" }}>
                                  {DOC_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                                </select>
                              </p>
                              {doc.sourceItemId && (doc.aiResult || doc.aiError) && (
                                <p className="text-xs mt-0.5" style={{ color: doc.aiError ? "#fbbf24" : "var(--psg-muted)" }}
                                  title={doc.aiReadAt ? `Read ${new Date(doc.aiReadAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : undefined}>
                                  {doc.aiError ? `AI couldn't read this: ${doc.aiError}` : `AI read: ${doc.aiResult}`}
                                </p>
                              )}
                            </div>
                            <a href={`/api/venue-documents/${doc.id}`} target="_blank" rel="noreferrer"
                              className="text-xs px-2.5 py-1 rounded font-medium shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                              style={{ color: "var(--psg-blue)", backgroundColor: "rgba(59,130,246,0.12)" }}>
                              Download
                            </a>
                            {doc.sourceUrl && (
                              <a href={doc.sourceUrl} target="_blank" rel="noreferrer" className="text-xs px-2.5 py-1 rounded font-medium shrink-0 opacity-0 group-hover:opacity-100 transition-opacity"
                                style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.05)" }}>OneDrive</a>
                            )}
                            {!doc.sourceItemId && (
                              <button onClick={() => deleteDoc(doc.id)} aria-label={`Remove ${doc.name}`}
                                className="text-xs px-1.5 py-1 rounded shrink-0 opacity-0 group-hover:opacity-100 transition-opacity hover:bg-red-900/20 text-red-400">
                                ✕
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                  {docsUploading && docsPct !== null && <UploadProgress pct={docsPct} label="Uploading…" />}
                  <div
                    onDragOver={e => { e.preventDefault(); setDocsDrag(true); }}
                    onDragLeave={() => setDocsDrag(false)}
                    onDrop={onDocsDrop}
                    onClick={() => !docsUploading && docsRef.current?.click()}
                    className="flex flex-col items-center justify-center gap-1 text-xs px-3 py-6 rounded-lg border border-dashed cursor-pointer transition-colors"
                    style={{
                      borderColor: docsDrag ? "var(--psg-blue)" : "var(--psg-card-border)",
                      color: docsUploading ? "var(--psg-muted)" : docsDrag ? "var(--psg-blue)" : "var(--psg-muted)",
                      backgroundColor: docsDrag ? "rgba(61,68,212,0.08)" : undefined,
                    }}
                  >
                    <span className="text-2xl">{docsDrag ? "📂" : "⬆"}</span>
                    <span>{docsUploading ? "Uploading…" : docsDrag ? "Drop file here" : "Drag & drop or click to upload"}</span>
                    <span style={{ color: "var(--psg-muted)", opacity: 0.6 }}>All file types supported</span>
                  </div>
                  {docs.length === 0 && !docsUploading && (
                    <p className="text-center text-xs" style={{ color: "var(--psg-muted)" }}>No documents uploaded yet.</p>
                  )}
                </div>
              )}
            </div>
          </div>
          )}
          </div>
        ))}
      </div>

      {showOneDrive && <VenueOneDriveLinks onClose={() => setShowOneDrive(false)} onChanged={() => {}} />}
      {showSuggestions && (
        <VenueSuggestions onClose={() => { setShowSuggestions(false); setSuggestionsVersion(v => v + 1); }} onChanged={() => { reload(); setSuggestionsVersion(v => v + 1); }} />
      )}

      {/* Modal: Add / Edit Venue */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: "rgba(0,0,0,0.7)" }}>
          <div className="w-full max-w-lg rounded-xl shadow-2xl overflow-y-auto max-h-[90vh]" style={{ backgroundColor: "var(--psg-card-bg)", border: "1px solid var(--psg-card-border)" }}>
            <div className="flex items-center justify-between p-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
              <h2 className="font-semibold">{editVenue ? "Edit Venue" : "Add Venue"}</h2>
              <button onClick={() => { setShowForm(false); setEditVenue(null); setVenueForm(BLANK_VENUE); }} className="text-xl leading-none" style={{ color: "var(--psg-muted)" }}>×</button>
            </div>
            <form onSubmit={saveVenue} className="p-4 space-y-3">
              {staffUser && (googling
                ? <GoogleHotelSearch kind="venue" onPick={fromGoogle} onClose={() => setGoogling(false)} />
                : <button type="button" onClick={() => setGoogling(true)} className="text-xs text-sky-300 hover:text-sky-200">📍 {editVenue ? "Fill blank details from Google Maps" : "Find it on Google Maps to fill this in"}</button>)}
              <div className="grid grid-cols-2 gap-3">
                <F label="Name *"><input required className={inp} style={inpStyle} value={venueForm.name} onChange={(e) => setVenueForm((f) => ({ ...f, name: e.target.value }))} /></F>
                <F label="Type"><select className={inp} style={inpStyle} value={venueForm.type} onChange={(e) => setVenueForm((f) => ({ ...f, type: e.target.value }))}><TypeOptions /></select></F>
              </div>
              {/* Already in the directory? (duplicate check, 14 Dec 2026): warns, doesn't stop you */}
              {(() => {
                const same = venueMatches({ name: venueForm.name, city: venueForm.city, postcode: venueForm.postcode }, venues, editVenue?.id);
                return same.length > 0 ? (
                  <p className="text-xs" role="status" style={{ color: "#fbbf24" }}>
                    Already in the directory: {same.slice(0, 3).map((v, i) => <span key={v.id}>{i ? ", " : ""}<button type="button" className="underline" onClick={() => { setShowForm(false); setEditVenue(null); setVenueForm(BLANK_VENUE); void openVenue(v); }}>{v.name}{v.city ? ` (${v.city})` : ""}</button></span>)}{same.length > 3 ? ` and ${same.length - 3} more` : ""}. Check it isn&apos;t the same place.
                  </p>
                ) : null;
              })()}
              {formIsPlace && (
                <F label="Supplier in Finance (optional)">
                  <select className={inp} style={inpStyle} value={venueForm.supplierId} onChange={(e) => setVenueForm((f) => ({ ...f, supplierId: e.target.value }))}>
                    <option value="">{suppliers ? "Not linked" : "Loading…"}</option>
                    {(suppliers ?? []).map(s => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
                  </select>
                </F>
              )}
              <F label="Address"><input className={inp} style={inpStyle} value={venueForm.address} onChange={(e) => setVenueForm((f) => ({ ...f, address: e.target.value }))} /></F>
              <div className="grid grid-cols-2 gap-3">
                <F label="City"><input className={inp} style={inpStyle} value={venueForm.city} onChange={(e) => setVenueForm((f) => ({ ...f, city: e.target.value }))} /></F>
                <F label="Postcode"><input className={inp} style={inpStyle} value={venueForm.postcode} onChange={(e) => setVenueForm((f) => ({ ...f, postcode: e.target.value }))} /></F>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <F label="Phone"><input className={inp} style={inpStyle} value={venueForm.phone} onChange={(e) => setVenueForm((f) => ({ ...f, phone: e.target.value }))} /></F>
                <F label="Email"><input type="email" className={inp} style={inpStyle} value={venueForm.email} onChange={(e) => setVenueForm((f) => ({ ...f, email: e.target.value }))} /></F>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <F label="Website"><input className={inp} style={inpStyle} placeholder="https://" value={venueForm.website} onChange={(e) => setVenueForm((f) => ({ ...f, website: e.target.value }))} /></F>
                <F label="Capacity"><input type="number" className={inp} style={inpStyle} value={venueForm.capacity} onChange={(e) => setVenueForm((f) => ({ ...f, capacity: e.target.value }))} /></F>
              </div>
              <F label="Tech spec link (shared with x-over, Night Run and Stagecycle)"><input type="url" className={inp} style={inpStyle} placeholder="https://" value={venueForm.techSpecUrl} onChange={(e) => setVenueForm((f) => ({ ...f, techSpecUrl: e.target.value }))} /></F>
              <F label="Notes"><textarea rows={2} className={inp} style={inpStyle} value={venueForm.notes} onChange={(e) => setVenueForm((f) => ({ ...f, notes: e.target.value }))} /></F>
              <div className="flex gap-2 justify-end pt-2">
                <button type="button" onClick={() => { setShowForm(false); setEditVenue(null); setVenueForm(BLANK_VENUE); }} className="px-4 py-2 rounded text-sm" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.08)" }}>Cancel</button>
                <button type="submit" className="px-4 py-2 rounded text-sm font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>{editVenue ? "Save Changes" : "Add Venue"}</button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add / Edit Contact */}
      {showContactForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ backgroundColor: "rgba(0,0,0,0.7)" }}>
          <div className="w-full max-w-sm rounded-xl shadow-2xl" style={{ backgroundColor: "var(--psg-card-bg)", border: "1px solid var(--psg-card-border)" }}>
            <div className="flex items-center justify-between p-4 border-b" style={{ borderColor: "var(--psg-card-border)" }}>
              <h2 className="font-semibold">{editContact ? "Edit Contact" : "Add Contact"}</h2>
              <button onClick={() => { setShowContactForm(false); setEditContact(null); setContactForm(BLANK_CONTACT); }} className="text-xl leading-none" style={{ color: "var(--psg-muted)" }}>×</button>
            </div>
            <form onSubmit={saveContact} className="p-4 space-y-3">
              <F label="Name *"><input required className={inp} style={inpStyle} value={contactForm.name} onChange={(e) => setContactForm((f) => ({ ...f, name: e.target.value }))} /></F>
              <F label="Role"><input className={inp} style={inpStyle} placeholder="e.g. Technical manager" list="venue-contact-roles" value={contactForm.role} onChange={(e) => setContactForm((f) => ({ ...f, role: e.target.value }))} /><datalist id="venue-contact-roles">{CONTACT_ROLES.map(r => <option key={r} value={r} />)}</datalist></F>
              <div className="grid grid-cols-2 gap-3">
                <F label="Phone"><input className={inp} style={inpStyle} value={contactForm.phone} onChange={(e) => setContactForm((f) => ({ ...f, phone: e.target.value }))} /></F>
                <F label="Email"><input type="email" className={inp} style={inpStyle} value={contactForm.email} onChange={(e) => setContactForm((f) => ({ ...f, email: e.target.value }))} /></F>
              </div>
              <F label="Notes"><input className={inp} style={inpStyle} value={contactForm.notes} onChange={(e) => setContactForm((f) => ({ ...f, notes: e.target.value }))} /></F>
              <div className="flex gap-2 justify-end pt-2">
                <button type="button" onClick={() => { setShowContactForm(false); setEditContact(null); setContactForm(BLANK_CONTACT); }} className="px-4 py-2 rounded text-sm" style={{ color: "var(--psg-muted)", backgroundColor: "rgba(255,255,255,0.08)" }}>Cancel</button>
                <button type="submit" className="px-4 py-2 rounded text-sm font-medium text-white" style={{ backgroundColor: "var(--psg-blue)" }}>{editContact ? "Save" : "Add Contact"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
