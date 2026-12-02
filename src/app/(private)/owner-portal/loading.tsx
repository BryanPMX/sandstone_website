export default function OwnerLoading() {
  return (
    <div
      role="status"
      aria-label="Loading owner workspace"
      className="space-y-6"
    >
      <p className="text-sm text-gray-500">
        Loading owner workspace...
      </p>

      <div className="h-32 rounded-2xl bg-gray-200 motion-safe:animate-pulse" />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 8 }, (_, index) => (
          <div
            key={index}
            className="h-28 rounded-xl border bg-white motion-safe:animate-pulse"
          />
        ))}
      </div>

      <div className="h-64 rounded-xl border bg-white motion-safe:animate-pulse" />
    </div>
  );
}