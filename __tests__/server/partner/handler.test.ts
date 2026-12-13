import { NextRequest } from "next/server";
import { withPartnerAuth } from "@/server/partner/handler";
import { partnerJson } from "@/server/partner/responses";

const KEY = "catraca-partner-dev-key";

function request(headers: Record<string, string> = {}): NextRequest {
  return new NextRequest("http://localhost/api/partner/events", { headers });
}

describe("withPartnerAuth", () => {
  beforeAll(() => {
    process.env.DATABASE_URL ??= "postgresql://catraca:catraca@localhost:5432/catraca_test";
  });

  let log: jest.SpyInstance;

  beforeEach(() => {
    log = jest.spyOn(console, "log").mockImplementation(() => undefined);
  });

  afterEach(() => {
    log.mockRestore();
  });

  it("rejects a missing key without running the handler", async () => {
    const handler = jest.fn();

    const response = await withPartnerAuth("GET /api/partner/events", handler)(request(), {});

    expect(handler).not.toHaveBeenCalled();
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: "unauthorized" });
    expect(response.headers.get("content-type")).toBe("application/json");
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("runs the handler and logs the status without the key", async () => {
    const wrapped = withPartnerAuth("GET /api/partner/events", async () => ({ response: partnerJson([], 200), eventId: "evt_a" }));

    const response = await wrapped(request({ "x-api-key": KEY }), {});

    expect(response.status).toBe(200);
    const line = JSON.parse(String(log.mock.calls.at(-1)?.[0]));
    expect(line).toEqual({ level: "info", component: "partner", route: "GET /api/partner/events", status: 200, eventId: "evt_a" });
    expect(JSON.stringify(log.mock.calls)).not.toContain(KEY);
  });

  it.each([new TypeError("boom"), "not an error"])("turns unexpected failures into internal_error (%p)", async (failure) => {
    const wrapped = withPartnerAuth("GET /api/partner/events", async () => {
      throw failure;
    });

    const response = await wrapped(request({ "x-api-key": KEY }), {});

    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: "internal_error" });
    const line = JSON.parse(String(log.mock.calls.at(-1)?.[0]));
    expect(line).toMatchObject({ level: "error", component: "partner", status: 500 });
    expect(line.errorName).toBe(failure instanceof Error ? "TypeError" : "string");
  });
});
