const pool = require("./database");
const classify = require("./classification");
const { collectAll } = require("./collector");
const { performance } = require("node:perf_hooks");

// 1. Retrieve evidence

async function getEvidence(sensor, captureId, requestId) {
  const networkStart = performance.now();

  const network = await pool.query(
    `
        SELECT
            COUNT(*) AS packets,
            COUNT(DISTINCT tcp_stream) AS streams,
            COALESCE(SUM(packet_length), 0) AS total_bytes,
            MIN(captured_at) AS start_time,
            MAX(captured_at) AS end_time

        FROM network_logs

        WHERE sensor_id = $1
        AND capture_id = $2
    `,
    [sensor, captureId],
  );

  const networkTime = performance.now() - networkStart;

  const proxyStart = performance.now();

  const proxy = await pool.query(
    `
        SELECT
            method,
            uri,
            status,
            scheme,
            request_time,
            logged_at

        FROM proxy_logs

        WHERE sensor_id = $1
        AND request_id = $2

        ORDER BY id
    `,
    [sensor, requestId],
  );

  const proxyTime = performance.now() - proxyStart;

  const backendStart = performance.now();

  const backend = await pool.query(
    `
        SELECT
            method,
            uri,
            status,
            duration_ms,
            logged_at

        FROM backend_logs

        WHERE sensor_id = $1
        AND request_id = $2

        ORDER BY id
    `,
    [sensor, requestId],
  );

  const backendTime = performance.now() - backendStart;

  return {
    network: network.rows[0],
    proxy: proxy.rows,
    backend: backend.rows,

    timings: {
      network: networkTime,
      proxy: proxyTime,
      backend: backendTime,
    },
  };
}

// 2. Register experiment

async function registerExperiment(captureId, requestId) {
  const sensor = process.env.SENSOR_ID;

  if (!sensor) {
    throw new Error("Missing SENSOR_ID");
  }

  await pool.query(
    `
        INSERT INTO experiments (
            sensor_id,
            capture_id,
            request_id,
            experiment_type
        )
        VALUES ($1,$2,$3,$4)

        ON CONFLICT (sensor_id, capture_id)
        DO NOTHING
    `,
    [sensor, captureId, requestId, "Normal"],
  );

  const result = await pool.query(
    `
        SELECT *
        FROM experiments

        WHERE sensor_id = $1
        AND capture_id = $2
    `,
    [sensor, captureId],
  );

  const experiment = result.rows[0];

  if (!experiment || experiment.request_id !== requestId) {
    throw new Error("Experiment registration mismatch");
  }

  return experiment;
}

// 3. Analyze experiment

async function analyzeExperiment(captureId, requestId) {
  const experiment = await registerExperiment(captureId, requestId);

  const data = await getEvidence(experiment.sensor_id, captureId, requestId);

  const network = data.network;
  const proxy = data.proxy[0];
  const backend = data.backend[0];

  const result = classify(network, proxy, backend, data.backend.length);

  console.log("\n--- NETWORK ---");

  console.log("Packets:", network.packets);
  console.log("Streams:", network.streams);
  console.log("Total bytes:", network.total_bytes);

  if (network.start_time && network.end_time) {
    const duration = new Date(network.end_time) - new Date(network.start_time);

    console.log("Capture duration:", duration, "ms");
  }

  console.log("\n--- PROXY ---");
  console.table(data.proxy);

  console.log("\n--- BACKEND ---");
  console.table(data.backend);

  if (proxy && backend) {
    console.log("\n--- COMPARISON ---");

    console.log("Method match:", proxy.method === backend.method);

    console.log("Path match:", proxy.uri === backend.uri);

    console.log("Status match:", proxy.status === backend.status);

    console.log("Single TCP stream:", Number(network.streams) === 1);
  }

  await pool.query(
    `
        UPDATE experiments

        SET result = $1,
            analyzed_at = CURRENT_TIMESTAMP

        WHERE id = $2
    `,
    [result, experiment.id],
  );

  console.log("\n--- FINAL RESULT ---");
  console.log("Experiment ID:", experiment.id);
  console.log("Result:", result);
  console.log("Analysis result saved to Neon");

  return result;
}

// 4. Complete experiment

async function runExperiment(requestId) {
  if (!/^[a-f0-9]{32}$/i.test(requestId || "")) {
    throw new Error("Invalid request ID");
  }

  console.log("\n=== DESYNCGUARD EXPERIMENT ===");

  const captureId = await collectAll();

  const result = await analyzeExperiment(captureId, requestId);

  console.log("\n=== EXPERIMENT COMPLETED ===");

  return result;
}

// Manual execution

async function main() {
  try {
    const first = process.argv[2];
    const second = process.argv[3];

    if (second) {
      if (!/^[a-f0-9]{32}$/i.test(second)) {
        throw new Error("Invalid request ID");
      }

      await analyzeExperiment(first, second);
    } else {
      await runExperiment(first);
    }
  } catch (error) {
    console.error("Analysis error:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  getEvidence,
  registerExperiment,
  analyzeExperiment,
  runExperiment,
};
