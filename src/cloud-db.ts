import { createClient } from "@libsql/client/web";
import { ADD_VERIFICATION_DOCUMENT_TYPE, SCHEMA } from "./schema.js";
import { cloudQueries } from "./queries.js";

export function cloudClient() {
  const url = process.env.TURSO_DATABASE_URL;
  const authToken = process.env.TURSO_AUTH_TOKEN;
  if (!url || !authToken)
    throw new Error("Turso database connection is not configured");
  return createClient({ url, authToken });
}

export async function initializeCloudSchema(
  client: ReturnType<typeof cloudClient>,
) {
  await client.batch(
    SCHEMA.split(";")
      .map((sql) => sql.trim())
      .filter(Boolean),
    "write",
  );
  await cloudQueries(client).write(async (tx) => {
    const columns = await tx.all<{ name: string }>(
      "PRAGMA table_info(student_verifications)",
    );
    if (!columns.some(({ name }) => name === "document_type")) {
      await tx.run(ADD_VERIFICATION_DOCUMENT_TYPE);
    }
  });
}
