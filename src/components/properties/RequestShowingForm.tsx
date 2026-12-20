import Link from "next/link";
import { CalendarDays } from "lucide-react";

type RequestShowingFormProps = {
  listingId: string;
  sparkId?: string;
  source?: string;
};

export function RequestShowingForm({
  listingId,
}: RequestShowingFormProps) {
  if (/^demo-/i.test(listingId)) return null;

  return (
    <section
      id="request-showing"
      className="scroll-mt-28 rounded-2xl border bg-white p-5 shadow-sm sm:p-6"
    >
      <CalendarDays className="mb-3 h-6 w-6 text-sandstone-navy" />

      <h2 className="text-xl font-bold text-sandstone-navy">
        Schedule a Private Tour
      </h2>

      <p className="mt-2 text-sm text-gray-600">
        Your Sandstone agent will coordinate your showing and
        add your confirmed appointment to your client portal.
      </p>

      <Link
        href="/portal/agent"
        className="mt-5 inline-flex min-h-[44px] items-center rounded-xl bg-sandstone-navy px-5 py-3 text-sm font-semibold text-white"
      >
        Contact My Agent
      </Link>
    </section>
  );
}