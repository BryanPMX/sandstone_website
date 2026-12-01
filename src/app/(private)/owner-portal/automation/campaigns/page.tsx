import Link from "next/link";
import { Megaphone, ShieldCheck } from "lucide-react";
import {
  loadCampaigns,
  loadCampaignRecipients,
} from "@/lib/automation/campaign-data";
import {
  prepareCampaign,
  cancelCampaign,
  archiveCampaign,
} from "@/lib/automation/campaign-actions";
import { CampaignForm } from "@/components/automation/CampaignForm";
import { CampaignNotice } from "@/components/automation/CampaignNotice";
import { isAutomationId } from "@/lib/automation/types";

export const dynamic = "force-dynamic";

const base = "/owner-portal/automation/campaigns";
const inputClass = "w-full rounded-lg border px-3 py-2 text-sm";

export default async function CampaignsPage({
  searchParams,
}: {
  searchParams: Promise<{
    notice?: string;
    snapshot?: string;
  }>;
}) {
  const params = await searchParams;
  const { campaigns, segments, templates, snapshots } =
    await loadCampaigns();

  const selectedSnapshot =
    params.snapshot && isAutomationId(params.snapshot)
      ? snapshots.find((item) => item.id === params.snapshot)
      : undefined;

  const recipients = selectedSnapshot
    ? await loadCampaignRecipients(selectedSnapshot.id)
    : [];

  return (
    <main className="space-y-6">
      <Link
        href="/owner-portal/automation"
        className="text-sm font-medium text-[#253471]"
      >
        Back to automation
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <Megaphone size={30} className="text-[#d0ae8c]" />
        <h1 className="mt-4 text-3xl font-semibold">Marketing campaigns</h1>
        <p className="mt-2 text-sm text-white/75">
          Prepare email and SMS audiences with consent-aware eligibility checks.
        </p>
      </header>

      <CampaignNotice notice={params.notice} />

      <div className="flex gap-3 rounded-xl border border-[#d0ae8c] bg-[#f8f6f3] p-4">
        <ShieldCheck className="shrink-0 text-[#8b7355]" />
        <div>
          <p className="font-semibold text-[#253471]">
            Preparation mode only
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Campaigns cannot send messages or release delivery jobs.
            Recipient eligibility must be checked again before future delivery.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ["Displayed campaigns", campaigns.length],
          ["Draft", campaigns.filter((c) => c.status === "draft").length],
          ["Prepared", campaigns.filter((c) => c.status === "prepared").length],
          ["Cancelled", campaigns.filter((c) => c.status === "cancelled").length],
        ].map(([label, value]) => (
          <div key={label} className="rounded-xl border bg-white p-5">
            <p className="text-sm text-slate-500">{label}</p>
            <p className="mt-2 text-3xl font-semibold text-[#253471]">
              {value}
            </p>
          </div>
        ))}
      </div>

      <details className="rounded-xl border bg-white p-5">
        <summary className="cursor-pointer font-semibold text-[#253471]">
          Create campaign
        </summary>
        <div className="mt-5">
          <CampaignForm segments={segments} templates={templates} />
        </div>
      </details>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-[#253471]">
          Campaigns
        </h2>

        {!campaigns.length && (
          <p className="rounded-xl border border-dashed bg-white p-8 text-center text-sm text-slate-500">
            No campaigns yet.
          </p>
        )}

        {campaigns.map((campaign) => {
          const snapshot = snapshots.find(
            (item) => item.campaign_id === campaign.id,
          );

          const segment = segments.find(
            (item) => item.id === campaign.segment_id,
          );

          return (
            <article
              key={campaign.id}
              className="space-y-4 rounded-xl border bg-white p-5"
            >
              <div className="flex justify-between gap-4">
                <div>
                  <h3 className="font-semibold text-[#253471]">
                    {campaign.name}
                  </h3>
                  <p className="mt-1 text-sm text-slate-500">
                    {campaign.channel.toUpperCase()} | {segment?.name ?? "Segment"} | Template v{campaign.template_version}
                  </p>
                  {campaign.description && (
                    <p className="mt-2 text-sm text-slate-600">
                      {campaign.description}
                    </p>
                  )}
                </div>
                <span className="h-fit rounded-full bg-slate-100 px-3 py-1 text-xs capitalize">
                  {campaign.status}
                </span>
              </div>

              {campaign.scheduled_at && (
                <p className="text-xs text-slate-500">
                  Planned UTC schedule: {new Date(campaign.scheduled_at).toISOString()}
                </p>
              )}

              {snapshot && (
                <div className="space-y-3 rounded-xl bg-[#f8f6f3] p-4">
                  <div className="grid grid-cols-3 gap-3 text-sm">
                    <div>
                      <p className="text-slate-500">Matched</p>
                      <p className="text-xl font-semibold">{snapshot.matched_count}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Eligible</p>
                      <p className="text-xl font-semibold text-green-700">
                        {snapshot.eligible_count}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Excluded</p>
                      <p className="text-xl font-semibold">
                        {snapshot.matched_count - snapshot.eligible_count}
                      </p>
                    </div>
                  </div>
                  <Link
                    href={`${base}?snapshot=${snapshot.id}#recipients`}
                    className="text-sm font-semibold text-[#253471] underline"
                  >
                    Review audience snapshot
                  </Link>
                </div>
              )}

              {campaign.status === "draft" && (
                <>
                  <details className="rounded-lg border p-4">
                    <summary className="cursor-pointer text-sm font-medium">
                      Edit draft
                    </summary>
                    <div className="mt-4">
                      <CampaignForm
                        key={`${campaign.id}:${campaign.revision}`}
                        campaign={campaign}
                        segments={segments}
                        templates={templates}
                      />
                    </div>
                  </details>

                  <form action={prepareCampaign} className="space-y-3 rounded-lg border p-4">
                    <input type="hidden" name="id" value={campaign.id} />
                    <input type="hidden" name="revision" value={campaign.revision} />
                    <p className="text-sm text-slate-600">
                      Freeze the audience and template into a preparation snapshot.
                    </p>
                    <input
                      name="confirmation"
                      placeholder="Type PREPARE"
                      required
                      className={inputClass}
                    />
                    <button className="rounded-lg bg-[#253471] px-4 py-2 text-sm text-white">
                      Prepare audience
                    </button>
                  </form>
                </>
              )}

              {["draft", "prepared"].includes(campaign.status) && (
                <details className="rounded-lg border border-red-200 p-4">
                  <summary className="cursor-pointer text-sm font-medium text-red-700">
                    Cancel campaign
                  </summary>
                  <form action={cancelCampaign} className="mt-4 space-y-3">
                    <input type="hidden" name="id" value={campaign.id} />
                    <input type="hidden" name="revision" value={campaign.revision} />
                    <textarea
                      name="reason"
                      required
                      minLength={3}
                      maxLength={500}
                      placeholder="Cancellation reason"
                      className={inputClass}
                    />
                    <input
                      name="confirmation"
                      required
                      placeholder="Type CANCEL"
                      className={inputClass}
                    />
                    <button className="rounded-lg bg-red-700 px-4 py-2 text-sm text-white">
                      Cancel campaign
                    </button>
                  </form>
                </details>
              )}

              {campaign.status === "cancelled" && (
                <form action={archiveCampaign} className="space-y-3 rounded-lg border p-4">
                  <input type="hidden" name="id" value={campaign.id} />
                  <input type="hidden" name="revision" value={campaign.revision} />
                  <input
                    name="confirmation"
                    required
                    placeholder="Type ARCHIVE"
                    className={inputClass}
                  />
                  <button className="rounded-lg bg-slate-700 px-4 py-2 text-sm text-white">
                    Archive campaign
                  </button>
                </form>
              )}
            </article>
          );
        })}
      </section>

      {selectedSnapshot && (
        <section
          id="recipients"
          className="space-y-4 rounded-xl border bg-white p-5"
        >
          <div className="flex justify-between">
            <h2 className="font-semibold text-[#253471]">
              Audience snapshot
            </h2>
            <Link href={base} className="text-sm underline">
              Close
            </Link>
          </div>

          <p className="text-sm text-slate-500">
            Historical preparation results. Showing up to 100 recipients.
          </p>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-slate-500">
                  <th className="p-3">Contact</th>
                  <th className="p-3">Status</th>
                  <th className="p-3">Exclusion reason</th>
                </tr>
              </thead>
              <tbody>
                {recipients.map((recipient) => (
                  <tr key={recipient.id} className="border-b">
                    <td className="p-3">
                      <Link
                        href={`/owner-portal/crm/contacts/${recipient.contact_id}`}
                        className="text-[#253471] underline"
                      >
                        View contact
                      </Link>
                    </td>
                    <td className="p-3 capitalize">{recipient.status}</td>
                    <td className="p-3">
                      {recipient.exclusion_reason?.replaceAll("_", " ") ?? "-"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {!recipients.length && (
            <p className="text-sm text-slate-500">
              No recipients in this snapshot.
            </p>
          )}
        </section>
      )}
    </main>
  );
}