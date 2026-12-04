import { rateLimit } from "express-rate-limit";

const num = (value, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

// Per visitor (IP) limits. Behind a proxy such as Render or Railway, app.js must
// set "trust proxy", otherwise every visitor shares the proxy's IP.
export const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: num(process.env.RATE_LIMIT_PER_MIN, 60),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many requests. Please wait a moment and try again." },
});

// Sending a message costs Gemini calls, so it gets a tighter limit
export const chatLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: num(process.env.CHAT_RATE_LIMIT_PER_MIN, 10),
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "You're sending messages too fast. Please wait a minute and try again." },
});

// How many AI replies run at the same time. The others wait in a queue instead of
// all hitting Gemini at once (which exhausts the quota and memory together).
const MAX_ACTIVE = num(process.env.MAX_CONCURRENT_CHATS, 5);
const MAX_QUEUED = num(process.env.MAX_QUEUED_CHATS, 50);
// A queued request gives up before the client's 60s timeout, leaving the reply ~45s
const QUEUE_WAIT_MS = num(process.env.CHAT_QUEUE_WAIT_MS, 15000);

let active = 0;
const queue = []; // { start, timer }

const release = () => {
  active--;
  const next = queue.shift();
  if (next) {
    clearTimeout(next.timer);
    next.start();
  }
};

export const chatConcurrency = (req, res, next) => {
  const start = () => {
    active++;
    let released = false;
    const done = () => {
      if (!released) {
        released = true;
        release();
      }
    };
    // "close" fires when the response finishes or the client disconnects
    res.once("close", done);
    next();
  };

  if (active < MAX_ACTIVE) return start();

  if (queue.length >= MAX_QUEUED) {
    res.set("Retry-After", "10");
    return res.status(503).json({ error: "ReveBot is busy right now. Please try again in a few seconds." });
  }

  const entry = { start };
  entry.timer = setTimeout(() => {
    queue.splice(queue.indexOf(entry), 1);
    if (!res.headersSent) {
      res.set("Retry-After", "10");
      res.status(503).json({ error: "ReveBot is busy right now. Please try again in a few seconds." });
    }
  }, QUEUE_WAIT_MS);
  queue.push(entry);

  // Drop the queued request if the visitor leaves before their turn
  res.once("close", () => {
    const i = queue.indexOf(entry);
    if (i !== -1) {
      clearTimeout(entry.timer);
      queue.splice(i, 1);
    }
  });
};
