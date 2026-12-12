import { register } from "@/instrumentation";

describe("register", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    jest.resetModules();
  });

  it("fails the node.js boot when the environment is invalid", async () => {
    process.env = { ...originalEnv, NEXT_RUNTIME: "nodejs", DATABASE_URL: "", GATEWAY_MODE: "real" };
    await expect(register()).rejects.toThrow(/GATEWAY_MODE/);
  });

  it("boots when the environment is valid", async () => {
    process.env = { ...originalEnv, NEXT_RUNTIME: "nodejs", DATABASE_URL: "postgresql://u:p@localhost/db" };
    await expect(register()).resolves.toBeUndefined();
  });

  it("skips validation outside the node.js runtime", async () => {
    process.env = { ...originalEnv, NEXT_RUNTIME: "edge", DATABASE_URL: "" };
    await expect(register()).resolves.toBeUndefined();
  });
});
