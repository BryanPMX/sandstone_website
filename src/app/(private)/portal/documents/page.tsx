import Link from "next/link";
import {
  ArrowLeft,
  FolderClosed,
  FileText,
  ShieldCheck,
  Clock,
  CheckCircle,
  Download,
  ExternalLink,
  AlertCircle,
} from "lucide-react";

import {
  getClientDocuments,
  getDocumentSummary,
  type DocumentCategory,
  type DocumentStatus,
} from "@/lib/supabase/documents";

export const dynamic = "force-dynamic";

const categoryLabels: Record<DocumentCategory, string> = {
  purchase_agreement: "Purchase Agreement",
  listing_agreement: "Listing Agreement",
  disclosure: "Disclosure",
  inspection: "Inspection",
  financing: "Financing",
  closing: "Closing",
  other: "Other",
};

const statusLabels: Record<DocumentStatus, string> = {
  available: "Available",
  needs_review: "Needs Review",
  completed: "Completed",
};

const statusStyles: Record<DocumentStatus, string> = {
  available: "bg-blue-50 text-blue-700",
  needs_review: "bg-amber-50 text-amber-800",
  completed: "bg-green-50 text-green-700",
};

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;

  if (bytes < 1048576) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / 1048576).toFixed(1)} MB`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Denver",
  }).format(new Date(value));
}

export default async function DocumentsPage() {
  const result = await Promise.all([
    getClientDocuments(),
    getDocumentSummary(),
  ])
    .then(([documents, summary]) => ({
      documents,
      summary,
      failed: false,
    }))
    .catch(() => ({
      documents: [],
      summary: null,
      failed: true,
    }));

  const { documents, summary, failed } = result;

  const stats = [
    {
      label: "Total Documents",
      value: summary?.total,
      icon: FolderClosed,
    },
    {
      label: "Needs Review",
      value: summary?.needsReview,
      icon: Clock,
    },
    {
      label: "Completed",
      value: summary?.completed,
      icon: CheckCircle,
    },
  ];

  return (
    <div className="space-y-6">
      <Link
        href="/portal"
        className="inline-flex items-center gap-2 text-sm font-medium text-sandstone-navy hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to overview
      </Link>

      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-sandstone-bronze">
          Client Portal
        </p>

        <h2 className="mt-2 text-3xl font-bold text-sandstone-navy">
          Documents
        </h2>

        <p className="mt-3 text-sm text-gray-500">
          Access your real estate documents in one secure place.
        </p>
      </div>

      <section
        aria-label="Document summary"
        className="grid grid-cols-1 gap-3 sm:grid-cols-3"
      >
        {stats.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="rounded-xl border border-gray-200 bg-white p-5"
          >
            <Icon className="h-5 w-5 text-sandstone-bronze" />

            <p className="mt-4 text-3xl font-bold text-sandstone-navy">
              {value ?? "Unavailable"}
            </p>

            <p className="mt-2 text-sm font-medium text-gray-600">
              {label}
            </p>
          </div>
        ))}
      </section>

      <section className="flex items-start gap-4 rounded-xl border border-[#e6d8c9] bg-[#f3ebe2] p-5">
        <ShieldCheck className="h-6 w-6 shrink-0 text-sandstone-bronze" />

        <div>
          <h3 className="text-sm font-semibold text-sandstone-navy">
            Secure document access
          </h3>

          <p className="mt-1 text-sm leading-relaxed text-[#725b43]">
            Only documents shared with your account are accessible here.
          </p>
        </div>
      </section>

      {failed ? (
        <section
          role="alert"
          className="rounded-2xl border border-amber-200 bg-amber-50 p-8 text-center"
        >
          <AlertCircle className="mx-auto h-8 w-8 text-amber-700" />

          <h3 className="mt-4 font-semibold text-amber-900">
            Documents temporarily unavailable
          </h3>

          <p className="mt-2 text-sm text-amber-800">
            We could not load your documents. Please try again shortly.
          </p>

          <a
            href="/portal/documents"
            className="mt-5 inline-flex rounded-lg bg-sandstone-navy px-5 py-2.5 text-sm font-semibold text-white"
          >
            Try again
          </a>
        </section>
      ) : documents.length === 0 ? (
        <section className="rounded-2xl border border-gray-200 bg-white px-6 py-20 text-center">
          <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl bg-[#f3ebe2]">
            <FolderClosed className="h-9 w-9 text-sandstone-bronze" />
          </div>

          <h3 className="mt-6 text-xl font-bold text-sandstone-navy">
            No documents yet
          </h3>

          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-gray-500">
            Your real estate documents will appear here once shared by your Sandstone team.
          </p>
        </section>
      ) : (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xl font-semibold text-sandstone-navy">
              Your Documents
            </h3>

            <p className="text-sm text-gray-500">
              Showing {documents.length} of {summary?.total ?? documents.length}
            </p>
          </div>

          {documents.map((document) => {
            const href = `/api/portal/documents/${document.id}`;

            return (
              <article
                key={document.id}
                className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6"
              >
                <div className="flex items-start gap-4">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#f3ebe2]">
                    <FileText className="h-6 w-6 text-sandstone-bronze" />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h4 className="break-words font-semibold text-sandstone-navy">
                        {document.title}
                      </h4>

                      <span
                        className={`rounded-full px-3 py-1 text-xs font-medium ${statusStyles[document.status]}`}
                      >
                        {statusLabels[document.status]}
                      </span>
                    </div>

                    {document.description && (
                      <p className="mt-2 break-words text-sm leading-relaxed text-gray-500">
                        {document.description}
                      </p>
                    )}

                    <p className="mt-2 break-all text-xs text-gray-500">
                      {document.file_name}
                    </p>

                    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-gray-500">
                      <span>{categoryLabels[document.category]}</span>
                      <span>PDF</span>
                      <span>{formatFileSize(document.file_size)}</span>
                      <span>{formatDate(document.created_at)}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex flex-wrap gap-3 border-t border-gray-100 pt-4">
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 rounded-lg bg-sandstone-navy px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
                  >
                    <ExternalLink className="h-4 w-4" />
                    View PDF
                  </a>

                  <a
                    href={`${href}?download=1`}
                    className="inline-flex items-center gap-2 rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-semibold text-sandstone-navy hover:bg-gray-50"
                  >
                    <Download className="h-4 w-4" />
                    Download
                  </a>
                </div>
              </article>
            );
          })}

          {summary && summary.total > documents.length && (
            <p className="text-sm text-gray-500">
              Showing your 100 most recent documents. Contact your Sandstone team if you need an older document.
            </p>
          )}
        </section>
      )}

      <p className="text-center text-xs tracking-wide text-gray-500">
        Your next chapter begins with Sandstone.
      </p>
    </div>
  );
}