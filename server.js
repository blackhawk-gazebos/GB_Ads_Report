const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { URL } = require("node:url");

const rootDir = __dirname;
const fileEnv = loadEnvFile(path.join(rootDir, ".env"));
const port = Number(readEnv("PORT", 3000));
const env = {
  accessToken: readEnv("META_ACCESS_TOKEN", ""),
  adAccountId: readEnv("META_AD_ACCOUNT_ID", ""),
  businessId: readEnv("META_BUSINESS_ID", ""),
  apiVersion: readEnv("META_API_VERSION", "v23.0"),
  dashboardPassword: readEnv("DASHBOARD_PASSWORD", ""),
  dashboardSessionSecret: readEnv("DASHBOARD_SESSION_SECRET", ""),
  dashboardSessionHours: Number(readEnv("DASHBOARD_SESSION_HOURS", 12)) || 12,
  level: readEnv("META_LEVEL", "campaign"),
  fields:
    readEnv("META_FIELDS", "") ||
    "campaign_id,campaign_name,date_start,date_stop,impressions,clicks,spend,actions,action_values"
};

const AUTH_COOKIE_NAME = "greenbay_dashboard_auth";
const ACCOUNT_CACHE_TTL_MS = 5 * 60 * 1000;
const INSIGHTS_CACHE_TTL_MS = 2 * 60 * 1000;
const responseCache = new Map();
const inFlightRequests = new Map();

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8"
};

const server = http.createServer(async (req, res) => {
  try {
    const requestUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);

    if (requestUrl.pathname === "/api/health") {
      return sendJson(res, 200, {
        ok: true,
        authEnabled: isDashboardAuthEnabled(),
        hasAccessToken: Boolean(env.accessToken),
        hasAdAccountId: Boolean(env.adAccountId),
        hasBusinessId: Boolean(env.businessId),
        apiVersion: env.apiVersion
      });
    }

    if (requestUrl.pathname === "/login") {
      return handleLoginPage(req, res, requestUrl);
    }

    if (requestUrl.pathname === "/auth/login") {
      if (req.method !== "POST") {
        return redirect(res, "/login", 303);
      }

      return handleLoginSubmit(req, res);
    }

    if (requestUrl.pathname === "/logout") {
      return handleLogout(req, res);
    }

    if (isDashboardAuthEnabled() && !isAuthenticatedRequest(req)) {
      if (requestUrl.pathname.startsWith("/api/")) {
        return sendJson(res, 401, {
          error: "authentication_required",
          message: "Sign in first before using the dashboard or data endpoints."
        });
      }

      return redirect(res, "/login", 302);
    }

    if (requestUrl.pathname === "/api/meta-ad-accounts") {
      return handleMetaAdAccounts(requestUrl, res);
    }

    if (requestUrl.pathname === "/api/meta-insights") {
      return handleMetaInsights(requestUrl, res);
    }

    return serveStatic(requestUrl.pathname, res);
  } catch (error) {
    return sendJson(res, 500, {
      error: "server_error",
      message: error.message
    });
  }
});

server.listen(port, () => {
  console.log(`Greenbay Ads Dashboard running on http://localhost:${port}`);
});

