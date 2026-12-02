import Link from "next/link";

import { requireOwnerSession } from "@/lib/supabase/owner-session";

import {
  manageCustomField,
  manageCustomFieldValue,
} from "./actions";

export const dynamic = "force-dynamic";

const base = "/owner-portal/crm/custom-fields";

const inputClass =
  "mt-2 w-full rounded-lg border px-3 py-3 text-sm";

const buttonClass =
  "rounded-lg bg-[#253471] px-4 py-3 text-sm font-medium text-white";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const notices: Record<string, string> = {
  saved: "Changes saved.",
  conflict: "The record changed. Review the current value and try again.",
  duplicate: "A field with this key already exists.",
  invalid: "The submitted information is invalid.",
  error: "Unable to save the requested changes.",
};

export default async function CustomFieldsPage({
  searchParams,
}: {
  searchParams: Promise<{
    contact?: string;
    result?: string;
    page?: string;
  }>;
}) {
  const { supabase } = await requireOwnerSession();
  const params = await searchParams;

  const contactId =
    typeof params.contact === "string" &&
    uuidPattern.test(params.contact)
      ? params.contact
      : "";

  const requested = Number(params.page ?? "1");
  const pageSize = 50;

  const page =
    Number.isSafeInteger(requested) && requested > 0
      ? Math.min(requested, 10000)
      : 1;

  const definitions = await supabase
    .from("crm_custom_field_definitions")
    .select("*", { count: "exact" })
    .order("label")
    .order("id")
    .range((page - 1) * pageSize, page * pageSize - 1);

  if (definitions.error) {
    throw new Error("Unable to load custom fields.");
  }

  const fields = definitions.data ?? [];

  const contact = contactId
    ? await supabase
        .from("crm_contacts")
        .select("id,first_name,last_name,status")
        .eq("id", contactId)
        .maybeSingle()
    : null;

  if (contact?.error) {
    throw new Error("Unable to load selected contact.");
  }

  const values = contact?.data && fields.length
    ? await supabase
        .from("crm_custom_field_values")
        .select("*")
        .eq("contact_id", contactId)
        .in("field_id", fields.map(field => field.id))
    : null;

  if (values?.error) {
    throw new Error("Unable to load contact field values.");
  }

  const valueMap = new Map(
    (values?.data ?? []).map(value => [value.field_id, value])
  );

  const pages = Math.max(
    1,
    Math.min(
      10000,
      Math.ceil((definitions.count ?? 0) / pageSize)
    )
  );

  function pageLink(number: number) {
    return `${base}?${new URLSearchParams({
      contact: contactId,
      page: String(number),
    })}`;
  }

  return (
    <div className="space-y-6">
      <Link
        href="/owner-portal/crm/workspace"
        className="text-sm text-[#253471] underline"
      >
        Back to CRM operations
      </Link>

      <header className="rounded-2xl bg-[#253471] p-7 text-white">
        <h1 className="text-3xl font-semibold">
          CRM custom fields
        </h1>

        <p className="mt-2 text-sm text-white/80">
          Manage additional contact information.
          Custom fields do not grant communication consent
          or change account permissions.
        </p>
      </header>

      {typeof params.result === "string" &&
        Object.prototype.hasOwnProperty.call(notices, params.result) && (
          <p
            role="status"
            className="rounded-xl border bg-white p-4 text-sm"
          >
            {notices[params.result]}
          </p>
        )}

      <form
        action={manageCustomField}
        className="space-y-4 rounded-xl border bg-white p-6"
      >
        <input type="hidden" name="operation" value="create" />

        <h2 className="text-lg font-semibold text-[#253471]">
          Create custom field
        </h2>

        <div className="grid gap-4 md:grid-cols-2">
          <label className="text-sm font-medium">
            Field label
            <input
              name="label"
              required
              maxLength={100}
              className={inputClass}
            />
          </label>

          <label className="text-sm font-medium">
            Unique field key
            <input
              name="field_key"
              required
              pattern="[a-z][a-z0-9_]{1,63}"
              maxLength={64}
              placeholder="preferred_neighborhood"
              className={inputClass}
            />
          </label>

          <label className="text-sm font-medium">
            Field type
            <select name="field_type" className={inputClass}>
              <option value="text">Text</option>
              <option value="number">Number</option>
              <option value="date">Date</option>
              <option value="boolean">Yes or no</option>
            </select>
          </label>

          <label className="text-sm font-medium">
            Description
            <textarea
              name="description"
              maxLength={500}
              rows={2}
              className={inputClass}
            />
          </label>
        </div>

        <p className="text-xs text-gray-500">
          Field keys and types are permanent.
          Do not store passwords, access tokens or payment credentials.
        </p>

        <button className={buttonClass}>Create field</button>
      </form>

      <section className="rounded-xl border bg-white p-5">
        <h2 className="font-semibold text-[#253471]">
          Contact field values
        </h2>

        {contact?.data ? (
          <div className="mt-3">
            <p className="font-medium">
              {contact.data.first_name} {contact.data.last_name}
            </p>

            <p className="mt-1 text-sm capitalize text-gray-500">
              {contact.data.status}
            </p>

            <Link
              href={`/owner-portal/crm/contacts/${contactId}`}
              className="mt-3 inline-block text-sm text-[#253471] underline"
            >
              View contact
            </Link>
          </div>
        ) : (
          <p className="mt-2 text-sm text-gray-500">
            Open a CRM contact and select Custom fields to manage
            its additional information.
          </p>
        )}

        <Link
          href="/owner-portal/crm/contacts"
          className="mt-3 inline-block text-sm text-[#253471] underline"
        >
          Contact directory
        </Link>
      </section>

      <p className="text-sm text-gray-500">
        {definitions.count ?? 0} custom field definitions
      </p>

      {fields.map(field => {
        const current = valueMap.get(field.id);

        const value = current
          ? String(
              current.text_value ??
              current.number_value ??
              current.date_value ??
              current.boolean_value ??
              ""
            )
          : "";

        return (
          <section
            key={field.id}
            className="space-y-4 rounded-xl border bg-white p-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="font-semibold text-[#253471]">
                  {field.label}
                </h2>

                <p className="mt-1 break-all text-xs text-gray-500">
                  {field.field_key} | {field.field_type}
                </p>

                <p className="mt-2 text-sm">
                  {field.active ? "Active" : "Inactive"}
                </p>

                {field.description && (
                  <p className="mt-2 text-sm text-gray-500">
                    {field.description}
                  </p>
                )}
              </div>

              <form action={manageCustomField}>
                <input
                  type="hidden"
                  name="operation"
                  value={field.active ? "deactivate" : "activate"}
                />

                <input
                  type="hidden"
                  name="field_id"
                  value={field.id}
                />

                <input
                  type="hidden"
                  name="version"
                  value={field.updated_at}
                />

                <button className="rounded-lg border px-4 py-2 text-sm">
                  {field.active ? "Deactivate" : "Activate"}
                </button>
              </form>
            </div>

            {contact?.data && (
              <div className="border-t pt-4">
                <p className="break-words text-sm">
                  Current value: {current ? value : "Not set"}
                </p>

                {contact.data.status === "active" && (
                  <form
                    action={manageCustomFieldValue}
                    className="mt-4 space-y-3"
                  >
                    <input
                      type="hidden"
                      name="contact_id"
                      value={contactId}
                    />

                    <input
                      type="hidden"
                      name="field_id"
                      value={field.id}
                    />

                    <input
                      type="hidden"
                      name="version"
                      value={current?.updated_at ?? ""}
                    />

                    {field.active && (
                      <label className="block text-sm font-medium">
                        {field.label}

                        {field.field_type === "boolean" ? (
                          <select
                            name="value"
                            defaultValue={value}
                            required
                            className={inputClass}
                          >
                            <option value="" disabled>
                              Select a value
                            </option>
                            <option value="true">Yes</option>
                            <option value="false">No</option>
                          </select>
                        ) : field.field_type === "text" ? (
                          <textarea
                            name="value"
                            defaultValue={value}
                            maxLength={4000}
                            rows={3}
                            className={inputClass}
                          />
                        ) : (
                          <input
                            name="value"
                            type={field.field_type === "date"
                              ? "date"
                              : "text"}
                            inputMode={field.field_type === "number"
                              ? "decimal"
                              : undefined}
                            defaultValue={value}
                            className={inputClass}
                          />
                        )}
                      </label>
                    )}

                    <div className="flex flex-wrap gap-3">
                      {field.active && (
                        <button
                          name="operation"
                          value="save"
                          className={buttonClass}
                        >
                          Save value
                        </button>
                      )}

                      {current && (
                        <button
                          name="operation"
                          value="remove"
                          formNoValidate
                          className="rounded-lg border px-4 py-3 text-sm text-red-700"
                        >
                          Remove value
                        </button>
                      )}
                    </div>
                  </form>
                )}
              </div>
            )}
          </section>
        );
      })}

      <nav
        aria-label="Custom field pages"
        className="flex items-center justify-between gap-3 rounded-xl border bg-white p-4 text-sm"
      >
        {page > 1 ? (
          <Link href={pageLink(page - 1)}>Previous</Link>
        ) : <span />}

        <span>Page {page} of {pages}</span>

        {page < pages ? (
          <Link href={pageLink(page + 1)}>Next</Link>
        ) : <span />}
      </nav>
    </div>
  );
}