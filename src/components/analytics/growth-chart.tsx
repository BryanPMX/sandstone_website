import type { AnalyticsMetric } from "@/lib/analytics/types";

export function GrowthChart({
  data,
}: {
  data: AnalyticsMetric[];
}) {
  const width = 800;
  const height = 220;
  const padding = 24;
  const maximum = Math.max(
    1,
    ...data.map((item) => item.value)
  );

  const points = data.map((item, index) => {
    const x =
      padding +
      (index / Math.max(1, data.length - 1)) *
        (width - padding * 2);

    const y =
      height -
      padding -
      (item.value / maximum) *
        (height - padding * 2);

    return { x, y, ...item };
  });

  const line = points
    .map((point) => `${point.x},${point.y}`)
    .join(" ");

  return (
    <section className="rounded-xl border border-[#b79678]/20 bg-white p-6 shadow-sm">
      <h2 className="font-semibold text-[#253471]">
        Contact growth
      </h2>

      <p className="mt-1 text-xs text-gray-500">
        New contacts per day, among currently non-archived contacts.
      </p>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        role="img"
        aria-label="Daily new contact counts"
        className="mt-5 w-full"
      >
        {[0, 1, 2, 3, 4].map((tick) => {
          const y =
            padding +
            (tick / 4) * (height - padding * 2);

          return (
            <line
              key={tick}
              x1={padding}
              x2={width - padding}
              y1={y}
              y2={y}
              stroke="#e8e3dc"
              strokeDasharray="4 4"
            />
          );
        })}

        {points.length > 1 && (
          <polyline
            points={line}
            fill="none"
            stroke="#253471"
            strokeWidth="3"
            strokeLinejoin="round"
            strokeLinecap="round"
          />
        )}

        {points.map((point) => (
          <circle
            key={point.label}
            cx={point.x}
            cy={point.y}
            r={data.length > 90 ? 1.5 : 3}
            fill="#b79678"
          >
            <title>
              {point.label}: {point.value}
            </title>
          </circle>
        ))}
      </svg>

      <div className="flex justify-between text-xs text-gray-500">
        <span>{data[0]?.label}</span>
        <span>{data[data.length - 1]?.label}</span>
      </div>

      <details className="mt-4 text-sm text-[#253471]">
        <summary className="cursor-pointer">
          View daily counts
        </summary>
        <div className="mt-3 max-h-64 overflow-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr>
                <th className="p-2">Date</th>
                <th className="p-2 text-right">Contacts</th>
              </tr>
            </thead>
            <tbody>
              {data.map((item) => (
                <tr
                  key={item.label}
                  className="border-t border-gray-100"
                >
                  <td className="p-2">{item.label}</td>
                  <td className="p-2 text-right">
                    {item.value}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}