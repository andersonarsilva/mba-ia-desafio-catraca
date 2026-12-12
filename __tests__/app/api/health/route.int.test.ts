import { GET } from "@/app/api/health/route";
import * as db from "@/server/db";
import { ClosedPortPrismaClient } from "../../../fakes/closed-port-prisma-client";

describe("GET /api/health", () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await db.getDb().$disconnect();
  });

  it("returns ok when database responds", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "ok", db: "ok", gateway: "simulated" });
  });

  it("returns 503 when database is unreachable", async () => {
    const unreachable = new ClosedPortPrismaClient();
    jest.spyOn(db, "getDb").mockReturnValue(unreachable);

    const response = await GET();

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({ status: "error", db: "unreachable", gateway: "simulated" });
    await unreachable.$disconnect();
  });
});
