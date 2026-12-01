import Link from "next/link";
import { requireOwnerSession } from "@/lib/supabase/owner-session";
import {
    ContactForm,
    ResultMessage,
    panelClass,
} from "../components";

export const dynamic = "force-dynamic";

export default async function NewContactPage({
    searchParams,
}: {
    searchParams: Promise<{ result?: string }>;
}) {
    await requireOwnerSession();

    const { result } = await searchParams;

    return (
        <div className="mx-auto max-w-4xl space-y-6">
            <Link
                href="/owner-portal/crm/contacts"
                className="text-sm text-[#253471]"
            >
                Back to contacts
            </Link>

            <header>
                <p className="text-xs uppercase tracking-widest text-[#8b7355]">
                    Sandstone CRM
                </p>

                <h1 className="mt-2 text-3xl font-semibold text-[#253471]">
                    Create contact
                </h1>

                <p className="mt-2 text-sm text-gray-500">
                    A website account is not required.
                    Provide a name, email, phone number or company.
                </p>
            </header>

            <ResultMessage result={result} />

            <section className={panelClass}>
                <ContactForm />
            </section>
        </div>
    );
}