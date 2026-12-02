type WorkspaceStatusProps = {
  label: string;
  tone?: "neutral" | "success" | "warning" | "danger";
};

const styles = {
  neutral: "bg-gray-100 text-gray-700",
  success: "bg-emerald-50 text-emerald-800",
  warning: "bg-amber-50 text-amber-900",
  danger: "bg-red-50 text-red-800",
};

export default function WorkspaceStatus({
  label,
  tone = "neutral",
}: WorkspaceStatusProps) {
  return (
    <span
      className={`inline-flex max-w-full items-center rounded-full px-3 py-1 text-xs font-semibold ${styles[tone]}`}
    >
      {label}
    </span>
  );
}