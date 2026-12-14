const http = require("node:http");

function compilePattern(pattern) {
  const clean = pattern === "/" ? "/" : "/" + String(pattern).replace(/^\/+|\/+$/g, "");
  if (clean === "/") {
    return { pattern: "/", keys: [], regex: /^\/$/ };
  }

  const keys = [];
  const segments = clean.split("/").slice(1);
  const regexParts = segments.map((seg) => {
    if (seg === "*") {
      keys.push("*");
      return "(.*)";
    }
    if (seg.startsWith(":")) {
      keys.push(seg.slice(1));
      return "([^/]+)";
    }
    return seg.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  });

  return {
    pattern: clean,
    keys,
    regex: new RegExp("^/" + regexParts.join("/") + "/?$")
  };
}

class NanoRouter {
  constructor(opts = {}) {
    this.prefix = opts.prefix ? "/" + String(opts.prefix).replace(/^\/+|\/+$/g, "") : "";
    this.middlewares = [];
    this.routes = [];
    this.notFoundHandler = opts.notFoundHandler || ((req, res) => {
      res.json(404, { error: "Not Found", path: res.pathname });
    });
    this.errorHandler = opts.errorHandler || ((err, req, res) => {
      if (!res.headersSent) {
        res.json(err.statusCode || 500, { error: err.message || "Internal Server Error" });
      }
    });
  }

  use(prefixOrFn, maybeFn) {
    if (typeof prefixOrFn === "function") {
      this.middlewares.push({ prefix: "", fn: prefixOrFn });
    } else if (typeof prefixOrFn === "string" && typeof maybeFn === "function") {
      const cleanPrefix = "/" + prefixOrFn.replace(/^\/+|\/+$/g, "");
      this.middlewares.push({ prefix: cleanPrefix === "/" ? "" : cleanPrefix, fn: maybeFn });
    } else {
      throw new TypeError("Middleware must be a function");
    }
    return this;
  }

  route(method, pathPattern, ...handlers) {
    if (handlers.length === 0) throw new Error("At least one route handler is required");
    const fullPattern = this.prefix + (pathPattern.startsWith("/") ? pathPattern : "/" + pathPattern);
    const compiled = compilePattern(fullPattern);
    this.routes.push({
      method: String(method).toUpperCase(),
      ...compiled,
      handlers
    });
    return this;
  }

  get(pathPattern, ...handlers) { return this.route("GET", pathPattern, ...handlers); }
  post(pathPattern, ...handlers) { return this.route("POST", pathPattern, ...handlers); }
  put(pathPattern, ...handlers) { return this.route("PUT", pathPattern, ...handlers); }
  patch(pathPattern, ...handlers) { return this.route("PATCH", pathPattern, ...handlers); }
  delete(pathPattern, ...handlers) { return this.route("DELETE", pathPattern, ...handlers); }

  match(method, pathname) {
    const upper = String(method).toUpperCase();
    const allowedMethods = new Set();

    for (const r of this.routes) {
      const m = r.regex.exec(pathname);
      if (!m) continue;
      allowedMethods.add(r.method);
      if (r.method === upper || r.method === "ALL") {
        const params = {};
        r.keys.forEach((k, idx) => {
          params[k] = decodeURIComponent(m[idx + 1] || "");
        });
        return { route: r, params, allowedMethods };
      }
    }
    return { route: null, params: {}, allowedMethods };
  }

  #decorate(req, res) {
    const parsed = new URL(req.url || "/", "http://localhost");
    req.pathname = parsed.pathname;
    req.query = Object.fromEntries(parsed.searchParams.entries());
    req.params = {};
    res.pathname = parsed.pathname;

    res.json = (statusOrData, maybeData) => {
      const hasStatus = typeof statusOrData === "number";
      const status = hasStatus ? statusOrData : 200;
      const payload = hasStatus ? maybeData : statusOrData;
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify(payload));
    };

    res.text = (statusOrText, maybeText) => {
      const hasStatus = typeof statusOrText === "number";
      const status = hasStatus ? statusOrText : 200;
      const text = hasStatus ? maybeText : statusOrText;
      res.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
      res.end(String(text));
    };
  }

  async #parseBody(req) {
    if (req.method === "GET" || req.method === "HEAD") return;
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const raw = Buffer.concat(chunks).toString("utf8");
    req.rawBody = raw;
    const ctype = String(req.headers["content-type"] || "");
    if (raw && ctype.includes("application/json")) {
      try {
        req.body = JSON.parse(raw);
      } catch {
        const err = new Error("Invalid JSON body");
        err.statusCode = 400;
        throw err;
      }
    } else {
      req.body = raw;
    }
  }

  async handle(req, res) {
    this.#decorate(req, res);
    try {
      await this.#parseBody(req);
      const { route, params, allowedMethods } = this.match(req.method, req.pathname);
      req.params = params;

      const activeMiddlewares = this.middlewares
        .filter((m) => !m.prefix || req.pathname.startsWith(m.prefix))
        .map((m) => m.fn);

      const chain = route
        ? [...activeMiddlewares, ...route.handlers]
        : [...activeMiddlewares, async () => {
            if (allowedMethods.size > 0) {
              res.writeHead(405, {
                "content-type": "application/json",
                allow: Array.from(allowedMethods).join(", ")
              });
              res.end(JSON.stringify({ error: "Method Not Allowed", allow: Array.from(allowedMethods) }));
              return;
            }
            await this.notFoundHandler(req, res);
          }];

      let idx = -1;
      const dispatch = async (i) => {
        if (i <= idx) throw new Error("next() called multiple times");
        idx = i;
        const fn = chain[i];
        if (!fn) return;
        await fn(req, res, () => dispatch(i + 1));
      };

      await dispatch(0);
    } catch (err) {
      await this.errorHandler(err, req, res);
    }
  }

  listen(port = 8190) {
    const server = http.createServer((req, res) => this.handle(req, res));
    return new Promise((resolve) => {
      server.listen(port, () => resolve(server));
    });
  }
}

module.exports = { NanoRouter, compilePattern };
