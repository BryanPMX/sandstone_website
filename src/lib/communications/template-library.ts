export type CommunicationTemplate = {
  id: string;
  name: string;
  template_key: string;
  channel: "email" | "sms";
  purpose: "transactional" | "marketing";
  subject: string | null;
  body: string;
  variables: string[];
  version: number;
  active: boolean;
  updated_at: string;
};

export const contactTemplateVariables = [
  "first_name",
  "last_name",
  "full_name",
  "company_name",
] as const;

export function findContactTemplateVariables(
  content: string
): string[] {
  return Array.from(
    new Set(
      Array.from(
        content.matchAll(/\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g),
        match => match[1]
      )
    )
  );
}

export function renderContactTemplate(
  content: string,
  contact: {
    first_name: string;
    last_name: string;
  }
): string {
  const values: Record<string, string> = {
    first_name: contact.first_name,
    last_name: contact.last_name,
    full_name: `${contact.first_name} ${contact.last_name}`.trim(),
    company_name: "Sandstone Real Estate Group",
  };

  const rendered = content.replace(
    /\{\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*\}\}/g,
    (_, variable: string) => {
      if (!Object.hasOwn(values, variable)) {
        throw new Error("Unsupported template variable.");
      }

      return values[variable];
    }
  );

  if (/\{\{|\}\}/.test(rendered)) {
    throw new Error("Unresolved template variable.");
  }

  return rendered;
}