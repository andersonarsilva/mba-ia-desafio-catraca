#!/usr/bin/env node
// Runs steps 2–16 of the evaluator flow in docs/brief.md over HTTP against a running product.
// Usage: node scripts/flow.mjs [--burst-rounds N] [--burst-only]   (WEB, API and KEY may be overridden by env)

const WEB = (process.env.WEB ?? "http://localhost:3000").replace(/\/$/, "");
const API = (process.env.API ?? WEB).replace(/\/$/, "");
const KEY = process.env.KEY ?? "catraca-partner-dev-key";
const PASSWORD = "catraca123";
const burstArg = process.argv.indexOf("--burst-rounds");
const BURST_ROUNDS = burstArg > 0 ? Number(process.argv[burstArg + 1]) : 2;
const BURST_ONLY = process.argv.includes("--burst-only");
const RUN = Date.now().toString(36);

let failures = 0;
const t0 = Date.now();

function log(step, msg) {
  console.log(`[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}s] ${step} ${msg}`);
}

function check(step, ok, label, detail = "") {
  if (!ok) failures += 1;
  log(step, `${ok ? "PASS" : "FAIL"} ${label}${detail ? ` — ${detail}` : ""}`);
  return ok;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/&nbsp;| /g, " ").replace(/\s+/g, " ");

class Session {
  constructor(name) {
    this.name = name;
    this.cookies = new Map();
  }

  store(response) {
    for (const raw of response.headers.getSetCookie()) {
      const [pair, ...attrs] = raw.split(";");
      const [key, ...rest] = pair.split("=");
      const value = rest.join("=");
      const expired = attrs.some((a) => /max-age=0/i.test(a.trim())) || value === "";
      if (expired) this.cookies.delete(key.trim());
      else this.cookies.set(key.trim(), value);
    }
  }

  header() {
    return [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
  }

  flash() {
    const raw = this.cookies.get("catraca_flash");
    if (!raw) return null;
    try {
      return JSON.parse(Buffer.from(raw, "base64url").toString("utf8"));
    } catch {
      return null;
    }
  }

  async get(path) {
    const response = await fetch(`${WEB}${path}`, { headers: { cookie: this.header() }, redirect: "manual" });
    this.store(response);
    return { status: response.status, location: response.headers.get("location"), html: await response.text() };
  }

  async post(path, fields) {
    this.cookies.delete("catraca_flash");
    const response = await fetch(`${WEB}${path}`, {
      method: "POST",
      headers: { cookie: this.header(), origin: WEB, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields).toString(),
      redirect: "manual",
    });
    this.store(response);
    await response.text();
    return { status: response.status, location: response.headers.get("location"), flash: this.flash() };
  }

  async login(email) {
    const result = await this.post("/api/auth/login", { email, password: PASSWORD });
    if (!this.cookies.has("catraca_session")) {
      throw new Error(`login failed for ${this.name}`);
    }
    return result;
  }
}

async function partner(method, path, body, key = KEY) {
  const headers = { "content-type": "application/json" };
  if (key !== null) headers["x-api-key"] = key;
  const response = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const raw = await response.text();
  let json = null;
  try {
    json = JSON.parse(raw);
  } catch {
    json = raw;
  }
  return { status: response.status, json };
}

const listing = async () => (await partner("GET", "/api/partner/events")).json;
const listed = async (id) => (await listing()).find((event) => event.id === id);
const buy = (eventId, cardNumber, buyerEmail = `flow-${RUN}-${Math.random().toString(36).slice(2, 8)}@example.com`) =>
  partner("POST", `/api/partner/events/${eventId}/purchases`, { buyerEmail, cardNumber });
const ticket = async (id) => (await partner("GET", `/api/partner/tickets/${id}`)).json;

async function waitFor(label, predicate, timeoutMs, intervalMs = 500) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await predicate();
    if (value) return value;
    if (Date.now() > deadline) return null;
    await sleep(intervalMs);
  }
}

