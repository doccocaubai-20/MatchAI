import type { Client, InValue, Transaction } from "@libsql/client";
import type { Connection } from "./db.js";

type Parameter = string | number | bigint | Uint8Array | null;
type Change = { changes: number | bigint };

export interface Queries {
  get<T>(sql: string, ...params: Parameter[]): Promise<T | undefined>;
  all<T>(sql: string, ...params: Parameter[]): Promise<T[]>;
  run(sql: string, ...params: Parameter[]): Promise<Change>;
  count(sql: string, ...params: Parameter[]): Promise<number>;
}

export interface Database extends Queries {
  write<T>(operation: (transaction: Queries) => Promise<T>): Promise<T>;
}

export function localQueries(connection: Connection): Database {
  let queue = Promise.resolve();
  function enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const next = queue.then(operation);
    queue = next.then(
      () => undefined,
      () => undefined,
    );
    return next;
  }
  const transaction: Queries = {
    async get<T>(sql: string, ...params: Parameter[]) {
      return connection.get<T>(sql, ...params);
    },
    async all<T>(sql: string, ...params: Parameter[]) {
      return connection.all<T>(sql, ...params);
    },
    async run(sql, ...params) {
      return connection.run(sql, ...params);
    },
    async count(sql, ...params) {
      return connection.count(sql, ...params);
    },
  };
  return {
    get: (sql, ...params) => enqueue(() => transaction.get(sql, ...params)),
    all: (sql, ...params) => enqueue(() => transaction.all(sql, ...params)),
    run: (sql, ...params) => enqueue(() => transaction.run(sql, ...params)),
    count: (sql, ...params) => enqueue(() => transaction.count(sql, ...params)),
    write: (operation) =>
      enqueue(async () => {
        connection.db.exec("BEGIN IMMEDIATE");
        try {
          const value = await operation(transaction);
          connection.db.exec("COMMIT");
          return value;
        } catch (error) {
          connection.db.exec("ROLLBACK");
          throw error;
        }
      }),
  };
}

function remoteQueries(executor: Client | Transaction): Queries {
  async function execute(sql: string, args: InValue[]) {
    return executor.execute({ sql, args });
  }
  async function all<T>(sql: string, ...params: Parameter[]) {
    const result = await execute(sql, params);
    return result.rows.map(
      (row) =>
        Object.fromEntries(
          result.columns.map((column) => {
            const value = row[column];
            return [
              column,
              value instanceof ArrayBuffer ? new Uint8Array(value) : value,
            ];
          }),
        ) as T,
    );
  }
  return {
    all,
    async get<T>(sql: string, ...params: Parameter[]) {
      return (await all<T>(sql, ...params))[0];
    },
    async run(sql, ...params) {
      return { changes: (await execute(sql, params)).rowsAffected };
    },
    async count(sql, ...params) {
      return Number((await execute(sql, params)).rows[0]?.[0] ?? 0);
    },
  };
}

/**
 * Turso closes interactive transactions after a few seconds, which is too short
 * for scripts that issue hundreds of sequential statements from a laptop.
 * This variant reads directly from the database (state before the write) and
 * queues every `run` inside `write`, then commits them atomically in one batch.
 * Only use it for operations whose reads do not depend on their own writes.
 */
export function batchedCloudQueries(client: Client): Database {
  const direct = remoteQueries(client);
  return {
    ...direct,
    async write(operation) {
      const statements: { sql: string; args: InValue[] }[] = [];
      const recorder: Queries = {
        get: direct.get,
        all: direct.all,
        count: direct.count,
        async run(sql, ...params) {
          statements.push({ sql, args: params });
          return { changes: 0 };
        },
      };
      const result = await operation(recorder);
      if (statements.length) await client.batch(statements, "write");
      return result;
    },
  };
}

export function cloudQueries(client: Client): Database {
  return {
    ...remoteQueries(client),
    async write(operation) {
      const transaction = await client.transaction("write");
      try {
        const result = await operation(remoteQueries(transaction));
        await transaction.commit();
        return result;
      } finally {
        transaction.close();
      }
    },
  };
}
