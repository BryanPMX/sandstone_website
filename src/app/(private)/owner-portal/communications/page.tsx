import { CommunicationDashboard } from "@/components/communications/CommunicationDashboard";
import type { CommunicationFilters } from "@/lib/communications/portal-data";

export const dynamic = "force-dynamic";

export default async function OwnerCommunicationsPage({
  searchParams,
}: {
  searchParams: Promise<CommunicationFilters>;
}) {
  return (
    <CommunicationDashboard
      role="owner"
      searchParams={await searchParams}
    />
  );
}