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
  getFilteredClientDocuments,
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

type DocumentSearchParams = {
  q?: string;
  category?: string;
  status?: string;
  page?: string;
};

export default async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<DocumentSearchParams>;
}) {
  const params = await searchParams;

  const search =
    typeof params.q === "string"
      ? params.q.trim().slice(0, 100)
      : "";

  const category =
    typeof params.category === "string" &&
    Object.prototype.hasOwnProperty.call(
      categoryLabels,
      params.category
    )
      ? (params.category as DocumentCategory)
      : undefined;

  const status =
    typeof params.status === "string" &&
    Object.prototype.hasOwnProperty.call(
      statusLabels,
      params.status
    )
      ? (params.status as DocumentStatus)
      : undefined;

  const requestedPage = Number(params.page ?? "1");

  const currentPage = Number.isSafeInteger(requestedPage)
    ? Math.max(1, Math.min(10000, requestedPage))
    : 1;

  const hasFilters = Boolean(search || category || status);

  function pageHref(page: number) {
    const query = new URLSearchParams();

    if (search) query.set("q", search);
    if (category) query.set("category", category);
    if (status) query.set("status", status);
    if (page > 1) query.set("page", String(page));

    const suffix = query.toString();

    return suffix
      ? `/portal/documents?${suffix}`
      : "/portal/documents";
  }

  const result = await Promise.all([
    getFilteredClientDocuments(
      search,
      category,
      status,
      currentPage
    ),
    getDocumentSummary(),
  ])
    .then(([listing, summary]) => ({
      documents: listing.documents,
      listing,
      summary,
      failed: false,
    }))
    .catch(() => ({
      documents: [],
      listing: null,
      summary: null,
      failed: true,
    }));

  const { documents, listing, summary, failed } = result;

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

      <section className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6">
        <h3 className="text-lg font-semibold text-sandstone-navy">
          Find a document
        </h3>

        <form
          action="/portal/documents"
          method="get"
          className="mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-4"
        >
          <label className="block">
            <span className="text-sm font-medium text-gray-700">
              Document title
            </span>

            <input
              type="search"
              name="q"
              defaultValue={search}
              maxLength={100}
              placeholder="Search documents"
              className="mt-2 w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm"
            />
          </label>

          <label className="block">
            <span className="text-sm font-medium text-gray-700">
              Category
            </span>

            <select
              name="category"
              defaultValue={category ?? ""}
              className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm"
            >
              <option value="">All categories</option>

              {Object.entries(categoryLabels).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                )
              )}
            </select>
          </label>

          <label className="block">
            <span className="text-sm font-medium text-gray-700">
              Status
            </span>

            <select
              name="status"
              defaultValue={status ?? ""}
              className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm"
            >
              <option value="">All statuses</option>

              {Object.entries(statusLabels).map(
                ([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                )
              )}
            </select>
          </label>

          <div className="flex items-end gap-2">
            <button
              type="submit"
              className="rounded-lg bg-sandstone-navy px-5 py-2.5 text-sm font-semibold text-white"
            >
              Search
            </button>

            <Link
              href="/portal/documents"
              className="rounded-lg border border-gray-200 px-4 py-2.5 text-sm font-medium text-gray-600"
            >
              Clear
            </Link>
          </div>
        </form>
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
            {hasFilters
              ? "No matching documents"
              : currentPage > 1
                ? "No documents on this page"
                : "No documents yet"}
          </h3>

          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-gray-500">
            {hasFilters
              ? "Try another search or change your document filters."
              : currentPage > 1
                ? "Return to the first page to review your documents."
                : "Your real estate documents will appear here once shared by your Sandstone team."}
          </p>

          <Link
            href={
              hasFilters || currentPage > 1
                ? "/portal/documents"
                : "/portal/messages"
            }
            className="mt-5 inline-flex rounded-lg bg-sandstone-navy px-5 py-2.5 text-sm font-semibold text-white"
          >
            {hasFilters || currentPage > 1
              ? "View all documents"
              : "Message my team"}
          </Link>
        </section>
      ) : (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xl font-semibold text-sandstone-navy">
              Your Documents
            </h3>

            <p className="text-sm text-gray-500">
              {listing
                ? `Showing ${(listing.page - 1) * listing.pageSize + 1}-${(listing.page - 1) * listing.pageSize + documents.length} of ${listing.total}`
                : `${documents.length} documents`}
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

                {document.status === "needs_review" && (
                  <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-4">
                    <p className="text-sm font-semibold text-amber-900">
                      Review requested
                    </p>

                    <p className="mt-1 text-xs leading-relaxed text-amber-800">
                      Review this document and contact your Sandstone
                      team if you have questions. Opening or downloading
                      a document does not mark it as completed.
                    </p>
                  </div>
                )}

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

          {listing && listing.totalPages > 1 && (
            <nav
              aria-label="Document pagination"
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-white p-4"
            >
              {listing.page > 1 ? (
                <Link
                  href={pageHref(listing.page - 1)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-sandstone-navy"
                >
                  Previous
                </Link>
              ) : (
                <span className="px-4 py-2 text-sm text-gray-400">
                  Previous
                </span>
              )}

              <span className="text-sm text-gray-600">
                Page {listing.page} of {listing.totalPages}
              </span>

              {listing.page < Math.min(listing.totalPages, 10000) ? (
                <Link
                  href={pageHref(listing.page + 1)}
                  className="rounded-lg border border-gray-200 px-4 py-2 text-sm font-semibold text-sandstone-navy"
                >
                  Next
                </Link>
              ) : (
                <span className="px-4 py-2 text-sm text-gray-400">
                  Next
                </span>
              )}
            </nav>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-[#e5dfd7] bg-[#f8f6f3] p-6">
        <h3 className="text-lg font-semibold text-sandstone-navy">
          Need help with your documents?
        </h3>

        <p className="mt-2 text-sm leading-relaxed text-gray-600">
          Your Sandstone team can help explain document requirements,
          transaction milestones, and next steps.
        </p>

        <div className="mt-5 grid gap-3 sm:grid-cols-3">
          {[
            {
              title: "Message my team",
              description: "Ask a document question",
              href: "/portal/messages",
            },
            {
              title: "My assigned agent",
              description: "View agent information",
              href: "/portal/agent",
            },
            {
              title: "My real estate journey",
              description: "Review your progress",
              href: "/portal/journey",
            },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-xl border border-[#e5dfd7] bg-white p-4 transition hover:border-[#b79678]"
            >
              <p className="text-sm font-semibold text-sandstone-navy">
                {item.title}
              </p>

              <p className="mt-1 text-xs text-gray-500">
                {item.description}
              </p>
            </Link>
          ))}
        </div>
      </section>

      <p className="text-center text-xs tracking-wide text-gray-500">
        Your next chapter begins with Sandstone.
      </p>
    </div>
  );
}