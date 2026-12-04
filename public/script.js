const byId = (id) => document.getElementById(id);

const buttons = document.querySelectorAll("[data-scenario]");

// Get events from the backend
async function refresh() {
  const response = await fetch("/api/events");

  if (!response.ok) {
    throw new Error("Unable to load events");
  }

  const events = await response.json();

  // Update statistics
  byId("total").textContent = events.length;

  byId("flagged").textContent = events.filter(
    (e) => e.status !== "Normal",
  ).length;

  byId("blocked").textContent = events.filter(
    (e) => e.action === "Simulated block",
  ).length;

  // Clear the old table
  byId("history").replaceChildren();

  // Display event history
  for (const e of events) {
    const row = document.createElement("tr");

    const values = [
      new Date(e.time).toLocaleTimeString(),
      e.scenario,
      e.status,
      e.action,
    ];

    for (const value of values) {
      const cell = document.createElement("td");

      cell.textContent = value;

      row.append(cell);
    }

    byId("history").append(row);
  }

  // Display the most recent event
  if (events.length) {
    show(events[0]);
  }
}

// Display detection result
function show(event) {
  for (const key of ["network", "proxy", "backend"]) {
    byId(key).textContent = event[key];
  }

  byId("status").textContent = event.status;

  byId("action").textContent = event.action;

  byId("result").className = "result " + event.status.toLowerCase();
}

// Display connection errors
function error(e) {
  byId("status").textContent = "Connection error";

  byId("action").textContent = e.message;
}

// Listen for button clicks
for (const button of buttons) {
  button.addEventListener("click", async () => {
    buttons.forEach((b) => (b.disabled = true));

    try {
      const response = await fetch("/api/demo", {
        method: "POST",

        headers: {
          "Content-Type": "application/json",
        },

        body: JSON.stringify({
          scenario: button.dataset.scenario,

          prevention: byId("prevention").checked,
        }),
      });

      if (!response.ok) {
        throw new Error("Demo request failed");
      }

      await refresh();
    } catch (e) {
      error(e);
    } finally {
      buttons.forEach((b) => (b.disabled = false));
    }
  });
}

// Load events when the website opens
refresh().catch(error);
