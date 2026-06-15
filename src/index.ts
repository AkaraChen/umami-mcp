import { FastMCP } from "fastmcp";
import { z } from "zod";

const API_ENDPOINT = () =>
  (process.env.UMAMI_API_ENDPOINT ?? "").replace(/\/+$/, "");
const API_TOKEN = () => process.env.UMAMI_API_TOKEN ?? "";
const API_KEY = () => process.env.UMAMI_API_KEY ?? "";

function headers(): Record<string, string> {
  const h: Record<string, string> = {};
  const token = API_TOKEN();
  const apiKey = API_KEY();
  if (token) h["Authorization"] = `Bearer ${token}`;
  if (apiKey) h["x-umami-api-key"] = apiKey;
  return h;
}

async function apiGet(path: string, params?: Record<string, string | number | undefined>): Promise<unknown> {
  const url = new URL(`${API_ENDPOINT()}/${path}`);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
    }
  }
  const resp = await fetch(url.toString(), { headers: headers() });
  if (!resp.ok) {
    throw new Error(`GET ${path}: ${resp.status} ${resp.statusText}`);
  }
  return resp.json();
}

async function apiPost(path: string, body: unknown): Promise<unknown> {
  const resp = await fetch(`${API_ENDPOINT()}/${path}`, {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    throw new Error(`POST ${path}: ${resp.status} ${resp.statusText}`);
  }
  return resp.json();
}

const server = new FastMCP({
  name: "umami-mcp",
  version: "1.0.0",
});

// ── Me ──

server.addTool({
  name: "get_me",
  description: "Get current authenticated user info.",
  parameters: z.object({}),
  execute: async () => JSON.stringify(await apiGet("me")),
});

server.addTool({
  name: "get_my_websites",
  description: "Get websites belonging to the authenticated user.",
  parameters: z.object({
    query: z.string().optional().describe("Search query to filter websites."),
  }),
  execute: async (args) =>
    JSON.stringify(await apiGet("me/websites", { query: args.query })),
});

server.addTool({
  name: "get_my_teams",
  description: "Get teams belonging to the authenticated user.",
  parameters: z.object({}),
  execute: async () => JSON.stringify(await apiGet("me/teams")),
});

// ── Websites ──

server.addTool({
  name: "get_websites",
  description: "List all websites visible to the authenticated user.",
  parameters: z.object({
    query: z.string().optional().describe("Search query to filter websites."),
    limit: z.number().optional().describe("Maximum number of results."),
  }),
  execute: async (args) =>
    JSON.stringify(await apiGet("websites", { query: args.query, limit: args.limit })),
});

server.addTool({
  name: "get_website",
  description: "Get details for a specific website.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
  }),
  execute: async (args) =>
    JSON.stringify(await apiGet(`websites/${args.website_id}`)),
});

server.addTool({
  name: "get_website_stats",
  description: "Get statistics for a website within a date range.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
    start_at: z.number().describe("Start timestamp in ms since epoch."),
    end_at: z.number().describe("End timestamp in ms since epoch."),
    url: z.string().optional().describe("Filter by URL path."),
    referrer: z.string().optional().describe("Filter by referrer."),
    title: z.string().optional().describe("Filter by page title."),
    query: z.string().optional().describe("Filter by query string."),
    event: z.string().optional().describe("Filter by event name."),
    os: z.string().optional().describe("Filter by OS."),
    browser: z.string().optional().describe("Filter by browser."),
    device: z.string().optional().describe("Filter by device type."),
    country: z.string().optional().describe("Filter by country code."),
    region: z.string().optional().describe("Filter by region."),
    city: z.string().optional().describe("Filter by city."),
    tag: z.string().optional().describe("Filter by tag."),
  }),
  execute: async (args) => {
    const { website_id, ...params } = args;
    return JSON.stringify(
      await apiGet(`websites/${website_id}/stats`, {
        startAt: params.start_at,
        endAt: params.end_at,
        url: params.url,
        referrer: params.referrer,
        title: params.title,
        query: params.query,
        event: params.event,
        os: params.os,
        browser: params.browser,
        device: params.device,
        country: params.country,
        region: params.region,
        city: params.city,
        tag: params.tag,
      }),
    );
  },
});

