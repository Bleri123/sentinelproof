import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connection: vi.fn(),
  getHealth: vi.fn(),
  logEvent: vi.fn(),
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, connection: mocks.connection };
});
vi.mock("@/lib/health", () => ({ getHealth: mocks.getHealth }));
vi.mock("@/lib/assets", () => ({ logEvent: mocks.logEvent }));

const route = await import("./route");

const healthyResponse = {
  registry: { ok: true, url: "http://localhost:8080" },
  chain: { ok: true, name: "Local Anvil", chainId: 31337, expectedChainId: 31337, blockNumber: 12 },
  queueDepth: 0,
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.connection.mockResolvedValue(undefined);
  mocks.getHealth.mockResolvedValue(healthyResponse);
  mocks.logEvent.mockResolvedValue(undefined);
});

afterEach(() => vi.restoreAllMocks());

describe("GET /api/health", () => {
  it("returns health without recording routine checks as activity", async () => {
    const response = await route.GET(new Request("http://localhost/api/health"));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(healthyResponse);
    expect(mocks.logEvent).not.toHaveBeenCalled();
  });

  it("records explicit connection tests, including degraded service results", async () => {
    mocks.getHealth.mockResolvedValue({
      ...healthyResponse,
      registry: { ok: false, url: "http://localhost:8080", message: "HTTP 404" },
    });

    const response = await route.GET(new Request("http://localhost/api/health?record=true"));

    expect(response.status).toBe(503);
    expect(mocks.logEvent).toHaveBeenCalledWith(
      "connection",
      "Connection test found unavailable services",
      "Registry unavailable; chain connected; queue depth 0.",
    );
  });

  it("does not fail the health check if activity logging fails", async () => {
    mocks.logEvent.mockRejectedValueOnce(new Error("database unavailable"));
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    const response = await route.GET(new Request("http://localhost/api/health?record=true"));
    await vi.waitFor(() => expect(error).toHaveBeenCalled());

    expect(response.status).toBe(200);
    expect(error).toHaveBeenCalledWith("Could not record connection test activity", expect.any(Error));
  });
});
