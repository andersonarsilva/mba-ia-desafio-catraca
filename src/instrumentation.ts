export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { getEnv } = await import("@/config/env");
    getEnv();
    if (process.env.NEXT_PHASE === "phase-production-build") return;
    const { startGatewayWorker } = await import("@/server/gateway/worker");
    startGatewayWorker();
  }
}