server.addTool({
  name: "get_website_metrics",
  description: "Get metrics for a website (views by URL, browser, OS, etc.).",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
    type: z
      .enum([
        "url", "referrer", "title", "query", "event", "os", "browser",
        "device", "country", "region", "city", "language", "tag",
      ])
      .describe("Metric type."),
    start_at: z.number().describe("Start timestamp in ms since epoch."),
    end_at: z.number().describe("End timestamp in ms since epoch."),
    url: z.string().optional().describe("Filter by URL path."),
    referrer: z.string().optional().describe("Filter by referrer."),
    title: z.string().optional().describe("Filter by page title."),
    query: z.string().optional().describe("Filter by query string."),
    event: z.string().optional().describe("Filter by event name."),
    os: z.string().optional().describe("Filter by OS."),
    browser: z.string().optional().describe("Filter by browser."),
    device: z.string().optional().describe("Filter by device type."),
    country: z.string().optional().describe("Filter by country code."),
    region: z.string().optional().describe("Filter by region."),
    city: z.string().optional().describe("Filter by city."),
    limit: z.number().optional().describe("Max results."),
    tag: z.string().optional().describe("Filter by tag."),
  }),
  execute: async (args) => {
    const { website_id, ...params } = args;
    return JSON.stringify(
      await apiGet(`websites/${website_id}/metrics`, {
        type: params.type,
        startAt: params.start_at,
        endAt: params.end_at,
        url: params.url,
        referrer: params.referrer,
        title: params.title,
        query: params.query,
        event: params.event,
        os: params.os,
        browser: params.browser,
        device: params.device,
        country: params.country,
        region: params.region,
        city: params.city,
        limit: params.limit,
        tag: params.tag,
      }),
    );
  },
});

server.addTool({
  name: "get_website_pageviews",
  description: "Get pageview time-series data for a website.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
    start_at: z.number().describe("Start timestamp in ms since epoch."),
    end_at: z.number().describe("End timestamp in ms since epoch."),
    unit: z.enum(["hour", "day", "week", "month", "year"]).describe("Time unit."),
    timezone: z.string().describe('Timezone, e.g. "America/New_York".'),
    url: z.string().optional().describe("Filter by URL path."),
    referrer: z.string().optional().describe("Filter by referrer."),
    title: z.string().optional().describe("Filter by page title."),
    os: z.string().optional().describe("Filter by OS."),
    browser: z.string().optional().describe("Filter by browser."),
    device: z.string().optional().describe("Filter by device type."),
    country: z.string().optional().describe("Filter by country code."),
    region: z.string().optional().describe("Filter by region."),
    city: z.string().optional().describe("Filter by city."),
    tag: z.string().optional().describe("Filter by tag."),
  }),
  execute: async (args) => {
    const { website_id, ...params } = args;
    return JSON.stringify(
      await apiGet(`websites/${website_id}/pageviews`, {
        startAt: params.start_at,
        endAt: params.end_at,
        unit: params.unit,
        timezone: params.timezone,
        url: params.url,
        referrer: params.referrer,
        title: params.title,
        os: params.os,
        browser: params.browser,
        device: params.device,
        country: params.country,
        region: params.region,
        city: params.city,
        tag: params.tag,
      }),
    );
  },
});

server.addTool({
  name: "get_website_active",
  description: "Get the number of currently active visitors on a website.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
  }),
  execute: async (args) =>
    JSON.stringify(await apiGet(`websites/${args.website_id}/active`)),
});

server.addTool({
  name: "get_website_events",
  description: "Get events for a website within a date range.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
    start_at: z.number().describe("Start timestamp in ms since epoch."),
    end_at: z.number().describe("End timestamp in ms since epoch."),
    query: z.string().optional().describe("Search query to filter events."),
  }),
  execute: async (args) =>
    JSON.stringify(
      await apiGet(`websites/${args.website_id}/events`, {
        startAt: args.start_at,
        endAt: args.end_at,
        query: args.query,
      }),
    ),
});

server.addTool({
  name: "get_website_sessions",
  description: "Get sessions for a website within a date range.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
    start_at: z.number().describe("Start timestamp in ms since epoch."),
    end_at: z.number().describe("End timestamp in ms since epoch."),
  }),
  execute: async (args) =>
    JSON.stringify(
      await apiGet(`websites/${args.website_id}/sessions`, {
        startAt: args.start_at,
        endAt: args.end_at,
      }),
    ),
});

server.addTool({
  name: "get_website_session_stats",
  description: "Get session statistics for a website within a date range.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
    start_at: z.number().describe("Start timestamp in ms since epoch."),
    end_at: z.number().describe("End timestamp in ms since epoch."),
    url: z.string().optional().describe("Filter by URL path."),
    referrer: z.string().optional().describe("Filter by referrer."),
    title: z.string().optional().describe("Filter by page title."),
    query: z.string().optional().describe("Filter by query string."),
    event: z.string().optional().describe("Filter by event name."),
    host: z.string().optional().describe("Filter by hostname."),
    os: z.string().optional().describe("Filter by OS."),
    browser: z.string().optional().describe("Filter by browser."),
    device: z.string().optional().describe("Filter by device type."),
    country: z.string().optional().describe("Filter by country code."),
    region: z.string().optional().describe("Filter by region."),
    city: z.string().optional().describe("Filter by city."),
  }),
  execute: async (args) => {
    const { website_id, ...params } = args;
    return JSON.stringify(
      await apiGet(`websites/${website_id}/sessions/stats`, {
        startAt: params.start_at,
        endAt: params.end_at,
        url: params.url,
        referrer: params.referrer,
        title: params.title,
        query: params.query,
        event: params.event,
        host: params.host,
        os: params.os,
        browser: params.browser,
        device: params.device,
        country: params.country,
        region: params.region,
        city: params.city,
      }),
    );
  },
});

