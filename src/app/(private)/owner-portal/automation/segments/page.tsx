import { SegmentPreview } from "@/components/automation/SegmentPreview";
import Link from "next/link";
import { Users, ShieldCheck } from "lucide-react";
import { loadSegments } from "@/lib/automation/campaign-data";
import { archiveSegment } from "@/lib/automation/campaign-actions";
import { SegmentForm } from "@/components/automation/SegmentForm";
import { CampaignNotice } from "@/components/automation/CampaignNotice";

export const dynamic = "force-dynamic";

export default async function SegmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const params = await searchParams;
  const segments = await loadSegments();

  return (
    <main className="space-y-6">
      <Link
        href="/owner-portal/automation"
        className="text-sm font-medium text-[#253471]"
      >
        Back to automation
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <Users size={30} className="text-[#d0ae8c]" />
        <h1 className="mt-4 text-3xl font-semibold">Audience segments</h1>
        <p className="mt-2 text-sm text-white/75">
          Organize CRM contacts using reusable audience conditions.
        </p>
      </header>

      <CampaignNotice notice={params.notice} />

      <div className="flex gap-3 rounded-xl border border-[#d0ae8c] bg-[#f8f6f3] p-4 text-sm">
        <ShieldCheck className="shrink-0 text-[#8b7355]" />
        Segment membership does not imply marketing consent.
        Eligibility is checked separately.
      </div>

      <details className="rounded-xl border bg-white p-5">
        <summary className="cursor-pointer font-semibold text-[#253471]">
          Create segment
        </summary>
        <div className="mt-5">
          <SegmentForm />
        </div>
      </details>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-[#253471]">
          Saved segments
        </h2>

        {!segments.length && (
          <p className="rounded-xl border border-dashed bg-white p-8 text-center text-sm text-slate-500">
            No audience segments yet.
          </p>
        )}

        {segments.map((segment) => (
          <article
            key={segment.id}
            className="space-y-4 rounded-xl border bg-white p-5"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="font-semibold text-[#253471]">
                  {segment.name}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {segment.description || "No description"}
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs capitalize">
                {segment.status}
              </span>
            </div>

            <p className="text-xs text-slate-500">
              Revision {segment.revision}
            </p>

            {segment.status === "active" && (
              <SegmentPreview
                key={`${segment.id}:${segment.revision}`}
                segmentId={segment.id}
              />
            )}

            {segment.status === "active" && (
              <>
                <details className="rounded-lg border p-4">
                  <summary className="cursor-pointer text-sm font-medium">
                    Edit segment
                  </summary>
                  <div className="mt-4">
                    <SegmentForm
                      key={`${segment.id}:${segment.revision}`}
                      segment={segment}
                    />
                  </div>
                </details>

                <details className="rounded-lg border border-red-200 p-4">
                  <summary className="cursor-pointer text-sm font-medium text-red-700">
                    Archive segment
                  </summary>
                  <form action={archiveSegment} className="mt-4 space-y-3">
                    <input type="hidden" name="id" value={segment.id} />
                    <input type="hidden" name="revision" value={segment.revision} />
                    <input
                      name="confirmation"
                      required
                      placeholder="Type ARCHIVE"
                      className="w-full rounded-lg border px-3 py-2 text-sm"
                    />
                    <button className="rounded-lg bg-red-700 px-4 py-2 text-sm text-white">
                      Archive
                    </button>
                  </form>
                </details>
              </>
            )}
          </article>
        ))}
      </section>
    </main>
  );
}