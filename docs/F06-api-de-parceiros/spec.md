# Spec: API de parceiros

## 1. Technical Overview

**What:** a API HTTP de contrato fixo usada por sistemas parceiros, na mesma origem da aplicação:
- `GET /api/partner/events` — eventos à venda (publicados e não cancelados) com `availableSeats` conforme R05;
- `POST /api/partner/events/{eventId}/purchases` — compra de um ingresso pelo canal `partner`, delegada ao motor de compra da F04;
- `GET /api/partner/tickets/{ticketId}` — consulta de um ingresso de qualquer canal;
- autenticação por `X-Api-Key` com comparação em tempo constante, verificada antes de qualquer outra coisa nas três rotas.

**Why:** o brief fixa campos, status HTTP e códigos de erro porque a avaliação conversa com a API pela linha de comando. Esta feature é uma camada fina de transporte: validação do corpo, mapeamento de erros e serialização. Lotação (R05/R07), transição de status (R08/R11) e preço vigente (R03) continuam exclusivamente na F04, de modo que vitrine e API compartilham o mesmo núcleo.

**Scope:**

**Included:**
- Verificação da chave de parceiro (`PARTNER_API_KEY`, já validada no boot pela F01) com `crypto.timingSafeEqual` sobre digests SHA-256
- Respostas JSON padronizadas (`Content-Type: application/json`, `Cache-Control: no-store`) e erros `{"error": "<code>"}`
- Leitura e validação do corpo da compra (JSON objeto com `buyerEmail` e `cardNumber` strings), com ordem de erros 401 → 422 → 404 → 409
- Listagem de eventos à venda com cálculo de vagas em lote (uma consulta agregada, sem N+1)
- Serialização de `startsAt` em ISO 8601 com o offset de `APP_TIMEZONE` (`2026-12-05T21:00:00-03:00`)
- Consulta de ingresso com `checkedIn` derivado de `checked_in_at`
- Teste de integração de concorrência pela rota: duas rodadas de 30 compras simultâneas em eventos novos de lotação 5
- Documentação da API no README

**Input contracts (Consumes):**
- F03: evento — `id` (`evt_*`), `name`, `startsAt`, `priceCents`, `capacity`, `status`; `isEventOnSale(event)`; `isEventId(value)`; `localDateTimeToUtc`/`utcToLocalDateTime` em `src/server/events/local-datetime.ts`
- F04: `purchaseTicket({ eventId, channel: "partner", buyer: { email }, cardNumber })` → `{ ok: true, ticket }` ou `{ ok: false, error: "invalid_request" | "event_not_available" | "sold_out" }`; ingresso (`id` `tkt_*`, `code`, `eventId`, `status`, `checkedInAt`); `getSeatAvailability`/`countOccupiedSeats` e o conjunto de status que ocupam vaga
- F01: `getEnv().PARTNER_API_KEY` (default `catraca-partner-dev-key`), `getDb()`

**Output contracts (Provides):**
- Listagem de eventos à venda e rota de compra do canal parceiro, cujo comportamento para evento cancelado (`404 event_not_available` e ausência na lista) a F08 consome
- Ingressos vendidos pelo canal `partner` (`channel = 'partner'`, `buyer_user_id` nulo, `buyer_email` normalizado), consumidos pelo painel da F09

**Excluded:**
- Regras de lotação, gateway e transição de status (F04)
- Cancelamento de evento (F08) e check-in (F07); aqui só se leem os estados que elas produzem
- Paginação, filtros, webhooks, rate limiting e múltiplas chaves de parceiro
- Vínculo de compras da API a contas de participante

## 2. Architecture Impact

