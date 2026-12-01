const messages: Record<string, string> = {
  created: "Workflow created.",
  updated: "Workflow details updated.",
  draft_created: "Draft version ready.",
  published: "Version published. Workflow remains paused.",
  paused: "Workflow paused.",
  archived: "Workflow archived.",
  invalid: "Invalid workflow request.",
  rejected: "Request rejected. Refresh and check the current workflow state.",
  publish_rejected: "Publication rejected. Check the saved graph and supported configurations.",
};

export function AutomationNotice({
  notice,
}: {
  notice?: string;
}) {
  if (!notice || !Object.hasOwn(messages, notice)) {
    return null;
  }

  const error = ["invalid", "rejected", "publish_rejected"].includes(notice);

  return (
    <div
      role="status"
      className={`rounded-xl border p-4 text-sm ${
        error
          ? "border-red-200 bg-red-50 text-red-800"
          : "border-emerald-200 bg-emerald-50 text-emerald-800"
      }`}
    >
      {messages[notice]}
    </div>
  );
}