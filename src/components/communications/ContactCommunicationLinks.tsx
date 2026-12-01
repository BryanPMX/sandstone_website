import Link from "next/link";

import {
  Mail,
  MessageSquare,
  ArrowRight,
} from "lucide-react";

type Props = {
  role: "owner" | "agent";
  contactId: string;
};

export function ContactCommunicationLinks({
  role,
  contactId,
}: Props) {
  const base = `/${role}-portal/communications`;
  const query = new URLSearchParams({
    contact: contactId,
  }).toString();

  return (
    <section className="rounded-xl border border-gray-200 bg-white p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <MessageSquare className="h-5 w-5 text-[#b79678]" />

            <h2 className="text-lg font-semibold text-[#253471]">
              Communications
            </h2>
          </div>

          <p className="mt-2 max-w-xl text-sm leading-relaxed text-gray-500">
            Create personalized email and SMS drafts or review
            communication activity associated with this contact.
          </p>
        </div>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <Link
          href={`${base}/compose?${query}`}
          className="flex items-center gap-3 rounded-xl bg-[#253471] p-4 text-white transition hover:bg-[#1d2858]"
        >
          <Mail className="h-5 w-5 shrink-0 text-[#d0ae8c]" />

          <div className="flex-1">
            <p className="text-sm font-semibold">
              Compose message
            </p>

            <p className="mt-1 text-xs text-white/70">
              Create an email or SMS draft
            </p>
          </div>

          <ArrowRight className="h-4 w-4 shrink-0" />
        </Link>

        <Link
          href={`${base}?${query}`}
          className="flex items-center gap-3 rounded-xl border border-gray-200 p-4 text-[#253471] transition hover:bg-[#f8f6f3]"
        >
          <MessageSquare className="h-5 w-5 shrink-0 text-[#8b7355]" />

          <div className="flex-1">
            <p className="text-sm font-semibold">
              Communication history
            </p>

            <p className="mt-1 text-xs text-gray-500">
              Review messages and delivery status
            </p>
          </div>

          <ArrowRight className="h-4 w-4 shrink-0" />
        </Link>
      </div>

      {role === "owner" && (
        <Link
          href={`${base}/consent?${query}`}
          className="mt-4 inline-flex rounded-lg border px-4 py-2 text-sm font-medium text-[#253471] hover:bg-[#f8f6f3]"
        >
          Manage consent and preferences
        </Link>
      )}

      <p className="mt-4 text-xs leading-relaxed text-gray-500">
        Delivery remains subject to recipient consent,
        suppression rules and system communication settings.
      </p>
    </section>
  );
}