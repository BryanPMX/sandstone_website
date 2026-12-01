import { requireOwnerSession } from "@/lib/supabase/owner-session";
import { manageTransaction } from "./transaction-actions";

type Opportunity = {
    id: string;
    pipeline_id: string;
    status: string;
    property_address: string | null;
    estimated_value: number | string | null;
    expected_close_date: string | null;
};

type Transaction = {
    id: string;
    opportunity_id: string;
    transaction_type: string;
    property_address: string;
    status: string;
    contract_price: number | string | null;
    final_sale_price: number | string | null;
    commission_rate: number | string | null;
    gross_commission: number | string | null;
    contract_date: string | null;
    inspection_deadline: string | null;
    financing_deadline: string | null;
    expected_close_date: string | null;
    actual_close_date: string | null;
    notes: string | null;
    updated_at: string;
};

type History = {
    id: string;
    action: string;
    reason: string | null;
    created_at: string;
    previous_data: Record<string, unknown> | null;
    new_data: Record<string, unknown>;
};

const field =
    "mt-1 w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm";

const panel =
    "rounded-xl border border-gray-200 bg-white p-6";

const button =
    "rounded-lg bg-[#253471] px-5 py-2.5 text-sm font-medium text-white hover:bg-[#1d2858]";

const statusNames: Record<string, string> = {
    pending: "Pending",
    under_contract: "Under contract",
    closed: "Closed",
    cancelled: "Cancelled",
};

const messages: Record<string, string> = {
    saved: "Transaction saved successfully.",
    conflict: "The transaction changed. Review the latest information before saving again.",
    duplicate: "This opportunity already has a transaction.",
    protected: "The current opportunity or transaction status prevents this operation.",
    invalid: "Review the transaction amounts, dates and required fields.",
    error: "Unable to save the transaction.",
};

function money(value: number | string | null) {
    if (value === null) return "Not specified";

    return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
    }).format(Number(value));
}

function HiddenFields({
    opportunityId,
    transaction,
    operation,
}: {
    opportunityId: string;
    transaction?: Transaction;
    operation: string;
}) {
    return (
        <>
            <input
                type="hidden"
                name="opportunity_id"
                value={opportunityId}
            />

            <input
                type="hidden"
                name="operation"
                value={operation}
            />

            {transaction && (
                <>
                    <input
                        type="hidden"
                        name="transaction_id"
                        value={transaction.id}
                    />

                    <input
                        type="hidden"
                        name="version"
                        value={transaction.updated_at}
                    />
                </>
            )}
        </>
    );
}

function TransactionForm({
    opportunity,
    transaction,
    pipelineType,
}: {
    opportunity: Opportunity;
    transaction?: Transaction;
    pipelineType: string;
}) {
    const dates = [
        ["contract_date", "Contract date"],
        ["inspection_deadline", "Inspection deadline"],
        ["financing_deadline", "Financing deadline"],
        ["expected_close_date", "Expected closing date"],
    ] as const;

    return (
        <form action={manageTransaction} className="space-y-5">
            <HiddenFields
                opportunityId={opportunity.id}
                transaction={transaction}
                operation={transaction ? "edit" : "create"}
            />

            <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium">
                    Transaction type

                    <select
                        name="transaction_type"
                        defaultValue={
                            transaction?.transaction_type ??
                            pipelineType
                        }
                        className={field}
                    >
                        <option value="buyer">Buyer</option>
                        <option value="seller">Seller</option>
                        <option value="other">Other</option>
                    </select>
                </label>

                <label className="block text-sm font-medium">
                    Property address

                    <input
                        name="property_address"
                        required
                        maxLength={500}
                        defaultValue={
                            transaction?.property_address ??
                            opportunity.property_address ??
                            ""
                        }
                        className={field}
                    />
                </label>

                <label className="block text-sm font-medium">
                    Contract price ($)

                    <input
                        name="contract_price"
                        type="number"
                        min="0"
                        max="999999999999.99"
                        step="0.01"
                        defaultValue={
                            transaction?.contract_price ?? ""
                        }
                        className={field}
                    />
                </label>

                <label className="block text-sm font-medium">
                    Commission rate (%)

                    <input
                        name="commission_rate"
                        type="number"
                        min="0"
                        max="100"
                        step="0.0001"
                        defaultValue={
                            transaction?.commission_rate ?? ""
                        }
                        className={field}
                    />
                </label>

                {dates.map(([name, label]) => (
                    <label
                        key={name}
                        className="block text-sm font-medium"
                    >
                        {label}

                        <input
                            name={name}
                            type="date"
                            defaultValue={
                                transaction
                                    ? transaction[name] ?? ""
                                    : name === "expected_close_date"
                                        ? opportunity.expected_close_date ?? ""
                                        : ""
                            }
                            className={field}
                        />
                    </label>
                ))}
            </div>

            <label className="block text-sm font-medium">
                Transaction notes

                <textarea
                    name="notes"
                    rows={4}
                    maxLength={20000}
                    defaultValue={transaction?.notes ?? ""}
                    className={field}
                />
            </label>

            <p className="text-xs text-gray-500">
                Gross commission is calculated by the database.
                Contract price and commission rate are not assumed
                from opportunity estimates.
            </p>

            <button type="submit" className={button}>
                {transaction ? "Save transaction" : "Create transaction"}
            </button>
        </form>
    );
}