// ── Realtime ──

server.addTool({
  name: "get_realtime",
  description: "Get realtime data for a website.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
    start_at: z.number().describe("Start timestamp in ms since epoch."),
  }),
  execute: async (args) =>
    JSON.stringify(
      await apiGet(`realtime/${args.website_id}`, { startAt: args.start_at }),
    ),
});

// ── Event Data ──

server.addTool({
  name: "get_event_data_fields",
  description: "Get event data fields for a website.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
    start_at: z.number().describe("Start timestamp in ms since epoch."),
    end_at: z.number().describe("End timestamp in ms since epoch."),
  }),
  execute: async (args) =>
    JSON.stringify(
      await apiGet(`websites/${args.website_id}/event-data/fields`, {
        startAt: args.start_at,
        endAt: args.end_at,
      }),
    ),
});

server.addTool({
  name: "get_event_data_events",
  description: "Get event data events for a website.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
    start_at: z.number().describe("Start timestamp in ms since epoch."),
    end_at: z.number().describe("End timestamp in ms since epoch."),
    event: z.string().optional().describe("Filter by event name."),
  }),
  execute: async (args) =>
    JSON.stringify(
      await apiGet(`websites/${args.website_id}/event-data/events`, {
        startAt: args.start_at,
        endAt: args.end_at,
        event: args.event,
      }),
    ),
});

// ── Reports ──

server.addTool({
  name: "get_reports",
  description: "List all reports.",
  parameters: z.object({}),
  execute: async () => JSON.stringify(await apiGet("reports")),
});

server.addTool({
  name: "get_report",
  description: "Get a specific report.",
  parameters: z.object({
    report_id: z.string().describe("UUID of the report."),
  }),
  execute: async (args) =>
    JSON.stringify(await apiGet(`reports/${args.report_id}`)),
});

server.addTool({
  name: "run_funnel_report",
  description: "Run a funnel report.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
    urls: z.array(z.string()).describe("URLs in funnel order."),
    window: z.number().describe("Time window in minutes."),
    start_date: z.string().describe('Start date ISO format, e.g. "2025-01-01".'),
    end_date: z.string().describe('End date ISO format, e.g. "2025-01-31".'),
  }),
  execute: async (args) =>
    JSON.stringify(
      await apiPost("reports/funnel", {
        websiteId: args.website_id,
        urls: args.urls,
        window: args.window,
        dateRange: { startDate: args.start_date, endDate: args.end_date },
      }),
    ),
});

server.addTool({
  name: "run_insights_report",
  description: "Run an insights report.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
    start_date: z.string().describe("Start date ISO format."),
    end_date: z.string().describe("End date ISO format."),
    fields: z
      .array(
        z.object({
          name: z.string(),
          type: z.string(),
          label: z.string(),
        }),
      )
      .describe("Field definitions."),
    filters: z
      .array(
        z.object({
          name: z.string(),
          type: z.string(),
          filter: z.string(),
          value: z.string(),
        }),
      )
      .optional()
      .describe("Optional filters."),
    groups: z
      .array(z.object({ name: z.string(), type: z.string() }))
      .optional()
      .describe("Optional groups."),
  }),
  execute: async (args) => {
    const body: Record<string, unknown> = {
      websiteId: args.website_id,
      dateRange: { startDate: args.start_date, endDate: args.end_date },
      fields: args.fields,
    };
    if (args.filters) body.filters = args.filters;
    if (args.groups) body.groups = args.groups;
    return JSON.stringify(await apiPost("reports/insights", body));
  },
});

server.addTool({
  name: "run_retention_report",
  description: "Run a retention report.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
    start_date: z.string().describe("Start date ISO format."),
    end_date: z.string().describe("End date ISO format."),
    timezone: z.string().default("UTC").describe("Timezone identifier."),
  }),
  execute: async (args) =>
    JSON.stringify(
      await apiPost("reports/retention", {
        websiteId: args.website_id,
        dateRange: {
          startDate: args.start_date,
          endDate: args.end_date,
          timezone: args.timezone,
        },
      }),
    ),
});

// ── Users / Teams ──

server.addTool({
  name: "get_users",
  description: "List all users (admin only).",
  parameters: z.object({
    query: z.string().optional().describe("Search query to filter users."),
  }),
  execute: async (args) =>
    JSON.stringify(await apiGet("users", { query: args.query })),
});

server.addTool({
  name: "get_teams",
  description: "List all teams visible to the authenticated user.",
  parameters: z.object({
    query: z.string().optional().describe("Search query to filter teams."),
  }),
  execute: async (args) =>
    JSON.stringify(await apiGet("teams", { query: args.query })),
});

server.start({
  transportType: "stdio",
});