const classify = require("./classification");

// Synthetic network observations
const network = {
  packets: 22,
  streams: 1,
};

// Synthetic proxy observations
const proxy = {
  method: "GET",
  uri: "/api/events",
  status: 200,
};

// Synthetic backend observations
const backend = {
  method: "GET",
  uri: "/api/events",
  status: 200,
};

const tests = [
  {
    name: "Normal observations",
    actual: classify(network, proxy, backend, 1),
    expected: "Consistent",
  },
  {
    name: "Different response status",
    actual: classify(network, proxy, { ...backend, status: 500 }, 1),
    expected: "Review",
  },
  {
    name: "Missing network",
    actual: classify(null, proxy, backend, 1),
    expected: "Incomplete",
  },
  {
    name: "Missing proxy",
    actual: classify(network, null, backend, 1),
    expected: "Incomplete",
  },
  {
    name: "Missing backend",
    actual: classify(network, proxy, null, 0),
    expected: "Incomplete",
  },
];

let passed = 0;

for (const test of tests) {
  const success = test.actual === test.expected;

  if (success) {
    passed++;
  }

  console.log(
    test.name,
    "| Expected:",
    test.expected,
    "| Actual:",
    test.actual,
    "|",
    success ? "PASS" : "FAIL",
  );
}

const passRate = (passed / tests.length) * 100;

console.log("\n--- TEST RESULTS ---");
console.log("Total tests:", tests.length);
console.log("Passed:", passed);
console.log("Failed:", tests.length - passed);
console.log("Pass rate:", passRate + "%");

if (passed !== tests.length) {
  process.exitCode = 1;
}
