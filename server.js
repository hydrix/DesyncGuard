const express = require("express");
const fs = require("node:fs");
const path = require("node:path");

const pool = require("./database");
const backendLogger = require("./backendLogger");
const { getEvidence } = require("./analysisEngine");

const app = express();
const PORT = 3000;

// 1. Middleware

app.use(backendLogger);

app.use(
  express.json({
    limit: "4kb",
  }),
);

app.use(express.static(path.join(__dirname, "public")));

// 2. Validate simulation requests

function requestValidator(req, res, next) {
  if (!req.is("application/json")) {
    return res.status(415).json({
      error: "Only JSON requests are accepted",
    });
  }

  const body = req.body;

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return res.status(400).json({
      error: "Invalid request body",
    });
  }

  const allowed = ["normal", "warning", "mismatch"];

  if (!allowed.includes(body.scenario)) {
    return res.status(400).json({
      error: "Invalid scenario",
    });
  }

  if (typeof body.prevention !== "boolean") {
    return res.status(400).json({
      error: "Invalid prevention value",
    });
  }

  for (const key of Object.keys(body)) {
    if (!["scenario", "prevention"].includes(key)) {
      return res.status(400).json({
        error: "Unexpected request fields",
      });
    }
  }

  next();
}

// 3. Synthetic scenarios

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

// 4. Simulation history

app.get("/api/events", async (req, res) => {
  try {
    const result = await pool.query(`
            SELECT *
            FROM detection_events
            ORDER BY id DESC
            LIMIT 10
        `);

    res.set("Cache-Control", "no-store");
    res.json(result.rows);
  } catch (error) {
    console.error(error.message);

    res.status(500).json({
      error: "Failed to load events",
    });
  }
});

// 5. Run synthetic simulation

app.post("/api/demo", requestValidator, async (req, res) => {
  try {
    const name = req.body.scenario;

    const sample = scenarios[name];

    const count = sample.flags.filter(Boolean).length;

    let status = "Normal";
    let action = "Monitor";

    if (count === 1) {
      status = "Review";
    } else if (count > 1) {
      status = "Alert";
    }

    if (status === "Alert" && req.body.prevention) {
      action = "Simulated block";
    }

    const result = await pool.query(
      `
            INSERT INTO detection_events (
                scenario,
                network,
                proxy,
                backend,
                flags,
                status,
                action
            )
            VALUES ($1,$2,$3,$4,$5,$6,$7)
            RETURNING *
        `,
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
      error: "Simulation failed",
    });
  }
});

// 6. Experiment history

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

// 7. Experiment inspector

app.get("/api/experiments/:id", async (req, res) => {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id) || id < 1 || id > 2147483647) {
      return res.status(400).json({
        error: "Invalid experiment ID",
      });
    }

    const result = await pool.query(
      `
            SELECT *
            FROM experiments
            WHERE id = $1
        `,
      [id],
    );

    const experiment = result.rows[0];

    if (!experiment) {
      return res.status(404).json({
        error: "Experiment not found",
      });
    }

    const data = await getEvidence(
      experiment.sensor_id,
      experiment.capture_id,
      experiment.request_id,
    );

    res.set("Cache-Control", "no-store");

    res.json({
      experiment: experiment,
      network: data.network,
      proxy: data.proxy,
      backend: data.backend,
    });
  } catch (error) {
    console.error(error.message);

    res.status(500).json({
      error: "Failed to load experiment",
    });
  }
});

// 8. Request rejection history

app.get("/api/prevention", async (req, res) => {
  try {
    const records = await pool.query(`
            SELECT
                p.id,
                p.sensor_id,
                p.method,
                p.uri,
                p.status,
                p.logged_at,

                EXISTS (
                    SELECT 1
                    FROM backend_logs b

                    WHERE b.request_id = p.request_id
                    AND b.sensor_id = p.sensor_id
                    AND b.status = p.status

                ) AS backend_recorded

            FROM proxy_logs p

            WHERE p.status IN (400, 413, 415)

            ORDER BY p.logged_at DESC, p.id DESC

            LIMIT 20
        `);

    const stats = await pool.query(`
            SELECT
                COUNT(*)::int AS total,

                COUNT(*) FILTER (
                    WHERE status = 400
                )::int AS bad_request,

                COUNT(*) FILTER (
                    WHERE status = 413
                )::int AS too_large,

                COUNT(*) FILTER (
                    WHERE status = 415
                )::int AS unsupported_type

            FROM proxy_logs

            WHERE status IN (400, 413, 415)
        `);

    res.set("Cache-Control", "no-store");

    res.json({
      records: records.rows,
      stats: stats.rows[0],
    });
  } catch (error) {
    console.error(error.message);

    res.status(500).json({
      error: "Failed to load rejection history",
    });
  }
});

// 9. Research evaluation

app.get("/api/research", async (req, res) => {
  try {
    const file = path.join(__dirname, "evaluation-results.json");

    let evaluation = [];

    if (fs.existsSync(file)) {
      evaluation = JSON.parse(fs.readFileSync(file, "utf8"));
    }

    const normal = await pool.query(`
            SELECT
                sensor_id,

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

            WHERE experiment_type = 'Normal'
            AND analyzed_at IS NOT NULL

            GROUP BY sensor_id
            ORDER BY sensor_id
        `);

    const performance = await pool.query(`
            SELECT DISTINCT ON (sensor_id)
                *

            FROM performance_runs

            ORDER BY
                sensor_id,
                measured_at DESC,
                id DESC
        `);

    res.set("Cache-Control", "no-store");

    res.json({
      evaluation: evaluation,
      normal: normal.rows,
      performance: performance.rows,
    });
  } catch (error) {
    console.error(error.message);

    res.status(500).json({
      error: "Failed to load research results",
    });
  }
});

// 10. Handle JSON parsing errors

app.use(function (error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error.type === "entity.too.large") {
    return res.status(413).json({
      error: "Request body too large",
    });
  }

  if (error.type === "entity.parse.failed") {
    return res.status(400).json({
      error: "Invalid JSON",
    });
  }

  console.error(error.message);

  res.status(500).json({
    error: "Internal server error",
  });
});

// 11. Start server

async function startServer() {
  try {
    await pool.query("SELECT 1");

    console.log("PostgreSQL connected successfully");

    app.listen(PORT, "127.0.0.1", () => {
      console.log("DesyncGuard running at http://127.0.0.1:" + PORT);
    });
  } catch (error) {
    console.error("Server error:", error.message);

    await pool.end();

    process.exitCode = 1;
  }
}

startServer();
