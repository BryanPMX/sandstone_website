import "server-only";

import postgres from "postgres";

let connection: ReturnType<typeof postgres> | undefined;

export function getRecoveryDatabase() {
  const url = process.env.RECOVERY_DATABASE_URL;
  const ca = process.env.RECOVERY_DATABASE_CA;

  if (!url || !ca) {
    throw new Error("Recovery database is not configured.");
  }

  if (!connection) {
    connection = postgres(url, {
      ssl: {
        rejectUnauthorized: true,
        ca: ca.replace(/\\n/g, "\n"),
      },
      max: 2,
      prepare: false,
      idle_timeout: 20,
      connect_timeout: 10,
    });
  }

  return connection;
}
