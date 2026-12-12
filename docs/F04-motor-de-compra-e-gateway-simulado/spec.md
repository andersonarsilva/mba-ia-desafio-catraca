# Spec: Motor de compra e gateway simulado

## 1. Technical Overview

**What:** núcleo de vendas do Catraca:
- operação de compra de um ingresso por canal (`storefront` ou `partner`), que trava o evento, conta as vagas ocupadas na mesma transação e cria o ingresso `pending` com código único e preço vigente;
- gateway de pagamento simulado, com resposta agendada pelo final do cartão e persistida em `payment_attempts`;
- worker em processo que aplica as respostas vencidas com transição condicional (`WHERE status = 'pending'`), inclusive depois de um reinício;
- cálculo de vagas ocupadas e disponíveis;
- substituição do ponto de extensão de lotação da F03 pela contagem real;
- CLI de diagnóstico (`./scripts/catraca.sh`) para exercer a operação sem interface.

**Why:** as regras R03 (lotação e preço), R05, R06, R07, R08, R09 (código) e a parte de R11 que trata da resposta tardia do gateway vivem aqui. A vitrine (F05), a API de parceiros (F06), o check-in (F07), o cancelamento (F08) e o painel (F09) só consomem esta operação; nenhum deles reimplementa lotação nem transição de status.

**Scope:**

**Included:**
- Tabelas `tickets` e `payment_attempts`, enums de status, canal e resultado do pagamento
- `purchaseTicket` com validação, trava `SELECT … FOR UPDATE` no evento e contagem de vagas na mesma transação
- `getSeatAvailability(eventId)` e `countOccupiedSeats(tx, eventId)` (substitui a implementação da F03)
- Gateway simulado: tabela de finais, sorteio do atraso dentro da faixa, multiplicado por `GATEWAY_DELAY_SCALE`
- Worker de respostas iniciado em `src/instrumentation.ts`, com `FOR UPDATE SKIP LOCKED`, reprocessamento em caso de falha e retomada após reinício
- `applyGatewayResult` e `transitionPendingTickets` (transição condicional usada também pela F08)
- CLI `./scripts/catraca.sh` com os subcomandos `purchase`, `seats` e `ticket`, executada dentro do container `app`
- Teste de integração de concorrência: 10 rodadas de 30 compras simultâneas em eventos novos com lotação 5
- Mensagem da F03 de lotação abaixo das vagas ocupadas passa a disparar de fato

**Input contracts (Consumes):**
- F03: evento — `id`, `status`, `capacity`, `priceCents`, `organizerId`; `isEventOnSale`; edição com `countOccupiedSeats(tx, eventId)` dentro da transação que trava o evento
- F02: `users.id` do participante comprador (canal `storefront`)

**Output contracts (Provides):**
- `purchaseTicket({ eventId, channel, buyer, cardNumber })` → `{ ok: true, ticket }` ou `{ ok: false, error: "invalid_request" | "event_not_available" | "sold_out" }` (consumido por F05, F06)
- Ingresso — `id` (`tkt_*`), `code`, `eventId`, `status`, `priceCents`, `channel`, `buyerUserId`, `buyerEmail`, `checkedInAt` (consumido por F05, F06, F07, F08, F09)
- `getSeatAvailability(eventId)` → `{ capacity, occupied, available }` (consumido por F05, F06, F09)
- `transitionPendingTickets(tx, ticketIds, to)` e a garantia de que respostas do gateway só alteram ingressos `pending` (consumido por F08)

**Excluded:**
- Telas de compra (F05) e rotas da API de parceiros (F06)
- Check-in (F07), cancelamento de evento e estorno (F08), painel (F09)
- Gateway real, captura de dados de cartão além dos 4 últimos dígitos

## 2. Architecture Impact

| Componente | Caminho | Mudança |
|---|---|---|
| Schema Prisma | `prisma/schema.prisma` | enums `TicketStatus`, `SalesChannel`, `PaymentOutcome`; modelos `Ticket` e `PaymentAttempt` |
| Migration | `prisma/migrations/<ts>_tickets/migration.sql` | tabelas, checks e índices |
| Identificadores | `src/server/tickets/ids.ts` | `tkt_` + 20 base32; código de 8 caracteres `A–Z0–9` |
| Vagas | `src/server/tickets/seats.ts` | `countOccupiedSeats`, `getSeatAvailability` |
| Extensão da F03 | `src/server/events/occupancy.ts` | passa a delegar para `src/server/tickets/seats.ts` |
| Compra | `src/server/tickets/purchase.ts` | `purchaseTicket` |
| Validação | `src/server/tickets/validation.ts` | cartão (16 dígitos), e-mail do comprador |
| Gateway | `src/server/gateway/simulated.ts` | tabela de finais → resultado e faixa de atraso |
| Worker | `src/server/gateway/worker.ts` | ciclo de processamento, início e parada |
| Transição | `src/server/tickets/transitions.ts` | `applyGatewayResult`, `transitionPendingTickets` |
| Boot | `src/instrumentation.ts` | inicia o worker no runtime Node |
| CLI | `src/cli/catraca.ts`, `scripts/catraca.sh` | subcomandos `purchase`, `seats`, `ticket` |
| Build | `tsconfig.seed.json` (ou `tsconfig.cli.json`), `Dockerfile` | compila a CLI para `dist/` junto com a seed |

