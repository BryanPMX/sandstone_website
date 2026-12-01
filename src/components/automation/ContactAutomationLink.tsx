import Link from "next/link";
import { Workflow } from "lucide-react";

export function ContactAutomationLink({
  role,
}: {
  role: "owner" | "agent";
}) {
  const href =
    role === "owner"
      ? "/owner-portal/automation/enrollments"
      : "/agent-portal/automation";

  return (
    <Link
      href={href}
      className="inline-flex items-center gap-2 rounded-lg border bg-white px-4 py-2.5 text-sm font-semibold text-[#253471] hover:border-[#b79678]"
    >
      <Workflow size={17} />
      View automation enrollments
    </Link>
  );
}