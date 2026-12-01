import { CommunicationComposePage } from "@/components/communications/CommunicationComposePage";

export const dynamic = "force-dynamic";

export default async function ComposePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; contact?: string }>;
}) {
  return (
    <CommunicationComposePage
      role="owner"
      searchParams={await searchParams}
    />
  );
}