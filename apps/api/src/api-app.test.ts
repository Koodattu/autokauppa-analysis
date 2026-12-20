import { describe, expect, it, vi } from "vitest";
import type { ApiConfig } from "@nettiauto/config";
import type { SqlClient } from "@nettiauto/db";
import type { AppLogger } from "@nettiauto/logging";
import { createApiApp } from "./api-app";

const config: ApiConfig = {
  APP_ENV: "test",
  DATABASE_URL: "postgres://unused/test",
  SENTRY_DSN: "",
  CRAWLER_ENABLED: true,
  CRAWLER_PAUSED: false,
  CRAWLER_DELAY_MS: 2_500,
  CRAWLER_DELAY_JITTER_MS: 1_000,
  CRAWLER_REQUEST_TIMEOUT_MS: 30_000,
  CRAWLER_MAX_PAGES_PER_RUN: 2,
  CRAWLER_BLOCK_PAUSE_MS: 6 * 60 * 60 * 1_000,
  CRAWLER_DETAIL_ENABLED: false,
  CRAWLER_DETAIL_MAX_PER_RUN: 50,
  ADMIN_PASSWORD: "test-password",
  SESSION_SECRET: "test-session-secret",
};

const sql = {} as SqlClient;
const logger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
} as unknown as AppLogger;

describe("ApiApp HTTP interface", () => {
  it("blocks GPTBot direct API requests before validation or database access", async () => {
    const app = createApiApp({ sql, config, logger });
    const response = await app.fetch(new Request("http://api.test/listings", { headers: { "user-agent": "Mozilla/5.0 (compatible; GPTBot/1.4)", "x-request-id": "bot-request" } }));
    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-request-id")).toBe("bot-request");
    expect(logger.info).toHaveBeenLastCalledWith(expect.objectContaining({ requestId: "bot-request", status: 403, userAgent: "Mozilla/5.0 (compatible; GPTBot/1.4)" }), "API request completed");
  });

  it("returns a retryable response for a cancelled database statement", async () => {
    const timedOutSql = vi.fn().mockRejectedValue(Object.assign(new Error("cancelled"), { code: "57014" }));
    const app = createApiApp({ sql: timedOutSql as unknown as SqlClient, config, logger });
    const response = await app.fetch(new Request("http://api.test/ready"));
    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("5");
    expect(await response.json()).toEqual({ error: "query_timeout" });
  });

  it("charges one public request for each listing search and detail read", async () => {
    const app = createApiApp({ sql, config, logger, now: () => 0 });
    for (let index = 0; index < 120; index++) {
      const path = index % 2 ? "/listings/invalid" : "/listings?make=Ford&make=Volvo";
      const response = await app.fetch(new Request("http://api.test" + path));
      expect(response.status).toBe(index % 2 ? 404 : 400);
      expect(response.headers.get("X-RateLimit-Remaining")).toBe(String(119 - index));
    }
    expect((await app.fetch(new Request("http://api.test/listings"))).status).toBe(429);
  });

  it("rate limits one forwarded visitor without blocking another", async () => {
    const app = createApiApp({ sql, config, logger, now: () => 0 });
    const request = (address: string) => app.fetch(new Request(
      "http://api.test/analytics/snapshot?make=Ford&make=Volvo",
      { headers: { "x-forwarded-for": address } },
    ));
    for (let index = 0; index < 120; index++) {
      expect((await request("192.0.2.1")).status).toBe(400);
    }
    const limited = await request("192.0.2.1");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBe("60");
    expect(limited.headers.get("Cache-Control")).toContain("no-store");
    expect((await request("2001:db8::2")).status).toBe(400);
  });

  it("serves process health without opening runtime resources", async () => {
    const app = createApiApp({ sql, config, logger });

    const response = await app.fetch(new Request("http://api.test/health"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ service: "api", status: "ok" });
    expect(response.headers.get("X-Request-Id")).toBeTruthy();
  });

  it("validates Product API URL Filters through HTTP", async () => {
    const app = createApiApp({ sql, config, logger });

    const response = await app.fetch(
      new Request("http://api.test/analytics/snapshot?make=Ford&make=Volvo"),
    );

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: "invalid_query",
      issues: [{ code: "duplicate", path: ["make"], message: "make must be provided once." }],
    });
  });

  it("uses the injected clock for Admin Password Gate sessions", async () => {
    let now = Date.parse("2026-08-12T08:00:00Z");
    const app = createApiApp({ sql, config, logger, now: () => now });
    const login = await app.fetch(
      new Request("http://api.test/admin/login", {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: JSON.stringify({ password: config.ADMIN_PASSWORD }),
      }),
    );
    const cookie = login.headers.get("set-cookie")?.split(";", 1)[0];

    expect(login.status).toBe(200);
    expect(cookie).toContain("nettiauto_admin=");

    const activeSession = await app.fetch(
      new Request("http://api.test/admin/session", { headers: { cookie: cookie ?? "" } }),
    );
    expect(activeSession.status).toBe(200);

    now += 7 * 24 * 60 * 60 * 1_000;
    const expiredSession = await app.fetch(
      new Request("http://api.test/admin/session", { headers: { cookie: cookie ?? "" } }),
    );
    expect(expiredSession.status).toBe(401);
  });

  it("protects detail-backfill observation and queueing with the Admin Password Gate", async () => {
    const app = createApiApp({ sql, config, logger });

    const status = await app.fetch(
      new Request("http://api.test/admin/crawler/detail-backfill"),
    );
    const start = await app.fetch(
      new Request("http://api.test/admin/crawler/detail-backfill", { method: "POST" }),
    );
    const control = await app.fetch(
      new Request("http://api.test/admin/crawler/detail-backfill/control", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "pause" }),
      }),
    );

    expect(status.status).toBe(401);
    expect(start.status).toBe(401);
    expect(control.status).toBe(401);
  });
});
