# Spec: Check-in

## 1. Technical Overview

**What:** check-in de ingressos na página de gestão do evento:
- formulário "Código do ingresso" + botão "Validar" na seção reservada `<section id="checkin">` de `/organizer/events/{id}`;
- rota de formulário `POST /api/organizer/events/{id}/checkin`, escopada pelo organizador dono;
- serviço `checkInTicket` que normaliza o código, aplica a ordem de R10 e marca o check-in com `UPDATE` condicional, de modo que duas submissões simultâneas do mesmo código nunca resultem em dois "Entrada liberada";
- em evento cancelado, a seção mostra "Evento cancelado" no lugar do campo;
- a consulta `./scripts/catraca.sh ticket` (F04) passa a exibir `checkedIn`.

**Why:** R10 define cinco mensagens exatas com precedência fixa; a primeira tentativa do produto deixava entrar gente em evento cancelado porque o check-in olhava só o ingresso. Aqui a ordem é avaliada sempre a partir do estado atual do evento e do ingresso, e a marcação é atômica. R13 exige que só o dono do evento opere o check-in, inclusive por requisição direta. A marcação (`checked_in_at`) é o que o painel (F09) conta como Check-ins e o que a API de parceiros (F06) expõe como `checkedIn`.

**Scope:**

**Included:**
- Normalização do código (trim, maiúsculas) e mensagem "Informe o código do ingresso" para código vazio, sem consulta
- Busca do ingresso restrita ao evento da página (`code` + `event_id`); código de outro evento é tratado como inexistente
- Ordem de R10: inválido → evento cancelado → não confirmado → já utilizado → entrada liberada
- Marcação atômica `UPDATE tickets SET checked_in_at = now(), updated_at = now() WHERE id = $1 AND status = 'confirmed' AND checked_in_at IS NULL`; quando nenhuma linha muda, o estado é relido e a ordem de R10 é reaplicada
- O status do ingresso nunca muda no check-in
- Rota `POST /api/organizer/events/{id}/checkin` com checagem de origem, papel `organizer` e dono (evento alheio → `404` "Evento não encontrado")
- Seção de check-in na página de gestão (substitui o placeholder "Ainda não disponível" da F03), com a mensagem do último check-in logo abaixo do campo e o campo vazio para o próximo código
- Em evento `cancelled`, a seção mostra "Evento cancelado" e não oferece o campo; a rota continua aplicando R10 para requisições diretas
- Campo opcional `checkin` no flash de formulário (`catraca_flash`) para levar o resultado à página
- `checkedIn` na saída de `./scripts/catraca.sh ticket <ticketId>`
- Log estruturado JSON de cada check-in (`component: "checkin"`, `eventId`, `ticketId`, `outcome`), sem o código completo

**Input contracts (Consumes):**
- F03: evento — `id`, `status` e `organizerId` via `findOwnedEvent(organizerId, eventId)`; página de gestão `/organizer/events/{id}` com a seção reservada `#checkin`; helpers de rota (`eventPagePath`, `eventNotFound`, `seeOtherWithFlash`)
- F04: ingresso — `id`, `code` (`CHAR(8)` `A–Z0–9`, único), `eventId`, `status` (`pending | confirmed | declined | cancelled | refunded`), `checkedInAt`; CLI `./scripts/catraca.sh`
- F02: `authorizeRoute`, `requireRole`, `rejectsCrossOrigin`, `readForm`/`formField`, flash de formulário e `proxy.ts` (já entrega o flash em `/organizer/events/{id}`)

**Output contracts (Provides):**
- Marcação de check-in: `tickets.checked_in_at` preenchido uma única vez, com `status` inalterado; `checkedIn = checked_in_at IS NOT NULL` (consumido por F09 e exposto por F06)
- `checkInTicket(organizerId, eventId, rawCode)` → resultado com `outcome` e mensagem (uso interno da rota; sem consumidor externo)

**Excluded:**
- Desfazer check-in, check-in em lote, leitura de QR code
- Lista de ingressos do evento na página de gestão
- Painel (F09), cancelamento (F08) e API de parceiros (F06)

## 2. Architecture Impact

| Componente | Caminho | Mudança |
|---|---|---|
| Código do ingresso | `src/server/checkin/code.ts` | `normalizeTicketCode(raw)` e `isTicketCodeFormat(code)` |
| Mensagens | `src/server/checkin/messages.ts` | `CHECKIN_OUTCOMES` e `CHECKIN_MESSAGES` (texto exato de R10) |
| Serviço | `src/server/checkin/check-in.ts` | `checkInTicket` com a ordem de R10 e a marcação condicional |
| Rota | `src/app/api/organizer/events/[id]/checkin/route.ts` | `POST` de formulário |
| Flash | `src/server/auth/form-flash.ts` | campo opcional `checkin: { outcome, message, code }` |
| Seção | `src/app/organizer/events/[id]/_components/checkin-section.tsx` | formulário, resultado e estado "Evento cancelado" |
| Gestão | `src/app/organizer/events/[id]/page.tsx` | troca o placeholder de `#checkin` pela seção real |
| CLI | `src/cli/catraca.ts` | `ticket` passa a imprimir `checkedIn` |
| Documentação | `README.md` | como fazer o check-in e preparar ingressos pela CLI |

