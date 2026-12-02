import Link from "next/link";
import { Inbox } from "lucide-react";

type WorkspaceEmptyStateProps = {
  title: string;
  description: string;
  action?: {
    href: string;
    label: string;
  };
};

export default function WorkspaceEmptyState({
  title,
  description,
  action,
}: WorkspaceEmptyStateProps) {
  return (
    <section className="rounded-2xl border border-dashed border-gray-300 bg-white px-5 py-10 text-center sm:px-10">
      <Inbox
        aria-hidden="true"
        className="mx-auto h-9 w-9 text-[#8b7355]"
      />

      <h2 className="mt-4 text-lg font-semibold text-[#253471]">
        {title}
      </h2>

      <p className="mx-auto mt-2 max-w-lg text-sm leading-6 text-gray-600">
        {description}
      </p>

      {action && (
        <Link
          href={action.href}
          className="mt-5 inline-flex min-h-11 items-center justify-center rounded-xl bg-[#253471] px-5 py-3 text-sm font-semibold text-white"
        >
          {action.label}
        </Link>
      )}
    </section>
  );
}