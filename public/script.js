// HTML elements

const researchTable = document.getElementById("researchTable");
const preventionTable = document.getElementById("preventionTable");
const evaluationTable = document.getElementById("evaluationTable");
const normalTable = document.getElementById("normalTable");
const performanceTable = document.getElementById("performanceTable");
const eventTable = document.getElementById("eventTable");

const buttons = document.querySelectorAll("[data-scenario]");
const refreshBtn = document.getElementById("refreshBtn");

let refreshing = false;
let inspectionVersion = 0;
let eventVersion = 0;
let previousNotifications = "";

// 1. Helper functions

function updateText(id, value) {
  document.getElementById(id).textContent = value;
}

function formatDate(value) {
  return value ? new Date(value).toLocaleString() : "-";
}

function formatDuration(value, multiplier = 1) {
  if (
    value === null ||
    value === undefined ||
    !Number.isFinite(Number(value))
  ) {
    return "-";
  }

  return (Number(value) * multiplier).toFixed(2) + " ms";
}

async function getData(url) {
  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new Error("Request failed: " + response.status);
  }

  return await response.json();
}

function createCell(row, value) {
  const cell = document.createElement("td");

  cell.textContent = value ?? "-";

  row.appendChild(cell);

  return cell;
}

function createRow(table, values) {
  const row = document.createElement("tr");

  values.forEach(function (value) {
    createCell(row, value);
  });

  table.appendChild(row);

  return row;
}

function emptyTable(table, columns, message) {
  table.replaceChildren();

  const row = createRow(table, [message]);

  row.cells[0].colSpan = columns;
}

function statusColor(status) {
  if (status === "Normal" || status === "Consistent") {
    return "green";
  }

  if (status === "Review") {
    return "yellow";
  }

  if (status === "Alert") {
    return "red";
  }

  return "gray";
}

function clearStats(ids) {
  ids.forEach(function (id) {
    updateText(id, "-");
  });
}

function lastUpdated(id) {
  updateText(id, "Last updated: " + new Date().toLocaleTimeString());
}

// 2. Load experiment results

async function loadResearchResults() {
  try {
    const data = await getData("/api/experiments");

    updateText("researchTotal", data.stats.total);
    updateText("researchConsistent", data.stats.consistent);
    updateText("researchReview", data.stats.review);
    updateText("researchIncomplete", data.stats.incomplete);

    researchTable.replaceChildren();

    data.experiments.forEach(function (experiment) {
      const row = createRow(researchTable, [
        experiment.id,
        experiment.sensor_id,
        experiment.experiment_type,
        experiment.result,
        formatDate(experiment.analyzed_at),
      ]);

      row.cells[3].className = statusColor(experiment.result);

      const cell = createCell(row, "");

      const button = document.createElement("button");

      button.textContent = "Inspect";
      button.className = "inspect-btn";

      button.addEventListener("click", function () {
        inspectExperiment(experiment.id);
      });

      cell.appendChild(button);
    });

    if (data.experiments.length === 0) {
      emptyTable(researchTable, 6, "No analyzed experiments found.");
    }

    loadNotifications(data.experiments);

    updateText("connectionStatus", "Research API Connected");

    document.getElementById("connectionStatus").className = "green";

    lastUpdated("researchStatus");
  } catch (error) {
    console.error(error);

    updateText("connectionStatus", "Research API Unavailable");

    document.getElementById("connectionStatus").className = "red";

    updateText("researchStatus", "Unable to load experiments");

    clearStats([
      "researchTotal",
      "researchConsistent",
      "researchReview",
      "researchIncomplete",
    ]);

    emptyTable(researchTable, 6, "Unable to load experiments.");

    previousNotifications = "";

    updateText("notificationCount", "-");
    updateText("notificationList", "Notifications unavailable");
  }
}

// 3. Security notifications