| Componente | Caminho | Mudança |
|---|---|---|
| Chave de parceiro | `src/server/partner/api-key.ts` | `isValidPartnerKey(header)` em tempo constante |
| Respostas | `src/server/partner/responses.ts` | `partnerJson(body, status)`, `partnerError(code, status)`, tabela de códigos |
| Envoltório das rotas | `src/server/partner/handler.ts` | `withPartnerAuth(handler)`: 401 antes de tudo, captura de erro inesperado (500 `internal_error`), log JSON |
| Corpo da compra | `src/server/partner/purchase-body.ts` | `parsePurchaseBody(request)` → `{ buyerEmail, cardNumber }` ou `invalid_request` |
| Listagem | `src/server/partner/events.ts` | `listEventsOnSale()` com `availableSeats` em lote |
| Ingresso | `src/server/partner/tickets.ts` | `findPartnerTicket(ticketId)` → DTO da API |
| Log | `src/server/partner/partner-log.ts` | log estruturado `component: "partner"`, sem chave, cartão ou e-mail |
| Vagas em lote | `src/server/tickets/seats.ts` (F04) | nova `listSeatAvailability(eventIds)` com a mesma definição de vagas ocupadas |
| Data com offset | `src/server/events/local-datetime.ts` (F03) | nova `utcToOffsetIso(instant, timeZone)` |
| Rotas | `src/app/api/partner/events/route.ts`, `src/app/api/partner/events/[eventId]/purchases/route.ts`, `src/app/api/partner/tickets/[ticketId]/route.ts` | `GET`, `POST`, `GET` com `dynamic = "force-dynamic"` |
| Documentação | `README.md` | seção "API de parceiros" com exemplos `curl` |

```mermaid
graph TD
  P[Parceiro via curl] --> R1["GET /api/partner/events"]
  P --> R2["POST /api/partner/events/{eventId}/purchases"]
  P --> R3["GET /api/partner/tickets/{ticketId}"]
  R1 --> W["withPartnerAuth (X-Api-Key)"]
  R2 --> W
  R3 --> W
  W --> L["partner/events.ts"]
  W --> B["partner/purchase-body.ts"]
  W --> T["partner/tickets.ts"]
  B --> PT["purchaseTicket (F04)"]
  L --> S["listSeatAvailability (F04 seats.ts)"]
  L --> O["utcToOffsetIso (F03 local-datetime.ts)"]
  PT --> DB[(PostgreSQL)]
  S --> DB
  T --> DB
```

## 3. Technical Decisions

| Decisão | Escolha | Alternativas | Motivo |
|---|---|---|---|
| Comparação da chave | `timingSafeEqual(sha256(recebida), sha256(esperada))`; cabeçalho ausente ou vazio → 401 sem comparar | `===`; `timingSafeEqual` direto nos bytes | Tempo constante e independente do tamanho (digests sempre com 32 bytes); evita vazar prefixo ou comprimento |
| Ponto da autenticação | Envoltório `withPartnerAuth` em cada route handler, antes de ler corpo ou parâmetros | `src/proxy.ts` | O proxy atual é só para páginas com flash; o envoltório mantém a ordem 401 → 422 → 404 → 409 explícita e testável por rota |
| Validação do corpo | `request.text()` (até 16 KiB) → `JSON.parse` → zod `{ buyerEmail: string, cardNumber: string }` com campos extras ignorados; qualquer falha → `422 invalid_request` | Confiar só na F04 | Corpo malformado, não objeto, campo ausente ou de outro tipo precisa virar 422 antes de olhar o evento |
| Formato de e-mail e cartão | Delegado a `purchaseTicket`, que valida antes de abrir a transação e devolve `invalid_request` | Revalidar na F06 | Uma única fonte de verdade para R06; a ordem dos erros da F04 é a mesma do contrato fixo |
| Id de evento malformado | Corpo válido + `!isEventId(eventId)` → `404 event_not_available` sem consultar o banco | Repassar ao banco | Evita consulta inútil e mantém a ordem (o corpo é validado primeiro) |
| Id de ingresso malformado | `!isTicketId(ticketId)` → `404 ticket_not_found` sem consultar o banco | Repassar ao banco | Mesmo motivo; ids são strings opacas para o parceiro |
| Vagas na listagem | Uma consulta: eventos `published` + `groupBy` de ingressos `pending`/`confirmed` por evento; `availableSeats = max(capacity − ocupadas, 0)` exposto por `listSeatAvailability` no módulo de vagas da F04 | `getSeatAvailability` por evento (N+1) | Mantém a definição de R05 no módulo da F04 e responde em uma ida ao banco |
| Ordenação da listagem | `starts_at` crescente, depois `created_at` | Sem ordem | Determinística; igual à lista do organizador |
| `startsAt` | `utcToOffsetIso(startsAt, APP_TIMEZONE)` → `YYYY-MM-DDTHH:mm:ss±HH:MM`, offset calculado para o instante (sem dependência nova) | `toISOString()` (UTC, `Z`) | O exemplo do contrato fixo usa `-03:00` |
| Compra concorrente | 30 requisições simultâneas chegam a `purchaseTicket`, que trava o evento com `FOR UPDATE`; se o pool do Prisma ou o `maxWait`/`timeout` da transação interativa produzir erro em vez de 202/409, os parâmetros da transação de compra (F04) ou `connection_limit` na `DATABASE_URL` do Compose são ajustados | Fila em memória na rota | R07 continua sendo garantida no banco; a rota não pode transformar espera de lock em 500 |
| Erro inesperado | `500 {"error":"internal_error"}` com log JSON (`level: "error"`, `route`, `errorName`) | Deixar o Next responder HTML | Resposta sempre JSON; o contrato fixo não define 500 e ele só aparece em falha real |
| Cabeçalhos | `Content-Type: application/json` e `Cache-Control: no-store` em todas as respostas, inclusive erros | Padrão do Next | Listagem e status de ingresso mudam a cada segundo |
| Logs | JSON com `component: "partner"`, `route`, `status`, `eventId`/`ticketId` quando houver; nunca chave, cartão ou e-mail | Sem log | Convenção de logs estruturados do projeto; PII fora do log |

