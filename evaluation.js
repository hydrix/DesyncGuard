const fs = require("node:fs");
const path = require("node:path");
const classify = require("./classification");
const { performance } = require("node:perf_hooks");

// 1. Normal sample observations

const network = {
  packets: 22,
  streams: 1,
};

const proxy = {
  method: "GET",
  uri: "/api/events",
  status: 200,
};

const backend = {
  method: "GET",
  uri: "/api/events",
  status: 200,
};

// 2. Network-only analysis

function networkAnalysis(n) {
  if (!n || Number(n.packets) === 0) {
    return "Incomplete";
  }

  if (Number(n.streams) !== 1) {
    return "Review";
  }

  return "Consistent";
}

// 3. Server-log analysis

function logAnalysis(p, b) {
  if (!p || !b) {
    return "Incomplete";
  }

  if (p.method !== b.method || p.uri !== b.uri || p.status !== b.status) {
    return "Review";
  }

  return "Consistent";
}

// 4. Hybrid analysis

function hybridAnalysis(n, p, b) {
  return classify(n, p, b, b ? 1 : 0);
}

// 5. Synthetic test cases

const tests = [
  {
    name: "Normal request",
    n: network,
    p: proxy,
    b: backend,
    expected: "Consistent",
  },
  {
    name: "More packets",
    n: { ...network, packets: 40 },
    p: proxy,
    b: backend,
    expected: "Consistent",
  },
  {
    name: "Matching 404",
    n: network,
    p: { ...proxy, status: 404 },
    b: { ...backend, status: 404 },
    expected: "Consistent",
  },
  {
    name: "Matching 500",
    n: network,
    p: { ...proxy, status: 500 },
    b: { ...backend, status: 500 },
    expected: "Consistent",
  },
  {
    name: "Two streams",
    n: { ...network, streams: 2 },
    p: proxy,
    b: backend,
    expected: "Review",
  },
  {
    name: "Three streams",
    n: { ...network, streams: 3 },
    p: proxy,
    b: backend,
    expected: "Review",
  },
  {
    name: "Method difference",
    n: network,
    p: proxy,
    b: { ...backend, method: "POST" },
    expected: "Review",
  },
  {
    name: "Path difference",
    n: network,
    p: proxy,
    b: { ...backend, uri: "/example" },
    expected: "Review",
  },
  {
    name: "Status difference",
    n: network,
    p: proxy,
    b: { ...backend, status: 404 },
    expected: "Review",
  },
  {
    name: "Combined difference",
    n: { ...network, streams: 2 },
    p: proxy,
    b: { ...backend, status: 500 },
    expected: "Review",
  },
];

// 6. Calculate percentage

function percent(a, b) {
  if (b === 0) return "N/A";

  return ((a / b) * 100).toFixed(2) + "%";
}

// 7. Calculate evaluation metrics

function evaluate(name, analysis) {
  let tp = 0;
  let tn = 0;
  let fp = 0;
  let fn = 0;
  let incomplete = 0;

  for (const test of tests) {
    const result = analysis(test.n, test.p, test.b);

    if (result === "Incomplete") {
      incomplete++;
      continue;
    }

    if (test.expected === "Review") {
      if (result === "Review") {
        tp++;
      } else {
        fn++;
      }
    } else {
      if (result === "Consistent") {
        tn++;
      } else {
        fp++;
      }
    }
  }

  const total = tp + tn + fp + fn;

  return {
    Method: name,
    TP: tp,
    TN: tn,
    FP: fp,
    FN: fn,
    Accuracy: percent(tp + tn, total),
    Precision: percent(tp, tp + fp),
    Recall: percent(tp, tp + fn),
    F1: percent(2 * tp, 2 * tp + fp + fn),
    FPR: percent(fp, fp + tn),
    Coverage: percent(total, tests.length),
    Incomplete: incomplete,
  };
}

// 8. Run synthetic evaluation

