import Link from "next/link";

import {
  Mail,
  MessageSquare,
  Inbox,
  Clock,
  FileText,
  ShieldCheck,
  MessagesSquare,
  ArrowDownLeft,
  ArrowUpRight,
} from "lucide-react";

import {
  loadCommunicationDashboard,
  communicationStatuses,
  type CommunicationRole,
  type CommunicationFilters,
} from "@/lib/communications/portal-data";

import { CommunicationStatus } from "./CommunicationStatus";
import { CommunicationRecordActions } from "./CommunicationRecordActions";

const fieldClass =
  "mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm";

export async function CommunicationDashboard({
  role,
  searchParams,
}: {
  role: CommunicationRole;
  searchParams: CommunicationFilters;
}) {
  const data = await loadCommunicationDashboard(
    role,
    searchParams
  );

  const base = `/${role}-portal/communications`;

  const contactMap = new Map(
    data.contacts.map(contact => [contact.id, contact])
  );

  const selectedContact = contactMap.get(data.filters.contact);

  const notices: Record<string, string> = {
    draft_created: "Draft saved successfully.",
    message_queued: "Message submitted to the delivery queue.",
    message_cancelled: "Message cancelled successfully.",
    invalid_message: "Check the message fields and try again.",
    draft_rejected: "Draft could not be saved. Check the contact and message details.",
    queue_rejected: "Queue submission rejected. Verify consent, permissions and message status.",
    cancel_rejected: "Message could not be cancelled. Its status or permissions may have changed.",
  };

  const noticeKey = typeof searchParams.notice === "string"
    ? searchParams.notice
    : "";

  const notice = Object.hasOwn(notices, noticeKey)
    ? notices[noticeKey]
    : "";

  const success = [
    "draft_created",
    "message_queued",
    "message_cancelled",
  ].includes(noticeKey);

  const cards = [
    {
      label: "Total messages",
      value: data.statistics.total,
      icon: MessagesSquare,
    },
    {
      label: "Incoming",
      value: data.statistics.inbound,
      icon: Inbox,
    },
    {
      label: "Queued",
      value: data.statistics.queued,
      icon: Clock,
    },
    {
      label: "Drafts",
      value: data.statistics.drafts,
      icon: FileText,
    },
  ];

  function pageLink(page: number) {
    const params = new URLSearchParams();

    for (const [key, value] of Object.entries(data.filters)) {
      if (value) params.set(key, value);
    }

    params.set("page", String(page));

    return `${base}?${params}`;
  }

  return (
    <div className="min-w-0 space-y-6">
      <header className="rounded-2xl bg-[#253471] p-6 text-white sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#d0ae8c]">
          Sandstone Real Estate Group
        </p>

        <h1 className="mt-3 text-2xl font-semibold sm:text-3xl">
          Communication Center
        </h1>

        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-white/75">
          {role === "owner"
            ? "Manage company-wide email and SMS communication."
            : "Manage communication with your assigned CRM contacts."}
        </p>
        <Link
          href={`${base}/compose${selectedContact ? `?contact=${selectedContact.id}` : ""}`}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#d0ae8c] px-5 py-3 text-sm font-semibold text-[#1d2858] hover:bg-[#b79678]"
        >
          <Mail className="h-4 w-4" />
          Compose message
        </Link>
        {role === "owner" && (
          <Link
            href={`${base}/templates`}
            className="ml-3 mt-5 inline-flex items-center gap-2 rounded-lg border border-white/30 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10"
          >
            <FileText className="h-4 w-4" />
            Manage templates
          </Link>
        )}
              {role === "owner" && (
          <Link
            href={`${base}/settings`}
            className="ml-3 mt-5 inline-flex items-center rounded-lg border border-white/30 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10"
          >
            Communication settings
          </Link>
        )}
              {role === "owner" && (
          <Link
            href={`${base}/consent`}
            className="ml-3 mt-5 inline-flex items-center rounded-lg border border-white/30 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10"
          >
            Consent and preferences
          </Link>
        )}
              {role === "owner" && (
          <Link
            href={`${base}/suppressions`}
            className="ml-3 mt-5 inline-flex items-center rounded-lg border border-white/30 px-5 py-3 text-sm font-semibold text-white hover:bg-white/10"
          >
            Suppression register
          </Link>
        )}
        {role === "owner" && (
          <Link
            href="/owner-portal/communications/notifications"
            className="ml-3 mt-5 inline-flex items-center rounded-lg border border-[#d0ae8c] bg-[#d0ae8c] px-5 py-3 text-sm font-semibold text-[#1d2858] hover:bg-[#b79678]"
          >
            Notification Center
          </Link>
        )}
      </header>

      {notice && (
        <div
          role="status"
          className={`rounded-lg border p-4 text-sm ${
            success
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
        >
          {notice}
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        {cards.map(({ label, value, icon: Icon }) => (
          <div key={label} className="rounded-xl border bg-white p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm text-gray-500">{label}</p>
              <Icon className="h-5 w-5 shrink-0 text-[#8b7355]" />
            </div>

            <p className="mt-3 text-3xl font-semibold text-[#253471]">
              {value.toLocaleString()}
            </p>
          </div>
        ))}
      </section>

      <section className="flex items-start gap-3 rounded-xl border border-[#b79678]/40 bg-[#f8f6f3] p-4">
        <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#8b7355]" />

        <div>
          <p className="text-sm font-semibold text-[#253471]">
            Communication workspace
          </p>

          <p className="mt-1 text-xs leading-relaxed text-gray-600">
            Delivery requires provider readiness, system authorization
            and valid recipient consent. Drafts and queue submissions do not bypass delivery controls.
          </p>
        </div>
      </section>

      <section className="rounded-xl border bg-white p-5">
        {data.filters.contact && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-[#f8f6f3] p-3">
            <p className="text-sm font-medium text-[#253471]">
              {selectedContact
                ? `${selectedContact.first_name} ${selectedContact.last_name}`
                : "Selected contact"} communication history
            </p>

            <Link href={base} className="text-xs font-medium text-[#253471] underline">
              Clear contact filter
            </Link>
          </div>
        )}

        <form method="get" action={base} className="grid items-end gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {data.filters.contact && (
            <input type="hidden" name="contact" value={data.filters.contact} />
          )}

          <label className="text-sm font-medium">
            Channel
            <select name="channel" defaultValue={data.filters.channel} className={fieldClass}>
              <option value="">All channels</option>
              <option value="email">Email</option>
              <option value="sms">SMS</option>
            </select>
          </label>

          <label className="text-sm font-medium">
            Direction
            <select name="direction" defaultValue={data.filters.direction} className={fieldClass}>
              <option value="">All messages</option>
              <option value="inbound">Incoming</option>
              <option value="outbound">Outgoing</option>
            </select>
          </label>

          <label className="text-sm font-medium">
            Status
            <select name="status" defaultValue={data.filters.status} className={fieldClass}>
              <option value="">All statuses</option>

              {communicationStatuses.map(status => (
                <option key={status} value={status}>
                  {status.charAt(0).toUpperCase() + status.slice(1)}
                </option>
              ))}
            </select>
          </label>

          <label className="text-sm font-medium">
            Message purpose
            <select
              name="purpose"
              defaultValue={data.filters.purpose}
              className={fieldClass}
            >
              <option value="">All purposes</option>
              <option value="transactional">Transactional</option>
              <option value="marketing">Marketing</option>
            </select>
          </label>

          <label className="text-sm font-medium">
            Sort order
            <select
              name="order"
              defaultValue={data.filters.order}
              className={fieldClass}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </label>

          <button className="rounded-lg bg-[#253471] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#1d2858]">
            Apply filters
          </button>
        </form>
      </section>

      <div className="rounded-xl border bg-[#f8f6f3] p-4 text-sm text-gray-700">
        <p className="font-semibold text-[#253471]">
          Communication development mode
        </p>

        <p className="mt-2">
          Draft and queue records do not establish successful delivery.
          Recipient consent, suppression restrictions and provider
          authorization remain mandatory. Live delivery is not authorized
          during development.
        </p>
      </div>

      <section className="overflow-hidden rounded-xl border bg-white">
        <div className="flex items-center justify-between border-b p-5">
          <h2 className="font-semibold text-[#253471]">
            Message history
          </h2>

          <span className="text-xs text-gray-500">
            {data.total.toLocaleString()} records
          </span>
        </div>

        {data.records.length === 0 ? (
          <div className="px-6 py-16 text-center">
            <MessagesSquare className="mx-auto h-10 w-10 text-[#b79678]" />

            <h3 className="mt-4 font-semibold text-[#253471]">
              No messages found
            </h3>

            <p className="mt-2 text-sm text-gray-500">
              Communication records matching your filters will appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y">
            {data.records.map(record => {
              const contact = record.contact_id
                ? contactMap.get(record.contact_id)
                : undefined;

              const ChannelIcon = record.channel === "email"
                ? Mail
                : MessageSquare;

              const DirectionIcon = record.direction === "inbound"
                ? ArrowDownLeft
                : ArrowUpRight;

              return (
                <details key={record.id} className="group">
                  <summary className="flex cursor-pointer list-none items-start gap-4 p-5 hover:bg-[#f8f6f3]">
                    <div className="rounded-xl bg-[#253471]/5 p-3">
                      <ChannelIcon className="h-5 w-5 text-[#253471]" />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-semibold text-[#253471]">
                          {contact
                            ? `${contact.first_name} ${contact.last_name}`
                            : "Unassigned contact"}
                        </p>

                        <CommunicationStatus status={record.status} />
                      </div>

                      <p className="mt-1 truncate text-sm font-medium text-gray-700">
                        {record.subject || "SMS message"}
                      </p>

                      <p className="mt-1 truncate text-xs text-gray-500">
                        {record.body.slice(0, 160)}
                      </p>

                      <p className="mt-2 flex items-center gap-1 text-xs text-gray-500">
                        <DirectionIcon className="h-3 w-3" />
                        {record.direction === "inbound" ? "Incoming" : "Outgoing"}
                        {" / "}
                        {record.channel.toUpperCase()}
                      </p>
                    </div>

                    <time
                      dateTime={record.created_at}
                      className="hidden shrink-0 text-xs text-gray-500 sm:block"
                    >
                      {new Date(record.created_at).toLocaleDateString("en-US", {
                        timeZone: "America/Denver",
                      })}
                    </time>
                  </summary>

                  <div className="space-y-4 border-t bg-gray-50 p-5 sm:pl-20">
                    <div className="grid gap-3 text-xs text-gray-600 sm:grid-cols-2">
                      <p className="break-all">
                        From: {record.sender_address || "Not assigned"}
                      </p>

                      <p className="break-all">
                        To: {record.recipient_address}
                      </p>

                      <p>Purpose: {record.purpose}</p>

                      <p>
                        Created: {new Date(record.created_at).toLocaleString("en-US", {
                          timeZone: "America/Denver",
                          timeZoneName: "short",
                        })}
                      </p>
                    </div>

                    <div className="whitespace-pre-wrap break-words rounded-lg border bg-white p-4 text-sm leading-relaxed text-gray-700">
                      {record.body}
                    </div>

                    <CommunicationRecordActions
                      role={role}
                      id={record.id}
                      contactId={record.contact_id}
                      status={record.status}
                      direction={record.direction}
                      canManage={
                        role === "owner" ||
                        record.created_by === data.currentUserId
                      }
                    />

                    {contact && (
                      <div className="flex flex-wrap gap-4">
                        <Link
                          href={`${base}?contact=${contact.id}`}
                          className="text-sm font-medium text-[#253471] underline"
                        >
                          Contact communication history
                        </Link>

                        <Link
                          href={`/${role}-portal/crm/contacts/${contact.id}`}
                          className="text-sm font-medium text-[#253471] underline"
                        >
                          Open CRM contact
                        </Link>
                      </div>
                    )}
                  </div>
                </details>
              );
            })}
          </div>
        )}

        <footer className="flex flex-wrap items-center justify-between gap-3 border-t p-4">
          <p className="text-xs text-gray-500">
            Page {data.page} of {data.totalPages}
          </p>

          <div className="flex gap-2">
            {data.page > 1 && (
              <Link href={pageLink(data.page - 1)} className="rounded-lg border px-3 py-2 text-sm">
                Previous
              </Link>
            )}

            {data.page < data.totalPages && (
              <Link href={pageLink(data.page + 1)} className="rounded-lg border px-3 py-2 text-sm">
                Next
              </Link>
            )}
          </div>
        </footer>
      </section>
    </div>
  );
}