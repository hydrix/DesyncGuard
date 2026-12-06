const backendLogger = require("./backendLogger");
const express = require("express");
const path = require("node:path");
const pool = require("./database");

const app = express();

app.use(backendLogger);

app.use(express.json({ limit: "4kb" }));

app.use(express.static(path.join(__dirname, "public")));

// Synthetic test observations
const scenarios = {
  normal: {
    network: "Connection completed",
    proxy: "Request accepted",
    backend: "Matching request recorded",
    flags: [false, false, false],
  },

  warning: {
    network: "Connection timeout observed",
    proxy: "Request accepted",
    backend: "Matching request recorded",
    flags: [true, false, false],
  },

  mismatch: {
    network: "Connection anomaly observed",
    proxy: "Validation warning recorded",
    backend: "Unmatched record observed",
    flags: [true, true, true],
  },
};

// GET: Read events from PostgreSQL

app.get("/api/events", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM detection_events ORDER BY id DESC",
    );

    res.json(result.rows);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Database error",
    });
  }
});

// POST: Analyze and save a synthetic event

app.post("/api/demo", async (req, res) => {
  try {
    const name = req.body?.scenario;

    if (!Object.hasOwn(scenarios, name)) {
      return res.status(400).json({
        error: "Unknown scenario",
      });
    }

    const sample = scenarios[name];

    // Count anomalies
    const count = sample.flags.filter(Boolean).length;

    // Demonstration correlation logic
    const status = count === 0 ? "Normal" : count === 1 ? "Review" : "Alert";

    // Simulated prevention
    const action =
      status === "Alert" && req.body.prevention === true
        ? "Simulated block"
        : "Monitor";

    // Save event to PostgreSQL
    const result = await pool.query(
      `INSERT INTO detection_events
            (scenario, network, proxy, backend,
             flags, status, action)

            VALUES ($1, $2, $3, $4, $5, $6, $7)

            RETURNING *`,

      [
        name,
        sample.network,
        sample.proxy,
        sample.backend,
        sample.flags,
        status,
        action,
      ],
    );

    res.json(result.rows[0]);
  } catch (error) {
    console.error(error);

    res.status(500).json({
      error: "Unable to save event",
    });
  }
});

// Start server after checking the database

async function start() {
  try {
    await pool.query("SELECT 1");

    console.log("PostgreSQL connected successfully");

    app.listen(3000, "127.0.0.1", () => {
      console.log("DesyncGuard: http://127.0.0.1:3000");
    });
  } catch (error) {
    console.error("Database connection failed:");
    console.error(error.message);

    await pool.end();

    process.exitCode = 1;
  }
}

start();
