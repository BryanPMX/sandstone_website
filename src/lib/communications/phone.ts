export function normalizePhoneNumber(
  input: string
): string | null {
  const trimmed = input.trim();

  if (
    !trimmed ||
    trimmed.length > 40 ||
    !/^[+\d\s().-]+$/.test(trimmed)
  ) {
    return null;
  }

  let normalized = trimmed.replace(
    /[\s().-]/g,
    ""
  );

  if (/^\d{10}$/.test(normalized)) {
    normalized = `+1${normalized}`;
  } else if (/^1\d{10}$/.test(normalized)) {
    normalized = `+${normalized}`;
  }

  if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
    return null;
  }

  return normalized;
}