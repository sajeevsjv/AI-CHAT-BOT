import express from "express";
import dotenv from "dotenv";
import connectDB from "./db/mongoConnect.js";
import chatRoutes from "./routes/chatRoutes.js";
import cors from "cors";
import { apiLimiter } from "./middleware/loadProtection.js";

dotenv.config();

// Log instead of exiting: one stray failed promise should not take the
// server down for every visitor
process.on("unhandledRejection", (reason) => {
  console.error("Unhandled rejection:", reason);
});
process.on("uncaughtException", (err) => {
  console.error("Uncaught exception:", err);
});

const app = express();
const PORT = process.env.PORT || 3000;

// Hosts like Render and Railway put a proxy in front of the app. Without this the
// rate limiter would see every visitor as the proxy's IP. Number of proxy hops.
app.set("trust proxy", Number(process.env.TRUST_PROXY ?? 1));

// Browser origins allowed to call the API: comma-separated in CORS_ORIGINS.
// Defaults to the Vite dev and preview servers.
const allowedOrigins = (
  process.env.CORS_ORIGINS || "http://localhost:5173,http://localhost:4173"
)
  .split(",")
  .map((origin) => origin.trim().replace(/\/+$/, "")) // browsers send no trailing slash
  .filter(Boolean);

// Auth uses a Bearer token rather than cookies, so credentials stay off
app.use(
  cors({
    origin: allowedOrigins,
    methods: ["GET", "POST", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
  })
);
app.use(express.json({ limit: "20kb" })); // a chat message is at most 4000 characters

app.get("/", (req, res) => {
  res.send("test success!");
});

app.use("/api/chat", apiLimiter, chatRoutes);

// Express 5 forwards errors thrown in async handlers here
app.use((err, req, res, next) => {
  // Client mistakes such as malformed JSON (400) or an oversized body (413)
  const status = err.status ?? err.statusCode;
  if (status >= 400 && status < 500) {
    return res.status(status).json({ error: err.expose ? err.message : "Bad request" });
  }
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

await connectDB();

app.listen(PORT, () => {
  console.log(`server running at http://localhost:${PORT}`);
});
