export const transactionFields =
    "id, opportunity_id, transaction_type, property_address, listing_id, status, contract_price, final_sale_price, contract_date, inspection_deadline, financing_deadline, expected_close_date, actual_close_date, updated_at";

export type Transaction = {
    id: string;
    opportunity_id: string;
    transaction_type: string;
    property_address: string;
    listing_id: string | null;
    status: string;
    contract_price: number | string | null;
    final_sale_price: number | string | null;
    contract_date: string | null;
    inspection_deadline: string | null;
    financing_deadline: string | null;
    expected_close_date: string | null;
    actual_close_date: string | null;
    updated_at: string;
};

export const panelClass =
    "rounded-xl border bg-white p-5";

export function money(value: number | string | null) {
    if (value === null) return "Not recorded";

    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        maximumFractionDigits: 2,
    }).format(Number(value));
}

export function dateLabel(value: string | null) {
    if (!value) return "Not scheduled";

    return new Intl.DateTimeFormat("en-US", {
        timeZone: "UTC",
        dateStyle: "medium",
    }).format(new Date(`${value}T12:00:00Z`));
}

export function todayKey() {
    const parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/Denver",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(new Date());

    const part = (type: string) =>
        parts.find(item => item.type === type)?.value ?? "";

    return `${part("year")}-${part("month")}-${part("day")}`;
}

export function addDays(value: string, days: number) {
    const date = new Date(`${value}T12:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
}

export function TransactionStatus({ status }: { status: string }) {
    const colors: Record<string, string> = {
        pending: "bg-amber-50 text-amber-800",
        under_contract: "bg-blue-50 text-blue-800",
        closed: "bg-green-50 text-green-800",
        cancelled: "bg-gray-100 text-gray-600",
    };

    return (
        <span className={`inline-block rounded-full px-3 py-1 text-xs font-medium capitalize ${
            colors[status] ?? "bg-gray-100 text-gray-600"
        }`}>
            {status.replaceAll("_", " ")}
        </span>
    );
}