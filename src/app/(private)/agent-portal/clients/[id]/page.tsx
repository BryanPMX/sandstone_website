import ClientCallWarning from "@/components/portal/ClientCallWarning";
import { getClientCallStatuses } from "@/lib/supabase/client-call-status";
import Link from "next/link";
import {
  ArrowLeft,
  Lock,
  MapPin,
  Home,
  CalendarDays,
  FolderClosed,
  Heart,
  Pin,
} from "lucide-react";

import { requireAssignedClient } from "@/lib/supabase/agent-clients";

import {
  createPrivateNote,
  updatePrivateNote,
  deletePrivateNote,
  createManualProperty,
  updateClientProperty,
} from "./actions";

const inputClass =
  "w-full rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm";

const buttonClass =
  "rounded-lg bg-[#253471] px-5 py-3 text-sm font-semibold text-white hover:opacity-90";

const cardClass =
  "rounded-2xl border border-gray-200 bg-white p-4 sm:p-6";

const categories = [
  ["general", "General"],
  ["financing", "Financing"],
  ["property_preferences", "Property preferences"],
  ["negotiations", "Negotiations"],
  ["follow_up", "Follow-up"],
];

const propertyTypes = [
  ["single_family", "Single-family home"],
  ["condo", "Condominium"],
  ["townhouse", "Townhouse"],
  ["land", "Land"],
  ["commercial", "Commercial"],
  ["other", "Other"],
];

type Note = {
  id: string;
  title: string;
  body: string;
  category: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
};

type Property = {
  id: string;
  source: string;
  street_address: string;
  unit: string | null;
  city: string;
  state: string;
  postal_code: string;
  property_type: string;
  purpose: string;
  estimated_value: number | null;
  notes: string | null;
};

