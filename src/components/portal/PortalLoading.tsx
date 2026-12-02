type PortalLoadingProps = {
  label?: string;
};

export default function PortalLoading({
  label = "Loading your workspace",
}: PortalLoadingProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="space-y-6"
    >
      <div className="rounded-2xl bg-[#253471] p-6 text-white">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#d0ae8c]">
          Sandstone Real Estate Group
        </p>

        <p className="mt-3 text-xl font-semibold">
          {label}
        </p>

        <p className="mt-2 text-sm text-white/75">
          Please wait while your information is retrieved.
        </p>
      </div>

      <div
        aria-hidden="true"
        className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="rounded-xl border bg-white p-5"
          >
            <div className="h-3 w-24 rounded bg-gray-200 motion-safe:animate-pulse" />
            <div className="mt-4 h-8 w-20 rounded bg-gray-200 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>

      <div
        aria-hidden="true"
        className="space-y-4 rounded-xl border bg-white p-6"
      >
        {Array.from({ length: 5 }, (_, index) => (
          <div
            key={index}
            className="h-10 rounded-lg bg-gray-100 motion-safe:animate-pulse"
          />
        ))}
      </div>
    </div>
  );
}