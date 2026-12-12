const fs = require("node:fs");
const path = require("node:path");

const { execFileSync, spawn } = require("node:child_process");

const pool = require("./database");
const { runExperiment } = require("./analysisEngine");

const tshark = process.env.TSHARK_PATH;
const logPath = process.env.PROXY_LOG_PATH;

const capturePath = path.join(__dirname, "captures", "normal.pcapng");

const certificate = "C:/nginx/ssl/server.crt";

// Wait for capture startup

function wait(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

// Find loopback interface

function findInterface() {
  const output = execFileSync(tshark, ["-D"], { encoding: "utf8" });

  const interfaces = output
    .split(/\r?\n/)
    .filter((line) => /loopback/i.test(line));

  if (interfaces.length !== 1) {
    throw new Error("Unable to identify loopback interface");
  }

  const match = interfaces[0].match(/^(\d+)\./);

  if (!match) {
    throw new Error("Invalid interface number");
  }

  return match[1];
}

// Main monitoring function

async function monitor() {
  let capture;
  let captureDone;
  let finished = false;

  try {
    console.log("=== DESYNCGUARD AUTO MONITOR ===");

    if (!tshark || !logPath) {
      throw new Error("Missing monitor configuration");
    }

    fs.mkdirSync(path.dirname(capturePath), { recursive: true });

    const interfaceId = findInterface();

    console.log("Loopback interface:", interfaceId);

    const before = fs.readFileSync(logPath, "utf8");

    // Start capture

    console.log("Starting network capture...");

    capture = spawn(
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

    captureDone = new Promise((resolve) => {
      capture.once("error", (error) => {
        finished = true;

        resolve({
          code: -1,
          error: error.message,
        });
      });

      capture.once("close", (code) => {
        finished = true;
        resolve({ code });
      });
    });

    await wait(3000);

    if (finished) {
      throw new Error("Capture stopped before request");
    }

    // Send ordinary local HTTPS request

    execFileSync("curl.exe", [
      "--cacert",
      certificate,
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

    const captureResult = await captureDone;

    if (captureResult.code !== 0) {
      throw new Error(captureResult.error || "Network capture failed");
    }

    console.log("Network capture completed");

    // Read new proxy records

    const after = fs.readFileSync(logPath, "utf8");

    if (!after.startsWith(before)) {
      throw new Error("Proxy log changed during capture");
    }

    const records = after
      .slice(before.length)
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line));

    // Check experiment isolation

    if (records.length !== 1) {
      console.table(
        records.map((record) => ({
          method: record.method,
          uri: record.uri,
          status: record.status,
        })),
      );

      throw new Error(
        "Expected 1 request, found " +
          records.length +
          ". Close the dashboard.",
      );
    }

    const record = records[0];

    if (
      record.method !== "GET" ||
      record.uri !== "/api/events" ||
      Number(record.status) !== 200 ||
      record.scheme !== "https"
    ) {
      throw new Error("Unexpected experiment request");
    }

    console.log("Request ID:", record.request_id);

    await runExperiment(record.request_id);

    console.log("\n=== MONITORING COMPLETED ===");
  } catch (error) {
    console.error("Monitor error:", error.message);
    process.exitCode = 1;
  } finally {
    if (capture && captureDone) {
      if (!finished) {
        capture.kill();
      }

      await captureDone;
    }

    await pool.end();
  }
}

monitor();
