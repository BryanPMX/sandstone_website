const messages: Record<string, string> = {
  activated: "Workflow activated. Global execution settings are unchanged.",
  enrolled: "Contact enrolled successfully.",
  cancelled: "Enrollment cancelled.",
  saved: "Safe automation settings updated.",
  shutdown: "Automation emergency shutdown completed.",
  invalid: "Check the submitted information.",
  rejected: "Operation rejected by the current permissions, settings or workflow state.",
};

export function LifecycleNotice({
  notice,
}: {
  notice?: string;
}) {
  if (!notice || !Object.hasOwn(messages, notice)) {
    return null;
  }

  const failed = ["invalid", "rejected"].includes(notice);

  return (
    <div
      role="status"
      className={`rounded-xl border p-4 text-sm ${
        failed
          ? "border-red-200 bg-red-50 text-red-800"
          : "border-green-200 bg-green-50 text-green-800"
      }`}
    >
      {messages[notice]}
    </div>
  );
}