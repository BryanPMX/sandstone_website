import Link from "next/link";
import { randomUUID } from "node:crypto";
import { Users } from "lucide-react";
import { loadOwnerEnrollments } from "@/lib/automation/lifecycle-data";
import {
  enrollContact,
  cancelEnrollment,
} from "@/lib/automation/lifecycle-actions";
import { LifecycleNotice } from "@/components/automation/LifecycleNotice";

export const dynamic = "force-dynamic";

const inputClass = "w-full rounded-lg border bg-white p-3 text-sm";

export default async function EnrollmentsPage({
  searchParams,
}: {
  searchParams: Promise<{ notice?: string }>;
}) {
  const query = await searchParams;

  const {
    enrollments,
    workflows,
    contacts,
    settings,
  } = await loadOwnerEnrollments();

  const activeWorkflows = workflows.filter(
    (workflow) => workflow.status === "active",
  );

  const executionAllowed =
    settings.execution_enabled && !settings.development_mode;

  const contactNames = new Map(
    contacts.map((contact) => [
      contact.id,
      `${contact.first_name} ${contact.last_name}`,
    ]),
  );

  const workflowNames = new Map(
    workflows.map((workflow) => [
      workflow.id,
      workflow.name,
    ]),
  );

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
        <h1 className="mt-4 text-3xl font-semibold">
          Workflow enrollments
        </h1>
        <p className="mt-2 text-sm text-white/75">
          Monitor contact participation and manage enrollment lifecycle.
        </p>
      </header>

      <LifecycleNotice notice={query.notice} />

      {!executionAllowed && (
        <div className="rounded-xl border border-[#d0ae8c] bg-[#f8f6f3] p-4 text-sm">
          Global execution is disabled. Manual enrollment is unavailable.
        </div>
      )}

      <details className="rounded-xl border bg-white p-5">
        <summary className="cursor-pointer font-semibold text-[#253471]">
          Manual enrollment
        </summary>

        <form action={enrollContact} className="mt-5 space-y-4">
          <input
            type="hidden"
            name="request_id"
            value={randomUUID()}
          />

          <label className="block space-y-1 text-sm">
            Workflow
            <select
              name="workflow_id"
              required
              disabled={!executionAllowed}
              className={inputClass}
            >
              <option value="">Select active workflow</option>
              {activeWorkflows.map((workflow) => (
                <option key={workflow.id} value={workflow.id}>
                  {workflow.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-sm">
            CRM contact
            <select
              name="contact_id"
              required
              disabled={!executionAllowed}
              className={inputClass}
            >
              <option value="">Select contact</option>
              {contacts.map((contact) => (
                <option key={contact.id} value={contact.id}>
                  {contact.first_name} {contact.last_name}
                </option>
              ))}
            </select>
          </label>

          <input
            name="confirmation"
            required
            pattern="ENROLL"
            placeholder="Type ENROLL"
            disabled={!executionAllowed}
            className={inputClass}
          />

          <button
            disabled={
              !executionAllowed ||
              !activeWorkflows.length ||
              !contacts.length
            }
            className="rounded-lg bg-[#253471] px-5 py-2.5 text-sm text-white disabled:opacity-40"
          >
            Enroll contact
          </button>
        </form>
      </details>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-[#253471]">
          Recent enrollments
        </h2>

        <p className="text-sm text-slate-500">
          Showing up to 200 recent enrollments.
        </p>

        {!enrollments.length && (
          <div className="rounded-xl border border-dashed bg-white p-10 text-center text-sm text-slate-500">
            No workflow enrollments yet.
          </div>
        )}

        {enrollments.map((enrollment) => (
          <article
            key={enrollment.id}
            className="space-y-4 rounded-xl border bg-white p-5"
          >
            <div className="flex justify-between gap-4">
              <div>
                <Link
                  href={`/owner-portal/automation/${enrollment.workflow_id}`}
                  className="font-semibold text-[#253471]"
                >
                  {workflowNames.get(enrollment.workflow_id) ?? "View workflow"}
                </Link>

                <Link
                  href={`/owner-portal/crm/contacts/${enrollment.contact_id}`}
                  className="mt-1 block text-sm text-slate-600 underline"
                >
                  {contactNames.get(enrollment.contact_id) ?? "View contact"}
                </Link>
              </div>

              <span className="h-fit rounded-full bg-slate-100 px-3 py-1 text-xs capitalize">
                {enrollment.status}
              </span>
            </div>

            <p className="text-xs text-slate-500">
              Enrolled: {new Date(enrollment.enrolled_at).toISOString()}
            </p>

            {["pending", "running", "waiting", "paused"].includes(
              enrollment.status,
            ) && (
              <details className="rounded-lg border border-red-200 p-4">
                <summary className="cursor-pointer text-sm font-medium text-red-700">
                  Cancel enrollment
                </summary>

                <form action={cancelEnrollment} className="mt-4 space-y-3">
                  <input
                    type="hidden"
                    name="enrollment_id"
                    value={enrollment.id}
                  />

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
                    pattern="CANCEL"
                    placeholder="Type CANCEL"
                    className={inputClass}
                  />

                  <button className="rounded-lg bg-red-700 px-4 py-2 text-sm text-white">
                    Cancel enrollment
                  </button>
                </form>
              </details>
            )}
          </article>
        ))}
      </section>
    </main>
  );
}