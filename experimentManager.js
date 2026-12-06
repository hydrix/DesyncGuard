const pool = require("./database");

const sensorId = process.env.SENSOR_ID || "PC1";

const captureId = process.argv[2];
const requestId = process.argv[3];

async function createExperiment() {
  try {
    if (!captureId || !requestId) {
      throw new Error("Capture ID and request ID are required");
    }

    const result = await pool.query(
      `INSERT INTO experiments (
                sensor_id,
                capture_id,
                request_id,
                experiment_type
            )
            VALUES ($1, $2, $3, $4)
            ON CONFLICT (sensor_id, capture_id)
            DO NOTHING
            RETURNING *`,

      [sensorId, captureId, requestId, "Normal"],
    );

    if (result.rowCount === 0) {
      console.log("Experiment already exists.");
      return;
    }

    console.log("Experiment created successfully");
    console.table(result.rows);
  } catch (error) {
    console.error("Experiment error:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

createExperiment();
