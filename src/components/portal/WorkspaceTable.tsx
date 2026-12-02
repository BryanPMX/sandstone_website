import type { ReactNode } from "react";

type WorkspaceTableProps = {
  label: string;
  children: ReactNode;
};

export default function WorkspaceTable({
  label,
  children,
}: WorkspaceTableProps) {
  return (
    <div className="min-w-0 rounded-xl border bg-white">
      <div
        role="region"
        aria-label={label}
        tabIndex={0}
        className="overflow-x-auto rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#253471]"
      >
        {children}
      </div>
    </div>
  );
}