async function handleMetaInsights(requestUrl, res) {
  if (!env.accessToken) {
    return sendJson(res, 500, {
      error: "missing_access_token",
      message: "Set META_ACCESS_TOKEN in your .env file before calling /api/meta-insights."
    });
  }

  const accountId = sanitizeAccountId(
    requestUrl.searchParams.get("account_id") || env.adAccountId
  );

  if (!accountId) {
    return sendJson(res, 400, {
      error: "missing_ad_account_id",
      message: "Provide account_id in the query string or set META_AD_ACCOUNT_ID in your .env file."
    });
  }

  const today = formatDate(new Date());
  const endDate = requestUrl.searchParams.get("end_date") || today;
  const startDate =
    requestUrl.searchParams.get("start_date") || formatDate(addDays(new Date(endDate), -364));
  const fields = requestUrl.searchParams.get("fields") || env.fields;
  const level = requestUrl.searchParams.get("level") || env.level;
  const limit = requestUrl.searchParams.get("limit") || "100";
  const timeIncrement = requestUrl.searchParams.get("time_increment") || "1";

  const metaUrl = new URL(
    `https://graph.facebook.com/${env.apiVersion}/act_${accountId}/insights`
  );

  metaUrl.searchParams.set("access_token", env.accessToken);
  metaUrl.searchParams.set("fields", fields);
  metaUrl.searchParams.set("level", level);
  metaUrl.searchParams.set("time_increment", timeIncrement);
  metaUrl.searchParams.set("limit", limit);
  metaUrl.searchParams.set(
    "time_range",
    JSON.stringify({
      since: startDate,
      until: endDate
    })
  );

  try {
    const cacheKey = [
      "insights",
      accountId,
      startDate,
      endDate,
      timeIncrement,
      level,
      fields
    ].join(":");
    const cachedPayload = await getOrLoadCachedJson(
      cacheKey,
      INSIGHTS_CACHE_TTL_MS,
      async () => {
        const rows = await fetchAllPages(metaUrl);

        return {
          source: "meta-ads-insights",
          account_id: `act_${accountId}`,
          requested_range: {
            start_date: startDate,
            end_date: endDate
          },
          data: rows
        };
      }
    );

    return sendJson(res, 200, cachedPayload);
  } catch (error) {
    return sendJson(res, 502, {
      error: "meta_request_failed",
      message: error.message
    });
  }
}

async function handleMetaAdAccounts(requestUrl, res) {
  if (!env.accessToken) {
    return sendJson(res, 500, {
      error: "missing_access_token",
      message: "Set META_ACCESS_TOKEN in your .env file before calling /api/meta-ad-accounts."
    });
  }

  const businessId = sanitizeNumericId(
    requestUrl.searchParams.get("business_id") || env.businessId
  );
  const fields =
    requestUrl.searchParams.get("fields") ||
    "id,account_id,name,account_status,currency,timezone_name";

  try {
    const cacheKey = ["accounts", businessId || "me", fields].join(":");
    const payload = await getOrLoadCachedJson(
      cacheKey,
      ACCOUNT_CACHE_TTL_MS,
      async () => {
        const accounts = businessId
          ? await fetchBusinessAdAccounts(businessId, fields)
          : await fetchUserAdAccounts(fields);

        return {
          source: businessId ? "business-manager" : "user-access",
          business_id: businessId || null,
          accounts
        };
      }
    );

    return sendJson(res, 200, payload);
  } catch (error) {
    return sendJson(res, 502, {
      error: "meta_account_list_failed",
      message: error.message
    });
  }
}

async function fetchUserAdAccounts(fields) {
  const url = new URL(`https://graph.facebook.com/${env.apiVersion}/me/adaccounts`);
  url.searchParams.set("access_token", env.accessToken);
  url.searchParams.set("fields", fields);
  url.searchParams.set("limit", "100");

  const rows = await fetchAllPages(url);
  return dedupeAccounts(rows.map(normalizeAccountRow));
}

async function fetchBusinessAdAccounts(businessId, fields) {
  const ownedUrl = new URL(
    `https://graph.facebook.com/${env.apiVersion}/${businessId}/owned_ad_accounts`
  );
  ownedUrl.searchParams.set("access_token", env.accessToken);
  ownedUrl.searchParams.set("fields", fields);
  ownedUrl.searchParams.set("limit", "100");

  const clientUrl = new URL(
    `https://graph.facebook.com/${env.apiVersion}/${businessId}/client_ad_accounts`
  );
  clientUrl.searchParams.set("access_token", env.accessToken);
  clientUrl.searchParams.set("fields", fields);
  clientUrl.searchParams.set("limit", "100");

  const [ownedRows, clientRows] = await Promise.all([
    fetchAllPages(ownedUrl),
    fetchAllPages(clientUrl)
  ]);

  return dedupeAccounts(
    ownedRows
      .map((row) => normalizeAccountRow(row, "owned"))
      .concat(clientRows.map((row) => normalizeAccountRow(row, "client")))
  );
}

