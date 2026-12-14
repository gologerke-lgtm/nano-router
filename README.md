# nano-router

Zero-dependency HTTP router, `:param` and wildcard matcher, and async `next()` middleware framework for Node.js.

## Features
- **Express/Koa-Style Ergonomics**: Supports `use()`, `get()`, `post()`, `put()`, `patch()`, `delete()`, route prefixes, `:param` segments, and `*` wildcards.
- **Built-In Request/Response Helpers**: Automatically parses query strings and JSON bodies (`req.body`) and provides `res.json()` and `res.text()`.
- **Automatic 405 & Error Handling**: Emits `405 Method Not Allowed` with `Allow` headers when a path matches a different HTTP verb.

## Usage
Start the demo server with `node bin/cli.js --port 8190` and run tests with `npm test`.