**Assumptions:**
- Decisões aplicadas sem entrevista (Auto-Accept Policy), porque o usuário pediu para executar o fluxo completo sem pausas; todas seguem as recomendações acima e podem ser revistas.
- Quality gate único detectado e incluído automaticamente: `./scripts/gates.sh` (regra do projeto).
- Superfície do contrato: apenas `## HTTP API` (a feature só expõe rotas HTTP); preparação de estado usa as rotas da F03, a CLI da F04 e SQL, todas dentro do fecho de dependências (F03, F04).
- A comparação da chave é sensível a maiúsculas e exata; não há trim além do que o próprio HTTP faz nos valores de cabeçalho.
- `cardNumber` precisa ser string; número JSON (`4000000000000001` sem aspas) é `422 invalid_request`. `buyerEmail` é normalizado pela F04 (trim e minúsculas).
- `Content-Type` da requisição não é exigido; o corpo é interpretado como JSON em qualquer caso. Corpo acima de 16 KiB é `422`.
- A listagem não filtra eventos com data já passada: R02 só exige publicado e não cancelado, e a F04 também não bloqueia compra por data (o fluxo usa datas futuras).
- Evento esgotado continua na listagem com `availableSeats: 0` (o fluxo do avaliador, passo 6, espera isso).
- Métodos não definidos (ex.: `DELETE`) recebem o `405` padrão do Next; o contrato fixo só cobre os três métodos definidos.
- Enquanto F07 e F08 não existem, `checked_in_at`, eventos `cancelled` e ingressos `cancelled`/`refunded` são preparados por SQL no contrato; o código da F06 apenas lê esses estados.
- Se `isTicketId` não for exportado por `src/server/tickets/ids.ts` (F04), ele é adicionado lá com o formato `tkt_` + 20 base32 já definido pela F04.

## 4. Component Overview

**`api-key.ts` — `isValidPartnerKey(header: string | null, expected = getEnv().PARTNER_API_KEY): boolean`**
- `null` ou string vazia → `false`.
- Calcula `sha256` dos dois valores e compara com `timingSafeEqual`.

**`responses.ts`**
- `PartnerErrorCode = "unauthorized" | "invalid_request" | "event_not_available" | "sold_out" | "ticket_not_found" | "internal_error"`.
- `PARTNER_ERROR_STATUS`: `unauthorized` 401, `invalid_request` 422, `event_not_available` 404, `sold_out` 409, `ticket_not_found` 404, `internal_error` 500.
- `partnerJson(body, status)` e `partnerError(code)` com os cabeçalhos da decisão.

**`handler.ts` — `withPartnerAuth(route, handler)`**
1. `isValidPartnerKey(request.headers.get("x-api-key"))` falso → `partnerError("unauthorized")`.
2. Executa o handler; exceção → log e `partnerError("internal_error")`.
3. Loga `{ component: "partner", route, status }`.

**`purchase-body.ts` — `parsePurchaseBody(request)`** → `{ ok: true, body: { buyerEmail, cardNumber } }` ou `{ ok: false }`:
- corpo vazio, acima de 16 KiB, JSON inválido, não objeto (array, string, `null`), campo ausente ou não string → `{ ok: false }`.

