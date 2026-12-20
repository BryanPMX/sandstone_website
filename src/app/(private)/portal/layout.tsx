import "@/components/portal/portal-workspace.css";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getPortalProfile } from "@/lib/supabase/profile";
import PortalSidebar from "@/components/portal/PortalSidebar";
import PortalHeader from "@/components/portal/PortalHeader";
import { getUnreadNotificationCount } from "@/lib/supabase/communication";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Client Portal | Sandstone Real Estate Group",
  description: "Your personalized Sandstone real estate dashboard.",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function PortalLayout({
  children,
}: {
  children: ReactNode;
}) {
  const profile = await getPortalProfile();

  const unreadNotifications =
    await getUnreadNotificationCount().catch(() => null);

  return (
    <div className="sandstone-workspace client-workspace flex min-h-dvh bg-sandstone-off-white">
      <a
        href="#portal-main"
        className="sr-only z-[100] rounded-lg bg-[#253471] px-5 py-3 font-semibold text-white focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to main content
      </a>
      <PortalSidebar />

      <div className="flex min-w-0 flex-1 flex-col">
        <PortalHeader
          fullName={profile.fullName}
          email={profile.email}
          initials={profile.initials}
          unreadNotifications={unreadNotifications}
        />

        <main
          id="portal-main"
          tabIndex={-1}
          className="min-w-0 flex-1 p-3 outline-none sm:p-6 lg:p-8"
        >
          <div className="mx-auto w-full min-w-0 max-w-[1600px]">
            {children}
          </div>
        </main>

        <footer className="border-t border-gray-200 px-6 py-5 text-center text-xs text-gray-500">
          Sandstone Real Estate Group &mdash; Luxury. Lifestyle. Legacy.
        </footer>
      </div>
    </div>
  );
}