## 3. Technical Decisions

| Decisão | Escolha | Alternativas | Motivo |
|---|---|---|---|
| Lotação sob concorrência | Transação com `SELECT id, status, capacity, price_cents FROM events WHERE id = $1 FOR UPDATE`, depois `COUNT(*)` de `pending` + `confirmed`, depois `INSERT` | Contador desnormalizado; `SERIALIZABLE` com retry; lock consultivo | Regra do AGENTS.md (R07); serializa compras do mesmo evento sem afetar outros eventos |
| Validação do cartão | `^\d{16}$` antes de abrir a transação | Luhn | O brief exige só 16 dígitos; nada é criado em caso de erro |
| Ordem dos erros | `invalid_request` → `event_not_available` → `sold_out` | — | Mesma ordem do contrato fixo da API de parceiros |
| Evento disponível | `status = 'published'` (via `isEventOnSale`) e existência; inexistente, `draft` ou `cancelled` → `event_not_available` | Checar data passada | R02 |
| Código do ingresso | 8 caracteres de `A–Z0–9` com `crypto.randomInt`; índice único; até 5 tentativas em caso de colisão (`P2002`) | Sequencial | R09; imprevisível |
| Preço | `tickets.price_cents` copia `events.price_cents` lido na mesma transação travada | Join no relatório | R03/R12: preço vigente no momento da compra |
| Dados do cartão | Só `card_last4` em `payment_attempts`; o número completo nunca é gravado nem logado | Guardar número | Segurança |
| Resposta agendada | `payment_attempts.respond_at = now() + atraso × GATEWAY_DELAY_SCALE`, com o atraso sorteado na faixa do final | `setTimeout` em memória | Sobrevive a reinício (AC-F04-12) |
| Worker | `setInterval` de 500 ms no processo Next (runtime Node), uma execução por vez; cada ciclo processa até 50 tentativas vencidas com `FOR UPDATE SKIP LOCKED` | Container separado; fila externa | Simples, sem infraestrutura nova; `SKIP LOCKED` permite mais de uma instância |
| Aplicação do resultado | `UPDATE tickets SET status = $novo WHERE id = $1 AND status = 'pending'` e `processed_at = now()` na tentativa, na mesma transação | Ler e depois gravar | R08/R11: ingresso cancelado ou estornado nunca muda |
| Falha no processamento | A transação é desfeita, `attempts` incrementa em uma transação separada, `last_error` guarda a mensagem; a tentativa volta no próximo ciclo | Descartar | Error Handling do PRD |
| Exercer sem interface | CLI dentro do container (`docker compose exec -T app node dist/src/cli/catraca.js …`) via `./scripts/catraca.sh` | Rota HTTP interna | Não expõe superfície nova no produto; mesma operação que F05 e F06 usam |
| Compra concorrente na CLI | `purchase --concurrent N` dispara N chamadas simultâneas de `purchaseTicket`, cada uma em sua transação, e imprime a contagem | Script de shell com `&` | Reproduz R07 de forma observável |

**Assumptions:**
- Decisões aplicadas sem entrevista, por instrução do usuário de seguir o fluxo completo; todas seguem as recomendações acima e podem ser revistas.
- O e-mail do comprador é obrigatório no canal `partner` e, no canal `storefront`, é o e-mail da conta do participante.
- Atrasos sorteados com distribuição uniforme em `[2, 5]` s e `[30, 40]` s; com `GATEWAY_DELAY_SCALE=1` o comportamento é o do brief.
- O worker não roda durante o `next build` nem nos testes unitários; nos testes de integração ele é acionado chamando o ciclo diretamente.

## 4. Component Overview