function runEvaluation() {
  const results = [
    evaluate("Network", function (n) {
      return networkAnalysis(n);
    }),

    evaluate("Server Logs", function (n, p, b) {
      return logAnalysis(p, b);
    }),

    evaluate("Hybrid", hybridAnalysis),
  ];

  console.log("\n=== RESEARCH EVALUATION ===");
  console.log("Synthetic test cases:", tests.length);

  console.table(results);

  console.log("\n=== MISSING EVIDENCE TESTS ===");

  console.table([
    {
      Test: "Missing network",
      Result: hybridAnalysis(null, proxy, backend),
      Expected: "Incomplete",
    },
    {
      Test: "Missing proxy",
      Result: hybridAnalysis(network, null, backend),
      Expected: "Incomplete",
    },
    {
      Test: "Missing backend",
      Result: hybridAnalysis(network, proxy, null),
      Expected: "Incomplete",
    },
  ]);

  fs.writeFileSync(
    path.join(__dirname, "evaluation-results.json"),
    JSON.stringify(results, null, 4),
  );

  console.log("Evaluation results saved");
}

// 9. Performance evaluation

async function runPerformance(experimentId) {
  const pool = require("./database");
  const { getEvidence } = require("./analysisEngine");

  try {
    const sensor = process.env.SENSOR_ID;

    if (!sensor) {
      throw new Error("Missing SENSOR_ID");
    }

    if (
      !Number.isInteger(experimentId) ||
      experimentId < 1 ||
      experimentId > 2147483647
    ) {
      throw new Error("Invalid experiment ID");
    }

    const query = await pool.query(
      `
            SELECT *
            FROM experiments
            WHERE id = $1
        `,
      [experimentId],
    );

    const experiment = query.rows[0];

    if (!experiment) {
      throw new Error("Experiment not found");
    }

    console.log("Measuring computer:", sensor);
    console.log("Experiment:", experiment.id);
    console.log("Evidence sensor:", experiment.sensor_id);

    const results = [];

    // Repeat five times

    for (let i = 0; i < 5; i++) {
      const start = performance.now();

      const data = await getEvidence(
        experiment.sensor_id,
        experiment.capture_id,
        experiment.request_id,
      );

      const classificationStart = performance.now();

      const result = classify(
        data.network,
        data.proxy[0],
        data.backend[0],
        data.backend.length,
      );

      const classificationTime = performance.now() - classificationStart;

      const total = performance.now() - start;

      results.push({
        Test: i + 1,
        Network: data.timings.network,
        Proxy: data.timings.proxy,
        Backend: data.timings.backend,
        Classification: classificationTime,
        Total: total,
        Result: result,
      });
    }

    console.log("\n=== PERFORMANCE RESULTS (ms) ===");

    console.table(
      results.map((r) => ({
        Test: r.Test,
        Network: r.Network.toFixed(3),
        Proxy: r.Proxy.toFixed(3),
        Backend: r.Backend.toFixed(3),
        Classification: r.Classification.toFixed(6),
        Total: r.Total.toFixed(3),
        Result: r.Result,
      })),
    );

    const times = results.map((r) => r.Total);

    const average = times.reduce((sum, time) => sum + time, 0) / times.length;

    const minimum = Math.min(...times);
    const maximum = Math.max(...times);

    console.log("\n--- SUMMARY ---");
    console.log("Average:", average.toFixed(3), "ms");
    console.log("Minimum:", minimum.toFixed(3), "ms");
    console.log("Maximum:", maximum.toFixed(3), "ms");

    await pool.query(
      `
            INSERT INTO performance_runs (
                experiment_id,
                sensor_id,
                average_ms,
                minimum_ms,
                maximum_ms,
                repetitions
            )
            VALUES ($1,$2,$3,$4,$5,$6)
        `,
      [experimentId, sensor, average, minimum, maximum, results.length],
    );

    console.log("Performance results saved to Neon");
  } finally {
    await pool.end();
  }
}

// 10. Select mode

async function main() {
  try {
    if (process.argv[2] === "performance") {
      await runPerformance(Number(process.argv[3]));
    } else {
      runEvaluation();
    }
  } catch (error) {
    console.error("Evaluation error:", error.message);
    process.exitCode = 1;
  }
}

main();