function localDateTime(daysFromNow) {
  const d = new Date(Date.now() + daysFromNow * 86_400_000);
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T20:00`;
}

function eventFields(name, capacity, price, days = 31) {
  return { name, startsAt: localDateTime(days), venue: "Porão do Jazz", capacity: String(capacity), price };
}

async function createEvent(session, fields) {
  const result = await session.post("/api/organizer/events", fields);
  const match = /\/organizer\/events\/([^/?#]+)/.exec(result.location ?? "");
  return { ...result, id: match && match[1] !== "new" ? match[1] : null };
}

const publish = (session, id) => session.post(`/api/organizer/events/${id}/publish`, {});
const checkin = async (session, id, code) => (await session.post(`/api/organizer/events/${id}/checkin`, { code })).flash?.checkin?.message;

async function dashboard(session, id) {
  const { html } = await session.get(`/organizer/events/${id}`);
  const metrics = {};
  for (const match of html.matchAll(/data-metric="([a-z-]+)"[^>]*>([\s\S]*?)<\/div>/g)) {
    const dd = /<dd[^>]*>([\s\S]*?)<\/dd>/.exec(match[2]);
    metrics[match[1]] = dd ? text(dd[1]).trim() : null;
  }
  return metrics;
}

function sameDashboard(actual, expected) {
  return Object.entries(expected).every(([key, value]) => actual[key] === value);
}

async function expectDashboard(step, session, id, expected, timeoutMs = 0) {
  const actual = (await waitFor("dashboard", async () => {
    const metrics = await dashboard(session, id);
    return sameDashboard(metrics, expected) ? metrics : null;
  }, timeoutMs)) ?? (await dashboard(session, id));
  return check(step, sameDashboard(actual, expected), `painel ${JSON.stringify(expected)}`, `visto ${JSON.stringify(actual)}`);
}

async function myTicketStatus(session, code) {
  const { html } = await session.get("/my-tickets");
  const row = new RegExp(`data-ticket-code="${code}"[^>]*>([\\s\\S]*?)</tr>`).exec(html);
  return row ? text(row[1]) : null;
}

async function burst(step, session, label) {
  const created = await createEvent(session, eventFields(`Carga ${label} ${RUN}`, 5, "10,00"));
  await publish(session, created.id);
  const results = await Promise.all(Array.from({ length: 30 }, (_, i) => buy(created.id, "4000000000000001", `carga${i}-${RUN}@example.com`)));
  const counts = results.reduce((acc, r) => ({ ...acc, [r.status]: (acc[r.status] ?? 0) + 1 }), {});
  check(step, counts[202] === 5 && counts[409] === 25 && Object.keys(counts).length === 2, `${label}: 5×202 e 25×409`, JSON.stringify(counts));
  const soldOut = results.filter((r) => r.status === 409).every((r) => r.json?.error === "sold_out");
  check(step, soldOut, `${label}: todos os 409 com sold_out`);
  await expectDashboard(step, session, created.id, { confirmed: "5", available: "0" }, 10_000);
}

async function main() {
  log("0", `WEB=${WEB} API=${API} run=${RUN} rajadas=${BURST_ROUNDS}`);
  const health = await fetch(`${WEB}/api/health`).catch(() => null);
  if (!health?.ok) throw new Error(`product not reachable at ${WEB}`);

  const orgA = new Session("A");
  const orgB = new Session("B");
  const seedParticipant = new Session("participante");
  const visitor = new Session("visitante");
  await orgA.login("org.a@catraca.dev");
  await orgB.login("org.b@catraca.dev");
  await seedParticipant.login("participante@catraca.dev");

  if (BURST_ONLY) {
    for (let round = 1; round <= BURST_ROUNDS; round += 1) await burst("15", orgA, `rodada ${round}`);
    return finish();
  }

  // Passo 2
  const e1Name = `Jazz no Porão ${RUN}`;
  const e1Fields = eventFields(e1Name, 2, "100,00");
  const e1 = await createEvent(orgA, e1Fields);
  check("2", Boolean(e1.id), "A cria E1 em rascunho", `id=${e1.id}`);
  check("2", !(await visitor.get("/")).html.includes(e1Name), "vitrine deslogada não mostra o rascunho");
  check("2", !(await listed(e1.id)), "listagem da API não mostra o rascunho");

  // Passo 3
  const past = await createEvent(orgA, eventFields(`Ontem ${RUN}`, 2, "100,00", -1));
  check("3", !past.id && Boolean(past.flash?.errors?.startsAt), "data de ontem é rejeitada", past.flash?.errors?.startsAt);

  // Passo 4
  await publish(orgA, e1.id);
  check("4", (await visitor.get("/")).html.includes(e1Name), "E1 aparece na vitrine");
  const e1Listed = await listed(e1.id);
  check("4", e1Listed?.availableSeats === 2 && e1Listed?.priceCents === 10000, "E1 na API com availableSeats 2 e priceCents 10000", JSON.stringify(e1Listed));

  // Passo 5
  const newbie = new Session("novo participante");
  await newbie.post("/api/auth/signup", { name: "Participante Fluxo", email: `fluxo-${RUN}@example.com`, password: PASSWORD });
  check("5", newbie.cookies.has("catraca_session") && (await newbie.get("/my-tickets")).status === 200, "conta nova criada pela interface e logada");
  const storefrontBuy = await newbie.post(`/api/events/${e1.id}/purchases`, { cardNumber: "4000000000000001" });
  check("5", storefrontBuy.location?.includes("/my-tickets"), "compra na vitrine redireciona para Meus ingressos");
  const myHtml = (await newbie.get("/my-tickets")).html;
  const c1 = /data-ticket-code="([A-Z0-9]+)"/.exec(myHtml)?.[1];
  const firstStatus = c1 ? await myTicketStatus(newbie, c1) : null;
  check("5", Boolean(firstStatus?.includes(e1Name)) && Boolean(firstStatus?.includes("pendente") || firstStatus?.includes("confirmado")), "Meus ingressos mostra evento, status e código", `C1=${c1} ${firstStatus}`);
  const confirmedRow = await waitFor("C1", async () => ((await myTicketStatus(newbie, c1))?.includes("confirmado") ? true : null), 5_000);
  check("5", Boolean(confirmedRow), "C1 confirmado em até 5 s");

  // Passo 6
  const step6At = Date.now();
  const t2Buy = await buy(e1.id, "4000000000000004", "t2@example.com");
  check("6", t2Buy.status === 202 && t2Buy.json?.status === "pending", "compra API com 0004 → 202 pending", JSON.stringify(t2Buy.json));
  const t2 = t2Buy.json?.ticketId;
  const c2 = t2Buy.json?.code;
  check("6", (await listed(e1.id))?.availableSeats === 0, "E1 com availableSeats 0");

  // Passo 7
  const soldOut = await buy(e1.id, "4000000000000001");
  check("7", soldOut.status === 409 && soldOut.json?.error === "sold_out", "API responde 409 sold_out", JSON.stringify(soldOut));
  check("7", (await newbie.get(`/events/${e1.id}`)).html.includes("Ingressos esgotados"), "vitrine exibe Ingressos esgotados");
  check("7", Date.now() - step6At < 30_000, "passo 7 antes de 30 s do passo 6");

  // Passo 8
  await sleep(Math.max(0, 45_000 - (Date.now() - step6At)));
  check("8", (await ticket(t2))?.status === "declined", "T2 declined após 45 s");
  check("8", (await listed(e1.id))?.availableSeats === 1, "E1 volta a availableSeats 1");
  const t3 = (await buy(e1.id, "4000000000000001")).json?.ticketId;
  check("8", Boolean(await waitFor("T3", async () => (await ticket(t3))?.status === "confirmed", 5_000)), "T3 confirmed em até 5 s");

  // Passo 9
  const shrink = await orgA.post(`/api/organizer/events/${e1.id}`, { ...e1Fields, capacity: "1" });
  check("9", Boolean(shrink.flash?.errors?.capacity), "reduzir lotação para 1 é rejeitado", shrink.flash?.errors?.capacity);
  const grow = await orgA.post(`/api/organizer/events/${e1.id}`, { ...e1Fields, capacity: "3", price: "150,00" });
  check("9", Boolean(grow.flash?.notice) && !grow.flash?.errors?.capacity, "preço 150,00 e lotação 3 aceitos", grow.flash?.notice);
  const t4 = (await buy(e1.id, "4000000000000001")).json?.ticketId;
  check("9", Boolean(await waitFor("T4", async () => (await ticket(t4))?.status === "confirmed", 5_000)), "T4 confirmed");
  await expectDashboard("9", orgA, e1.id, { confirmed: "3", pending: "0", "checked-in": "0", available: "0", revenue: "R$ 350,00", refunded: "0" });

  // Passo 10
  check("10", (await checkin(orgA, e1.id, c1)) === "Entrada liberada", "C1 → Entrada liberada");
  check("10", (await checkin(orgA, e1.id, c1)) === "Ingresso já utilizado", "C1 de novo → Ingresso já utilizado");
  check("10", (await checkin(orgA, e1.id, c2)) === "Ingresso não confirmado", "C2 → Ingresso não confirmado");
  check("10", (await checkin(orgA, e1.id, "ZZZZZZZZ")) === "Ingresso inválido para este evento", "ZZZZZZZZ → Ingresso inválido para este evento");
  await expectDashboard("10", orgA, e1.id, { "checked-in": "1" });
  const e1Page = `/organizer/events/${e1.id}`;

  // Passo 11
  check("11", !(await orgB.get("/organizer")).html.includes(e1Name), "B não vê E1 na lista");
  check("11", !(await orgB.get(e1Page)).html.includes(e1Name), "B não vê dados de E1 pelo endereço direto");
  const e2 = await createEvent(orgB, eventFields(`Evento B ${RUN}`, 1, "20,00"));
  await publish(orgB, e2.id);
  const e2Listed = await listed(e2.id);
  check("11", e2Listed?.priceCents === 2000, "E2 de B na listagem da API");
  const c3 = (await buy(e2.id, "4000000000000001")).json?.code;
  for (const [who, session] of [["participante da seed", seedParticipant], ["visitante", visitor]]) {
    const page = await session.get(e1Page);
    check("11", !page.html.includes(e1Name) && !page.html.includes('data-metric'), `${who} não vê dados de E1`, `HTTP ${page.status}`);
  }
  check("11", (await checkin(orgA, e1.id, c3)) === "Ingresso inválido para este evento", "C3 no check-in de E1 → Ingresso inválido para este evento");

  // Passo 12
  const e3Name = `Cancelável ${RUN}`;
  const e3Fields = eventFields(e3Name, 5, "50,00");
  const e3 = await createEvent(orgA, e3Fields);
  await publish(orgA, e3.id);
  const t5At = Date.now();
  const t5 = (await buy(e3.id, "4000000000000003")).json?.ticketId;
  const t6Buy = (await buy(e3.id, "4000000000000001")).json;
  const t6 = t6Buy?.ticketId;
  const c6 = t6Buy?.code;
  check("12", Boolean(await waitFor("T6", async () => (await ticket(t6))?.status === "confirmed", 6_000)), "T6 confirmed");
  const cancel = await orgA.post(`/api/organizer/events/${e3.id}/cancel`, { confirm: "yes" });
  check("12", Date.now() - t5At < 30_000, "cancelado antes de 30 s da compra de T5", cancel.flash?.notice);

  // Passo 13
  check("13", !(await visitor.get("/")).html.includes(e3Name), "E3 sai da vitrine");
  check("13", !(await listed(e3.id)), "E3 sai da listagem da API");
  const afterCancel = await buy(e3.id, "4000000000000001");
  check("13", afterCancel.status === 404 && afterCancel.json?.error === "event_not_available", "compra de E3 → 404 event_not_available");
  const settled = await waitFor("E3 tickets", async () => {
    const [s5, s6] = [(await ticket(t5))?.status, (await ticket(t6))?.status];
    return s5 === "cancelled" && s6 === "refunded" ? true : null;
  }, 10_000);
  check("13", Boolean(settled), "em até 10 s: T6 refunded e T5 cancelled");
  const edit = await orgA.post(`/api/organizer/events/${e3.id}`, { ...e3Fields, name: `${e3Name} editado` });
  check("13", edit.flash?.errors?.form === "Evento cancelado não pode ser alterado", "página de gestão de E3 não permite editar", edit.flash?.errors?.form);

  // Passo 14
  await sleep(Math.max(0, 45_000 - (Date.now() - t5At)));
  check("14", (await ticket(t5))?.status === "cancelled", "T5 continua cancelled após 45 s");
  const c6Result = await checkin(orgA, e3.id, c6);
  const e3Page = (await orgA.get(`/organizer/events/${e3.id}`)).html;
  check("14", c6Result === "Evento cancelado" || text(e3Page).includes("Evento cancelado"), "C6 no check-in de E3 → Evento cancelado", c6Result ?? "mensagem no lugar do campo");
  await expectDashboard("14", orgA, e3.id, { confirmed: "0", pending: "0", "checked-in": "0", available: "0", revenue: "R$ 0,00", refunded: "1" });

  // Passo 15
  for (let round = 1; round <= BURST_ROUNDS; round += 1) await burst("15", orgA, `E${3 + round}`);

  // Passo 16
  const routes = [
    ["GET /api/partner/events", "GET", "/api/partner/events", undefined],
    ["POST /api/partner/events/{id}/purchases", "POST", `/api/partner/events/${e1.id}/purchases`, { buyerEmail: "x@example.com", cardNumber: "4000000000000001" }],
    ["GET /api/partner/tickets/{id}", "GET", `/api/partner/tickets/${t3}`, undefined],
  ];
  for (const [label, method, path, body] of routes) {
    for (const key of [null, "chave-errada"]) {
      const result = await partner(method, path, body, key);
      check("16", result.status === 401 && result.json?.error === "unauthorized", `${label} ${key ? "chave errada" : "sem chave"} → 401`);
    }
  }
  const invalid = await partner("POST", `/api/partner/events/${e1.id}/purchases`, { buyerEmail: "x@example.com", cardNumber: "123" });
  check("16", invalid.status === 422 && invalid.json?.error === "invalid_request", "cardNumber 123 → 422 invalid_request");
  const missing = await partner("GET", "/api/partner/tickets/tkt_inexistente");
  check("16", missing.status === 404 && missing.json?.error === "ticket_not_found", "ticket inexistente → 404 ticket_not_found");

  finish();
}

function finish() {
  log("=", failures === 0 ? "fluxo OK: todos os passos passaram" : `${failures} verificação(ões) falharam`);
  process.exitCode = failures === 0 ? 0 : 1;
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 2;
});