**`events.ts` — `listEventsOnSale(db = getDb())`** → `PartnerEvent[]`:
- `events` com `status = 'published'`, ordenados; `listSeatAvailability(ids)`; mapeia para `{ id, name, startsAt: utcToOffsetIso(...), priceCents, availableSeats }` nessa ordem de chaves.

**`tickets.ts` — `findPartnerTicket(ticketId, db = getDb())`** → `PartnerTicket | null`:
- `isTicketId` falso → `null`; senão busca por `id`; mapeia para `{ ticketId, code, eventId, status, checkedIn: checkedInAt !== null }`.

**Rotas**
- `GET /api/partner/events` → `200` com o array (vazio se não houver eventos).
- `POST /api/partner/events/{eventId}/purchases` → `parsePurchaseBody` (422) → `isEventId` (404) → `purchaseTicket({ eventId, channel: "partner", buyer: { email }, cardNumber })` → `202 { ticketId, code, status: "pending" }` ou erro mapeado pela tabela (`invalid_request` 422, `event_not_available` 404, `sold_out` 409).
- `GET /api/partner/tickets/{ticketId}` → `200` com o DTO ou `404 ticket_not_found`.

**Extensões em módulos existentes**
- `src/server/tickets/seats.ts`: `listSeatAvailability(eventIds, db)` → `Map<eventId, { capacity, occupied, available }>`, usando a mesma lista de status ocupantes de `countOccupiedSeats`; `available = 0` para evento `cancelled`.
- `src/server/events/local-datetime.ts`: `utcToOffsetIso(instant, timeZone)` reutilizando `partsInZone` e `zoneOffsetMs`; segundos sempre `00` quando o instante é minuto cheio, offset no formato `±HH:MM`.

## 5. API Contracts

Todas as rotas: cabeçalho `X-Api-Key: <PARTNER_API_KEY>`; respostas JSON com `Content-Type: application/json` e `Cache-Control: no-store`.

**Autenticação (as três rotas)**

| Caso | Status | Corpo |
|---|---|---|
| Sem `X-Api-Key`, vazio ou diferente da chave | 401 | `{"error":"unauthorized"}` |

**`GET /api/partner/events`**

| Campo | Tipo | Descrição |
|---|---|---|
| `id` | string | `evt_` + 20 caracteres |
| `name` | string | nome do evento |
| `startsAt` | string | ISO 8601 com offset de `APP_TIMEZONE` |
| `priceCents` | integer | preço vigente em centavos |
| `availableSeats` | integer | lotação − (pendentes + confirmados), mínimo 0 |

```json
[
  { "id": "evt_x7k2m9q4r1t8w3y5z6ab", "name": "Jazz no Porão", "startsAt": "2026-12-05T21:00:00-03:00", "priceCents": 10000, "availableSeats": 2 }
]
```

**`POST /api/partner/events/{eventId}/purchases`**

| Campo | Tipo | Obrigatório | Validação |
|---|---|---|---|
| `buyerEmail` | string | sim | e-mail válido, até 254 caracteres (F04) |
| `cardNumber` | string | sim | `^\d{16}$` (F04) |

```json
{ "buyerEmail": "ana@example.com", "cardNumber": "4000000000000001" }
```

Resposta `202`:

```json
{ "ticketId": "tkt_m3k9q2x7w4r8t1y5z6ab", "code": "K7Q2M9XA", "status": "pending" }
```

| Ordem | Caso | Status | Corpo |
|---|---|---|---|
| 1 | Chave ausente ou inválida | 401 | `{"error":"unauthorized"}` |
| 2 | Corpo vazio, JSON inválido, não objeto, campo ausente ou não string, e-mail mal formado, cartão sem 16 dígitos | 422 | `{"error":"invalid_request"}` |
| 3 | Evento inexistente, id malformado, rascunho ou cancelado | 404 | `{"error":"event_not_available"}` |
| 4 | Sem vaga | 409 | `{"error":"sold_out"}` |
| — | Falha inesperada | 500 | `{"error":"internal_error"}` |

**`GET /api/partner/tickets/{ticketId}`**

```json
{ "ticketId": "tkt_m3k9q2x7w4r8t1y5z6ab", "code": "K7Q2M9XA", "eventId": "evt_x7k2m9q4r1t8w3y5z6ab", "status": "confirmed", "checkedIn": false }
```

