import Link from "next/link";
import { randomUUID } from "node:crypto";
import { ArrowLeft, Search } from "lucide-react";

import { loadComposerContacts } from "@/lib/communications/composer-data";
import type { CommunicationRole } from "@/lib/communications/portal-data";
import { CommunicationComposer } from "./CommunicationComposer";
import { loadCommunicationTemplates } from "@/lib/communications/template-data";

export async function CommunicationComposePage({
  role,
  searchParams,
}: {
  role: CommunicationRole;
  searchParams: {
    q?: string;
    contact?: string;
  };
}) {
  const base = `/${role}-portal/communications`;

  const search = typeof searchParams.q === "string"
    ? searchParams.q
    : "";

  const selectedContact = typeof searchParams.contact === "string"
    ? searchParams.contact
    : undefined;

  const templates = await loadCommunicationTemplates(role, true);

  const contacts = await loadComposerContacts(
    role,
    search,
    selectedContact
  );

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <Link
        href={base}
        className="inline-flex items-center gap-2 text-sm font-medium text-[#253471]"
      >
        <ArrowLeft className="h-4 w-4" />
        Communication Center
      </Link>

      <header>
        <h1 className="text-3xl font-semibold text-[#253471]">
          Compose message
        </h1>

        <p className="mt-2 text-sm text-gray-500">
          Create an email or SMS draft for an eligible CRM contact.
        </p>
      </header>

      <form
        method="get"
        action={`${base}/compose`}
        className="flex flex-wrap gap-3 rounded-xl border bg-white p-4"
      >
        <input
          name="q"
          defaultValue={search}
          maxLength={80}
          placeholder="Search contacts by name or email"
          className="min-w-0 flex-1 rounded-lg border px-3 py-2.5 text-sm"
        />

        <button className="inline-flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm text-[#253471]">
          <Search className="h-4 w-4" />
          Search
        </button>
      </form>

      {contacts.length === 0 && (
        <div className="rounded-xl border bg-white p-5 text-sm text-gray-500">
          No eligible contacts found. Try another search or create
          a contact in the CRM.
        </div>
      )}

      <CommunicationComposer
        role={role}
        contacts={contacts}
        templates={templates}
        selectedContact={selectedContact}
        requestId={randomUUID()}
      />
    </div>
  );
}