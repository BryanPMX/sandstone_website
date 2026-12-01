type Props = {
  label: string;
  value: string;
  description?: string;
};

export function MetricCard({
  label,
  value,
  description,
}: Props) {
  return (
    <article className="rounded-xl border border-[#b79678]/20 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-gray-500">
        {label}
      </p>
      <p className="mt-3 break-words text-3xl font-semibold tracking-tight text-[#253471]">
        {value}
      </p>
      {description && (
        <p className="mt-2 text-xs leading-relaxed text-gray-500">
          {description}
        </p>
      )}
    </article>
  );
}