async function fetchAllPages(initialUrl) {
  const rows = [];
  let nextUrl = initialUrl.toString();
  let pageCount = 0;

  while (nextUrl) {
    pageCount += 1;

    if (pageCount > 50) {
      throw new Error("Stopped after 50 pages to avoid an accidental endless pagination loop.");
    }

    const response = await fetch(nextUrl, {
      headers: {
        Accept: "application/json"
      }
    });

    const payload = await response.json();

    if (!response.ok || payload.error) {
      const message =
        payload?.error?.message ||
        `Meta returned ${response.status} ${response.statusText}`.trim();
      throw new Error(message);
    }

    if (Array.isArray(payload.data)) {
      rows.push(...payload.data);
    }

    nextUrl = payload?.paging?.next || "";
  }

  return rows;
}

function serveStatic(requestPath, res) {
  const pathname = decodeURIComponent(requestPath === "/" ? "/index.html" : requestPath);
  const relativePath = pathname.replace(/^[/\\]+/, "");
  const segments = relativePath.split(/[\\/]+/).filter(Boolean);

  if (segments.some((segment) => segment.startsWith("."))) {
    return sendText(res, 403, "Forbidden");
  }

  const filePath = path.resolve(rootDir, relativePath || "index.html");

  if (filePath !== rootDir && !filePath.startsWith(`${rootDir}${path.sep}`)) {
    return sendText(res, 403, "Forbidden");
  }

  fs.readFile(filePath, (error, content) => {
    if (error) {
      if (error.code === "ENOENT") {
        return sendText(res, 404, "Not found");
      }

      return sendText(res, 500, "Server error");
    }

    const extension = path.extname(filePath).toLowerCase();
    const type = MIME_TYPES[extension] || "application/octet-stream";
    res.writeHead(200, { "Content-Type": type });
    res.end(content);
  });
}

function handleLoginPage(req, res, requestUrl) {
  if (!isDashboardAuthEnabled()) {
    return redirect(res, "/", 302);
  }

  if (isAuthenticatedRequest(req)) {
    return redirect(res, "/", 302);
  }

  const hasError = requestUrl.searchParams.get("error") === "1";
  return sendHtml(res, 200, renderLoginPage(hasError));
}

async function handleLoginSubmit(req, res) {
  if (!isDashboardAuthEnabled()) {
    return redirect(res, "/", 303);
  }

  const body = await readRequestBody(req);
  const form = new URLSearchParams(body);
  const password = form.get("password") || "";

  if (!passwordsMatch(password, env.dashboardPassword)) {
    return redirect(res, "/login?error=1", 303);
  }

  res.setHeader(
    "Set-Cookie",
    buildSessionCookie(req, createSessionToken(), env.dashboardSessionHours * 60 * 60)
  );
  return redirect(res, "/", 303);
}