| Caso | Status | Corpo |
|---|---|---|
| Ingresso de qualquer canal | 200 | DTO acima; `status` ∈ `pending`, `confirmed`, `declined`, `cancelled`, `refunded` |
| Inexistente ou id malformado | 404 | `{"error":"ticket_not_found"}` |

## 6. Data Model

Sem mudança de schema. A feature lê `events` (F03) e `tickets` (F04) e grava em `tickets`/`payment_attempts` apenas por meio de `purchaseTicket`. Os índices existentes `events_status_starts_at_idx` e `tickets_event_id_status_idx` atendem à listagem e à contagem em lote.

## 7. Testing Strategy

| Test File | Test Type | Target | Coverage Goal |
|---|---|---|---|
| `__tests__/server/partner/api-key.test.ts` | Unit | comparação da chave | 100% |
| `__tests__/server/partner/purchase-body.test.ts` | Unit | leitura do corpo | 100% |
| `__tests__/server/events/local-datetime.test.ts` | Unit | `utcToOffsetIso` (estende o da F03) | 100% |
| `__tests__/server/tickets/seats.int.test.ts` | Integration | `listSeatAvailability` (estende o da F04) | 90% |
| `__tests__/app/api/partner/events/route.int.test.ts` | Integration | listagem | 90% |
| `__tests__/app/api/partner/events/[eventId]/purchases/route.int.test.ts` | Integration | compra e ordem dos erros | 90% |
| `__tests__/app/api/partner/events/[eventId]/purchases/concurrency.int.test.ts` | Integration | R07 pela rota | — |
| `__tests__/app/api/partner/tickets/[ticketId]/route.int.test.ts` | Integration | consulta | 90% |
| `__tests__/support/partner.ts` | Support | requisições com e sem chave | — |

**`api-key.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `accepts the configured key` | chave igual | `true` |
| `rejects missing or empty header` | `null`, `""` | `false` |
| `rejects wrong keys of any length` | prefixo da chave, chave + sufixo, maiúsculas | `false` |

**`purchase-body.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `parses a valid body` | dois campos string e um campo extra | `ok`; extra descartado |
| `rejects malformed json` | `{`, vazio, `null`, `[]`, `"x"` | `ok: false` |
| `rejects missing or non-string fields` | sem `buyerEmail`; `cardNumber` numérico | `ok: false` |
| `rejects oversized bodies` | 17 KiB | `ok: false` |

**`local-datetime.test.ts` (extensão)**: `2026-12-06T00:00:00Z` em `America/Sao_Paulo` → `2026-12-05T21:00:00-03:00`; fuso `UTC` → sufixo `+00:00`.

**`events/route.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `requires api key` | sem cabeçalho e com chave errada | 401 `unauthorized` |
| `lists only published events` | rascunho, publicado, cancelado | só o publicado |
| `serializes the fixed shape` | evento publicado | chaves exatas; `startsAt` com `-03:00`; `priceCents` |
| `computes available seats` | pendente, confirmado, recusado, cancelado | `availableSeats = capacity − 2` |

**`purchases/route.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `creates pending partner ticket` | corpo válido | 202 com três chaves; ingresso `channel = partner`, `buyer_user_id` nulo |
| `checks key before body` | chave errada e corpo inválido | 401 |
| `rejects invalid bodies even for missing events` | variações de corpo; evento inexistente | 422; nenhum ingresso |
| `rejects unavailable events` | inexistente, malformado, rascunho, cancelado | 404 `event_not_available` |
| `prefers not available over sold out` | evento cancelado e lotado | 404 |
| `returns sold_out when full` | lotação 1 ocupada | 409; contagem inalterada |

**`purchases/concurrency.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `never oversells through the partner route` | 2 rodadas, evento novo de lotação 5, 30 `POST` simultâneos por `Promise.all` | por rodada: 5 respostas 202, 25 respostas 409, nenhum outro status, 5 linhas em `tickets` |

**`tickets/route.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `returns partner ticket` | compra pela rota | DTO com `checkedIn: false` |
| `returns storefront ticket` | ingresso `storefront` criado por `purchaseTicket` | mesmo `code` e `status` |
| `reflects check-in and final statuses` | `checked_in_at` preenchido; `refunded` | `checkedIn: true`; `status: refunded` |
| `returns ticket_not_found` | id inexistente e malformado | 404 |

**Verificação manual (fora do Jest):** rajada `seq 30 | xargs -P 30 curl …` em dois eventos novos, como no passo 15 do fluxo do avaliador.
