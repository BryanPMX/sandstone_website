import { activateWorkflow } from "@/lib/automation/lifecycle-actions";

export function WorkflowActivation({
  workflowId,
  revision,
}: {
  workflowId: string;
  revision: number;
}) {
  return (
    <section className="space-y-4 rounded-xl border bg-white p-5">
      <h2 className="font-semibold text-[#253471]">
        Activate or resume workflow
      </h2>

      <p className="text-sm text-slate-600">
        Make the published workflow active. This does not enable
        global execution, marketing delivery or external providers.
      </p>

      <form action={activateWorkflow} className="space-y-3">
        <input type="hidden" name="workflow_id" value={workflowId} />
        <input type="hidden" name="revision" value={revision} />

        <input
          name="confirmation"
          required
          pattern="ACTIVATE"
          placeholder="Type ACTIVATE"
          className="w-full rounded-lg border p-3 text-sm"
        />

        <button className="rounded-lg bg-[#253471] px-4 py-2 text-sm font-semibold text-white">
          Activate workflow
        </button>
      </form>
    </section>
  );
}