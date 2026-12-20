import { afterEach, expect, it, vi } from "vitest";
import { createSqlClient } from "@nettiauto/db";

vi.mock("@nettiauto/db", async (importOriginal) => ({
  ...await importOriginal<typeof import("@nettiauto/db")>(),
  createSqlClient: vi.fn(),
}));
vi.mock("@nettiauto/logging", () => ({
  createLogger: () => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() }),
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.resetAllMocks();
  vi.resetModules();
});

it("boots and remains idle without analytics queries while health checks still work", async () => {
  vi.useFakeTimers();
  vi.stubEnv("APP_ENV", "test");
  vi.stubEnv("DATABASE_URL", "postgres://unused/test");
  vi.stubEnv("ADMIN_PASSWORD", "test-password");
  vi.stubEnv("SESSION_SECRET", "test-session-secret");
  vi.stubEnv("CRAWLER_ENABLED", "false");
  vi.stubEnv("CRAWLER_PAUSED", "false");
  const sql = vi.fn().mockResolvedValue([{ databaseReady: true, migrationsReady: true }]);
  vi.mocked(createSqlClient).mockReturnValue(sql as unknown as ReturnType<typeof createSqlClient>);

  const { default: server } = await import("./index");
  await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
  expect(sql).not.toHaveBeenCalled();
  expect((await server.fetch(new Request("http://api.test/health"))).status).toBe(200);
  expect(sql).not.toHaveBeenCalled();
  expect((await server.fetch(new Request("http://api.test/ready"))).status).toBe(200);
  expect(sql).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
  expect(sql).toHaveBeenCalledTimes(1);
});

it("holds production readiness for a stalled warm-up but keeps health and the database check independent", async () => {
  vi.useFakeTimers();
  vi.stubEnv("APP_ENV", "production");
  vi.stubEnv("CRAWLER_ENABLED", "false");
  vi.stubEnv("CRAWLER_PAUSED", "false");
  vi.stubEnv("DATABASE_URL", "postgres://unused/test");
  vi.stubEnv("ADMIN_PASSWORD", "production-fixture-only-password");
  vi.stubEnv("SESSION_SECRET", "production-fixture-only-session-secret");
  let reject!: (error: Error) => void;
  const stalled = new Promise<never>((_, fail) => { reject = fail; });
  const sql = Object.assign(vi.fn().mockResolvedValue([{ databaseReady: true, migrationsReady: true }]), {
    unsafe: vi.fn(() => stalled),
  });
  vi.mocked(createSqlClient).mockReturnValue(sql as unknown as ReturnType<typeof createSqlClient>);

  const { default: server } = await import("./index");
  const status = async (path: string) => (await server.fetch(new Request("http://api.test" + path))).status;
  expect(await status("/health")).toBe(200);
  expect(await status("/ready")).toBe(503);
  expect(sql.unsafe).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(40_000);
  expect(await status("/ready")).toBe(200);
  reject(new Error("statement timeout"));
  await vi.advanceTimersByTimeAsync(60 * 60 * 1000);
  expect(sql.unsafe).toHaveBeenCalledTimes(2);
  expect(await status("/ready")).toBe(200);
  sql.mockResolvedValue([{ databaseReady: true, migrationsReady: false }]);
  expect(await status("/ready")).toBe(503);
});
