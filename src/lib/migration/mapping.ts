import type { MigrationEntity } from "./types";

export const mappingFields: Record<
  MigrationEntity,
  readonly string[]
> = {
  contacts: [
    "external_id",
    "first_name",
    "last_name",
    "email",
    "phone",
    "company",
    "contact_type",
    "source",
    "notes",
    "legacy_status",
    "legacy_tags",
    "legacy_owner",
    "email_opt_out",
    "sms_opt_out",
    "dnd",
  ],
  leads: [
    "external_id",
    "contact_external_id",
    "title",
    "source",
    "interest",
    "status",
    "priority",
    "estimated_budget",
    "notes",
  ],
  opportunities: [
    "external_id",
    "contact_external_id",
    "lead_external_id",
    "pipeline_external_id",
    "stage_external_id",
    "title",
    "estimated_value",
    "expected_close_date",
    "closed_at",
    "property_address",
    "status",
    "lost_reason",
    "notes",
  ],
  pipelines: [
    "external_id",
    "name",
    "slug",
    "description",
    "pipeline_type",
    "stage_external_id",
    "stage_name",
    "stage_slug",
    "stage_order",
    "stage_probability",
    "stages_json",
    "stage_type",
  ],
  tags: [
    "external_id",
    "name",
    "contact_external_id",
  ],
  custom_fields: [
    "external_id",
    "contact_external_id",
    "field_key",
    "field_label",
    "field_value",
  ],
};

const aliases: Record<string, string[]> = {
  external_id: [
    "id",
    "recordid",
    "externalid",
  ],
  first_name: ["firstname", "givenname"],
  last_name: ["lastname", "surname"],
  email: ["email", "emailaddress"],
  phone: ["phone", "phonenumber", "mobile"],
  company: ["company", "companyname"],
  source: ["source", "leadsource"],
  notes: ["notes", "description"],
  legacy_status: ["status", "contactstatus"],
  legacy_tags: ["tags", "contacttags"],
  legacy_owner: ["owner", "assignedto"],
  email_opt_out: ["emailoptout", "emaildnd"],
  sms_opt_out: ["smsoptout", "smsdnd"],
  dnd: ["dnd", "donotdisturb"],
  contact_external_id: ["contactid"],
  lead_external_id: ["leadid"],
  pipeline_external_id: ["pipelineid"],
  stage_external_id: ["stageid", "pipelinestageid"],
  title: ["title", "opportunityname", "leadname"],
  estimated_value: ["estimatedvalue", "monetaryvalue"],
  name: ["name"],
  field_key: ["fieldkey", "customfieldid"],
  field_label: ["fieldlabel", "fieldname"],
  field_value: ["fieldvalue", "value"],
};

function canonical(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function suggestMapping(
  entity: MigrationEntity,
  headers: string[],
): Record<string, string> {
  const result: Record<string, string> = {};
  const used = new Set<string>();

  for (const field of mappingFields[entity]) {
    const candidates = new Set([
      canonical(field),
      ...(aliases[field] ?? []),
    ]);

    const matches = headers.filter(
      (header) =>
        !used.has(header) &&
        candidates.has(canonical(header)),
    );

    if (matches.length === 1) {
      result[field] = matches[0];
      used.add(matches[0]);
    }
  }

  return result;
}

export function validateMapping(
  entity: MigrationEntity,
  headers: string[],
  mapping: Record<string, string>,
): void {
  const fields = mappingFields[entity];
  const used = new Set<string>();

  for (const [field, header] of Object.entries(mapping)) {
    if (!fields.includes(field)) {
      throw new Error("Unsupported migration field.");
    }

    if (!headers.includes(header)) {
      throw new Error("Unknown CSV column.");
    }

    if (used.has(header)) {
      throw new Error("CSV column mapped more than once.");
    }

    used.add(header);
  }

  if (!used.size) {
    throw new Error("Select at least one field mapping.");
  }
}