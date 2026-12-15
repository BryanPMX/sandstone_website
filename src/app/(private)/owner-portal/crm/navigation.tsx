"use client";

import Link from "next/link";
import { PhoneOff } from "lucide-react";
import { usePathname } from "next/navigation";
import {
    LayoutDashboard,
    Users,
    UserRoundPlus,
    GitBranch,
    Columns3,
    BriefcaseBusiness,
    CalendarDays,
    BarChart3,
    CalendarClock,
} from "lucide-react";

const base = "/owner-portal/crm";

const navigation = [
    {
        label: "Do Not Call",
        href: "/owner-portal/do-not-call",
        icon: PhoneOff,
    },
    { label: "Overview", href: base, icon: LayoutDashboard },
    { label: "Command center", href: `${base}/oversight`, icon: BarChart3 },
    { label: "Contacts", href: `${base}/contacts`, icon: Users },
    { label: "Leads", href: `${base}/leads`, icon: UserRoundPlus },
    { label: "Pipelines", href: `${base}/pipelines`, icon: GitBranch },
    { label: "Kanban", href: `${base}/board`, icon: Columns3 },
    { label: "Follow-ups", href: `${base}/follow-ups`, icon: CalendarClock },
    { label: "Transactions", href: `${base}/transactions`, icon: BriefcaseBusiness },
    { label: "Deadlines", href: `${base}/transactions/deadlines`, icon: CalendarDays },
];

export function OwnerCrmNavigation() {
    const pathname = usePathname();

    function isActive(href: string) {
        if (href === base) return pathname === base;

        if (href === `${base}/board`) {
            return pathname === href
                || pathname.startsWith(`${base}/opportunities/`);
        }

        if (href === `${base}/transactions`) {
            return (
                pathname === href
                || pathname.startsWith(`${href}/`)
            ) && !pathname.startsWith(`${href}/deadlines`);
        }

        return pathname === href
            || pathname.startsWith(`${href}/`);
    }

    return (
        <nav
            aria-label="Owner CRM navigation"
            className="overflow-x-auto rounded-xl border bg-white p-2"
        >
            <div className="flex min-w-max gap-1">
                {navigation.map(item => {
                    const active = isActive(item.href);
                    const Icon = item.icon;

                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                            className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-medium ${
                                active
                                    ? "bg-[#253471] text-white"
                                    : "text-[#2d2f36] hover:bg-[#f8f6f3]"
                            }`}
                        >
                            <Icon className="h-4 w-4" />
                            {item.label}
                        </Link>
                    );
                })}
            </div>
        </nav>
    );
}