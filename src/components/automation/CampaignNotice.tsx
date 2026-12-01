const notices: Record<string, string> = {
  saved: "Changes saved successfully.",
  prepared: "Audience prepared. No communications were queued.",
  cancelled: "Campaign cancelled.",
  archived: "Record archived.",
  invalid: "Check the submitted information and try again.",
  rejected: "Operation rejected. Check the current revision, configuration and permissions.",
};

export function CampaignNotice({ notice }: { notice?: string }) {
  if (!notice || !Object.hasOwn(notices, notice)) {
    return null;
  }

  const failed = notice === "invalid" || notice === "rejected";

  return (
    <div
      role="status"
      className={`rounded-xl border p-4 text-sm ${
        failed
          ? "border-red-200 bg-red-50 text-red-800"
          : "border-green-200 bg-green-50 text-green-800"
      }`}
    >
      {notices[notice]}
    </div>
  );
}