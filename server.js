import app from "./app.js";
import db from "./src/models/db.js";
import { setupDatabase } from "./src/models/setup.js";

const NODE_ENV = process.env.NODE_ENV?.toLowerCase() || "production";
const PORT = process.env.PORT || 3000;

await setupDatabase();

const server = app.listen(PORT, () => {
  console.log(`Server running on http://127.0.0.1:${PORT} (${NODE_ENV})`);
});

// Graceful shutdown: finish in-flight requests, then close the pool
const shutdown = async (signal) => {
  console.log(`${signal} received — shutting down`);
  server.close(async () => {
    await db.end();
    process.exit(0);
  });
  // If connections linger past 10 s, force exit
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
