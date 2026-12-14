#!/usr/bin/env node
const { parseArgs } = require("node:util");
const { NanoRouter } = require("../src/router");

const { values } = parseArgs({
  options: {
    port: { type: "string", short: "p", default: "8190" },
    help: { type: "boolean", short: "h", default: false }
  }
});

if (values.help) {
  console.log(`Usage: nano-router [options]

Options:
  -p, --port <number>      Demo HTTP router listen port (default: 8190)
  -h, --help               Show this help message
`);
  process.exit(0);
}

const app = new NanoRouter();
app.get("/health", (req, res) => res.json({ status: "ok", uptimeSec: Math.floor(process.uptime()) }));
app.get("/echo/:msg", (req, res) => res.json({ msg: req.params.msg, query: req.query }));

app.listen(Number(values.port)).then((srv) => {
  console.log("nano-router demo server listening on http://127.0.0.1:" + srv.address().port);
  process.on("SIGINT", () => {
    srv.closeAllConnections?.();
    srv.close(() => process.exit(0));
  });
});