function NoteFields({ note }: { note?: Note }) {
  return (
    <div className="space-y-4">
      <label className="block text-sm font-medium text-gray-700">
        Note title
        <input
          name="title"
          defaultValue={note?.title}
          maxLength={200}
          required
          className={`${inputClass} mt-2`}
        />
      </label>

      <label className="block text-sm font-medium text-gray-700">
        Category
        <select
          name="category"
          defaultValue={note?.category ?? "general"}
          className={`${inputClass} mt-2`}
        >
          {categories.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>

      <label className="block text-sm font-medium text-gray-700">
        Private note
        <textarea
          name="body"
          defaultValue={note?.body}
          rows={5}
          maxLength={10000}
          required
          className={`${inputClass} mt-2`}
        />
      </label>

      <label className="flex items-center gap-2 text-sm text-gray-600">
        <input
          type="checkbox"
          name="pinned"
          defaultChecked={note?.pinned}
        />
        Pin this note
      </label>
    </div>
  );
}

function PropertyFields({ property }: { property?: Property }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block text-sm font-medium text-gray-700 sm:col-span-2">
        Street address
        <input name="street_address" required maxLength={300}
          defaultValue={property?.street_address}
          className={`${inputClass} mt-2`} />
      </label>

      <label className="block text-sm font-medium text-gray-700">
        Unit / apartment
        <input name="unit" maxLength={100}
          defaultValue={property?.unit ?? ""}
          className={`${inputClass} mt-2`} />
      </label>

      <label className="block text-sm font-medium text-gray-700">
        City
        <input name="city" required maxLength={100}
          defaultValue={property?.city ?? "El Paso"}
          className={`${inputClass} mt-2`} />
      </label>

      <label className="block text-sm font-medium text-gray-700">
        State
        <input name="state" required maxLength={2}
          defaultValue={property?.state ?? "TX"}
          className={`${inputClass} mt-2`} />
      </label>

      <label className="block text-sm font-medium text-gray-700">
        ZIP code
        <input name="postal_code" required maxLength={10}
          defaultValue={property?.postal_code}
          className={`${inputClass} mt-2`} />
      </label>

      <label className="block text-sm font-medium text-gray-700">
        Property type
        <select name="property_type"
          defaultValue={property?.property_type ?? "single_family"}
          className={`${inputClass} mt-2`}>
          {propertyTypes.map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </label>

      <label className="block text-sm font-medium text-gray-700">
        Purpose
        <select name="purpose"
          defaultValue={property?.purpose ?? "selling"}
          className={`${inputClass} mt-2`}>
          <option value="selling">Selling</option>
          <option value="buying">Buying</option>
          <option value="owned">Currently owned</option>
        </select>
      </label>

      <label className="block text-sm font-medium text-gray-700 sm:col-span-2">
        Estimated value (optional)
        <input name="estimated_value" type="number" min="0" step="0.01"
          defaultValue={property?.estimated_value ?? ""}
          className={`${inputClass} mt-2`} />
      </label>

      <label className="block text-sm font-medium text-gray-700 sm:col-span-2">
        Property details
        <textarea name="notes" rows={3} maxLength={10000}
          defaultValue={property?.notes ?? ""}
          className={`${inputClass} mt-2`} />
      </label>
    </div>
  );
}

export default async function AgentClientProfile({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    notesPage?: string;
    propertiesPage?: string;
  }>;
}) {
  const { id } = await params;

  const { supabase, client, assignment, user } =
    await requireAssignedClient(id);

  const callStatuses = await getClientCallStatuses([id]);
  const callStatus = callStatuses.get(id) ?? "unavailable";

  const filters = await searchParams;
  const pageSize = 10;

  function parsePage(value: unknown) {
    const parsed = typeof value === "string" ? Number(value) : 1;

    return Number.isSafeInteger(parsed) && parsed > 0
      ? Math.min(parsed, 10000)
      : 1;
  }

  const [noteCount, propertyCount] = await Promise.all([
    supabase.from("client_private_notes")
      .select("id", { count: "exact", head: true })
      .eq("client_id", id)
      .eq("author_id", user.id),

    supabase.from("client_properties")
      .select("id", { count: "exact", head: true })
      .eq("client_id", id),
  ]);

  if (
    noteCount.error ||
    propertyCount.error ||
    noteCount.count === null ||
    propertyCount.count === null
  ) {
    throw new Error("Unable to load client record counts.");
  }

  const notePages = Math.max(1, Math.ceil(noteCount.count / pageSize));
  const propertyPages = Math.max(1, Math.ceil(propertyCount.count / pageSize));

  const notesPage = Math.min(parsePage(filters.notesPage), notePages);
  const propertiesPage = Math.min(parsePage(filters.propertiesPage), propertyPages);

  const notesOffset = (notesPage - 1) * pageSize;
  const propertiesOffset = (propertiesPage - 1) * pageSize;

  function recordPageHref(
    section: "notes" | "properties",
    nextPage: number
  ) {
    const query = new URLSearchParams({
      notesPage: String(section === "notes" ? nextPage : notesPage),
      propertiesPage: String(section === "properties" ? nextPage : propertiesPage),
    });

    const anchor = section === "notes" ? "private-notes" : "properties";

    return `/agent-portal/clients/${id}?${query.toString()}#${anchor}`;
  }

  const [notesResult, propertiesResult, journeyResult,
    savedResult, showingResult, documentsResult] =
    await Promise.all([
      supabase.from("client_private_notes")
        .select("id, title, body, category, pinned, created_at, updated_at")
        .eq("client_id", id)
        .eq("author_id", user.id)
        .order("pinned", { ascending: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(notesOffset, notesOffset + pageSize - 1),

      supabase.from("client_properties")
        .select("id, source, street_address, unit, city, state, postal_code, property_type, purpose, estimated_value, notes")
        .eq("client_id", id)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(propertiesOffset, propertiesOffset + pageSize - 1),

      supabase.from("client_journeys")
        .select("journey_type, completed_milestones")
        .eq("user_id", id)
        .maybeSingle(),

      supabase.from("saved_properties")
        .select("listing_id", { count: "exact", head: true })
        .eq("user_id", id),

      supabase.from("showing_requests")
        .select("id", { count: "exact", head: true })
        .eq("user_id", id),

      supabase.from("client_documents")
        .select("id", { count: "exact", head: true })
        .eq("user_id", id),
    ]);

  if (notesResult.error || propertiesResult.error) {
    throw new Error("Unable to load client records.");
  }

  const notes: Note[] = notesResult.data ?? [];
  const properties: Property[] = propertiesResult.data ?? [];
  const journey = journeyResult.data;

  const stats = [
    { label: "Saved properties", value: savedResult.error ? null : savedResult.count, icon: Heart },
    { label: "Showing requests", value: showingResult.error ? null : showingResult.count, icon: CalendarDays },
    { label: "Documents", value: documentsResult.error ? null : documentsResult.count, icon: FolderClosed },
    { label: "Property records", value: propertyCount.count, icon: Home },
  ];

  return (
    <div className="space-y-6">
      <Link href="/agent-portal/clients"
        className="inline-flex items-center gap-2 text-sm font-semibold text-[#253471]">
        <ArrowLeft className="h-4 w-4" />
        Back to clients
      </Link>

      <section className="rounded-2xl bg-[#253471] p-5 text-white sm:p-8">
        <p className="text-xs uppercase tracking-widest text-[#d0ae8c]">
          Client profile
        </p>

        <h2 className="mt-3 text-3xl font-bold">
          {client.first_name} {client.last_name}
        </h2>

        <p className="mt-3 capitalize text-white/80">
          Interest: {client.interest || "Not specified"}
        </p>

        <p className="mt-2 text-sm text-white/70">
          Assigned {new Date(assignment.assigned_at).toLocaleDateString("en-US")}
        </p>
      </section>

      <ClientCallWarning status={callStatus} />

      <nav
        aria-label="Client workspace sections"
        className="flex flex-wrap gap-2 text-sm font-semibold text-[#253471]"
      >
        {[
          ["Overview", "#overview"],
          ["Journey", "#journey"],
          ["Properties", "#properties"],
          ["Private notes", "#private-notes"],
          ["Note history", `/agent-portal/clients/${id}/history`],
          ["Website listings", `/agent-portal/clients/${id}/listings`],
        ].map(([label, href]) => (
          <a
            key={href}
            href={href}
            className="rounded-lg border bg-white px-4 py-2 hover:border-[#b79678]"
          >
            {label}
          </a>
        ))}
      </nav>

      <section className="rounded-xl border bg-white p-4">
        <h3 className="text-sm font-semibold text-[#253471]">
          Related workspace tools
        </h3>

        <div className="mt-3 flex flex-wrap gap-2">
          {[
            ["Messages", "/agent-portal/messages"],
            ["Showings", "/agent-portal/showings"],
            ["Documents", "/agent-portal/documents"],
            ["Journeys", "/agent-portal/journeys"],
            ["Tasks", "/agent-portal/tasks"],
            ["Do Not Call List", "/owner-portal/do-not-call"],
            ["CRM contacts", "/agent-portal/crm/contacts"],
          ].map(([label, href]) => (
            <Link
              key={href}
              href={href}
              className="rounded-lg bg-[#f8f6f3] px-4 py-2 text-sm font-semibold text-[#253471]"
            >
              {label}
            </Link>
          ))}
        </div>

        <p className="mt-3 text-xs text-gray-500">
          These links open your agent-wide workspace tools.
        </p>
      </section>

      <section id="overview" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(({ label, value, icon: Icon }) => (
          <article key={label} className={cardClass}>
            <Icon className="h-5 w-5 text-[#8b7355]" />
            <p className="mt-3 text-3xl font-bold text-[#253471]">
              {value ?? "Unavailable"}
            </p>
            <p className="mt-2 text-sm text-gray-600">{label}</p>
          </article>
        ))}
      </section>

      <section id="journey" className={cardClass}>
        <h3 className="text-xl font-semibold text-[#253471]">
          Real estate journey
        </h3>

        {journeyResult.error ? (
          <p className="mt-3 text-sm text-gray-500">Journey unavailable.</p>
        ) : journey ? (
          <>
            <p className="mt-3 capitalize text-sm text-gray-600">
              {journey.journey_type} journey
            </p>
            <div role="progressbar" aria-label="Journey progress" aria-valuemin={0} aria-valuemax={5} aria-valuenow={Math.max(0, Math.min(5, journey.completed_milestones))} className="mt-4 h-3 overflow-hidden rounded-full bg-gray-100">
              <div className="h-full rounded-full bg-[#b79678]"
                style={{ width: `${Math.max(0, Math.min(100, journey.completed_milestones * 20))}%` }} />
            </div>
            <p className="mt-2 text-sm text-gray-500">
              {journey.completed_milestones} of 5 milestones completed
            </p>
          </>
        ) : (
          <p className="mt-3 text-sm text-gray-500">
            No journey has been started.
          </p>
        )}
      </section>

      <section id="properties" className={cardClass}>
        <div className="flex items-center gap-3">
          <MapPin className="h-5 w-5 text-[#8b7355]" />
          <h3 className="text-xl font-semibold text-[#253471]">
            Client properties
          </h3>
        </div>

        <p className="mt-2 text-sm text-gray-500">
          Manage properties associated with this client, including homes
          that are not listed on the Sandstone website.
        </p>

        <div className="mt-6 space-y-4">
          {properties.map((property) => (
            <article key={property.id} className="rounded-xl border p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#8b7355]">
                {property.source === "manual" ? "Manual property" : "Website property"}
              </p>

              <h4 className="mt-2 font-semibold text-[#253471]">
                {property.street_address}
                {property.unit ? `, ${property.unit}` : ""}
              </h4>

              <p className="mt-1 text-sm text-gray-500">
                {property.city}, {property.state} {property.postal_code}
              </p>

              <p className="mt-2 text-sm capitalize text-gray-600">
                {property.purpose}
              </p>

              {property.estimated_value !== null && (
                <p className="mt-2 font-semibold text-[#253471]">
                  {new Intl.NumberFormat("en-US", {
                    style: "currency",
                    currency: "USD",
                  }).format(property.estimated_value)}
                </p>
              )}

              {property.notes && (
                <p className="mt-3 whitespace-pre-wrap text-sm text-gray-600">
                  {property.notes}
                </p>
              )}

              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-semibold text-[#253471]">
                  Edit property
                </summary>
                <form action={updateClientProperty.bind(null, id, property.id)}
                  className="mt-4 space-y-4">
                  <PropertyFields property={property} />
                  <button className={buttonClass}>Save changes</button>
                </form>
              </details>
            </article>
          ))}

          {!properties.length && (
            <p className="rounded-xl bg-[#f8f6f3] p-5 text-sm text-gray-500">
              No property records yet.
            </p>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <p className="text-sm text-gray-500">
            {propertyCount.count} property records
            {propertyPages > 1 ? ` - Page ${propertiesPage} of ${propertyPages}` : ""}
          </p>

          <nav aria-label="Property record pages" className="flex gap-2">
            {propertiesPage > 1 && (
              <Link
                href={recordPageHref("properties", propertiesPage - 1)}
                className="rounded-lg border px-4 py-2 text-sm font-semibold text-[#253471]"
              >
                Previous
              </Link>
            )}

            {propertiesPage < propertyPages && (
              <Link
                href={recordPageHref("properties", propertiesPage + 1)}
                className="rounded-lg bg-[#253471] px-4 py-2 text-sm font-semibold text-white"
              >
                Next
              </Link>
            )}
          </nav>
        </div>

        <details className="mt-6 rounded-xl border border-dashed p-5">
          <summary className="cursor-pointer font-semibold text-[#253471]">
            + Add property manually
          </summary>

          <Link className="mt-4 block text-sm font-semibold underline text-[#253471]" href={`/agent-portal/clients/${id}/listings`}>Search website listings instead</Link><form action={createManualProperty.bind(null, id)}
            className="mt-5 space-y-4">
            <PropertyFields />
            <p className="text-xs text-gray-500">
              This property will remain private and will not be published
              to the public listings website.
            </p>
            <button className={buttonClass}>Save property</button>
          </form>
        </details>
      </section>

      <section id="private-notes" className={cardClass}>
        <div className="flex items-center gap-3">
          <Lock className="h-5 w-5 text-[#8b7355]" />
          <h3 className="text-xl font-semibold text-[#253471]">
            Private Agent Notes
          </h3>
        </div>

        <p className="mt-2 text-sm text-gray-500">
          Your notes are visible only to you and the authorized owner
          administrator. Clients and other agents cannot access them.
        </p>

        <div className="mt-6 space-y-4">
          <Link className="block text-sm font-semibold underline text-[#253471]" href={`/agent-portal/clients/${id}/history`}>Search notes and view revision history</Link>{notes.map((note) => (
            <article key={note.id} className="rounded-xl border p-5">
              <div className="flex items-center justify-between gap-3">
                <h4 className="font-semibold text-[#253471]">
                  {note.title}
                </h4>
                {note.pinned && <Pin className="h-4 w-4 text-[#8b7355]" />}
              </div>

              <p className="mt-2 text-xs uppercase tracking-wider text-[#8b7355]">
                {categories.find(([value]) => value === note.category)?.[1]}
              </p>

              <p className="mt-4 whitespace-pre-wrap break-words text-sm leading-relaxed text-gray-700">
                {note.body}
              </p>

              <p className="mt-4 text-xs text-gray-500">
                Created {new Date(note.created_at).toLocaleString("en-US")}
              </p>

              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-semibold text-[#253471]">
                  Edit note
                </summary>
                <form action={updatePrivateNote.bind(null, id, note.id)}
                  className="mt-4 space-y-4">
                  <NoteFields note={note} />
                  <button className={buttonClass}>Save changes</button>
                </form>
              </details>

              <details className="mt-3">
                <summary className="cursor-pointer text-sm text-red-700">
                  Delete note
                </summary>
                <form action={deletePrivateNote.bind(null, id, note.id)}
                  className="mt-3 space-y-3">
                  <label className="flex items-center gap-2 text-sm text-gray-600">
                    <input type="checkbox" name="confirm" required />
                    Confirm deletion (history retained)
                  </label>
                  <button className="rounded-lg bg-red-700 px-4 py-2 text-sm text-white">
                    Delete note
                  </button>
                </form>
              </details>
            </article>
          ))}

          {!notes.length && (
            <p className="rounded-xl bg-[#f8f6f3] p-5 text-sm text-gray-500">
              No private notes yet.
            </p>
          )}
        </div>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
          <p className="text-sm text-gray-500">
            {noteCount.count} private notes
            {notePages > 1 ? ` - Page ${notesPage} of ${notePages}` : ""}
          </p>

          <nav aria-label="Private note pages" className="flex gap-2">
            {notesPage > 1 && (
              <Link
                href={recordPageHref("notes", notesPage - 1)}
                className="rounded-lg border px-4 py-2 text-sm font-semibold text-[#253471]"
              >
                Previous
              </Link>
            )}

            {notesPage < notePages && (
              <Link
                href={recordPageHref("notes", notesPage + 1)}
                className="rounded-lg bg-[#253471] px-4 py-2 text-sm font-semibold text-white"
              >
                Next
              </Link>
            )}
          </nav>
        </div>

        <form action={createPrivateNote.bind(null, id)}
          className="mt-6 space-y-4 border-t pt-6">
          <h4 className="font-semibold text-[#253471]">
            Add private note
          </h4>
          <NoteFields />
          <button className={buttonClass}>Save private note</button>
        </form>
      </section>
    </div>
  );
}