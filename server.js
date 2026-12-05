const { createServer } = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");
const { catalog } = require("./catalog");
const {
  ValidationError,
  generateIdea,
  normalizePatch,
  normalizeSavedIdea,
  publicCatalog
} = require("./idea-service");
const { deleteIdea, findIdea, initialize, listIdeas, saveIdea, updateIdea } = require("./store");

const HOST = process.env.HOST || "127.0.0.1";
const PORT = Number(process.env.PORT || 4173);
const MAX_BODY_BYTES = 64 * 1024;
const staticFiles = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]]
]);
const rateBuckets = new Map();

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function setSecurityHeaders(response) {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  response.setHeader("Cross-Origin-Resource-Policy", "same-origin");
  response.setHeader(
    "Content-Security-Policy",
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"
  );
}

function sendJson(response, status, body) {
  const encoded = Buffer.from(JSON.stringify(body));
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": encoded.length,
    "Cache-Control": "no-store"
  });
  response.end(encoded);
}

function fail(response, status, code, message) {
  sendJson(response, status, { error: { code, message } });
}

function clientKey(request) {
  return request.socket.remoteAddress || "local";
}

function allowRequest(request, response, scope, maximum, windowMs) {
  const origin = request.headers.origin;
  if (origin) {
    try {
      if (new URL(origin).host !== request.headers.host) {
        fail(response, 403, "ORIGIN_REJECTED", "Cross-origin requests are not allowed");
        return false;
      }
    } catch {
      fail(response, 403, "ORIGIN_REJECTED", "Request origin is invalid");
      return false;
    }
  }

  const now = Date.now();
  const key = scope + ":" + clientKey(request);
  let bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.startedAt >= windowMs) {
    bucket = { startedAt: now, count: 0 };
  }
  bucket.count += 1;
  rateBuckets.set(key, bucket);

  if (rateBuckets.size > 2000) {
    for (const [bucketKey, value] of rateBuckets) {
      if (now - value.startedAt >= windowMs) rateBuckets.delete(bucketKey);
    }
  }

  if (bucket.count > maximum) {
    const seconds = Math.max(1, Math.ceil((windowMs - (now - bucket.startedAt)) / 1000));
    response.setHeader("Retry-After", String(seconds));
    fail(response, 429, "RATE_LIMITED", "Too many requests. Try again shortly.");
    return false;
  }
  return true;
}

async function readJson(request) {
  const contentType = String(request.headers["content-type"] || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Send JSON with Content-Type: application/json");
  }

  const declaredLength = Number(request.headers["content-length"] || 0);
  if (declaredLength > MAX_BODY_BYTES) {
    throw new HttpError(413, "BODY_TOO_LARGE", "Request body is too large");
  }

  const chunks = [];
  let total = 0;
  for await (const chunk of request) {
    total += chunk.length;
    if (total > MAX_BODY_BYTES) throw new HttpError(413, "BODY_TOO_LARGE", "Request body is too large");
    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "INVALID_JSON", "Request body must be valid JSON");
  }
}

function parseListOptions(url) {
  const mode = url.searchParams.get("mode") || "";
  const query = (url.searchParams.get("q") || "").trim();
  const sort = url.searchParams.get("sort") || "newest";
  const favoriteValue = url.searchParams.get("favorite");
  const limit = Number(url.searchParams.get("limit") || 8);
  const offset = Number(url.searchParams.get("offset") || 0);

  if (mode && !Object.hasOwn(catalog.modes, mode)) throw new ValidationError("Category filter is invalid");
  if (query.length > 120) throw new ValidationError("Search text must be 120 characters or fewer");
  if (!["newest", "oldest"].includes(sort)) throw new ValidationError("Sort order is invalid");
  if (favoriteValue !== null && !["true", "false"].includes(favoriteValue)) throw new ValidationError("Favorite filter is invalid");
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new ValidationError("limit must be between 1 and 100");
  if (!Number.isInteger(offset) || offset < 0 || offset > 1000000) throw new ValidationError("offset is invalid");

  return {
    mode,
    query,
    sort,
    favorite: favoriteValue === null ? undefined : favoriteValue === "true",
    limit,
    offset
  };
}

