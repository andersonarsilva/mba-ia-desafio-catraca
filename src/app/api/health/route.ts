import { NextResponse } from "next/server";
import { getEnv } from "@/config/env";
import { getDb } from "@/server/db";
import { checkHealth } from "@/server/health";

export const dynamic = "force-dynamic";

export async function GET() {
  const report = await checkHealth(getDb(), getEnv().GATEWAY_MODE);
  return NextResponse.json(report, { status: report.status === "ok" ? 200 : 503 });
}
