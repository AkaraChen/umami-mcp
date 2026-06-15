import { FastMCP } from "fastmcp";
import ky, { HTTPError, type KyInstance, type Options } from "ky";
import { createRequire } from "node:module";
import type { UmamiApiClientOptions } from "@umami/api-client";
import { z } from "zod";

const require = createRequire(import.meta.url);
const bufferModule = require("node:buffer") as typeof import("node:buffer") & {
  SlowBuffer?: typeof Buffer;
};
// @umami/api-client's next-basics dependency still touches SlowBuffer on import.
bufferModule.SlowBuffer ??= bufferModule.Buffer;

const { UmamiApiClient } = await import("@umami/api-client");

type ApiResponse<T = unknown> = {
  ok: boolean;
  status: number;
  data?: T;
  error?: unknown;
};

const apiEndpoint = () =>
  (
    process.env.UMAMI_API_ENDPOINT ??
    process.env.UMAMI_API_CLIENT_ENDPOINT ??
    ""
  ).replace(/\/+$/, "");
const apiToken = () =>
  (process.env.UMAMI_API_TOKEN ?? "").replace(/^Bearer\s+/i, "");
const apiKey = () => process.env.UMAMI_API_KEY ?? "";

function cleanParams(params?: object): Record<string, string> | undefined {
  if (!params) return undefined;

  const cleaned = Object.entries(params).flatMap(([key, value]) =>
    value === undefined || value === "" ? [] : [[key, String(value)]],
  );

  return cleaned.length ? Object.fromEntries(cleaned) : undefined;
}

async function responseData(response: Response): Promise<unknown> {
  const body = await response.text();
  if (!body) return undefined;

  try {
    return JSON.parse(body);
  } catch {
    return body;
  }
}

class KyUmamiApiClient extends UmamiApiClient {
  #http: KyInstance;

  constructor(options: UmamiApiClientOptions, authToken?: string) {
    super(options);
    if (authToken) this.authToken = authToken;

    const kyOptions: Options = {};
    if (this.apiEndpoint) kyOptions.prefix = this.apiEndpoint;
    this.#http = ky.create(kyOptions);
  }

  async request<T>(
    method: string,
    url: string,
    params?: object,
    data?: object,
    headers?: object,
  ): Promise<ApiResponse<T>> {
    const options: Options = {
      method,
      headers: this.getHeaders(headers),
      searchParams: cleanParams(params),
    };
    if (data !== undefined) options.json = data;

    try {
      const response = await this.#http(url, options);
      return {
        ok: true,
        status: response.status,
        data: (await responseData(response)) as T,
      };
    } catch (error) {
      if (error instanceof HTTPError) {
        return {
          ok: false,
          status: error.response.status,
          error: await responseData(error.response),
        };
      }
      return { ok: false, status: 0, error };
    }
  }

  get(url: string, params?: object, headers?: object) {
    return this.request("get", url, params, undefined, headers);
  }

  post(url: string, data?: object, headers?: object) {
    return this.request("post", url, undefined, data, headers);
  }

  put(url: string, params?: object, headers?: object) {
    return this.request("put", url, undefined, params, headers);
  }

  del(url: string, params?: object, headers?: object) {
    return this.request("delete", url, params, undefined, headers);
  }
}

function api() {
  return new KyUmamiApiClient(
    {
      userId: process.env.UMAMI_API_CLIENT_USER_ID,
      secret: process.env.UMAMI_API_CLIENT_SECRET,
      apiEndpoint: apiEndpoint(),
      apiKey: apiKey(),
    },
    apiToken(),
  );
}

function search(query?: string) {
  return query ? { search: query } : undefined;
}

async function json(request: Promise<ApiResponse>) {
  const response = await request;
  if (!response.ok) {
    const message =
      response.error instanceof Error
        ? response.error.message
        : JSON.stringify(response.error);
    throw new Error(`Umami API ${response.status}: ${message}`);
  }

  return JSON.stringify(response.data ?? null);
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
  execute: async () => json(api().getMe()),
});

server.addTool({
  name: "get_my_websites",
  description: "Get websites belonging to the authenticated user.",
  parameters: z.object({
    query: z.string().optional().describe("Search query to filter websites."),
  }),
  execute: async (args) =>
    json(api().getMyWebsites(search(args.query))),
});

server.addTool({
  name: "get_my_teams",
  description: "Get teams belonging to the authenticated user.",
  parameters: z.object({}),
  execute: async () => json(api().getMyTeams()),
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
    json(api().getWebsites({ search: args.query, pageSize: args.limit })),
});

server.addTool({
  name: "get_website",
  description: "Get details for a specific website.",
  parameters: z.object({
    website_id: z.string().describe("UUID of the website."),
  }),
  execute: async (args) =>
    json(api().getWebsite(args.website_id)),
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
    return json(
      api().getWebsiteStats(website_id, {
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
    return json(
      api().getWebsiteMetrics(website_id, {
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
    return json(
      api().getWebsitePageviews(website_id, {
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
    json(api().getWebsiteActive(args.website_id)),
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
    json(
      api().getWebsiteEvents(args.website_id, {
        startAt: String(args.start_at),
        endAt: String(args.end_at),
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
    json(
      api().getWebsiteSessions(args.website_id, {
        startAt: String(args.start_at),
        endAt: String(args.end_at),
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
    return json(
      api().getWebsiteSessionStats(website_id, {
        startAt: String(params.start_at),
        endAt: String(params.end_at),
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
    json(api().getRealtime(args.website_id, { startAt: args.start_at })),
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
    json(
      api().getEventDataFields(args.website_id, {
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
    json(
      api().getEventDataEvents(args.website_id, {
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
  execute: async () => json(api().getReports()),
});

server.addTool({
  name: "get_report",
  description: "Get a specific report.",
  parameters: z.object({
    report_id: z.string().describe("UUID of the report."),
  }),
  execute: async (args) =>
    json(api().getReport(args.report_id)),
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
    json(
      api().runFunnelReport({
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
    return json(
      api().runInsightsReport(
        body as Parameters<KyUmamiApiClient["runInsightsReport"]>[0],
      ),
    );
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
    json(
      api().runRetentionReport({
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
    json(api().getUsers(search(args.query) ?? {})),
});

server.addTool({
  name: "get_teams",
  description: "List all teams visible to the authenticated user.",
  parameters: z.object({
    query: z.string().optional().describe("Search query to filter teams."),
  }),
  execute: async (args) =>
    json(api().getTeams(search(args.query))),
});

server.start({
  transportType: "stdio",
});
