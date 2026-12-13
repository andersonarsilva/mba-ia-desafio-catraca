#!/usr/bin/env node
// Validates the specification requirements of the challenge against docs/PRD.md and the
// per-feature contracts. `--strict` also requires spec/plan/contract for every feature.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const DOCS = join(ROOT, "docs");
const PRD_PATH = join(DOCS, "PRD.md");
const RULES = Array.from({ length: 13 }, (_, i) => `R${String(i + 1).padStart(2, "0")}`);
const MIN_FEATURES = 5;
const strict = process.argv.includes("--strict");

const errors = [];
const fail = (message) => errors.push(message);

function section(markdown, headingPattern) {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => headingPattern.test(line));
  if (start === -1) return "";
  const level = lines[start].match(/^#+/)[0].length;
  const end = lines.findIndex((line, i) => i > start && new RegExp(`^#{1,${level}} `).test(line));
  return lines.slice(start + 1, end === -1 ? undefined : end).join("\n");
}

function parseDependencyTable(graphSection) {
  const rows = graphSection.split("\n").filter((line) => /^\|\s*F\d+\s*\|/.test(line));
  return rows.map((row) => {
    const cells = row.split("|").map((cell) => cell.trim()).filter(Boolean);
    const dependencies = (cells.at(-1).match(/F\d+/g) ?? []);
    return { id: cells[0], dependencies };
  });
}

function parseWaves(graphSection) {
  return [...graphSection.matchAll(/^- \*\*Wave (\d+)\*\*:\s*(.+)$/gm)].map((match) => ({
    wave: Number(match[1]),
    features: match[2].match(/F\d+/g) ?? [],
  }));
}

function criterionIds(text) {
  return new Set(text.match(/\b(?:AC-F\d+-\d+|XF-F\d+-F\d+-\d+)\b/g) ?? []);
}

function featureFolders() {
  return readdirSync(DOCS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && /^F\d+-/.test(entry.name))
    .map((entry) => ({ id: entry.name.split("-")[0], dir: join(DOCS, entry.name) }));
}

if (!existsSync(PRD_PATH)) {
  console.error(`[traceability] ${PRD_PATH} not found`);
  process.exit(1);
}

const prd = readFileSync(PRD_PATH, "utf8");
const graph = section(prd, /^## 8\./);
const criteria = section(prd, /^## 9\./);
const features = parseDependencyTable(graph);
const waves = parseWaves(graph);
const allCriteria = criterionIds(criteria);

if (features.length < MIN_FEATURES) fail(`PRD has ${features.length} features in the dependency table; expected >= ${MIN_FEATURES}`);
if (!section(prd, /^## 7\./).trim()) fail("PRD has no Out of Scope section (## 7.)");
if (!/consumes/i.test(prd) || !/provides/i.test(prd)) fail("PRD does not declare Consumes/Provides blocks");
if (!waves.some((wave) => wave.features.length >= 2)) fail("PRD has no execution wave with two or more features");

const wavedFeatures = waves.flatMap((wave) => wave.features);
for (const feature of features) {
  if (!wavedFeatures.includes(feature.id)) fail(`${feature.id} is not assigned to any wave`);
  if (![...allCriteria].some((id) => id.startsWith(`AC-${feature.id}-`))) fail(`${feature.id} has no AC-${feature.id}-NN criterion`);
  for (const provider of feature.dependencies) {
    const prefix = `XF-${feature.id}-${provider}-`;
    if (![...allCriteria].some((id) => id.startsWith(prefix))) fail(`dependency edge ${feature.id} -> ${provider} has no ${prefix}NN criterion`);
  }
}

for (const rule of RULES) {
  const cited = criteria.split("\n").some((line) => criterionIds(line).size > 0 && new RegExp(`\\b${rule}\\b`).test(line));
  if (!cited) fail(`rule ${rule} is not cited by any acceptance criterion`);
}

const folders = featureFolders();
const coveredInContracts = new Set();
for (const feature of features) {
  const folder = folders.find((candidate) => candidate.id === feature.id);
  const missing = ["spec.md", "plan.md", "contract.md"].filter((file) => !folder || !existsSync(join(folder.dir, file)));
  if (missing.length && strict) fail(`${feature.id} is missing ${missing.join(", ")}`);
  if (!folder || missing.includes("contract.md")) continue;

  const manifest = section(readFileSync(join(folder.dir, "contract.md"), "utf8"), /^## Coverage Manifest/);
  const mapped = criterionIds(manifest);
  mapped.forEach((id) => coveredInContracts.add(id));
  for (const id of allCriteria) {
    if (id.startsWith(`AC-${feature.id}-`) && !mapped.has(id)) fail(`${feature.id} contract does not map ${id}`);
  }
}

const everyContractExists = features.every((feature) => folders.some((f) => f.id === feature.id && existsSync(join(f.dir, "contract.md"))));
if (strict || everyContractExists) {
  for (const id of allCriteria) {
    if (id.startsWith("XF-") && !coveredInContracts.has(id)) fail(`cross-feature criterion ${id} is not mapped by any contract`);
  }
}

if (errors.length) {
  console.error(`[traceability] FAIL (${errors.length})`);
  errors.forEach((message) => console.error(`  - ${message}`));
  process.exit(1);
}
console.log(`[traceability] OK — ${features.length} features, ${allCriteria.size} criteria, R01–R13 cited${strict ? ", all contracts present" : ""}`);
