import { CommunicationDashboard } from "@/components/communications/CommunicationDashboard";
import type { CommunicationFilters } from "@/lib/communications/portal-data";

export const dynamic = "force-dynamic";

export default async function AgentCommunicationsPage({
  searchParams,
}: {
  searchParams: Promise<CommunicationFilters>;
}) {
  return (
    <CommunicationDashboard
      role="agent"
      searchParams={await searchParams}
    />
  );
}