function loadNotifications(experiments) {
  const container = document.getElementById("notificationList");

  const count = experiments.filter(function (e) {
    return e.result === "Review" || e.result === "Incomplete";
  }).length;

  updateText("notificationCount", count);

  const recent = experiments.slice(0, 5);

  const current = JSON.stringify(recent);

  if (current === previousNotifications) {
    return;
  }

  previousNotifications = current;

  container.replaceChildren();

  recent.forEach(function (experiment) {
    const notification = document.createElement("div");
    const title = document.createElement("h3");
    const message = document.createElement("p");
    const time = document.createElement("small");

    notification.className = "notification";

    if (experiment.result === "Consistent") {
      notification.classList.add("consistent");

      title.textContent = "Consistent observations";
    } else if (experiment.result === "Review") {
      notification.classList.add("review");

      title.textContent = "Evidence requires review";
    } else {
      title.textContent = "Incomplete or unknown evidence";
    }

    title.className = statusColor(experiment.result);

    message.textContent =
      "Experiment #" + experiment.id + " | Sensor: " + experiment.sensor_id;

    time.textContent = formatDate(experiment.analyzed_at);

    notification.append(title, message, time);

    container.appendChild(notification);
  });

  if (recent.length === 0) {
    container.textContent = "No notifications.";
  }
}

// 4. Inspect experiment

async function inspectExperiment(id) {
  const version = ++inspectionVersion;

  const inspector = document.getElementById("inspector");

  inspector.hidden = false;

  updateText("inspectorTitle", "Loading experiment...");
  updateText("networkDetails", "Loading...");
  updateText("proxyDetails", "Loading...");
  updateText("backendDetails", "Loading...");
  updateText("comparisonDetails", "Loading...");

  inspector.scrollIntoView({
    behavior: "smooth",
  });

  try {
    const data = await getData("/api/experiments/" + encodeURIComponent(id));

    if (version !== inspectionVersion) {
      return;
    }

    const e = data.experiment;
    const n = data.network;

    updateText(
      "inspectorTitle",
      "Experiment #" +
        e.id +
        " | Sensor: " +
        e.sensor_id +
        " | Saved result: " +
        (e.result || "Pending"),
    );

    let duration = null;

    if (n.start_time && n.end_time) {
      duration = new Date(n.end_time) - new Date(n.start_time);
    }

    updateText(
      "networkDetails",
      "Packets: " +
        n.packets +
        "\nTCP streams: " +
        n.streams +
        "\nTotal frame bytes: " +
        n.total_bytes +
        "\nCapture duration: " +
        formatDuration(duration) +
        "\nCapture ID: " +
        e.capture_id,
    );

    let proxyText = "";

    data.proxy.forEach(function (p) {
      proxyText +=
        "Method: " +
        p.method +
        "\nPath: " +
        p.uri +
        "\nStatus: " +
        p.status +
        "\nScheme: " +
        p.scheme +
        "\nDuration: " +
        formatDuration(p.request_time, 1000) +
        "\n\n";
    });

    updateText("proxyDetails", proxyText || "No proxy observations.");

    let backendText = "";

    data.backend.forEach(function (b) {
      backendText +=
        "Method: " +
        b.method +
        "\nPath: " +
        b.uri +
        "\nStatus: " +
        b.status +
        "\nDuration: " +
        formatDuration(b.duration_ms) +
        "\n\n";
    });

    updateText("backendDetails", backendText || "No backend observations.");

    displayComparison(data);
  } catch (error) {
    if (version !== inspectionVersion) {
      return;
    }

    console.error(error);

    updateText("inspectorTitle", "Unable to load experiment");
    updateText("networkDetails", "Unavailable");
    updateText("proxyDetails", "Unavailable");
    updateText("backendDetails", "Unavailable");
    updateText("comparisonDetails", "Unavailable");
  }
}

// 5. Compare evidence

