#!/usr/bin/env node
// Checks that docs/prd_progress.json matches reality. `--final` additionally requires every
// feature to be done, pointing at its most recent eval-report, whose status is clean.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const STATE_PATH = join(ROOT, "docs", "prd_progress.json");
const PRD_PATH = join(ROOT, "docs", "PRD.md");
const final = process.argv.includes("--final");
const errors = [];
const fail = (message) => errors.push(message);

if (!existsSync(STATE_PATH)) {
  console.error(`[state] ${STATE_PATH} not found`);
  process.exit(1);
}

const state = JSON.parse(readFileSync(STATE_PATH, "utf8"));
const entries = Object.entries(state.features ?? {});
const prdFeatureIds = existsSync(PRD_PATH)
  ? [...readFileSync(PRD_PATH, "utf8").matchAll(/^\|\s*(F\d+)\s*\|/gm)].map((match) => match[1])
  : [];

for (const id of prdFeatureIds) {
  if (!state.features?.[id]) fail(`${id} is in the PRD but missing from prd_progress.json`);
}

function latestReport(reportPath) {
  const dir = dirname(join(ROOT, reportPath));
  return readdirSync(dir).filter((name) => /^eval-report-.+\.md$/.test(name)).sort().at(-1);
}

function reportStatus(absolutePath) {
  const match = readFileSync(absolutePath, "utf8").match(/^\*\*Status:\*\*\s*`([^`]+)`/m);
  return match ? match[1] : "unknown";
}

for (const [id, feature] of entries) {
  if (feature.status === "removed") continue;
  if (feature.report_path) {
    const absolute = join(ROOT, feature.report_path);
    if (!existsSync(absolute)) {
      fail(`${id} report_path does not exist: ${feature.report_path}`);
      continue;
    }
    const latest = latestReport(feature.report_path);
    if (latest && !feature.report_path.endsWith(latest)) fail(`${id} report_path is not the most recent report (latest: ${latest})`);
    if (feature.status === "done" && reportStatus(absolute) !== "clean") fail(`${id} is done but its report status is ${reportStatus(absolute)}`);
  }
  if (final && feature.status !== "done") fail(`${id} status is ${feature.status}; expected done`);
  if (final && !feature.report_path) fail(`${id} has no report_path`);
}

if (errors.length) {
  console.error(`[state] FAIL (${errors.length})`);
  errors.forEach((message) => console.error(`  - ${message}`));
  process.exit(1);
}
const done = entries.filter(([, feature]) => feature.status === "done").length;
console.log(`[state] OK — ${done}/${entries.length} features done${final ? " (final check)" : ""}`);