**`purchase.ts` — `purchaseTicket(input, db = getDb())`**
1. Valida `cardNumber` e, no canal `partner`, `buyerEmail` (formato de e-mail, até 254, normalizado). Erro → `invalid_request`.
2. Abre a transação; trava o evento com `FOR UPDATE`. Ausente ou não à venda → `event_not_available`.
3. Conta as vagas ocupadas (`pending` + `confirmed`) do evento. `ocupadas >= capacity` → `sold_out`.
4. Cria o ingresso `pending` com `id`, `code`, `price_cents` do evento, canal e comprador.
5. Cria a tentativa de pagamento com `card_last4`, `outcome` e `respond_at` do gateway simulado.
6. Confirma a transação e devolve o ingresso. Nenhuma espera pelo gateway.

**`simulated.ts` — `simulateGateway(cardNumber, now, scale)`** → `{ outcome: "approved" | "declined", respondAt }`:

| Final | Resultado | Atraso |
|---|---|---|
| `0001` | approved | 2–5 s |
| `0002` | declined | 2–5 s |
| `0003` | approved | 30–40 s |
| `0004` | declined | 30–40 s |
| outro | declined | 2–5 s |

**`worker.ts`**
- `runGatewayCycle(db, now)` → seleciona até 50 tentativas com `processed_at IS NULL AND respond_at <= now` usando `FOR UPDATE SKIP LOCKED`; para cada uma chama `applyGatewayResult` e marca `processed_at`. Devolve `{ processed, failed }`.
- `startGatewayWorker()` → idempotente; agenda o ciclo a cada 500 ms, sem sobreposição; loga em JSON (`component: "gateway"`).

**`transitions.ts`**
- `applyGatewayResult(tx, ticketId, outcome)` → `approved` vira `confirmed`, `declined` vira `declined`, sempre com `WHERE status = 'pending'`; devolve se alterou.
- `transitionPendingTickets(tx, ticketIds, to)` → transição em lote condicional a `pending` (usada pela F08 para `cancelled`).

**`seats.ts`**
- `countOccupiedSeats(tx, eventId)` → `COUNT(*) WHERE event_id = $1 AND status IN ('pending', 'confirmed')`.
- `getSeatAvailability(eventId)` → `{ capacity, occupied, available }`; `available = max(capacity − occupied, 0)` e `0` quando o evento está `cancelled`.

**CLI `./scripts/catraca.sh`** (exige o container `app` em execução; imprime uma linha JSON):
- `purchase --event <id> --card <16 dígitos> (--user <e-mail do participante> | --buyer-email <e-mail>) [--concurrent <N>]`
  - simples: `{"ok":true,"ticketId":"tkt_…","code":"K7Q2M9XA","status":"pending","priceCents":10000,"elapsedMs":42}` ou `{"ok":false,"error":"sold_out"}`; código de saída 0 no sucesso, 3 em erro de domínio, 2 em uso inválido
  - `--concurrent N`: `{"requested":30,"created":5,"sold_out":25,"other":0}`
- `seats <eventId>` → `{"eventId":"evt_…","capacity":5,"occupied":2,"available":3}`
- `ticket <ticketId>` → `{"ticketId":"tkt_…","code":"…","status":"confirmed","priceCents":10000,"channel":"partner"}`

## 5. API Contracts

Não há rota HTTP nova. A operação é exposta como módulo de servidor (`src/server/tickets/purchase.ts`) e pela CLI de diagnóstico.

Exemplo de uso da CLI:

```text
$ ./scripts/catraca.sh purchase --event evt_x7k2m9q4r1t8w3y5z6ab --card 4000000000000001 --buyer-email ana@example.com
{"ok":true,"ticketId":"tkt_m3k9q2x7w4r8t1y5z6ab","code":"K7Q2M9XA","status":"pending","priceCents":10000,"elapsedMs":38}

$ ./scripts/catraca.sh purchase --event evt_x7k2m9q4r1t8w3y5z6ab --card 4000000000000001 --buyer-email ana@example.com --concurrent 30
{"requested":30,"created":5,"sold_out":25,"other":0}
```

## 6. Data Model

