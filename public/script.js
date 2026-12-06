const researchTable = document.getElementById("researchTable");
const eventTable = document.getElementById("eventTable");

const connectionStatus = document.getElementById("connectionStatus");
const researchStatus = document.getElementById("researchStatus");
const simulationMessage = document.getElementById("simulationMessage");

const prevention = document.getElementById("prevention");
const refreshBtn = document.getElementById("refreshBtn");

const buttons = document.querySelectorAll("[data-scenario]");

let researchLoading = false;

// 1. Update an HTML element

function updateText(id, value) {
  document.getElementById(id).textContent = value;
}

// 2. Format date and time

function formatDate(value) {
  if (!value) {
    return "-";
  }

  return new Date(value).toLocaleString();
}

// 3. Create a table cell

function createCell(row, value) {
  const cell = document.createElement("td");

  cell.textContent = value ?? "-";

  row.appendChild(cell);

  return cell;
}

// 4. Create a colored status label

function createStatus(row, value) {
  const cell = document.createElement("td");
  const label = document.createElement("span");

  const validStatuses = [
    "normal",
    "consistent",
    "review",
    "alert",
    "incomplete",
  ];

  const status = String(value || "Unknown").toLowerCase();

  label.className = "status";

  if (validStatuses.includes(status)) {
    label.classList.add(status);
  }

  label.textContent = value || "Unknown";

  cell.appendChild(label);
  row.appendChild(cell);
}

// 5. Display a message inside an empty table

function emptyTable(table, columns, message) {
  table.replaceChildren();

  const row = document.createElement("tr");
  const cell = document.createElement("td");

  cell.colSpan = columns;
  cell.textContent = message;

  row.appendChild(cell);
  table.appendChild(row);
}

// 6. Load actual research results

async function loadResearchResults() {
  if (researchLoading) {
    return;
  }

  researchLoading = true;
  refreshBtn.disabled = true;

  try {
    const response = await fetch("/api/experiments");

    if (!response.ok) {
      throw new Error("Failed to load experiments");
    }

    const data = await response.json();

    // Update statistics

    updateText("researchTotal", data.stats.total);
    updateText("researchConsistent", data.stats.consistent);
    updateText("researchReview", data.stats.review);
    updateText("researchIncomplete", data.stats.incomplete);

    // Clear old records

    researchTable.replaceChildren();

    // Display experiment records

    data.experiments.forEach(function (experiment) {
      const row = document.createElement("tr");

      createCell(row, experiment.id);
      createCell(row, experiment.sensor_id);
      createCell(row, experiment.experiment_type);

      createStatus(row, experiment.result);

      createCell(row, formatDate(experiment.analyzed_at));

      researchTable.appendChild(row);
    });

    if (data.experiments.length === 0) {
      emptyTable(researchTable, 5, "No analyzed experiments found.");
    }

    connectionStatus.textContent = "API Connected";
    connectionStatus.className = "connection online";

    researchStatus.textContent =
      "Last updated: " + new Date().toLocaleTimeString();
  } catch (error) {
    console.error(error);

    connectionStatus.textContent = "Research API Unavailable";
    connectionStatus.className = "connection offline";

    researchStatus.textContent = "Unable to refresh results";
  } finally {
    researchLoading = false;
    refreshBtn.disabled = false;
  }
}

// 7. Load simulated events

async function loadEvents() {
  try {
    const response = await fetch("/api/events");

    if (!response.ok) {
      throw new Error("Failed to load events");
    }

    const events = await response.json();

    // Count recent event statuses

    let normal = 0;
    let review = 0;
    let alert = 0;

    events.forEach(function (event) {
      if (event.status === "Normal") {
        normal++;
      }

      if (event.status === "Review") {
        review++;
      }

      if (event.status === "Alert") {
        alert++;
      }
    });

    updateText("demoTotal", events.length);
    updateText("demoNormal", normal);
    updateText("demoReview", review);
    updateText("demoAlert", alert);

    // Clear previous events

    eventTable.replaceChildren();

    // Display event history

    events.forEach(function (event) {
      const row = document.createElement("tr");

      const flags = Array.isArray(event.flags)
        ? event.flags.filter(Boolean).length
        : 0;

      createCell(row, event.id);
      createCell(row, formatDate(event.time));
      createCell(row, event.scenario);
      createCell(row, event.network);
      createCell(row, event.proxy);
      createCell(row, event.backend);
      createCell(row, flags + " / 3");

      createStatus(row, event.status);

      createCell(row, event.action);

      eventTable.appendChild(row);
    });

    if (events.length === 0) {
      emptyTable(eventTable, 9, "No simulation events found.");
    }
  } catch (error) {
    console.error(error);

    emptyTable(eventTable, 9, "Unable to load simulation events.");
  }
}

// 8. Run a synthetic simulation

async function runSimulation(scenario) {
  buttons.forEach(function (button) {
    button.disabled = true;
  });

  simulationMessage.textContent = "Running simulation...";

  try {
    const response = await fetch("/api/demo", {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
      },

      body: JSON.stringify({
        scenario: scenario,
        prevention: prevention.checked,
      }),
    });

    if (!response.ok) {
      throw new Error("Simulation failed");
    }

    const event = await response.json();

    simulationMessage.textContent =
      "Scenario: " +
      event.scenario +
      " | Result: " +
      event.status +
      " | Action: " +
      event.action;

    await loadEvents();
  } catch (error) {
    console.error(error);

    simulationMessage.textContent = "Unable to run simulation.";
  } finally {
    buttons.forEach(function (button) {
      button.disabled = false;
    });
  }
}

// 9. Simulation button events

buttons.forEach(function (button) {
  button.addEventListener("click", function () {
    const scenario = button.dataset.scenario;

    runSimulation(scenario);
  });
});

// 10. Manual refresh button

refreshBtn.addEventListener("click", function () {
  loadResearchResults();
  loadEvents();
});

// 11. Automatically refresh research results

async function autoRefresh() {
  await loadResearchResults();

  setTimeout(autoRefresh, 5000);
}

// 12. Load dashboard when page opens

loadEvents();
autoRefresh();