function StatusForm({
    opportunity,
    transaction,
    status,
}: {
    opportunity: Opportunity;
    transaction: Transaction;
    status: "under_contract" | "closed" | "cancelled";
}) {
    return (
        <details className="rounded-lg border p-4">
            <summary className="cursor-pointer text-sm font-medium text-[#253471]">
                {status === "under_contract"
                    ? "Mark under contract"
                    : status === "closed"
                        ? "Close transaction"
                        : "Cancel transaction"}
            </summary>

            <form action={manageTransaction} className="mt-4 space-y-4">
                <HiddenFields
                    opportunityId={opportunity.id}
                    transaction={transaction}
                    operation="set_status"
                />

                <input
                    type="hidden"
                    name="status"
                    value={status}
                />

                {status === "closed" && (
                    <div className="grid gap-4 sm:grid-cols-2">
                        <label className="block text-sm font-medium">
                            Final sale price ($)

                            <input
                                name="final_sale_price"
                                type="number"
                                min="0.01"
                                max="999999999999.99"
                                step="0.01"
                                required
                                className={field}
                            />
                        </label>

                        <label className="block text-sm font-medium">
                            Actual closing date

                            <input
                                name="actual_close_date"
                                type="date"
                                required
                                className={field}
                            />
                        </label>
                    </div>
                )}

                <label className="block text-sm font-medium">
                    {status === "cancelled"
                        ? "Cancellation reason (required)"
                        : "Reason or additional notes"}

                    <textarea
                        name="reason"
                        rows={3}
                        required={status === "cancelled"}
                        maxLength={5000}
                        className={field}
                    />
                </label>

                <label className="flex items-start gap-2 text-sm">
                    <input
                        type="checkbox"
                        name="confirmed"
                        value="yes"
                        required
                        className="mt-1"
                    />

                    <span>
                        I confirm this transaction status change.
                        {status !== "under_contract" &&
                            " The completed record will become read-only."}
                    </span>
                </label>

                <button
                    type="submit"
                    className={
                        status === "cancelled"
                            ? "rounded-lg bg-red-700 px-4 py-2 text-sm text-white"
                            : button
                    }
                >
                    Confirm {statusNames[status].toLowerCase()}
                </button>
            </form>
        </details>
    );
}

