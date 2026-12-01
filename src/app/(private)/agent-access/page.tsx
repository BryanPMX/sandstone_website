import Link from "next/link";

export const dynamic = "force-dynamic";

export default function AgentAccessPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f8f6f3] p-6">
      <section className="w-full max-w-lg rounded-2xl border bg-white p-8">
        <p className="text-xs font-semibold uppercase tracking-widest text-[#8b7355]">
          Sandstone Real Estate Group
        </p>
        <h1 className="mt-4 text-2xl font-bold text-[#253471]">
          Agent access restricted
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-gray-600">
          Your account is not currently authorized to enter the Agent Portal.
          Contact your Sandstone administrator for assistance.
        </p>
        <Link href="/login" className="mt-6 inline-block rounded-lg bg-[#253471] px-5 py-3 text-sm font-semibold text-white">
          Return to login
        </Link>
      </section>
    </main>
  );
}