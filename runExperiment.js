const { execFileSync } = require("node:child_process");

const requestId = process.argv[2];

// Run another JavaScript file
function run(file, args = []) {
  console.log("\nRunning " + file + "...");

  const output = execFileSync(process.execPath, [file, ...args], {
    cwd: __dirname,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });

  console.log(output);

  return output;
}

function runExperiment() {
  try {
    if (!/^[a-f0-9]{32}$/i.test(requestId || "")) {
      throw new Error("A valid request ID is required");
    }

    console.log("=== DESYNCGUARD EXPERIMENT ===");

    // 1. Collect network data
    const output = run("networkCollector.js");

    // 2. Extract capture ID
    const match = output.match(/Capture:\s*([a-f0-9-]+)/i);

    if (!match) {
      throw new Error("Capture ID not found");
    }

    const packetCount = output.match(/Saved packets:\s*(\d+)/);

    if (!packetCount || Number(packetCount[1]) === 0) {
      throw new Error("No network packets imported");
    }

    const captureId = match[1];

    console.log("Capture ID:", captureId);
    console.log("Request ID:", requestId);

    // 3. Collect proxy logs
    run("proxyCollector.js");

    // 4. Collect backend logs
    run("backendCollector.js");

    // 5. Register the experiment
    run("experimentManager.js", [captureId, requestId]);

    // 6. Analyze and save results
    run("analysisEngine.js", [captureId, requestId]);

    console.log("\n=== EXPERIMENT COMPLETED ===");
  } catch (error) {
    console.error("Experiment failed:", error.message);
    process.exitCode = 1;
  }
}

runExperiment();
