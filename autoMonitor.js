require("dotenv").config();

const fs = require("node:fs");
const path = require("node:path");
const { spawn, execFileSync } = require("node:child_process");

const tshark = process.env.TSHARK_PATH;
const logPath = process.env.PROXY_LOG_PATH;

const captureDir = path.join(__dirname, "captures");
const capturePath = path.join(captureDir, "normal.pcapng");

// Wait for a specified number of milliseconds
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Find the local loopback interface
function findLoopback() {
  const output = execFileSync(tshark, ["-D"], {
    encoding: "utf8",
  });

  const interfaces = output.split(/\r?\n/);

  const matches = interfaces.filter(
    (line) => /^\d+\./.test(line) && line.toLowerCase().includes("loopback"),
  );

  if (matches.length !== 1) {
    throw new Error("Cannot uniquely identify loopback interface");
  }

  return matches[0].match(/^\d+/)[0];
}

// Main monitoring function
async function monitor() {
  try {
    console.log("=== DESYNCGUARD AUTO MONITOR ===");

    if (!tshark || !logPath) {
      throw new Error("Missing .env configuration");
    }

    fs.mkdirSync(captureDir, { recursive: true });

    const before = fs.readFileSync(logPath, "utf8");

    // 1. Find loopback interface
    const interfaceId = findLoopback();

    console.log("Loopback interface:", interfaceId);

    // 2. Start network capture
    const capture = spawn(
      tshark,
      [
        "-i",
        interfaceId,
        "-n",
        "-f",
        "host 127.0.0.1 and tcp port 8443",
        "-a",
        "duration:15",
        "-w",
        capturePath,
      ],
      {
        stdio: "inherit",
      },
    );

    const finished = new Promise((resolve) => {
      capture.once("error", () => resolve(false));
      capture.once("close", (code) => resolve(code === 0));
    });

    console.log("Starting network capture...");

    await sleep(3000);

    if (capture.exitCode !== null) {
      throw new Error("Capture stopped unexpectedly");
    }

    // 3. Send a normal HTTPS request
    let requestError;

    try {
      execFileSync("curl.exe", [
        "--cacert",
        "C:/nginx/ssl/server.crt",
        "--fail",
        "--silent",
        "--show-error",
        "--max-time",
        "8",
        "--output",
        "NUL",
        "https://127.0.0.1:8443/api/events",
      ]);

      console.log("HTTPS request completed");
    } catch (error) {
      requestError = error;
    }

    // 4. Wait until capture finishes
    const success = await finished;

    if (!success) {
      throw new Error("TShark capture failed");
    }

    if (requestError) {
      throw requestError;
    }

    console.log("Network capture completed");

    // 5. Read newly generated proxy logs
    const after = fs.readFileSync(logPath, "utf8");

    if (!after.startsWith(before)) {
      throw new Error("Proxy log changed unexpectedly");
    }

    const records = after
      .slice(before.length)
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line));

    // Expect exactly one controlled request
    if (records.length !== 1) {
      throw new Error("Unexpected number of requests");
    }

    const log = records[0];

    if (
      log.method !== "GET" ||
      log.uri !== "/api/events" ||
      log.scheme !== "https" ||
      log.status !== 200
    ) {
      throw new Error("Unexpected proxy observation");
    }

    console.log("Request ID:", log.request_id);

    // 6. Run the existing experiment pipeline
    execFileSync(process.execPath, ["runExperiment.js", log.request_id], {
      cwd: __dirname,
      stdio: "inherit",
    });

    console.log("\n=== MONITORING COMPLETED ===");
  } catch (error) {
    console.error("Monitor error:", error.message);
    process.exitCode = 1;
  }
}

monitor();
