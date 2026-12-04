const express = require("express");
const path = require("node:path");

const app = express();

// Allow the server to receive JSON
app.use(express.json({ limit: "4kb" }));

// Serve frontend files
app.use(express.static(path.join(__dirname, "public")));

// Synthetic observations for testing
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

// Store event history
let events = [];

// Send all events to the frontend
app.get("/api/events", (req, res) => {
  res.json(events);
});

// Receive and analyze a simulation
app.post("/api/demo", (req, res) => {
  const name = req.body?.scenario;

  // Validate the scenario
  if (!Object.hasOwn(scenarios, name)) {
    return res.status(400).json({
      error: "Unknown scenario",
    });
  }

  const sample = scenarios[name];

  // Count detected anomalies
  const count = sample.flags.filter(Boolean).length;

  // Correlation algorithm
  const status = count === 0 ? "Normal" : count === 1 ? "Review" : "Alert";

  // Create an event record
  const event = {
    id: events.length + 1,

    time: new Date().toISOString(),

    scenario: name,

    network: sample.network,

    proxy: sample.proxy,

    backend: sample.backend,

    flags: sample.flags,

    status: status,

    action:
      status === "Alert" && req.body.prevention === true
        ? "Simulated block"
        : "Monitor",
  };

  // Save event
  events.unshift(event);

  // Return result to frontend
  res.json(event);
});

// Start local server
app.listen(3000, "127.0.0.1", () => {
  console.log("DesyncGuard: http://127.0.0.1:3000");
});