function displayComparison(data) {
  const container = document.getElementById("comparisonDetails");

  container.replaceChildren();

  if (
    Number(data.network.packets) === 0 ||
    data.proxy.length === 0 ||
    data.backend.length === 0
  ) {
    container.textContent = "Incomplete evidence.";

    return;
  }

  if (data.proxy.length !== 1 || data.backend.length !== 1) {
    container.textContent = "Multiple observations require manual review.";

    return;
  }

  const p = data.proxy[0];
  const b = data.backend[0];

  addComparison(container, "HTTP method", p.method === b.method);

  addComparison(container, "Request path", p.uri === b.uri);

  addComparison(container, "Response status", p.status === b.status);

  addComparison(
    container,
    "Single TCP stream",
    Number(data.network.streams) === 1,
  );
}

function addComparison(container, name, match) {
  const item = document.createElement("p");

  item.className = match ? "green" : "yellow";

  item.textContent = name + ": " + (match ? "Match" : "Review");

  container.appendChild(item);
}

// 6. Protection monitor

async function loadPrevention() {
  try {
    const data = await getData("/api/prevention");

    updateText("blockedTotal", data.stats.total);
    updateText("blocked400", data.stats.bad_request);
    updateText("blocked413", data.stats.too_large);
    updateText("blocked415", data.stats.unsupported_type);

    preventionTable.replaceChildren();

    data.records.forEach(function (r) {
      const row = createRow(preventionTable, [
        r.id,
        r.sensor_id,
        r.method,
        r.uri,
        r.status,
        r.backend_recorded ? "Recorded" : "Not recorded",
        formatDate(r.logged_at),
      ]);

      row.cells[4].className = "red";
    });

    if (data.records.length === 0) {
      emptyTable(preventionTable, 7, "No rejected requests recorded.");
    }

    lastUpdated("preventionStatus");
  } catch (error) {
    console.error(error);

    updateText("preventionStatus", "Unable to load rejection history");

    clearStats(["blockedTotal", "blocked400", "blocked413", "blocked415"]);

    emptyTable(preventionTable, 7, "Unavailable");
  }
}

// 7. Research evaluation

async function loadEvaluation() {
  try {
    const data = await getData("/api/research");

    evaluationTable.replaceChildren();
    normalTable.replaceChildren();
    performanceTable.replaceChildren();

    // Synthetic evaluation

    data.evaluation.forEach(function (r) {
      createRow(evaluationTable, [
        r.Method,
        r.Accuracy,
        r.Precision,
        r.Recall,
        r.F1,
        r.FPR,
      ]);
    });

    if (data.evaluation.length === 0) {
      emptyTable(evaluationTable, 6, "Run bun run evaluate first.");
    }

    drawAccuracyChart(data.evaluation);

    // Normal traffic

    data.normal.forEach(function (r) {
      const complete = Number(r.consistent) + Number(r.review);

      const rate =
        complete > 0
          ? ((Number(r.review) / complete) * 100).toFixed(2) + "%"
          : "N/A";

      createRow(normalTable, [
        r.sensor_id,
        r.total,
        r.consistent,
        r.review,
        r.incomplete,
        rate,
      ]);
    });

    if (data.normal.length === 0) {
      emptyTable(normalTable, 6, "No experiments found.");
    }

    // Performance results

    data.performance.forEach(function (r) {
      createRow(performanceTable, [
        r.sensor_id,
        r.experiment_id,
        formatDuration(r.average_ms),
        formatDuration(r.minimum_ms),
        formatDuration(r.maximum_ms),
        r.repetitions,
      ]);
    });

    if (data.performance.length === 0) {
      emptyTable(performanceTable, 6, "No performance measurements found.");
    }

    lastUpdated("evaluationStatus");
  } catch (error) {
    console.error(error);

    updateText("evaluationStatus", "Unable to load research results");

    emptyTable(evaluationTable, 6, "Unavailable");
    emptyTable(normalTable, 6, "Unavailable");
    emptyTable(performanceTable, 6, "Unavailable");

    document.getElementById("accuracyChart").replaceChildren();
  }
}

// 8. Accuracy chart

