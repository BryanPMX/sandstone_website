export default function Loading() {
  return (
    <div
      role="status"
      aria-label="Loading client portal"
      aria-busy="true"
      className="space-y-6"
    >
      <span className="sr-only">
        Loading your client workspace.
      </span>

      <div className="rounded-2xl border border-[#e5dfd7] bg-white p-6">
        <div className="h-4 w-28 rounded bg-[#eee4d9] motion-safe:animate-pulse" />
        <div className="mt-4 h-8 w-2/3 max-w-sm rounded bg-gray-200 motion-safe:animate-pulse" />
        <div className="mt-4 h-4 w-full max-w-md rounded bg-gray-100 motion-safe:animate-pulse" />
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="rounded-2xl border border-[#e5dfd7] bg-white p-5"
          >
            <div className="h-10 w-10 rounded-xl bg-[#eee4d9] motion-safe:animate-pulse" />
            <div className="mt-5 h-7 w-16 rounded bg-gray-200 motion-safe:animate-pulse" />
            <div className="mt-3 h-4 w-28 rounded bg-gray-100 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        {Array.from({ length: 2 }, (_, index) => (
          <div
            key={index}
            className="min-h-56 rounded-2xl border border-[#e5dfd7] bg-white p-6"
          >
            <div className="h-5 w-40 rounded bg-gray-200 motion-safe:animate-pulse" />
            <div className="mt-6 h-4 w-full rounded bg-gray-100 motion-safe:animate-pulse" />
            <div className="mt-4 h-4 w-3/4 rounded bg-gray-100 motion-safe:animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  );
}