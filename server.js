const http = require("node:http");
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
  level: readEnv("META_LEVEL", "campaign"),
  fields:
    readEnv("META_FIELDS", "") ||
    "campaign_id,campaign_name,date_start,date_stop,impressions,clicks,spend,actions,action_values"
};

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
        hasAccessToken: Boolean(env.accessToken),
        hasAdAccountId: Boolean(env.adAccountId),
        hasBusinessId: Boolean(env.businessId),
        apiVersion: env.apiVersion
      });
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
    const rows = await fetchAllPages(metaUrl);

    return sendJson(res, 200, {
      source: "meta-ads-insights",
      account_id: `act_${accountId}`,
      requested_range: {
        start_date: startDate,
        end_date: endDate
      },
      data: rows
    });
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
    const accounts = businessId
      ? await fetchBusinessAdAccounts(businessId, fields)
      : await fetchUserAdAccounts(fields);

    return sendJson(res, 200, {
      source: businessId ? "business-manager" : "user-access",
      business_id: businessId || null,
      accounts
    });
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
