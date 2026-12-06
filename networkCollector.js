const pool = require("./database");
const { execFileSync } = require("node:child_process");
const { randomUUID } = require("node:crypto");

const sensorId = process.env.SENSOR_ID || "PC1";
const tshark = process.env.TSHARK_PATH;
const captureId = randomUUID();

async function collectNetwork() {
  try {
    const output = execFileSync(
      tshark,
      [
        "-r",
        "captures/normal.pcapng",

        "-Y",
        "ip.src == 127.0.0.1 && ip.dst == 127.0.0.1 && tcp.port == 8443",

        "-T",
        "fields",

        "-e",
        "frame.time_epoch",
        "-e",
        "ip.src",
        "-e",
        "ip.dst",
        "-e",
        "tcp.srcport",
        "-e",
        "tcp.dstport",
        "-e",
        "frame.len",
        "-e",
        "_ws.col.Protocol",
        "-e",
        "tcp.stream",
      ],
      {
        encoding: "utf8",
      },
    );

    const lines = output.trim().split(/\r?\n/);

    let count = 0;

    for (const line of lines) {
      if (!line.trim()) continue;

      const data = line.split("\t");

      if (data.length !== 8) continue;

      const time = new Date(Number(data[0]) * 1000);

      await pool.query(
        `INSERT INTO network_logs (
                    captured_at,
                    source_ip,
                    destination_ip,
                    source_port,
                    destination_port,
                    packet_length,
                    protocol,
                    tcp_stream,
                    sensor_id,
                    capture_id
                )
                VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,

        [
          time,
          data[1],
          data[2],
          Number(data[3]),
          Number(data[4]),
          Number(data[5]),
          data[6],
          Number(data[7]),
          sensorId,
          captureId,
        ],
      );

      count++;
    }

    console.log("Sensor:", sensorId);
    console.log("Capture:", captureId);
    console.log("Saved packets:", count);
  } catch (error) {
    console.error("Collector error:", error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

collectNetwork();
