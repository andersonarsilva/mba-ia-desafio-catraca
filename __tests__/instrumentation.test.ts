jest.mock("@/server/gateway/worker", () => ({ startGatewayWorker: jest.fn() }));

async function loadFresh() {
  jest.resetModules();
  const { register } = await import("@/instrumentation");
  const { startGatewayWorker } = await import("@/server/gateway/worker");
  return { register, startGatewayWorker: jest.mocked(startGatewayWorker) };
}

describe("register", () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
  });

  it("fails the node.js boot when the environment is invalid", async () => {
    process.env = { ...originalEnv, NEXT_RUNTIME: "nodejs", DATABASE_URL: "", GATEWAY_MODE: "real" };
    const { register, startGatewayWorker } = await loadFresh();
    await expect(register()).rejects.toThrow(/GATEWAY_MODE/);
    expect(startGatewayWorker).not.toHaveBeenCalled();
  });

  it("boots and starts the gateway worker when the environment is valid", async () => {
    process.env = { ...originalEnv, NEXT_RUNTIME: "nodejs", DATABASE_URL: "postgresql://u:p@localhost/db" };
    const { register, startGatewayWorker } = await loadFresh();
    await expect(register()).resolves.toBeUndefined();
    expect(startGatewayWorker).toHaveBeenCalledTimes(1);
  });

  it("does not start the worker during next build", async () => {
    process.env = {
      ...originalEnv,
      NEXT_RUNTIME: "nodejs",
      NEXT_PHASE: "phase-production-build",
      DATABASE_URL: "postgresql://u:p@localhost/db",
    };
    const { register, startGatewayWorker } = await loadFresh();
    await expect(register()).resolves.toBeUndefined();
    expect(startGatewayWorker).not.toHaveBeenCalled();
  });

  it("skips validation and the worker outside the node.js runtime", async () => {
    process.env = { ...originalEnv, NEXT_RUNTIME: "edge", DATABASE_URL: "" };
    const { register, startGatewayWorker } = await loadFresh();
    await expect(register()).resolves.toBeUndefined();
    expect(startGatewayWorker).not.toHaveBeenCalled();
  });
});