```sql
CREATE TYPE "ticket_status" AS ENUM ('pending', 'confirmed', 'declined', 'cancelled', 'refunded');
CREATE TYPE "sales_channel" AS ENUM ('storefront', 'partner');
CREATE TYPE "payment_outcome" AS ENUM ('approved', 'declined');

CREATE TABLE "tickets" (
  "id"             VARCHAR(24) PRIMARY KEY,
  "code"           CHAR(8) NOT NULL,
  "event_id"       VARCHAR(24) NOT NULL REFERENCES "events"("id") ON DELETE RESTRICT,
  "status"         "ticket_status" NOT NULL DEFAULT 'pending',
  "price_cents"    INTEGER NOT NULL CHECK ("price_cents" > 0),
  "channel"        "sales_channel" NOT NULL,
  "buyer_user_id"  TEXT REFERENCES "users"("id") ON DELETE RESTRICT,
  "buyer_email"    VARCHAR(254) NOT NULL,
  "checked_in_at"  TIMESTAMPTZ(6),
  "created_at"     TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"     TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CHECK ("code" ~ '^[A-Z0-9]{8}$'),
  CHECK ("channel" = 'partner' OR "buyer_user_id" IS NOT NULL)
);
CREATE UNIQUE INDEX "tickets_code_key" ON "tickets"("code");
CREATE INDEX "tickets_event_id_status_idx" ON "tickets"("event_id", "status");
CREATE INDEX "tickets_buyer_user_id_idx" ON "tickets"("buyer_user_id");

CREATE TABLE "payment_attempts" (
  "id"            TEXT PRIMARY KEY,
  "ticket_id"     VARCHAR(24) NOT NULL UNIQUE REFERENCES "tickets"("id") ON DELETE CASCADE,
  "card_last4"    CHAR(4) NOT NULL,
  "outcome"       "payment_outcome" NOT NULL,
  "respond_at"    TIMESTAMPTZ(6) NOT NULL,
  "processed_at"  TIMESTAMPTZ(6),
  "attempts"      INTEGER NOT NULL DEFAULT 0,
  "last_error"    TEXT,
  "created_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE INDEX "payment_attempts_due_idx" ON "payment_attempts"("respond_at") WHERE "processed_at" IS NULL;
```

## 7. Testing Strategy

| Test File | Test Type | Target | Coverage Goal |
|---|---|---|---|
| `__tests__/server/gateway/simulated.test.ts` | Unit | tabela de finais e faixas | 100% |
| `__tests__/server/tickets/ids.test.ts` | Unit | formatos de id e código | 100% |
| `__tests__/server/tickets/validation.test.ts` | Unit | cartão e e-mail | 100% |
| `__tests__/server/tickets/purchase.int.test.ts` | Integration | compra contra `db-test` | 90% |
| `__tests__/server/tickets/purchase-concurrency.int.test.ts` | Integration | R07 sob concorrência | — |
| `__tests__/server/gateway/worker.int.test.ts` | Integration | ciclo do worker | 90% |
| `__tests__/server/tickets/seats.int.test.ts` | Integration | vagas | 90% |
| `__tests__/server/events/repository.int.test.ts` | Integration | lotação real na edição (estende o da F03) | — |

**`simulated.test.ts`**: cada final devolve o resultado e a faixa certos; `scale = 0.01` reduz o atraso proporcionalmente.

**`purchase.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `creates pending ticket with price snapshot` | evento publicado com vaga | `pending`; código `^[A-Z0-9]{8}$`; `price_cents` do evento; tentativa com `card_last4` |
| `rejects invalid card before creating` | 15 e 17 dígitos, letras | `invalid_request`; contagem de `tickets` inalterada |
| `rejects unavailable events` | inexistente, `draft`, `cancelled` | `event_not_available` |
| `returns sold_out when full` | lotação 1 já ocupada | `sold_out`; nenhum ingresso novo |
| `keeps old price after price change` | compra, muda preço, compra | 10000 e 15000 |

**`purchase-concurrency.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `never oversells under 30 concurrent purchases` | 10 rodadas, cada uma com evento novo de lotação 5 e 30 chamadas simultâneas | por rodada: exatamente 5 sucessos, 25 `sold_out`, 5 linhas em `tickets` |

**`worker.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `confirms approved and declines declined` | tentativas vencidas | `confirmed` e `declined`; `processed_at` preenchido |
| `ignores attempts not yet due` | `respond_at` futuro | nada muda |
| `never changes non-pending tickets` | ingresso `cancelled` e `refunded` com tentativa vencida | status inalterado; tentativa marcada processada |
| `retries after failure` | falha simulada no primeiro ciclo | `attempts = 1`, `last_error` preenchido; segundo ciclo aplica |
| `processes overdue attempts after restart` | tentativa vencida antes do início do worker | aplicada no primeiro ciclo |

**`seats.int.test.ts`**: `pending` e `confirmed` contam; `declined`, `cancelled` e `refunded` não; evento cancelado tem `available = 0`.

**Repositório de eventos (extensão):** lotação menor que as vagas ocupadas é rejeitada com o número de ocupadas; igual é aceita.
