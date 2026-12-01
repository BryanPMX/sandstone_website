import "server-only";

import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

export function verifyTwilioSignature(input: {
  url: string;
  parameters: URLSearchParams;
  signature: string;
  authToken: string;
}): boolean {
  if (
    !input.authToken ||
    !input.signature ||
    !/^[A-Za-z0-9+/]+={0,2}$/.test(
      input.signature
    )
  ) {
    return false;
  }

  const names = Array.from(
    new Set(input.parameters.keys())
  ).sort();

  let signedData = input.url;

  for (const name of names) {
    const values = Array.from(
      new Set(input.parameters.getAll(name))
    ).sort();

    for (const value of values) {
      signedData += name + value;
    }
  }

  const expected = createHmac(
    "sha1",
    input.authToken
  )
    .update(signedData, "utf8")
    .digest();

  const supplied = Buffer.from(
    input.signature,
    "base64"
  );

  return (
    supplied.length === expected.length &&
    timingSafeEqual(supplied, expected)
  );
}