```mermaid
graph TD
    A[Organizador] --> B["/organizer/events/{id} #checkin"]
    B -->|"POST code"| C["/api/organizer/events/{id}/checkin"]
    C --> D[authorizeRoute + rejectsCrossOrigin]
    C --> E[checkInTicket]
    E --> F["findOwnedEvent (F03)"]
    E --> G["tickets WHERE code AND event_id (F04)"]
    E --> H["UPDATE condicional checked_in_at"]
    C -->|"303 + catraca_flash.checkin"| B
    H --> I[(PostgreSQL)]
    G --> I
    F --> I
```

## 3. Technical Decisions

| Decisão | Escolha | Alternativas | Motivo |
|---|---|---|---|
| Transporte | Route handler `POST` com formulário HTML, `303` para a página de gestão e resultado no flash `catraca_flash` (padrão F02/F03) | Server Action; rota JSON com fetch | Mesmo padrão das features anteriores; verificável por `curl -L` e navegador; o campo fica vazio naturalmente após o PRG |
| Resultado no flash | Campo opcional `checkin: { outcome, message, code }` no schema do flash | Reusar `notice` ou `errors.code` | `notice` aparece no topo da página e `errors` alimenta o formulário de edição; um campo próprio mantém a mensagem logo abaixo do campo de código |
| Atomicidade | `UPDATE … WHERE id = $1 AND status = 'confirmed' AND checked_in_at IS NULL` (via `updateMany`); `count = 0` → reler evento e ingresso e reaplicar R10 | `SELECT … FOR UPDATE` no ingresso; transação serializável | Uma instrução atômica basta; a releitura devolve "Ingresso já utilizado" ao perdedor da corrida ou "Evento cancelado" se o cancelamento (F08, que estorna os confirmados na mesma transação) aconteceu no meio |
| Escopo do código | Busca por `code = $1 AND event_id = $2`; ingresso de outro evento é indistinguível de inexistente | Buscar só por código e comparar o evento | R10 trata os dois casos com a mesma mensagem e não revela a existência do código em outro evento |
| Normalização | `trim()` e `toUpperCase()`; vazio → "Informe o código do ingresso" sem consulta; formato diferente de `^[A-Z0-9]{8}$` → "Ingresso inválido para este evento" sem consulta | Rejeitar minúsculas | Experience do PRD; evita consulta inútil |
| Evento alheio | `findOwnedEvent` falso → `404` com "Evento não encontrado", nada é consultado nem alterado | `403` | R13 e padrão da F03 |
| Evento cancelado na página | A seção mostra "Evento cancelado" no lugar do campo | Manter o campo | Capability do PRD; R10 permite as duas formas, a rota continua aplicando a ordem para requisições diretas |
| Evento em rascunho | O campo aparece; qualquer código resulta em "Ingresso inválido para este evento" (rascunho não tem ingressos) | Esconder o campo | Mantém a regra de R10 sem caso especial |
| Mensagem exibida | Texto exato de R10 em `<p class="checkin-result" role="status" data-outcome="…">`, seguido de "Código informado: XXXXXXXX" em outro elemento | Só a mensagem | O organizador sabe a que código o resultado se refere; o elemento da mensagem contém apenas o texto de R10 |
| `checkedIn` observável sem F06 | `./scripts/catraca.sh ticket` passa a incluir `"checkedIn": true|false` | Só SQL | Torna AC-F07-06 verificável dentro do fecho de dependências (F03, F04) |
| Log | JSON com `component`, `eventId`, `ticketId`, `outcome`; código nunca logado inteiro | Sem log | Logs estruturados do projeto; o código é a credencial de entrada |