async function serveStatic(url, request, response) {
  const entry = staticFiles.get(url.pathname);
  if (!entry || !["GET", "HEAD"].includes(request.method)) {
    fail(response, 404, "NOT_FOUND", "Page not found");
    return;
  }

  const [filename, contentType] = entry;
  const contents = await fs.readFile(path.join(__dirname, filename));
  response.writeHead(200, {
    "Content-Type": contentType,
    "Content-Length": contents.length,
    "Cache-Control": "no-cache"
  });
  response.end(request.method === "HEAD" ? undefined : contents);
}

async function handleApi(request, response, url) {
  if (!allowRequest(request, response, "api", 180, 60_000)) return;

  if (request.method === "GET" && url.pathname === "/api/v1/health") {
    sendJson(response, 200, { data: { status: "ok", version: "1.0.0", storage: "json-file" } });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/v1/catalog") {
    sendJson(response, 200, { data: publicCatalog() });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/v1/ideas/generate") {
    if (!allowRequest(request, response, "generate", 40, 60_000)) return;
    const idea = generateIdea(await readJson(request));
    sendJson(response, 200, { data: idea });
    return;
  }

  if (request.method === "GET" && url.pathname === "/api/v1/ideas") {
    const result = await listIdeas(parseListOptions(url));
    sendJson(response, 200, { data: result.items, meta: {
      total: result.total,
      limit: result.limit,
      offset: result.offset,
      hasMore: result.hasMore
    } });
    return;
  }

  if (request.method === "POST" && url.pathname === "/api/v1/ideas") {
    const idea = normalizeSavedIdea(await readJson(request));
    sendJson(response, 201, { data: await saveIdea(idea) });
    return;
  }

  const match = url.pathname.match(/^\/api\/v1\/ideas\/([0-9a-f-]{36})$/i);
  if (match && request.method === "GET") {
    const idea = await findIdea(match[1]);
    if (!idea) return fail(response, 404, "IDEA_NOT_FOUND", "Saved idea was not found");
    sendJson(response, 200, { data: idea });
    return;
  }
  if (match && request.method === "PATCH") {
    const idea = await updateIdea(match[1], normalizePatch(await readJson(request)));
    if (!idea) return fail(response, 404, "IDEA_NOT_FOUND", "Saved idea was not found");
    sendJson(response, 200, { data: idea });
    return;
  }
  if (match && request.method === "DELETE") {
    const removed = await deleteIdea(match[1]);
    if (!removed) return fail(response, 404, "IDEA_NOT_FOUND", "Saved idea was not found");
    sendJson(response, 200, { data: { id: match[1], deleted: true } });
    return;
  }

  fail(response, 404, "NOT_FOUND", "API endpoint not found");
}

async function handle(request, response) {
  let url;
  try {
    url = new URL(request.url, "http://" + (request.headers.host || HOST));
  } catch {
    fail(response, 400, "INVALID_URL", "Request URL is invalid");
    return;
  }

  if (url.pathname.startsWith("/api/")) {
    await handleApi(request, response, url);
    return;
  }
  await serveStatic(url, request, response);
}

async function start() {
  if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
    throw new Error("PORT must be an integer from 1 to 65535");
  }

  await initialize();
  const server = createServer((request, response) => {
    setSecurityHeaders(response);
    handle(request, response).catch((error) => {
      if (response.headersSent) {
        response.destroy();
        return;
      }
      if (error instanceof ValidationError || error instanceof HttpError) {
        fail(response, error.status, error.code, error.message);
        return;
      }
      fail(response, 500, "INTERNAL_ERROR", "The request could not be completed");
    });
  });

  server.on("error", () => {
    process.stderr.write("服务无法监听该地址或端口。\n");
    process.exitCode = 1;
  });
  server.listen(PORT, HOST, () => {
    process.stdout.write("灵感织场已启动：http://" + HOST + ":" + PORT + "\n");
  });

  const shutdown = () => server.close(() => process.exit(0));
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
}

start().catch(() => {
  process.stderr.write("启动失败，请检查端口和数据目录权限。\n");
  process.exitCode = 1;
});
