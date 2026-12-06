
const fs = require("node:fs");
const path = require("node:path");
const pool = require("./database");

const sensorId = process.env.SENSOR_ID || "PC1";

const logPath = path.join(
    __dirname, "logs", "backend.jsonl"
);

async function collectBackend() {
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

            if (!data || !data.event_id || !data.time) {
                skipped++;
                continue;
            }

            const result = await pool.query(
                `INSERT INTO backend_logs (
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
                DO NOTHING`,

                [
                    data.event_id,
                    data.time,
                    data.request_id,
                    data.method,
                    data.uri,
                    data.status,
                    data.duration_ms,
                    sensorId
                ]
            );

            saved += result.rowCount;
        }

        console.log("Sensor:", sensorId);
        console.log("Saved backend logs:", saved);
        console.log("Invalid records skipped:", skipped);

    } catch (error) {
        console.error("Collector error:", error.message);

    } finally {
        await pool.end();
    }
}

collectBackend();