**Assumptions:**
- Decisões aplicadas sem entrevista (Auto-Accept Policy do `spec-writer`, Batch Mode), porque o usuário pediu para rodar o fluxo completo sem pausas; todas podem ser revistas.
- Escopo: o PRD não separa Core e Full Scope para a F07; a spec cobre a feature inteira.
- Superfícies do contrato: HTTP API (rota de formulário), UI (seção na página de gestão), CLI (`checkedIn` na consulta de ingresso) e E2E (critérios cross-feature), por haver sinal de cada uma no PRD.
- Quality gate: apenas `./scripts/gates.sh`, detectado no AGENTS.md e usado pelos contratos anteriores.
- O nome do campo do formulário é `code`; o botão é "Validar"; o rótulo é "Código do ingresso" (Experience do PRD).
- A rota redireciona para `/organizer/events/{id}` (sem fragmento) e o campo de código recebe `autoFocus` quando há resultado no flash, para o próximo código.
- O código ecoado em "Código informado" é o normalizado, truncado em 16 caracteres.
- A lista de mensagens fica em `src/server/checkin/messages.ts`; "Informe o código do ingresso" vem do Error Handling do PRD.
- Não há migration: `tickets.checked_in_at` e o índice único `tickets_code_key` vêm da F04; a busca por `code` usa esse índice.
- Enquanto a F08 não existir, evento cancelado e ingressos estornados/cancelados são preparados diretamente no banco, como no contrato da F04.
- Ingressos de ambos os canais são preparados pela CLI da F04: `--user participante@catraca.dev` gera canal `storefront` e `--buyer-email` gera canal `partner`; a F07 não depende da vitrine (F05) nem da API de parceiros (F06).

## 4. Component Overview

**`code.ts`**
- `normalizeTicketCode(raw: string): string` → `raw.trim().toUpperCase()`.
- `isTicketCodeFormat(code: string): boolean` → `^[A-Z0-9]{8}$`.

**`messages.ts`**

| Outcome | Mensagem |
|---|---|
| `missing_code` | Informe o código do ingresso |
| `invalid_ticket` | Ingresso inválido para este evento |
| `event_cancelled` | Evento cancelado |
| `not_confirmed` | Ingresso não confirmado |
| `already_used` | Ingresso já utilizado |
| `admitted` | Entrada liberada |

**`check-in.ts` — `checkInTicket(organizerId, eventId, rawCode, db = getDb())`**
→ `{ outcome: "event_not_found" } | { outcome: CheckInOutcome; message: string; code: string; ticketId?: string }`
1. `code = normalizeTicketCode(rawCode)`; vazio → `missing_code`.
2. `event = findOwnedEvent(organizerId, eventId)`; ausente → `event_not_found`.
3. Formato inválido → `invalid_ticket`.
4. `ticket = tickets WHERE code = $code AND event_id = $eventId`; ausente → `invalid_ticket`.
5. `classify(event, ticket)`: `event.status = cancelled` → `event_cancelled`; `ticket.status ≠ confirmed` → `not_confirmed`; `checked_in_at` preenchido → `already_used`; senão → candidato a `admitted`.
6. Candidato: `updateMany({ where: { id, status: "confirmed", checkedInAt: null }, data: { checkedInAt: now, updatedAt: now } })`. `count = 1` → `admitted`. `count = 0` → reler evento e ingresso e devolver `classify` (nunca `admitted`).
7. Loga o resultado.

**Rota `POST /api/organizer/events/{id}/checkin`**
1. `rejectsCrossOrigin` → `403`.
2. `authorizeRoute(request, "organizer", eventPagePath(id))`: visitante → `303 /login?next=…`; participante → `303 /`.
3. `checkInTicket(user.id, id, formField(form, "code"))`.
4. `event_not_found` → `eventNotFound()` (`404`, "Evento não encontrado").
5. Demais → `seeOtherWithFlash(eventPagePath(id), { checkin: { outcome, message, code } }, secure)`.

**`checkin-section.tsx`** (Server Component, recebe `event` e `flash.checkin`):
- `<section id="checkin">` com `<h2>Check-in</h2>`.
- Evento `cancelled`: `<p class="checkin-result" data-outcome="event_cancelled">Evento cancelado</p>`, sem formulário.
- Demais: `<form method="post" action="/api/organizer/events/{id}/checkin">` com `FormField`-like input `code` (rótulo "Código do ingresso", `autoComplete="off"`, `autoCapitalize="characters"`, vazio, `autoFocus` quando há resultado) e botão "Validar"; abaixo, quando há `flash.checkin`, `<p class="checkin-result" role="status" data-outcome>` com a mensagem e `<p class="checkin-code">Código informado: …</p>` (omitido em `missing_code`).

## 5. API Contracts

**`POST /api/organizer/events/{id}/checkin`** — `application/x-www-form-urlencoded`, `Origin` igual à aplicação, cookie `catraca_session` de organizador.

| Campo | Tipo | Obrigatório | Validação | Descrição |
|---|---|---|---|---|
| `code` | string | Sim | trim + maiúsculas; vazio → `missing_code` | Código do ingresso |

```text
POST /api/organizer/events/evt_x7k2m9q4r1t8w3y5z6ab/checkin
Content-Type: application/x-www-form-urlencoded
Origin: http://localhost:3000
Cookie: catraca_session=…

code=+k7q2m9xa+
```

