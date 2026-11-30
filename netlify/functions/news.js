const NEWS_API_URL = "https://newsapi.org/v2/everything";

// Only forward the parameters the page actually uses. Keeps the endpoint from
// being usable as an open proxy for arbitrary NewsAPI queries.
const ALLOWED_PARAMS = new Set([
  "q",
  "language",
  "sortBy",
  "pageSize",
  "searchIn",
  "domains",
  "page",
]);

const json = (statusCode, body) => ({
  statusCode,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

exports.handler = async (event) => {
  const apiKey = process.env.NEWS_API_KEY;

  if (!apiKey) {
    return json(500, {
      status: "error",
      message: "News API key is not configured on the server.",
    });
  }

  const params = new URLSearchParams();

  for (const [name, value] of Object.entries(event.queryStringParameters || {})) {
    if (ALLOWED_PARAMS.has(name) && value) params.set(name, value);
  }

  // Never trust a client-supplied page size beyond NewsAPI's limit.
  const pageSize = Number(params.get("pageSize"));
  if (pageSize > 100) params.set("pageSize", "100");

  params.set("apiKey", apiKey);

  try {
    const upstream = await fetch(`${NEWS_API_URL}?${params.toString()}`);
    const data = await upstream.json();

    return {
      statusCode: upstream.status,
      headers: {
        "Content-Type": "application/json",
        // 5 minutes of CDN caching: repeat visits don't burn the 100/day quota.
        "Cache-Control": "public, max-age=0, s-maxage=300",
      },
      body: JSON.stringify(data),
    };
  } catch {
    return json(502, {
      status: "error",
      message: "Unable to reach the news service.",
    });
  }
};