function drawAccuracyChart(results) {
  const chart = document.getElementById("accuracyChart");

  chart.replaceChildren();

  results.forEach(function (r) {
    const item = document.createElement("div");
    item.className = "chart-item";

    const label = document.createElement("div");
    label.className = "chart-label";

    const name = document.createElement("span");
    name.textContent = r.Method;

    const value = document.createElement("span");
    value.textContent = r.Accuracy;

    label.append(name, value);

    const background = document.createElement("div");
    background.className = "chart-background";

    const bar = document.createElement("div");
    bar.className = "chart-bar";

    const accuracy = parseFloat(r.Accuracy);

    bar.style.width = Number.isFinite(accuracy)
      ? Math.max(0, Math.min(100, accuracy)) + "%"
      : "0%";

    if (r.Method === "Hybrid") {
      bar.classList.add("hybrid");
    }

    background.appendChild(bar);

    item.append(label, background);

    chart.appendChild(item);
  });
}

// 9. Simulation history

async function loadEvents() {
  const version = ++eventVersion;

  try {
    const events = await getData("/api/events");

    if (version !== eventVersion) {
      return;
    }

    let normal = 0;
    let review = 0;
    let alert = 0;

    eventTable.replaceChildren();

    events.forEach(function (e) {
      if (e.status === "Normal") normal++;
      if (e.status === "Review") review++;
      if (e.status === "Alert") alert++;

      const flags = Array.isArray(e.flags) ? e.flags.filter(Boolean).length : 0;

      const row = createRow(eventTable, [
        e.id,
        formatDate(e.time),
        e.scenario,
        e.network,
        e.proxy,
        e.backend,
        flags + " / 3",
        e.status,
        e.action,
      ]);

      row.cells[7].className = statusColor(e.status);
    });

    updateText("demoTotal", events.length);
    updateText("demoNormal", normal);
    updateText("demoReview", review);
    updateText("demoAlert", alert);

    if (events.length === 0) {
      emptyTable(eventTable, 9, "No simulation events.");
    }
  } catch (error) {
    if (version !== eventVersion) {
      return;
    }

    console.error(error);

    clearStats(["demoTotal", "demoNormal", "demoReview", "demoAlert"]);

    emptyTable(eventTable, 9, "Unable to load events.");
  }
}

// 10. Run simulation

async function runSimulation(scenario) {
  buttons.forEach(function (button) {
    button.disabled = true;
  });

  updateText("simulationMessage", "Running simulation...");

  try {
    const response = await fetch("/api/demo", {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        scenario: scenario,
        prevention: document.getElementById("prevention").checked,
      }),

      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error("Simulation failed");
    }

    const event = await response.json();

    updateText(
      "simulationMessage",
      "Scenario: " +
        event.scenario +
        " | Result: " +
        event.status +
        " | Action: " +
        event.action,
    );

    await loadEvents();
  } catch (error) {
    console.error(error);

    updateText(
      "simulationMessage",
      "Unable to confirm result. Refresh before retrying.",
    );
  } finally {
    buttons.forEach(function (button) {
      button.disabled = false;
    });
  }
}

// 11. Refresh dashboard

async function refreshDashboard(fullRefresh = false) {
  if (refreshing) return;

  refreshing = true;
  refreshBtn.disabled = true;

  try {
    if (fullRefresh) {
      await Promise.all([
        loadResearchResults(),
        loadPrevention(),
        loadEvaluation(),
        loadEvents(),
      ]);
    } else {
      await Promise.all([loadResearchResults(), loadPrevention()]);
    }
  } finally {
    refreshing = false;
    refreshBtn.disabled = false;
  }
}

// 12. Button events

buttons.forEach(function (button) {
  button.addEventListener("click", function () {
    runSimulation(button.dataset.scenario);
  });
});

document
  .getElementById("closeInspector")
  .addEventListener("click", function () {
    inspectionVersion++;

    document.getElementById("inspector").hidden = true;
  });

refreshBtn.addEventListener("click", function () {
  refreshDashboard(true);
});

// 13. Automatic refresh

async function autoRefresh() {
  await refreshDashboard();

  setTimeout(autoRefresh, 5000);
}

async function startDashboard() {
  await refreshDashboard(true);

  setTimeout(autoRefresh, 5000);
}

startDashboard();
