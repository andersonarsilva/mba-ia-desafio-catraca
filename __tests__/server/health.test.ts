import { checkHealth, type PingableDatabase } from "@/server/health";

class RespondingDatabase implements PingableDatabase {
  async $queryRaw(): Promise<unknown> {
    return [{ "?column?": 1 }];
  }
}

class FailingDatabase implements PingableDatabase {
  async $queryRaw(): Promise<unknown> {
    throw new Error("connection refused");
  }
}

class HangingDatabase implements PingableDatabase {
  $queryRaw(): Promise<unknown> {
    return new Promise(() => undefined);
  }
}

describe("checkHealth", () => {
  it("reports ok when the database answers", async () => {
    await expect(checkHealth(new RespondingDatabase(), "simulated")).resolves.toEqual({
      status: "ok",
      db: "ok",
      gateway: "simulated",
    });
  });

  it("reports unreachable when the query fails", async () => {
    await expect(checkHealth(new FailingDatabase(), "simulated")).resolves.toEqual({
      status: "error",
      db: "unreachable",
      gateway: "simulated",
    });
  });

  it("reports unreachable when the database does not answer in time", async () => {
    await expect(checkHealth(new HangingDatabase(), "simulated", 20)).resolves.toMatchObject({
      status: "error",
      db: "unreachable",
    });
  });
});
