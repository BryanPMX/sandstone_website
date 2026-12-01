import type { AnalyticsMetric } from "@/lib/analytics/types";
import {
  formatLabel,
  formatNumber,
} from "@/lib/analytics/format";

type Props = {
  title: string;
  description?: string;
  data: AnalyticsMetric[];
};

export function ReportChart({
  title,
  description,
  data,
}: Props) {
  const maximum = Math.max(
    1,
    ...data.map((item) => item.value)
  );

  return (
    <section className="min-w-0 rounded-xl border border-[#b79678]/20 bg-white p-6 shadow-sm">
      <h2 className="font-semibold text-[#253471]">
        {title}
      </h2>

      {description && (
        <p className="mt-1 text-xs text-gray-500">
          {description}
        </p>
      )}

      {data.length === 0 ? (
        <p className="py-10 text-center text-sm text-gray-500">
          No records available.
        </p>
      ) : (
        <div className="mt-6 max-h-96 space-y-4 overflow-y-auto">
          {data.map((item, index) => (
            <div key={`${item.label}-${index}`}>
              <div className="mb-2 flex items-center justify-between gap-4 text-sm">
                <span className="break-words text-gray-600">
                  {formatLabel(item.label)}
                </span>
                <span className="font-semibold text-[#253471]">
                  {formatNumber(item.value)}
                </span>
              </div>

              <div className="h-2.5 overflow-hidden rounded-full bg-[#f8f6f3]">
                <div
                  className="h-full rounded-full bg-[#253471]"
                  style={{
                    width: `${(item.value / maximum) * 100}%`,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}