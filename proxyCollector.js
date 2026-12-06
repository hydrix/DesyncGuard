const fs = require("node:fs");
const pool = require("./database");

const sensorId = process.env.SENSOR_ID || "PC1";
const logPath = process.env.PROXY_LOG_PATH;

async function collectProxy() {
  try {
    const content = fs.readFileSync(logPath, "utf8");
    const lines = content.split(/\r?\n/);

    let saved = 0;
    let skipped = 0;

    for (const line of lines) {
      if (!line.trim()) continue;

      let data;

      try {
        data = JSON.parse(line);
      } catch {
        skipped++;
        continue;
      }

      if (!data.request_id || !data.time) {
        skipped++;
        continue;
      }

      const result = await pool.query(
        `INSERT INTO proxy_logs (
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
                DO NOTHING`,

        [
          data.time,
          data.request_id,
          data.method,
          data.uri,
          data.status,
          data.scheme,
          data.request_time,
          data.response_bytes,
          sensorId,
        ],
      );

      saved += result.rowCount;
    }

    console.log("Sensor:", sensorId);
    console.log("Saved proxy logs:", saved);
    console.log("Invalid records skipped:", skipped);
  } catch (error) {
    console.error("Collector error:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

collectProxy();
