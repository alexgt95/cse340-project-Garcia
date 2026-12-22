import app from "./app.js";
import { setupDatabase } from "./src/models/setup.js";

const NODE_ENV = process.env.NODE_ENV?.toLowerCase() || "production";
const PORT = process.env.PORT || 3000;

// Create missing tables (and sample data) before accepting visitors
await setupDatabase();

app.listen(PORT, () => {
  console.log(`Server running on http://127.0.0.1:${PORT} (${NODE_ENV})`);
});
