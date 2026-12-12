const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const pool = require("./database");

const sensor = process.env.SENSOR_ID;
const tshark = process.env.TSHARK_PATH;
const proxyPath = process.env.PROXY_LOG_PATH;

const backendPath = path.join(__dirname, "logs", "backend.jsonl");

const capturePath = path.join(__dirname, "captures", "normal.pcapng");

// 1. Collect network metadata

async function collectNetwork() {
  if (!sensor || !tshark) {
    throw new Error("Missing sensor or TShark configuration");
  }

  const captureId = randomUUID();

  const output = execFileSync(
    tshark,
    [
      "-r",
      capturePath,

      "-Y",
      "ip.src == 127.0.0.1 && ip.dst == 127.0.0.1 && tcp.port == 8443",

      "-T",
      "fields",

      "-e",
      "frame.time_epoch",
      "-e",
      "ip.src",
      "-e",
      "ip.dst",
      "-e",
      "tcp.srcport",
      "-e",
      "tcp.dstport",
      "-e",
      "frame.len",
      "-e",
      "_ws.col.Protocol",
      "-e",
      "tcp.stream",
    ],
    {
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    },
  );

  let saved = 0;

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    for (const line of output.split(/\r?\n/)) {
      if (!line.trim()) continue;

      const fields = line.split("\t");

      if (fields.length !== 8 || fields.some((value) => value === "")) {
        continue;
      }

      const [
        time,
        source,
        destination,
        sourcePort,
        destinationPort,
        length,
        protocol,
        stream,
      ] = fields;

      const capturedAt = new Date(Number(time) * 1000);

      if (!Number.isFinite(capturedAt.getTime())) {
        continue;
      }

      await client.query(
        `
                INSERT INTO network_logs (
                    captured_at,
                    source_ip,
                    destination_ip,
                    source_port,
                    destination_port,
                    packet_length,
                    protocol,
                    tcp_stream,
                    sensor_id,
                    capture_id
                )
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
            `,
        [
          capturedAt,
          source,
          destination,
          Number(sourcePort),
          Number(destinationPort),
          Number(length),
          protocol,
          Number(stream),
          sensor,
          captureId,
        ],
      );

      saved++;
    }

    if (saved === 0) {
      throw new Error("No matching packets found");
    }

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  console.log("Sensor:", sensor);
  console.log("Capture ID:", captureId);
  console.log("Saved packets:", saved);

  return captureId;
}

// 2. Read JSON logs

function readLogs(file) {
  const content = fs.readFileSync(file, "utf8");

  const records = [];

  let invalid = 0;

  for (const line of content.split(/\r?\n/)) {
    if (!line.trim()) continue;

    try {
      const record = JSON.parse(line);

      if (
        !record ||
        !record.time ||
        !Number.isFinite(new Date(record.time).getTime())
      ) {
        invalid++;
        continue;
      }

      records.push(record);
    } catch {
      invalid++;
    }
  }

  console.log("Invalid log lines skipped:", invalid);

  return records;
}

// 3. Collect proxy logs

async function collectProxy() {
  if (!sensor || !proxyPath) {
    throw new Error("Missing proxy configuration");
  }

  const records = readLogs(proxyPath);

  let saved = 0;

  for (const record of records) {
    if (!record.request_id) continue;

    const result = await pool.query(
      `
            INSERT INTO proxy_logs (
                logged_at,
                request_id,
                method,
                uri,
                status,
                scheme,
                request_time,
                response_bytes,
                sensor_id
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)

            ON CONFLICT (sensor_id, request_id)
            DO NOTHING
        `,
      [
        record.time,
        record.request_id,
        record.method,
        record.uri,
        record.status,
        record.scheme,
        record.request_time,
        record.response_bytes,
        sensor,
      ],
    );

    saved += result.rowCount;
  }

  console.log("Saved proxy logs:", saved);
}

// 4. Collect backend logs

async function collectBackend() {
  if (!sensor) {
    throw new Error("Missing SENSOR_ID");
  }

  const records = readLogs(backendPath);

  let saved = 0;

  for (const record of records) {
    if (!record.event_id) continue;

    const result = await pool.query(
      `
            INSERT INTO backend_logs (
                event_id,
                logged_at,
                request_id,
                method,
                uri,
                status,
                duration_ms,
                sensor_id
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8)

            ON CONFLICT (event_id)
            DO NOTHING
        `,
      [
        record.event_id,
        record.time,
        record.request_id,
        record.method,
        record.uri,
        record.status,
        record.duration_ms,
        sensor,
      ],
    );

    saved += result.rowCount;
  }

  console.log("Saved backend logs:", saved);
}

// 5. Collect server logs

async function collectLogs() {
  await collectProxy();
  await collectBackend();
}

// 6. Collect all sources

async function collectAll() {
  console.log("\n--- NETWORK COLLECTION ---");

  const captureId = await collectNetwork();

  console.log("\n--- SERVER LOG COLLECTION ---");

  await collectLogs();

  return captureId;
}

// Manual execution

async function main() {
  try {
    if (process.argv[2] === "logs") {
      await collectLogs();
    } else {
      await collectAll();
    }
  } catch (error) {
    console.error("Collector error:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  collectNetwork,
  collectProxy,
  collectBackend,
  collectLogs,
  collectAll,
};
