"use client";

import WorkspaceError from "@/components/portal/WorkspaceError";

export default function ErrorBoundary({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return <WorkspaceError reset={reset} home="/agent-portal" />;
}