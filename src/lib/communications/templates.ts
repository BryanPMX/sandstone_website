export type TemplateValues = Record<
  string,
  string | number | boolean
>;

const VARIABLE_PATTERN =
  /\{\{\s*([a-zA-Z][a-zA-Z0-9_]{0,63})\s*\}\}/g;

export function extractTemplateVariables(
  template: string
): string[] {
  return Array.from(
    new Set(
      Array.from(
        template.matchAll(VARIABLE_PATTERN),
        (match) => match[1]
      )
    )
  );
}

export function renderTemplate(
  template: string,
  values: TemplateValues,
  allowedVariables: readonly string[]
): string {
  const allowed = new Set(allowedVariables);

  const rendered = template.replace(
    VARIABLE_PATTERN,
    (_, variable: string) => {
      if (!allowed.has(variable)) {
        throw new Error(
          `Undeclared template variable: ${variable}`
        );
      }

      if (
        !Object.prototype.hasOwnProperty.call(
          values,
          variable
        )
      ) {
        throw new Error(
          `Missing template variable: ${variable}`
        );
      }

      return String(values[variable]);
    }
  );

  if (rendered.includes("{{") || rendered.includes("}}")) {
    throw new Error("Unresolved template placeholder");
  }

  return rendered;
}

export function renderEmailTemplate(input: {
  subject: string;
  body: string;
  variables: readonly string[];
  values: TemplateValues;
}) {
  const subject = renderTemplate(
    input.subject,
    input.values,
    input.variables
  ).trim();

  const body = renderTemplate(
    input.body,
    input.values,
    input.variables
  );

  if (
    !subject ||
    subject.length > 500 ||
    /[\x00-\x1f\x7f]/.test(subject)
  ) {
    throw new Error("Invalid rendered email subject");
  }

  if (!body.trim() || body.length > 100000) {
    throw new Error("Invalid rendered email body");
  }

  return { subject, body };
}

export function renderSmsTemplate(input: {
  body: string;
  variables: readonly string[];
  values: TemplateValues;
}): string {
  const body = renderTemplate(
    input.body,
    input.values,
    input.variables
  ).trim();

  if (!body || body.length > 1600) {
    throw new Error("Invalid rendered SMS body");
  }

  return body;
}