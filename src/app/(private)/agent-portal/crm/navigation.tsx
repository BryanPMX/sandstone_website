"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
    LayoutDashboard,
    Users,
    UserRoundPlus,
    Columns3,
    CalendarClock,
    Activity,
    BriefcaseBusiness,
    CalendarDays,
} from "lucide-react";

const base = "/agent-portal/crm";

const navigation = [
    {
        label: "Overview",
        href: base,
        icon: LayoutDashboard,
    },
    {
        label: "Contacts",
        href: `${base}/contacts`,
        icon: Users,
    },
    {
        label: "Leads",
        href: `${base}/leads`,
        icon: UserRoundPlus,
    },
    {
        label: "Sales pipeline",
        href: `${base}/board`,
        icon: Columns3,
    },
    {
        label: "Follow-ups",
        href: `${base}/follow-ups`,
        icon: CalendarClock,
    },
    {
        label: "Activity",
        href: `${base}/activity`,
        icon: Activity,
    },
    {
        label: "Transactions",
        href: `${base}/transactions`,
        icon: BriefcaseBusiness,
    },
    {
        label: "Deadlines",
        href: `${base}/transactions/deadlines`,
        icon: CalendarDays,
    },
];

export function AgentCrmNavigation() {
    const pathname = usePathname();

    function isActive(href: string) {
        if (href === base) {
            return pathname === base;
        }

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
            aria-label="CRM navigation"
            className="overflow-x-auto rounded-xl border bg-white p-2"
        >
            <div className="flex min-w-max items-center gap-1">
                {navigation.map(item => {
                    const active = isActive(item.href);
                    const Icon = item.icon;

                    return (
                        <Link
                            key={item.href}
                            href={item.href}
                            aria-current={active ? "page" : undefined}
                            className={`flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                                active
                                    ? "bg-[#253471] text-white"
                                    : "text-[#2d2f36] hover:bg-[#f8f6f3]"
                            }`}
                        >
                            <Icon className="h-4 w-4 shrink-0" />
                            {item.label}
                        </Link>
                    );
                })}
            </div>
        </nav>
    );
}