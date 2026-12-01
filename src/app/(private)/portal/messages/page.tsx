import Link from "next/link";
import { MessageSquare, ArrowLeft } from "lucide-react";

export default function Page() {
  return (
    <div className="space-y-6">
      <Link
        href="/portal"
        className="inline-flex items-center gap-2 text-sm font-medium text-sandstone-navy hover:underline"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to overview
      </Link>

      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-sandstone-bronze">
          Client Portal
        </p>
        <h2 className="mt-2 text-3xl font-bold text-sandstone-navy">
          Messages
        </h2>
        <p className="mt-3 text-sm text-gray-500">
          Communicate with your real estate team.
        </p>
      </div>

      <section className="rounded-2xl border border-gray-200 bg-white px-6 py-20 text-center">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-2xl bg-[#f3ebe2]">
          <MessageSquare className="h-9 w-9 text-sandstone-bronze" />
        </div>

        <h3 className="mt-6 text-xl font-bold text-sandstone-navy">
          Messages
        </h3>

        <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-gray-500">
          This feature is currently being prepared for your personalized Sandstone experience.
        </p>

        <span className="mt-5 inline-block rounded-full bg-[#f3ebe2] px-4 py-2 text-xs font-semibold text-sandstone-bronze">
          Coming soon
        </span>
      </section>
    </div>
  );
}