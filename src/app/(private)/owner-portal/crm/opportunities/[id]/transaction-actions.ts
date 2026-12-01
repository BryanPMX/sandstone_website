"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireOwnerSession } from "@/lib/supabase/owner-session";

const uuid =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function manageTransaction(formData: FormData) {
    const { supabase } = await requireOwnerSession();

    const read = (key: string) =>
        String(formData.get(key) ?? "").trim();

    const opportunityId = read("opportunity_id");
    const transactionId = read("transaction_id");
    const version = read("version");
    const operation = read("operation");

    if (!uuid.test(opportunityId)) {
        redirect("/owner-portal/crm/board");
    }

    const path =
        `/owner-portal/crm/opportunities/${opportunityId}`;

    function fail(result: string): never {
        redirect(`${path}?transactionResult=${result}#transaction`);
    }

    if (!["create", "edit", "set_status"].includes(operation)) {
        fail("invalid");
    }

    if (
        operation !== "create" &&
        (
            !uuid.test(transactionId) ||
            !version ||
            !Number.isFinite(Date.parse(version))
        )
    ) {
        fail("invalid");
    }

    if (operation !== "create") {
        const existing = await supabase
            .from("crm_transactions")
            .select("id")
            .eq("id", transactionId)
            .eq("opportunity_id", opportunityId)
            .maybeSingle();

        if (existing.error || !existing.data) {
            fail("invalid");
        }
    }

    const data: Record<string, string | boolean | null> = {};

    const validMoney = (value: string) =>
        value === "" ||
        (
            /^\d{1,12}(\.\d{1,2})?$/.test(value) &&
            Number(value) <= 999999999999.99
        );

    const validDate = (value: string) => {
        if (!value) return true;

        const parsed = new Date(`${value}T00:00:00Z`);

        return (
            /^\d{4}-\d{2}-\d{2}$/.test(value) &&
            Number.isFinite(parsed.getTime()) &&
            parsed.toISOString().slice(0, 10) === value
        );
    };

    if (operation === "create" || operation === "edit") {
        const type = read("transaction_type");
        const address = read("property_address");
        const price = read("contract_price");
        const rate = read("commission_rate");
        const notes = read("notes");

        if (
            !["buyer", "seller", "other"].includes(type) ||
            !address ||
            address.length > 500 ||
            notes.length > 20000 ||
            !validMoney(price) ||
            (
                rate !== "" &&
                (
                    !/^\d{1,3}(\.\d{1,4})?$/.test(rate) ||
                    Number(rate) > 100
                )
            )
        ) {
            fail("invalid");
        }

        Object.assign(data, {
            transaction_type: type,
            property_address: address,
            contract_price: price || null,
            commission_rate: rate || null,
            notes: notes || null,
        });

        for (const field of [
            "contract_date",
            "inspection_deadline",
            "financing_deadline",
            "expected_close_date",
        ]) {
            const value = read(field);

            if (!validDate(value)) {
                fail("invalid");
            }

            data[field] = value || null;
        }

        if (operation === "create") {
            data.opportunity_id = opportunityId;
        }

    } else {
        const status = read("status");
        const reason = read("reason");

        if (
            !["under_contract", "closed", "cancelled"]
                .includes(status) ||
            read("confirmed") !== "yes" ||
            reason.length > 5000
        ) {
            fail("invalid");
        }

        data.status = status;
        data.confirmed = true;
        data.reason = reason || null;

        if (status === "cancelled" && !reason) {
            fail("invalid");
        }

        if (status === "closed") {
            const finalPrice = read("final_sale_price");
            const closeDate = read("actual_close_date");

            if (
                !validMoney(finalPrice) ||
                Number(finalPrice) <= 0 ||
                !closeDate ||
                !validDate(closeDate)
            ) {
                fail("invalid");
            }

            data.final_sale_price = finalPrice;
            data.actual_close_date = closeDate;
        }
    }

    const { error } = await supabase.rpc(
        "crm_manage_transaction",
        {
            p_operation: operation,
            p_transaction_id:
                operation === "create" ? null : transactionId,
            p_expected_updated_at:
                operation === "create" ? null : version,
            p_data: data,
        }
    );

    if (error) {
        console.error("Transaction operation failed", error.code);

        fail(
            error.code === "40001" ? "conflict" :
            error.code === "23505" ? "duplicate" :
            error.code === "P0001" ? "protected" :
            error.code?.startsWith("22") ||
            error.code === "23514" ? "invalid" :
            "error"
        );
    }

    revalidatePath("/owner-portal", "layout");
    revalidatePath("/agent-portal", "layout");

    redirect(`${path}?transactionResult=saved#transaction`);
}