export async function TransactionPanel({
    opportunity,
    result,
}: {
    opportunity: Opportunity;
    result?: string;
}) {
    const { supabase } = await requireOwnerSession();

    const [record, pipeline] = await Promise.all([
        supabase
            .from("crm_transactions")
            .select("id, opportunity_id, transaction_type, property_address, listing_id, status, contract_price, final_sale_price, contract_date, inspection_deadline, financing_deadline, expected_close_date, actual_close_date, notes, created_by, created_at, updated_at")
            .eq("opportunity_id", opportunity.id)
            .maybeSingle(),

        supabase
            .from("crm_pipelines")
            .select("pipeline_type, active")
            .eq("id", opportunity.pipeline_id)
            .single(),
    ]);

    if (record.error || pipeline.error || !pipeline.data) {
        throw new Error("Unable to load transaction information.");
    }

    const financialResponse = record.data
        ? await supabase.rpc("crm_owner_transaction_financials", {
            p_ids: [record.data.id],
        })
        : { data: [], error: null };

    if (financialResponse.error) {
        throw new Error("Unable to load transaction financials.");
    }

    const transaction = record.data
        ? ({
            ...record.data,
            commission_rate:
                financialResponse.data?.[0]?.commission_rate ?? null,
            gross_commission:
                financialResponse.data?.[0]?.gross_commission ?? null,
        } as Transaction)
        : null;

    const editable =
        transaction?.status === "pending" ||
        transaction?.status === "under_contract";

    let history: History[] = [];

    if (transaction) {
        const response = await supabase
            .from("crm_transaction_history")
            .select(
                "id, action, reason, created_at, previous_data, new_data"
            )
            .eq("transaction_id", transaction.id)
            .order("created_at", { ascending: false })
            .limit(100);

        if (response.error) {
            throw new Error("Unable to load transaction history.");
        }

        history = (response.data ?? []) as History[];
    }

    return (
        <section id="transaction" className="scroll-mt-6 space-y-5">
            <div className={panel}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                    <h2 className="text-lg font-semibold text-[#253471]">
                        Real estate transaction
                    </h2>

                    {transaction && (
                        <span className="rounded-full bg-[#f8f6f3] px-3 py-1.5 text-xs font-medium text-[#253471]">
                            {statusNames[transaction.status]}
                        </span>
                    )}
                </div>

                {result && messages[result] && (
                    <p
                        role="status"
                        className={`mt-4 rounded-lg border p-3 text-sm ${
                            result === "saved"
                                ? "border-green-200 bg-green-50 text-green-800"
                                : "border-red-200 bg-red-50 text-red-800"
                        }`}
                    >
                        {messages[result]}
                    </p>
                )}

                {transaction && (
                    <div className="mt-5 rounded-lg border border-[#b79678]/40 bg-[#f8f6f3] p-4">
                        <h3 className="text-sm font-semibold text-[#253471]">
                            Deal lifecycle
                        </h3>

                        <div className="mt-3 grid gap-2 sm:grid-cols-3">
                            {[
                                {
                                    label: "Opportunity",
                                    value: opportunity.status,
                                },
                                {
                                    label: "Transaction",
                                    value: transaction.status,
                                },
                                {
                                    label: "Financial record",
                                    value: transaction.status === "closed"
                                        ? "Finalized"
                                        : transaction.status === "cancelled"
                                            ? "Cancelled"
                                            : "In progress",
                                },
                            ].map(item => (
                                <div
                                    key={item.label}
                                    className="rounded-lg bg-white p-3"
                                >
                                    <p className="text-xs text-gray-500">
                                        {item.label}
                                    </p>

                                    <p className="mt-1 text-sm font-medium capitalize text-[#253471]">
                                        {item.value.replaceAll("_", " ")}
                                    </p>
                                </div>
                            ))}
                        </div>

                        {(
                            (
                                transaction.status === "closed" &&
                                opportunity.status !== "won"
                            ) ||
                            (
                                transaction.status === "under_contract" &&
                                opportunity.status === "lost"
                            ) ||
                            (
                                transaction.status === "pending" &&
                                opportunity.status !== "open"
                            )
                        ) && (
                            <p
                                role="alert"
                                className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800"
                            >
                                Review the opportunity and transaction
                                statuses before making additional changes.
                            </p>
                        )}

                        {transaction.status === "under_contract" &&
                            opportunity.status === "won" && (
                            <p className="mt-3 text-sm text-[#253471]">
                                The opportunity is won. Record the actual
                                closing date and final sale price when
                                the transaction closes.
                            </p>
                        )}

                        <p className="mt-3 text-xs text-gray-500">
                            Pipeline progress and transaction completion
                            are tracked separately. A won opportunity
                            does not by itself confirm a completed closing.
                        </p>
                    </div>
                )}
                {!transaction ? (
                    <div className="mt-5">
                        {opportunity.status === "open" &&
                        pipeline.data.active ? (
                            <details>
                                <summary className="cursor-pointer font-medium text-[#253471]">
                                    + Create transaction
                                </summary>

                                <div className="mt-5">
                                    <TransactionForm
                                        opportunity={opportunity}
                                        pipelineType={pipeline.data.pipeline_type}
                                    />
                                </div>
                            </details>
                        ) : (
                            <p className="text-sm text-gray-500">
                                Transaction creation requires an open
                                opportunity in an active pipeline.
                            </p>
                        )}
                    </div>
                ) : (
                    <>
                        <p className="mt-4 text-sm font-medium">
                            {transaction.property_address}
                        </p>

                        <div className="mt-5 grid gap-4 sm:grid-cols-3">
                            {[
                                ["Contract price", money(transaction.contract_price)],
                                ["Final sale price", money(transaction.final_sale_price)],
                                [
                                    transaction.status === "closed"
                                        ? "Final gross commission"
                                        : transaction.status === "cancelled"
                                            ? "Historical commission estimate"
                                            : "Estimated gross commission",
                                    money(transaction.gross_commission),
                                ],
                            ].map(([label, value]) => (
                                <div
                                    key={label}
                                    className="rounded-lg bg-[#f8f6f3] p-4"
                                >
                                    <p className="text-xs text-gray-500">
                                        {label}
                                    </p>

                                    <p className="mt-2 text-xl font-semibold text-[#253471]">
                                        {value}
                                    </p>
                                </div>
                            ))}
                        </div>

                        <dl className="mt-6 grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-3">
                            {[
                                ["Transaction type", transaction.transaction_type],
                                [
                                    "Commission rate",
                                    transaction.commission_rate === null
                                        ? null
                                        : `${transaction.commission_rate}%`,
                                ],
                                ["Contract date", transaction.contract_date],
                                ["Inspection deadline", transaction.inspection_deadline],
                                ["Financing deadline", transaction.financing_deadline],
                                ["Expected closing", transaction.expected_close_date],
                                ["Actual closing", transaction.actual_close_date],
                            ].map(([label, value]) => (
                                <div key={label}>
                                    <dt className="text-gray-500">
                                        {label}
                                    </dt>

                                    <dd className="mt-1 font-medium capitalize">
                                        {value ?? "Not specified"}
                                    </dd>
                                </div>
                            ))}
                        </dl>

                        {transaction.notes && (
                            <p className="mt-5 whitespace-pre-wrap break-words border-t pt-4 text-sm text-gray-600">
                                {transaction.notes}
                            </p>
                        )}

                        {editable && (
                            <details className="mt-6 border-t pt-5">
                                <summary className="cursor-pointer font-medium text-[#253471]">
                                    Edit transaction
                                </summary>

                                <div className="mt-5">
                                    <TransactionForm
                                        opportunity={opportunity}
                                        transaction={transaction}
                                        pipelineType={pipeline.data.pipeline_type}
                                    />
                                </div>
                            </details>
                        )}

                        {editable && (
                            <div className="mt-6 space-y-3 border-t pt-5">
                                <h3 className="text-sm font-semibold">
                                    Transaction status
                                </h3>

                                {transaction.status === "pending" &&
                                opportunity.status === "open" &&
                                pipeline.data.active && (
                                    <StatusForm
                                        opportunity={opportunity}
                                        transaction={transaction}
                                        status="under_contract"
                                    />
                                )}

                                {transaction.status === "under_contract" && (
                                    opportunity.status === "won" ? (
                                        <StatusForm
                                            opportunity={opportunity}
                                            transaction={transaction}
                                            status="closed"
                                        />
                                    ) : (
                                        <p className="rounded-lg bg-[#f8f6f3] p-3 text-sm text-gray-600">
                                            Mark the associated opportunity
                                            won before recording the final
                                            transaction closing.
                                        </p>
                                    )
                                )}

                                {opportunity.status !== "won" && (
                                    <StatusForm
                                        opportunity={opportunity}
                                        transaction={transaction}
                                        status="cancelled"
                                    />
                                )}

                                {opportunity.status === "won" &&
                                transaction.status === "pending" && (
                                    <p className="text-sm text-amber-700">
                                        This pending transaction requires
                                        opportunity status reconciliation
                                        before proceeding.
                                    </p>
                                )}
                            </div>
                        )}

                        {!editable && (
                            <p className="mt-5 border-t pt-4 text-sm text-gray-500">
                                This completed transaction is read-only.
                                Its financial records and history are retained.
                            </p>
                        )}
                    </>
                )}
            </div>

            {transaction && (
                <div className={panel}>
                    <h3 className="font-semibold text-[#253471]">
                        Transaction history
                    </h3>

                    <div className="mt-4 divide-y">
                        {history.map(item => (
                            <article key={item.id} className="py-4 text-sm">
                                <p className="font-medium capitalize">
                                    {item.action.replaceAll("_", " ")}
                                </p>

                                <p className="mt-1 text-gray-600">
                                    {String(item.previous_data?.status ?? "New")}
                                    {" to "}
                                    {String(item.new_data.status ?? "Unknown")}
                                </p>

                                {item.reason && (
                                    <p className="mt-2 whitespace-pre-wrap break-words text-gray-600">
                                        {item.reason}
                                    </p>
                                )}

                                <p className="mt-2 text-xs text-gray-500">
                                    {new Intl.DateTimeFormat("en-US", {
                                        dateStyle: "medium",
                                        timeStyle: "short",
                                        timeZone: "America/Denver",
                                    }).format(new Date(item.created_at))}
                                </p>
                            </article>
                        ))}

                        {!history.length && (
                            <p className="py-3 text-sm text-gray-500">
                                No transaction history recorded.
                            </p>
                        )}
                    </div>
                </div>
            )}
        </section>
    );
}