function handleLogout(req, res) {
  res.setHeader("Set-Cookie", buildSessionCookie(req, "", 0));
  return redirect(res, isDashboardAuthEnabled() ? "/login" : "/", 303);
}

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function sendText(res, statusCode, body) {
  res.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function sendHtml(res, statusCode, body) {
  res.writeHead(statusCode, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(body);
}

function redirect(res, location, statusCode = 302) {
  res.writeHead(statusCode, {
    Location: location,
    "Cache-Control": "no-store"
  });
  res.end();
}

function normalizeAccountRow(row, scope = "accessible") {
  const accountId = String(row.account_id || row.id || "").replace(/^act_/, "");

  return {
    id: row.id || `act_${accountId}`,
    account_id: accountId,
    name: row.name || `Ad account ${accountId}`,
    account_status: row.account_status ?? null,
    currency: row.currency || null,
    timezone_name: row.timezone_name || null,
    scope
  };
}

function dedupeAccounts(accounts) {
  const seen = new Map();

  accounts.forEach((account) => {
    if (!account.account_id) {
      return;
    }

    if (!seen.has(account.account_id)) {
      seen.set(account.account_id, account);
    }
  });

  return [...seen.values()].sort((left, right) => {
    return left.name.localeCompare(right.name);
  });
}

function readEnv(name, fallbackValue) {
  return process.env[name] || fileEnv[name] || fallbackValue;
}

function loadEnvFile(filePath) {
  try {
    const content = fs.readFileSync(filePath, "utf8");
    const pairs = {};

    content.split(/\r?\n/).forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) {
        return;
      }

      const separatorIndex = trimmed.indexOf("=");
      if (separatorIndex === -1) {
        return;
      }

      const key = trimmed.slice(0, separatorIndex).trim();
      const value = trimmed.slice(separatorIndex + 1).trim();
      pairs[key] = value.replace(/^['"]|['"]$/g, "");
    });

    return pairs;
  } catch (error) {
    return {};
  }
}

function sanitizeAccountId(value) {
  return String(value || "").replace(/^act_/, "").replace(/[^\d]/g, "");
}

function sanitizeNumericId(value) {
  return String(value || "").replace(/[^\d]/g, "");
}

function addDays(value, amount) {
  const next = new Date(value);
  next.setDate(next.getDate() + amount);
  return next;
}

function formatDate(value) {
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, "0");
  const day = String(value.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

async function getOrLoadCachedJson(key, ttlMs, loader) {
  const freshEntry = getFreshCacheEntry(key, ttlMs);
  if (freshEntry) {
    return {
      ...freshEntry.payload,
      cache: {
        status: "hit",
        age_ms: Date.now() - freshEntry.storedAt
      }
    };
  }

  if (inFlightRequests.has(key)) {
    return inFlightRequests.get(key);
  }

  const pending = (async () => {
    const staleEntry = responseCache.get(key) || null;

    try {
      const payload = await loader();
      responseCache.set(key, {
        payload,
        storedAt: Date.now()
      });

      return {
        ...payload,
        cache: {
          status: "miss",
          age_ms: 0
        }
      };
    } catch (error) {
      if (staleEntry && isRateLimitError(error)) {
        return {
          ...staleEntry.payload,
          cache: {
            status: "stale-on-rate-limit",
            age_ms: Date.now() - staleEntry.storedAt
          },
          warning: "Meta rate limit reached. Returned the latest cached data instead."
        };
      }

      throw error;
    } finally {
      inFlightRequests.delete(key);
    }
  })();

  inFlightRequests.set(key, pending);
  return pending;
}

function getFreshCacheEntry(key, ttlMs) {
  const entry = responseCache.get(key);
  if (!entry) {
    return null;
  }

  if (Date.now() - entry.storedAt > ttlMs) {
    return null;
  }

  return entry;
}

function isRateLimitError(error) {
  return /request limit reached|rate limit|too many calls|throttle/i.test(String(error?.message || ""));
}

function isDashboardAuthEnabled() {
  return Boolean(String(env.dashboardPassword || "").trim());
}

function isAuthenticatedRequest(req) {
  if (!isDashboardAuthEnabled()) {
    return true;
  }

  const cookies = parseCookies(req.headers.cookie || "");
  return validateSessionToken(cookies[AUTH_COOKIE_NAME] || "");
}

function parseCookies(cookieHeader) {
  return String(cookieHeader || "")
    .split(";")
    .map((segment) => segment.trim())
    .filter(Boolean)
    .reduce((cookies, segment) => {
      const separatorIndex = segment.indexOf("=");
      if (separatorIndex === -1) {
        return cookies;
      }

      const key = segment.slice(0, separatorIndex).trim();
      const value = segment.slice(separatorIndex + 1).trim();
      cookies[key] = decodeURIComponent(value);
      return cookies;
    }, {});
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    let body = "";

    req.on("data", (chunk) => {
      body += chunk;

      if (body.length > 10_000) {
        reject(new Error("Login request body was too large."));
        req.destroy();
      }
    });

    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

function createSessionToken() {
  const expiresAt = Date.now() + env.dashboardSessionHours * 60 * 60 * 1000;
  const payload = String(expiresAt);
  const signature = signSessionPayload(payload);
  return `${payload}.${signature}`;
}

function validateSessionToken(token) {
  if (!token) {
    return false;
  }

  const separatorIndex = token.indexOf(".");
  if (separatorIndex === -1) {
    return false;
  }

  const payload = token.slice(0, separatorIndex);
  const providedSignature = token.slice(separatorIndex + 1);
  const expectedSignature = signSessionPayload(payload);
  const expiresAt = Number(payload);

  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    return false;
  }

  return safeEqual(providedSignature, expectedSignature);
}

function signSessionPayload(payload) {
  return crypto
    .createHmac("sha256", getSessionSecret())
    .update(String(payload))
    .digest("base64url");
}

function getSessionSecret() {
  return (
    env.dashboardSessionSecret ||
    env.dashboardPassword ||
    env.accessToken ||
    "greenbay-dashboard-session"
  );
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));

  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}

