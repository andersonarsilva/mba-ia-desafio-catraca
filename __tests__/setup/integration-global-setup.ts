import { execFileSync } from "node:child_process";
import { join } from "node:path";

export default function applyMigrationsToTestDatabase(): void {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL must point at the test database (run ./scripts/gates.sh)");
  }
  execFileSync(join(process.cwd(), "node_modules", ".bin", "prisma"), ["migrate", "deploy"], {
    stdio: "inherit",
    env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: "1" },
  });
}
