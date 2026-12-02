import { timingSafeEqual } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { cloudClient, initializeCloudSchema } from "../src/cloud-db.js";
import { cloudQueries } from "../src/queries.js";
import { createHttpApp } from "../src/server.js";
import { expireStudentVerifications } from "../src/student-verification.js";

async function connect() {
  const client = cloudClient();
  try {
    await initializeCloudSchema(client);
    const queries = cloudQueries(client);
    return { app: createHttpApp(queries, true, false), queries };
  } catch (error) {
    client.close();
    throw error;
  }
}

let connection: ReturnType<typeof connect> | undefined;
function cloudConnection() {
  return (connection ??= connect().catch((error) => {
    connection = undefined;
    throw error;
  }));
}

function cronAuthorized(authorization?: string) {
  const secret = process.env.CRON_SECRET;
  if (!secret || !authorization) return false;
  const expected = Buffer.from("Bearer " + secret);
  const actual = Buffer.from(authorization);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse,
) {
  const url = new URL(req.url ?? "/", "http://localhost");
  const originalPath = url.searchParams.get("__rm_path");
  if (url.pathname === "/api/router" && originalPath) {
    url.pathname = "/api/" + originalPath;
  }
  url.searchParams.delete("__rm_path");
  req.url = url.pathname + url.search;
  const cleanup =
    req.method === "GET" &&
    url.pathname === "/api/maintenance/expire";
  if (cleanup && !cronAuthorized(req.headers.authorization)) {
    res.writeHead(401, { "Cache-Control": "no-store" }).end();
    return;
  }
  try {
    const { app, queries } = await cloudConnection();
    if (cleanup) {
      await expireStudentVerifications(queries);
      res.writeHead(204, { "Cache-Control": "no-store" }).end();
    } else {
      app(req, res);
    }
  } catch (error) {
    console.error(
      "RoommateMatch database unavailable",
      error instanceof Error ? error.name : "unknown",
    );
    res.writeHead(503, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify({ detail: "Dịch vụ tạm thời không khả dụng." }));
  }
}
