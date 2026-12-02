export default function AgentPortalLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="space-y-6"
    >
      <span className="sr-only">
        Loading agent workspace
      </span>

      <div
        aria-hidden="true"
        className="space-y-6 motion-safe:animate-pulse"
      >
        <div className="h-40 rounded-2xl bg-[#253471]/10" />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 8 }, (_, index) => (
            <div
              key={index}
              className="space-y-4 rounded-xl border bg-white p-5"
            >
              <div className="h-5 w-5 rounded bg-gray-200" />
              <div className="h-3 w-2/3 rounded bg-gray-200" />
              <div className="h-8 w-1/3 rounded bg-gray-200" />
            </div>
          ))}
        </div>

        <div className="grid gap-5 xl:grid-cols-2">
          <div className="h-64 rounded-xl border bg-white" />
          <div className="h-64 rounded-xl border bg-white" />
        </div>
      </div>
    </div>
  );
}