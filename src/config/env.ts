import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().regex(/^postgres(ql)?:\/\/.+/, "expected a postgresql:// URL"),
  PARTNER_API_KEY: z.string().min(16, "expected at least 16 characters").default("catraca-partner-dev-key"),
  GATEWAY_MODE: z.enum(["simulated"]).default("simulated"),
  GATEWAY_DELAY_SCALE: z.coerce
    .number()
    .gt(0, "expected a number in (0, 1]")
    .lte(1, "expected a number in (0, 1]")
    .default(1),
  APP_TIMEZONE: z.string().trim().min(1, "expected a non-empty string").default("America/Sao_Paulo"),
});

export type Env = z.infer<typeof envSchema>;

type EnvSource = Record<string, string | undefined>;

export class InvalidEnvironmentError extends Error {
  constructor(readonly issues: string[]) {
    super(`Invalid environment configuration:\n${issues.map((issue) => `  - ${issue}`).join("\n")}`);
    this.name = "InvalidEnvironmentError";
  }
}

function describeReceived(value: string | undefined): string {
  return value === undefined ? "<unset>" : JSON.stringify(value);
}

function withoutBlankValues(source: EnvSource): EnvSource {
  return Object.fromEntries(Object.entries(source).filter(([, value]) => value !== undefined && value !== ""));
}

export function parseEnv(source: EnvSource): Env {
  const result = envSchema.safeParse(withoutBlankValues(source));
  if (result.success) return result.data;

  const issues = result.error.issues.map((issue) => {
    const variable = String(issue.path[0]);
    return `${variable}: ${issue.message} (received ${describeReceived(source[variable])})`;
  });
  throw new InvalidEnvironmentError(issues);
}

let cachedEnv: Env | undefined;

export function getEnv(): Env {
  cachedEnv ??= parseEnv(process.env);
  return cachedEnv;
}
