function classify(network, proxy, backend, backendCount) {
  if (!network || Number(network.packets) === 0 || !proxy || !backend) {
    return "Incomplete";
  }

  if (
    proxy.method !== backend.method ||
    proxy.uri !== backend.uri ||
    proxy.status !== backend.status ||
    Number(network.streams) !== 1 ||
    backendCount !== 1
  ) {
    return "Review";
  }

  return "Consistent";
}

module.exports = classify;