| Caso | Status | `Location` / corpo |
|---|---|---|
| Qualquer resultado de R10 ou código vazio | 303 | `/organizer/events/{id}` + `Set-Cookie: catraca_flash` (Path `/organizer/events/{id}`) |
| Evento alheio, inexistente ou id mal formado | 404 | corpo "Evento não encontrado" |
| Visitante | 303 | `/login?next=%2Forganizer%2Fevents%2F{id}` |
| Participante | 303 | `/` |
| Origem divergente | 403 | — |

Flash gravado (antes da codificação base64url):

```json
{ "errors": {}, "checkin": { "outcome": "admitted", "message": "Entrada liberada", "code": "K7Q2M9XA" } }
```

Saída estendida da CLI:

```text
$ ./scripts/catraca.sh ticket tkt_m3k9q2x7w4r8t1y5z6ab
{"ticketId":"tkt_m3k9q2x7w4r8t1y5z6ab","code":"K7Q2M9XA","status":"confirmed","priceCents":10000,"channel":"partner","checkedIn":true}
```

## 6. Data Model

Sem mudança de schema. Usa as colunas da F04:

| Tabela | Coluna | Uso |
|---|---|---|
| `tickets` | `code` (`CHAR(8)`, índice único `tickets_code_key`) | busca do ingresso |
| `tickets` | `event_id` | restrição ao evento da página |
| `tickets` | `status` | ordem de R10 e condição da marcação |
| `tickets` | `checked_in_at` (`TIMESTAMPTZ`, nulo até o check-in) | marcação; `checkedIn = checked_in_at IS NOT NULL` |
| `events` | `status`, `organizer_id` | evento cancelado e escopo do dono |

Marcação:

```sql
UPDATE tickets
   SET checked_in_at = now(), updated_at = now()
 WHERE id = $1 AND status = 'confirmed' AND checked_in_at IS NULL;
```

## 7. Testing Strategy

| Test File | Test Type | Target | Coverage Goal |
|---|---|---|---|
| `__tests__/server/checkin/code.test.ts` | Unit | normalização e formato | 100% |
| `__tests__/server/checkin/check-in.int.test.ts` | Integration | `checkInTicket` contra `db-test` | 95% |
| `__tests__/app/api/organizer/events/[id]/checkin/route.int.test.ts` | Integration | rota | 90% |
| `__tests__/server/auth/form-flash.test.ts` | Unit | flash com `checkin` (estende o existente) | — |
| `__tests__/support/tickets.ts` | Support | cria ingressos com status e `checked_in_at` direto no banco | — |

**`code.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `normalizes case and outer spaces` | `"  k7q2m9xa "` | `"K7Q2M9XA"` |
| `accepts only 8 alphanumeric uppercase` | `K7Q2M9XA`, `K7Q2M9X`, `K7Q2-9XA` | true, false, false |

**`check-in.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `admits confirmed ticket once` | confirmado sem check-in | `admitted`; `checked_in_at` preenchido; `status = confirmed` |
| `reports already used` | segundo check-in | `already_used`; `checked_in_at` inalterado |
| `reports not confirmed for pending and declined` | `pending`, `declined` | `not_confirmed`; `checked_in_at` nulo |
| `reports invalid for unknown and foreign-event codes` | `ZZZZZZZZ`, código de outro evento, formato inválido | `invalid_ticket` |
| `reports cancelled before ticket state` | evento `cancelled` com ingressos `refunded`, `cancelled` e `confirmed` já com check-in | `event_cancelled` nos três |
| `invalid wins over cancelled` | evento `cancelled`, `ZZZZZZZZ` | `invalid_ticket` |
| `normalizes input` | `" k7q2m9xa "` | `admitted` |
| `rejects empty code without querying` | `"   "` | `missing_code` |
| `scopes by organizer` | organizador B no evento de A | `event_not_found`; ingresso inalterado |
| `admits exactly once under concurrency` | 10 chamadas simultâneas do mesmo código, em 5 rodadas | um `admitted` e nove `already_used` por rodada |
| `re-evaluates when status changed before update` | ingresso passa a `refunded` e evento a `cancelled` entre a leitura e a marcação (fake de `db`) | `event_cancelled`; `checked_in_at` nulo |

**`route.int.test.ts`**: `303` com flash decodificável para cada resultado; `404` "Evento não encontrado" para organizador B, id inexistente e id mal formado, sem alterar o ingresso; visitante → `/login?next=…`; participante → `/`; origem divergente → `403`.

**E2E (navegador, fora do Jest):** na gestão de um evento publicado, validar código confirmado → "Entrada liberada" com o campo vazio; repetir → "Ingresso já utilizado"; código pendente → "Ingresso não confirmado"; `ZZZZZZZZ` → "Ingresso inválido para este evento"; evento cancelado no banco → a seção mostra "Evento cancelado" sem o campo.
