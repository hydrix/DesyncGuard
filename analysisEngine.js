const pool = require("./database");
const classify = require("./classification");

const sensorId = process.env.SENSOR_ID || "PC1";

const captureId = process.argv[2];
const requestId = process.argv[3];

async function saveResult(result) {
  const saved = await pool.query(
    `UPDATE experiments
         SET result = $1,
             analyzed_at = CURRENT_TIMESTAMP
         WHERE sensor_id = $2
         AND capture_id = $3
         AND request_id = $4`,

    [result, sensorId, captureId, requestId],
  );

  if (saved.rowCount === 0) {
    throw new Error("Experiment not registered");
  }

  console.log("Analysis result saved to Neon");
}

async function analyze() {
  try {
    if (!captureId || !requestId) {
      throw new Error("Provide capture ID and request ID");
    }

    // 1. Network observations
    const network = await pool.query(
      `SELECT
                COUNT(*) AS packets,
                COUNT(DISTINCT tcp_stream) AS streams,
                SUM(packet_length) AS total_bytes,
                MIN(captured_at) AS start_time,
                MAX(captured_at) AS end_time
             FROM network_logs
             WHERE sensor_id = $1
             AND capture_id = $2`,
      [sensorId, captureId],
    );

    // 2. Proxy observation
    const proxy = await pool.query(
      `SELECT *
             FROM proxy_logs
             WHERE sensor_id = $1
             AND request_id = $2`,
      [sensorId, requestId],
    );

    // 3. Backend observation
    const backend = await pool.query(
      `SELECT *
             FROM backend_logs
             WHERE sensor_id = $1
             AND request_id = $2`,
      [sensorId, requestId],
    );

    const n = network.rows[0];
    const p = proxy.rows[0];
    const b = backend.rows[0];

    const result = classify(n, p, b, backend.rows.length);

    // 4. Check evidence availability
    if (Number(n.packets) === 0 || !p || !b) {
      console.log("Result: Incomplete");
      console.log("Some observations are missing.");

      await saveResult("Incomplete");

      return;
    }

    // 5. Compare observations
    const methodMatch = p.method === b.method;
    const pathMatch = p.uri === b.uri;
    const statusMatch = p.status === b.status;

    const duration = new Date(n.end_time) - new Date(n.start_time);

    // 6. Classify evidence consistency
    if (result === "Incomplete") {
      console.log("Result: Incomplete");
      console.log("Some observations are missing.");

      await saveResult(result);
      return;
    }
    // 7. Display results
    console.log("\n--- NETWORK ---");
    console.log("Packets:", n.packets);
    console.log("Streams:", n.streams);
    console.log("Total bytes:", n.total_bytes);
    console.log("Capture duration:", duration, "ms");

    console.log("\n--- PROXY ---");
    console.log("Method:", p.method);
    console.log("Path:", p.uri);
    console.log("Status:", p.status);
    console.log("Duration:", p.request_time * 1000, "ms");

    console.log("\n--- BACKEND ---");
    console.log("Method:", b.method);
    console.log("Path:", b.uri);
    console.log("Status:", b.status);
    console.log("Duration:", b.duration_ms, "ms");

    console.log("\n--- COMPARISON ---");
    console.log("Method match:", methodMatch);
    console.log("Path match:", pathMatch);
    console.log("Status match:", statusMatch);

    console.log("\n--- FINAL RESULT ---");
    console.log("Result:", result);

    await saveResult(result);
  } catch (error) {
    console.error("Analysis error:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

analyze();
