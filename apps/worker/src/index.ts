import { config } from "dotenv";
import { fileURLToPath } from "node:url";
import { PgBoss } from "pg-boss";

config({ path: fileURLToPath(new URL("../../../.env", import.meta.url)), quiet: true });

// Background jobs live in Postgres (pg-boss), so there's no Redis to run.
// Later phases add: funding checks, employee payouts, CRA remittances,
// daily reconciliation, paystub emails, deadline reminders.
export const QUEUES = {
  heartbeat: "system.heartbeat",
} as const;

async function main() {
  const url = process.env["DATABASE_URL"];
  if (!url) throw new Error("DATABASE_URL is not set");

  // Jobs are stored in their own "pgboss" schema, separate from app tables.
  const boss = new PgBoss({ connectionString: url, schema: "pgboss" });
  boss.on("error", (err) => console.error("[worker] pg-boss error", err));
  await boss.start();

  await boss.createQueue(QUEUES.heartbeat);
  await boss.schedule(QUEUES.heartbeat, "*/5 * * * *", null, { tz: "America/Toronto" });
  await boss.work(QUEUES.heartbeat, async (jobs) => {
    for (const job of jobs) console.log(`[worker] heartbeat ${job.id} at ${new Date().toISOString()}`);
  });

  console.log("[worker] started");

  const shutdown = async (signal: string) => {
    console.log(`[worker] ${signal}: finishing current jobs…`);
    await boss.stop({ graceful: true, timeout: 30_000 });
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("[worker] fatal", err);
  process.exit(1);
});
