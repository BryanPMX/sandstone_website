import { requireOwnerSession } from "@/lib/supabase/owner-session";

export default async function OwnerAuditPage() {
  const { supabase } = await requireOwnerSession();

  const { data, error } = await supabase
    .from("owner_audit_log")
    .select("id, action, target_user_id, created_at")
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) {
    throw new Error("Unable to load administrative audit history.");
  }

  return (
    <div className="space-y-5">
      <h2 className="text-2xl font-bold text-[#253471]">
        Administrative Audit History
      </h2>

      <div className="rounded-xl border bg-white p-6">
        {!data?.length ? (
          <p className="text-sm text-gray-500">
            No administrative events recorded yet.
          </p>
        ) : (
          data.map((event) => (
            <div key={event.id} className="border-b py-4 last:border-b-0">
              <p className="font-semibold text-[#253471]">
                {event.action}
              </p>
              <p className="text-xs text-gray-500">
                {new Date(event.created_at).toLocaleString("en-US", {
                  timeZone: "America/Denver",
                })}
              </p>
            </div>
          ))
        )}
      </div>
    </div>
  );
}