function passwordsMatch(left, right) {
  return safeEqual(String(left || ""), String(right || ""));
}

function buildSessionCookie(req, value, maxAgeSeconds) {
  const parts = [
    `${AUTH_COOKIE_NAME}=${encodeURIComponent(value)}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Lax",
    `Max-Age=${Math.max(0, maxAgeSeconds)}`
  ];

  if (isSecureRequest(req)) {
    parts.push("Secure");
  }

  return parts.join("; ");
}

function isSecureRequest(req) {
  const forwardedProto = String(req.headers["x-forwarded-proto"] || "");
  return forwardedProto.includes("https") || Boolean(req.socket?.encrypted);
}

function renderLoginPage(hasError) {
  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Greenbay Ads Login</title>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600;9..144,700&family=Space+Grotesk:wght@400;500;700&display=swap"
      rel="stylesheet"
    />
    <style>
      :root {
        color-scheme: light;
        --ink: #143531;
        --ink-soft: #476660;
        --accent: #007d76;
        --warm: #ef7f2f;
        --panel: rgba(255, 251, 244, 0.94);
        --shadow: 0 28px 60px rgba(14, 38, 35, 0.18);
      }

      * {
        box-sizing: border-box;
      }

      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 24px;
        background:
          radial-gradient(circle at top left, rgba(0, 125, 118, 0.2), transparent 40%),
          radial-gradient(circle at bottom right, rgba(239, 127, 47, 0.18), transparent 34%),
          linear-gradient(180deg, #f6efe4 0%, #f3eadf 100%);
        color: var(--ink);
        font-family: "Space Grotesk", system-ui, sans-serif;
      }

      .login-shell {
        width: min(100%, 430px);
        padding: 32px;
        border-radius: 28px;
        background: var(--panel);
        border: 1px solid rgba(255, 255, 255, 0.7);
        box-shadow: var(--shadow);
      }

      .eyebrow {
        font-size: 0.78rem;
        font-weight: 700;
        letter-spacing: 0.14em;
        text-transform: uppercase;
        color: var(--accent);
      }

      h1 {
        margin: 14px 0 10px;
        font-family: "Fraunces", Georgia, serif;
        font-size: clamp(2.4rem, 7vw, 3.4rem);
        line-height: 0.96;
      }

      p {
        margin: 0;
        color: var(--ink-soft);
        line-height: 1.65;
      }

      form {
        display: grid;
        gap: 14px;
        margin-top: 26px;
      }

      label {
        font-size: 0.92rem;
        font-weight: 700;
      }

      input {
        width: 100%;
        min-height: 52px;
        padding: 13px 15px;
        border: 1px solid rgba(19, 57, 54, 0.14);
        border-radius: 16px;
        font: inherit;
        color: var(--ink);
        background: rgba(255, 255, 255, 0.85);
      }

      input:focus {
        outline: 2px solid rgba(0, 125, 118, 0.18);
        border-color: var(--accent);
      }

      button {
        min-height: 52px;
        border: 0;
        border-radius: 999px;
        padding: 0 20px;
        font: inherit;
        font-weight: 700;
        color: white;
        cursor: pointer;
        background: linear-gradient(135deg, var(--accent), #119d95);
        box-shadow: 0 18px 32px rgba(0, 125, 118, 0.22);
      }

      .error {
        margin-top: 18px;
        padding: 14px 16px;
        border-radius: 16px;
        background: rgba(239, 127, 47, 0.12);
        color: #8b4104;
        font-weight: 500;
      }
    </style>
  </head>
  <body>
    <main class="login-shell">
      <span class="eyebrow">Private Dashboard</span>
      <h1>Enter password</h1>
      <p>This dashboard is protected before it loads your Meta ad account data.</p>
      ${hasError ? '<div class="error">That password was not correct. Please try again.</div>' : ""}
      <form method="post" action="/auth/login">
        <label for="password">Password</label>
        <input id="password" name="password" type="password" autocomplete="current-password" required />
        <button type="submit">Open dashboard</button>
      </form>
    </main>
  </body>
</html>`;
}
