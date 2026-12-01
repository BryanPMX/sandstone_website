const styles: Record<string, string> = {
  draft: "bg-slate-100 text-slate-700",
  queued: "bg-amber-50 text-amber-800",
  processing: "bg-blue-50 text-blue-800",
  submitted: "bg-blue-50 text-blue-800",
  sent: "bg-blue-50 text-blue-800",
  delivered: "bg-emerald-50 text-emerald-800",
  received: "bg-emerald-50 text-emerald-800",
  failed: "bg-red-50 text-red-800",
  bounced: "bg-red-50 text-red-800",
  complained: "bg-red-50 text-red-800",
  suppressed: "bg-amber-50 text-amber-800",
  cancelled: "bg-slate-100 text-slate-700",
  uncertain: "bg-amber-50 text-amber-800",
};

export function CommunicationStatus({
  status,
}: {
  status: string;
}) {
  return (
    <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium capitalize ${
      styles[status] ?? "bg-gray-100 text-gray-700"
    }`}>
      {status.replaceAll("_", " ")}
    </span>
  );
}