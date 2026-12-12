const assert = require("node:assert/strict");
const classify = require("../classification");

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

// Test 1: Normal request

assert.equal(classify(network, proxy, backend, 1), "Consistent");

console.log("PASS: Normal observations");

// Test 2: Status difference

assert.equal(
  classify(network, proxy, { ...backend, status: 404 }, 1),
  "Review",
);

console.log("PASS: Status difference");

// Test 3: Missing network

assert.equal(classify(null, proxy, backend, 1), "Incomplete");

console.log("PASS: Missing network");

// Test 4: Missing proxy

assert.equal(classify(network, null, backend, 1), "Incomplete");

console.log("PASS: Missing proxy");

// Test 5: Missing backend

assert.equal(classify(network, proxy, null, 0), "Incomplete");

console.log("PASS: Missing backend");

// Test 6: Multiple streams

assert.equal(classify({ ...network, streams: 3 }, proxy, backend, 1), "Review");

console.log("PASS: Multiple streams");

// Test 7: Multiple backend observations

assert.equal(classify(network, proxy, backend, 2), "Review");

console.log("PASS: Multiple backend observations");

console.log("\nAll 7 tests passed.");
