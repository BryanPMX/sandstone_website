import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { agents } from "@/data/agents";
import { prepareInvitation, cancelInvitation } from "./actions";

export const dynamic = "force-dynamic";

const messages: Record<string, string> = {
  prepared: "Invitation draft prepared. Nothing was sent.",
  cancelled: "Invitation cancelled.",
  invalid: "Review the invitation details and try again.",
  duplicate: "An invitation draft already exists for this email or employee.",
  unavailable: "The request could not be completed. Review the account and invitation status.",
};

export default async function InvitationsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { supabase } = await requireOwnerSession();
  const { status } = await searchParams;

  const { data, error } = await supabase
    .from("account_invitations")
    .select("id,email,account_type,agent_slug,status,created_at,expires_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    throw new Error("Unable to load account invitations.");
  }

  const invitations = data ?? [];

  return (
    <div className="space-y-6">
      <header>
        <Link
          href="/owner-portal/settings"
          className="text-sm text-[#8b7355]"
        >
          Administrative settings
        </Link>

        <h1 className="mt-3 text-3xl font-semibold text-[#253471]">
          Account invitations
        </h1>

        <p className="mt-2 text-sm text-gray-600">
          Prepare and manage client and employee invitation drafts.
        </p>
      </header>

      <section className="rounded-xl border border-amber-200 bg-amber-50 p-5">
        <h2 className="font-semibold text-amber-900">
          Invitation delivery disabled
        </h2>
        <p className="mt-2 text-sm text-amber-800">
          Drafts do not create accounts, send emails, generate
          acceptance links or grant portal access.
        </p>
      </section>

      {status && messages[status] && (
        <div role="status" className="rounded-lg border bg-white p-4 text-sm">
          {messages[status]}
        </div>
      )}

      <section className="rounded-xl border bg-white p-6">
        <h2 className="font-semibold text-[#253471]">
          Prepare invitation
        </h2>

        <form action={prepareInvitation} className="mt-5 space-y-4">
          <label className="block text-sm font-medium">
            Recipient email
            <input
              name="email"
              type="email"
              required
              maxLength={254}
              className="mt-1 w-full rounded-lg border p-3"
            />
          </label>

          <label className="block text-sm font-medium">
            Account type
            <select
              name="account_type"
              defaultValue="client"
              className="mt-1 w-full rounded-lg border p-3"
            >
              <option value="client">Client</option>
              <option value="agent">Employee</option>
            </select>
          </label>

          <label className="block text-sm font-medium">
            Employee profile (employee invitations only)
            <select
              name="agent_slug"
              defaultValue=""
              className="mt-1 w-full rounded-lg border p-3"
            >
              <option value="">Not applicable</option>
              {agents.map((agent) => (
                <option key={agent.slug} value={agent.slug}>
                  {agent.name}
                </option>
              ))}
            </select>
          </label>

          <p className="text-xs text-gray-500">
            Drafts expire after seven days. Cancel expired drafts
            before preparing replacements.
          </p>

          <button
            type="submit"
            className="rounded-lg bg-[#253471] px-5 py-3 text-sm font-medium text-white"
          >
            Prepare draft
          </button>
        </form>
      </section>

      <section className="rounded-xl border bg-white p-6">
        <h2 className="font-semibold text-[#253471]">
          Recent invitations
        </h2>

        {invitations.length === 0 && (
          <p className="mt-4 text-sm text-gray-500">
            No invitation drafts have been prepared.
          </p>
        )}

        <div className="mt-4 divide-y">
          {invitations.map((invitation) => {
            const expired =
              new Date(invitation.expires_at).getTime() <= Date.now();

            const displayStatus =
              invitation.status === "cancelled"
                ? "Cancelled"
                : expired
                  ? "Expired"
                  : "Draft";

            return (
              <article
                key={invitation.id}
                className="flex flex-wrap items-start justify-between gap-4 py-5"
              >
                <div className="min-w-0">
                  <p className="break-all font-medium">
                    {invitation.email}
                  </p>

                  <p className="mt-1 text-sm text-gray-500">
                    {invitation.account_type === "agent"
                      ? "Employee"
                      : "Client"}
                    {" - "}
                    {displayStatus}
                  </p>

                  {invitation.agent_slug && (
                    <p className="mt-1 text-xs text-gray-500">
                      Profile: {invitation.agent_slug}
                    </p>
                  )}

                  <p className="mt-1 text-xs text-gray-500">
                    Expires:{" "}
                    {new Date(invitation.expires_at).toLocaleDateString(
                      "en-US",
                      { timeZone: "America/Denver" }
                    )}
                  </p>
                </div>

                {invitation.status === "draft" && (
                  <form action={cancelInvitation} className="space-y-2">
                    <input
                      type="hidden"
                      name="invitation_id"
                      value={invitation.id}
                    />

                    <label className="flex items-center gap-2 text-xs">
                      <input type="checkbox" name="confirm" required />
                      Confirm cancellation
                    </label>

                    <button
                      type="submit"
                      className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700"
                    >
                      Cancel draft
                    </button>
                  </form>
                )}
              </article>
            );
          })}
        </div>

        <p className="mt-4 text-xs text-gray-500">
          Showing up to 100 recent invitation records.
        </p>
      </section>
    </div>
  );
}