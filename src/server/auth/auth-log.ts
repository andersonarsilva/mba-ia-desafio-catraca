type AuthEvent = "signup" | "login succeeded" | "login failed" | "logout";

export function logAuth(level: "info" | "warn", msg: AuthEvent, userId?: string): void {
  console.log(JSON.stringify({ level, component: "auth", msg, ...(userId ? { userId } : {}) }));
}
