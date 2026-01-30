import "./loadEnv.js";

import express from "express";
import cors from "cors";
import techniciansRouter from "./routes/technicians.js";
import adminRouter from "./routes/admin.js";
import usersRouter from "./routes/users.js";

const app = express();
app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

app.use("/api/technicians", techniciansRouter);
app.use("/api/admin", adminRouter);
app.use("/api/users", usersRouter);

app.get("/health", (req, res) => {
  res.json({ ok: true });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, async () => {
  try {
    const { ensureTechniciansTable, ensureUsersTable } = await import("./db.js");
    await Promise.all([ensureTechniciansTable(), ensureUsersTable()]);
    console.log("Database tables ensured.");
  } catch (err) {
    console.error("DB init:", err?.message || err);
  }
  console.log(`Server listening on port ${PORT}`);
});
