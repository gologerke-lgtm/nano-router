const test = require("node:test");
const assert = require("node:assert/strict");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const { NanoRouter } = require("../src/router");

const execFileAsync = promisify(execFile);

test("NanoRouter matches :params, wildcards, middleware order, and parses JSON bodies", async () => {
  const app = new NanoRouter({ prefix: "/api" });
  const trace = [];

  app.use(async (req, res, next) => {
    trace.push("mw1");
    await next();
    trace.push("mw1-after");
  });

  app.get("/users/:id", (req, res) => {
    trace.push("handler");
    res.json({ id: req.params.id, tab: req.query.tab });
  });

  app.post("/items", (req, res) => {
    res.json(201, { created: req.body });
  });

  app.get("/files/*", (req, res) => {
    res.json({ filePath: req.params["*"] });
  });

  const srv = await app.listen(0);
  const base = "http://127.0.0.1:" + srv.address().port;

  const userRes = await fetch(base + "/api/users/42?tab=profile");
  assert.equal(userRes.status, 200);
  assert.deepEqual(await userRes.json(), { id: "42", tab: "profile" });
  assert.deepEqual(trace, ["mw1", "handler", "mw1-after"]);

  const postRes = await fetch(base + "/api/items", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: "widget" })
  });
  assert.equal(postRes.status, 201);
  assert.deepEqual(await postRes.json(), { created: { name: "widget" } });

  const wildRes = await fetch(base + "/api/files/docs/2026/report.pdf");
  assert.deepEqual(await wildRes.json(), { filePath: "docs/2026/report.pdf" });

  const badMethod = await fetch(base + "/api/users/42", { method: "DELETE" });
  assert.equal(badMethod.status, 405);

  srv.closeAllConnections?.();
  await new Promise((r) => srv.close(r));
});

test("CLI --help exits 0 and prints usage", async () => {
  const { stdout } = await execFileAsync(process.execPath, ["bin/cli.js", "--help"], { encoding: "utf8" });
  assert.match(stdout, /Usage: nano-router/);
});
