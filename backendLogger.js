const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

const logDir = path.join(__dirname, "logs");
const logPath = path.join(logDir, "backend.jsonl");

fs.mkdirSync(logDir, { recursive: true });

const knownPaths = [
  "/",
  "/api/events",
  "/api/demo",
  "/api/experiments",
  "/api/prevention",
  "/api/research",
  "/style.css",
  "/script.js",
];

function backendLogger(req, res, next) {
  const start = performance.now();

  const forwardedId = req.get("X-Request-ID");

  const requestId = /^[a-f0-9]{32}$/i.test(forwardedId || "")
    ? forwardedId
    : null;

  let uri = "other";

  if (knownPaths.includes(req.path)) {
    uri = req.path;
  } else if (/^\/api\/experiments\/\d+$/.test(req.path)) {
    uri = req.path;
  }

  res.once("finish", function () {
    const data = {
      event_id: randomUUID(),
      time: new Date().toISOString(),
      request_id: requestId,
      method: req.method,
      uri: uri,
      status: res.statusCode,
      duration_ms: Number((performance.now() - start).toFixed(3)),
    };

    try {
      fs.appendFileSync(logPath, JSON.stringify(data) + "\n");
    } catch (error) {
      console.error("Logging error:", error.message);
    }
  });

  next();
}

module.exports = backendLogger;
