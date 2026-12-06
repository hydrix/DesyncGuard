const express = require("express");
const path = require("node:path");
const pool = require("./database");
const backendLogger = require("./backendLogger");

const app = express();
const PORT = 3000;

// Middleware
app.use(backendLogger);
app.use(express.json({ limit: "4kb" }));
app.use(express.static(path.join(__dirname, "public")));

// Synthetic demonstration scenarios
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

// 1. Get demonstration events
app.get("/api/events", async (req, res) => {
  try {
    const result = await pool.query(`
            SELECT *
            FROM detection_events
            ORDER BY id DESC
            LIMIT 10
        `);

    res.json(result.rows);
  } catch (error) {
    console.error(error.message);

    res.status(500).json({
      error: "Failed to load events",
    });
  }
});

// 2. Create a simulated detection event
app.post("/api/demo", async (req, res) => {
  try {
    const name = req.body?.scenario;
    const prevention = req.body?.prevention;

    if (!Object.hasOwn(scenarios, name)) {
      return res.status(400).json({
        error: "Unknown scenario",
      });
    }

    const sample = scenarios[name];

    const count = sample.flags.filter(Boolean).length;

    let status = "Normal";

    if (count === 1) {
      status = "Review";
    } else if (count > 1) {
      status = "Alert";
    }

    let action = "Monitor";

    if (status === "Alert" && prevention === true) {
      action = "Simulated block";
    }

    const result = await pool.query(
      `INSERT INTO detection_events (
                scenario,
                network,
                proxy,
                backend,
                flags,
                status,
                action
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7)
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
    console.error(error.message);

    res.status(500).json({
      error: "Failed to create event",
    });
  }
});

// 3. Get actual research experiment results
app.get("/api/experiments", async (req, res) => {
  try {
    const experiments = await pool.query(`
            SELECT
                id,
                sensor_id,
                experiment_type,
                result,
                analyzed_at
            FROM experiments
            WHERE analyzed_at IS NOT NULL
            ORDER BY analyzed_at DESC, id DESC
            LIMIT 20
        `);

    const stats = await pool.query(`
            SELECT
                COUNT(*)::int AS total,

                COUNT(*) FILTER (
                    WHERE result = 'Consistent'
                )::int AS consistent,

                COUNT(*) FILTER (
                    WHERE result = 'Review'
                )::int AS review,

                COUNT(*) FILTER (
                    WHERE result = 'Incomplete'
                )::int AS incomplete

            FROM experiments
            WHERE analyzed_at IS NOT NULL
        `);

    res.set("Cache-Control", "no-store");

    res.json({
      experiments: experiments.rows,
      stats: stats.rows[0],
    });
  } catch (error) {
    console.error(error.message);

    res.status(500).json({
      error: "Failed to load experiments",
    });
  }
});

// 4. Connect to PostgreSQL and start the server
async function startServer() {
  try {
    await pool.query("SELECT 1");

    console.log("PostgreSQL connected successfully");

    app.listen(PORT, "127.0.0.1", () => {
      console.log("DesyncGuard is running");
      console.log("HTTP: http://127.0.0.1:3000");
      console.log("HTTPS via Nginx: https://localhost:8443");
    });
  } catch (error) {
    console.error("Startup error:", error.message);

    await pool.end();
    process.exitCode = 1;
  }
}

startServer();
