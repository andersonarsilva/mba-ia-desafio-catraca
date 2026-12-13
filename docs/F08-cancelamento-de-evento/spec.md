# Spec: Cancelamento de evento

## 1. Technical Overview

**What:** cancelamento irreversível de um evento publicado pelo organizador dono, a partir da página de gestão:
- botão "Cancelar evento" na seção `#cancelamento`, com etapa de confirmação ("Esta ação é irreversível") antes da ação;
- rota de formulário `POST /api/organizer/events/{id}/cancel` que, em uma única transação, muda o evento para `cancelled` (com `cancelled_at`), os ingressos `confirmed` para `refunded` e os `pending` para `cancelled`;
- bloqueio de edição e de republicação do evento cancelado, inclusive por requisição direta, com a mensagem "Evento cancelado não pode ser alterado";
- página de gestão do evento cancelado sem formulário de edição, sem "Publicar" e sem "Cancelar evento".

**Why:** R11 é a regra que mais quebrou na primeira tentativa: evento cancelado continuava liberando entrada e o estado dos ingressos dependia da ordem em que o gateway respondia. Aqui o cancelamento é uma operação atômica sobre o evento e todos os seus ingressos, serializada com a compra (trava da linha do evento) e com o worker do gateway (trava das linhas de ingresso). A vitrine (F05), a API de parceiros (F06) e o motor de compra (F04) já tratam `cancelled` como indisponível; esta feature produz esse estado de verdade.

**Scope:**

**Included:**
- Serviço `cancelEvent(organizerId, eventId)` em `src/server/cancellation/`, com trava do evento e dos ingressos, transições condicionais e log estruturado
- Rota `POST /api/organizer/events/{id}/cancel` (padrão F02/F03: same-origin, `authorizeRoute`, `303` + flash)
- Seção "Cancelamento" da página de gestão: botão, etapa de confirmação, estado "Cancelado em …" e mensagens de erro
- Página de gestão de evento cancelado: esconde o formulário de edição e o botão "Publicar"; mostra o erro de alteração vindo do flash
- Edição de evento cancelado rejeitada antes da validação dos campos, com "Evento cancelado não pode ser alterado"
- Publicação de evento cancelado rejeitada com "Evento cancelado não pode ser alterado" (hoje cai em "Só é possível publicar um rascunho")
- Vagas disponíveis zero em evento cancelado (já garantido por `getSeatAvailability` e pela listagem da F06; aqui só verificado)

**Input contracts (Consumes):**
- F03: evento (`id`, `status`, `organizerId`, `cancelledAt`), `findOwnedEvent`, `updateEvent` (já devolve `outcome: "cancelled"`), `publishEvent`, `eventPagePath`, `eventNotFound`, `seeOtherWithFlash`, `EVENT_MESSAGES`; página de gestão `/organizer/events/{id}` com a seção reservada `<section id="cancelamento">`
- F04: ingresso (`status`), `transitionPendingTickets(tx, ticketIds, to)`; garantia de que o worker do gateway só altera ingresso `pending`; `getSeatAvailability`; CLI `./scripts/catraca.sh`
- F05: vitrine `/` e página `/events/{id}` exibidas só para eventos publicados e não cancelados; compra na vitrine responde "Este evento não está mais à venda" para evento cancelado
- F06: `GET /api/partner/events` só com eventos à venda; `POST /api/partner/events/{id}/purchases` responde `404 {"error":"event_not_available"}` para evento cancelado; `GET /api/partner/tickets/{id}` expõe o status

**Output contracts (Provides):**
- Evento com `status = cancelled` e `cancelled_at` preenchido; ingressos `refunded` (eram `confirmed`) e `cancelled` (eram `pending`) do evento (consumido por F09)

**Excluded:**
- Mensagem "Evento cancelado" na seção de check-in (F07, que já trata evento cancelado)
- Painel do evento com estornados e receita (F09)
- Estorno real no gateway, e-mail ou notificação ao comprador (fora de escopo do PRD)
- Cancelamento de ingresso individual pelo participante (fora de escopo do PRD)

## 2. Architecture Impact

| Componente | Caminho | Mudança |
|---|---|---|
| Serviço | `src/server/cancellation/cancel-event.ts` | `cancelEvent` transacional |
| Mensagens | `src/server/cancellation/messages.ts` | textos da seção e da rota |
| Rota | `src/app/api/organizer/events/[id]/cancel/route.ts` | `POST` de formulário |
| Seção | `src/app/organizer/events/[id]/_components/cancel-section.tsx` | botão, confirmação, estado cancelado, erro |
| Gestão | `src/app/organizer/events/[id]/page.tsx` | lê `searchParams.cancelar`; troca o placeholder de `#cancelamento`; esconde edição e "Publicar" em evento cancelado; mostra `errors.form` em evento cancelado |
| Edição | `src/app/api/organizer/events/[id]/route.ts` | rejeita evento cancelado antes de validar os campos |
| Publicação | `src/server/events/repository.ts`, `src/app/api/organizer/events/[id]/publish/route.ts` | `publishEvent` devolve `outcome: "cancelled"`; a rota responde com a mensagem de evento cancelado |
| Mensagens de evento | `src/server/events/validation.ts` | `cancelledNotEditable` passa a "Evento cancelado não pode ser alterado" (texto do PRD) |
| Documentação | `README.md` | como cancelar um evento pela interface e por `curl` |

```mermaid
graph TD
    A[Organizador] --> B["/organizer/events/{id} #cancelamento"]
    B -->|"GET ?cancelar=1"| C["Confirmação: Esta ação é irreversível"]
    C -->|"POST confirm=yes"| D["/api/organizer/events/{id}/cancel"]
    D --> E[rejectsCrossOrigin + authorizeRoute]
    D --> F["findOwnedEvent (F03)"]
    D --> G[cancelEvent]
    G --> H["events FOR UPDATE (dono)"]
    G --> I["tickets do evento FOR UPDATE"]
    G --> J["transitionPendingTickets → cancelled (F04)"]
    G --> K["confirmed → refunded"]
    G --> L["events.status = cancelled, cancelled_at"]
    D -->|"303 + catraca_flash"| B
    M["Worker do gateway (F04)"] -->|"UPDATE … WHERE status = 'pending'"| N[(PostgreSQL)]
    H --> N
    I --> N
    O["Vitrine F05 / API F06 / compra F04"] -->|"status = published"| N
```

## 3. Technical Decisions

| Decisão | Escolha | Alternativas | Motivo |
|---|---|---|---|
| Transporte | Route handler `POST` de formulário, `303` para a página de gestão com o flash `catraca_flash` (padrão F02/F03/F07) | Server Action; rota JSON | Mesmo padrão das features anteriores; verificável por `curl` e navegador |
| Etapa de confirmação | Servidor, sem JavaScript: "Cancelar evento" é um formulário `GET` para `/organizer/events/{id}?cancelar=1#cancelamento`; nesse estado a seção mostra "Esta ação é irreversível", o botão "Confirmar cancelamento" (`POST` com `confirm=yes`) e o link "Voltar" | `window.confirm` em componente cliente; página separada `/organizer/events/{id}/cancel` | Funciona sem JS, é observável no HTML e no navegador sem diálogo nativo; o caminho continua casando com o regex do `proxy.ts`, então o flash chega à página sem mudança no proxy |
| Confirmação obrigatória no servidor | A rota exige `confirm=yes`; sem ele responde `303` para `/organizer/events/{id}?cancelar=1` sem alterar nada | Aceitar qualquer `POST` | Ação irreversível: um `POST` acidental (ou de outro formulário) não cancela |
| Ordem da rota | same-origin → papel → dono (`findOwnedEvent`, alheio → `404`) → confirmação → `cancelEvent` | Confirmação antes do dono | Evento alheio responde como inexistente em qualquer caso [R13] |
| Atomicidade | Uma transação: `SELECT status FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE`; `SELECT id, status FROM tickets WHERE event_id = $1 FOR UPDATE`; `transitionPendingTickets(tx, pendentes, "cancelled")`; `updateMany` `confirmed → refunded` com `WHERE status = 'confirmed'`; `UPDATE events SET status = 'cancelled', cancelled_at = now()` | Duas transações; job assíncrono | R11 e AGENTS.md: tudo ou nada; o PRD exige que falha no meio desfaça tudo |
| Concorrência com a compra | A trava da linha do evento serializa com `purchaseTicket` (que também usa `FOR UPDATE` no evento); compra que espera a trava lê `cancelled` e devolve `event_not_available` | — | R07/R11 sem caso especial |
| Concorrência com o gateway | Travar os ingressos do evento antes das transições: se o worker confirmou um ingresso antes, a trava espera o commit e o ingresso é lido `confirmed` (vira `refunded`); se o worker chega depois, o `UPDATE … WHERE status = 'pending'` dele não encontra linha | Só os `updateMany` condicionais | Sem a trava, um ingresso confirmado entre os dois `UPDATE` do cancelamento ficaria `confirmed` em evento cancelado |
| Prazo de 10 s | Síncrono: a resposta `303` só sai depois do commit | Fila | O estado final já está gravado quando a página recarrega |
| Rascunho ou já cancelado | `outcome: "not-published"`, `303` com `errors.cancel` "Só é possível cancelar um evento publicado"; nada muda (`cancelled_at` original preservado) | `409` | Experiência de formulário, igual à publicação da F03 |
| Edição de cancelado | A rota de edição checa `event.status === "cancelled"` logo após `findOwnedEvent`, antes de validar os campos; `updateEvent` mantém a checagem dentro da transação para a corrida | Só a checagem transacional | Requisição direta com campos inválidos também recebe "Evento cancelado não pode ser alterado" |
| Publicação de cancelado | `publishEvent` diferencia `cancelled` de `published` quando o `updateMany` não altera nada | Manter "Só é possível publicar um rascunho" | Error Handling do PRD fixa "Evento cancelado não pode ser alterado" para editar ou publicar |
| Onde aparece o erro | Erros da rota de cancelamento em `errors.cancel`, mostrados na seção "Cancelamento"; erro de alteração de evento cancelado em `errors.form`, mostrado no topo da página (o formulário de edição não é renderizado) | Novo campo no schema do flash | `errors` já é um `record<string,string>`; nenhuma mudança no `form-flash.ts`, que a F07 também estende |
| Mensagem de sucesso | Flash `notice` "Cancelamento concluído. Estornados: N. Cancelados: M." | Sem contagem | O organizador vê o efeito; observável por `curl` e navegador |
| Log | JSON `{ level, component: "cancellation", msg, eventId, refunded, cancelled }` | Sem log | Logs estruturados do projeto; sem PII |

**Assumptions:**
- Decisões aplicadas sem entrevista (Auto-Accept Policy do `spec-writer`, Batch Mode), porque o usuário pediu para rodar o fluxo completo sem pausas; todas podem ser revistas.
- Escopo: o PRD não separa Core e Full Scope para a F08; a spec cobre a feature inteira.
- Superfícies do contrato: HTTP API (rotas de formulário, páginas, vitrine e API de parceiros por `curl`), CLI (vagas por `./scripts/catraca.sh seats`), UI (página de gestão, vitrine e "Meus ingressos" por `playwright-cli`) e E2E (passos 12–14 do fluxo do avaliador), por haver sinal de cada uma no PRD.
- Quality gate: apenas `./scripts/gates.sh`, detectado no AGENTS.md e usado pelos contratos anteriores.
- Nome do campo de confirmação: `confirm`, valor `yes`; parâmetro de consulta da etapa de confirmação: `cancelar=1`.
- Textos não fixados pelo PRD: "Confirmar cancelamento", "Voltar", "Os ingressos confirmados serão estornados e os pendentes, cancelados.", "Só é possível cancelar um evento publicado", "Só eventos publicados podem ser cancelados.", "Cancelado em <data e hora>", "Cancelamento concluído. Estornados: N. Cancelados: M.".
- A mensagem da F03 "Evento cancelado não pode ser editado" é substituída pelo texto do PRD, "Evento cancelado não pode ser alterado"; o teste existente da rota de edição é atualizado para o novo texto.
- Não há migration: `events.cancelled_at`, o enum `cancelled`/`refunded` e o índice `tickets(event_id, status)` vêm da F03 e da F04.
- Ingressos `declined` não mudam no cancelamento; ingressos já `cancelled`/`refunded` não existem em evento publicado.
- A seção de check-in em evento cancelado é da F07 e não é alterada aqui.
- O contrato exercita a vitrine (F05) e a API de parceiros (F06) porque ambas estão no fecho de dependências da F08 (PRD Seção 8).

## 4. Component Overview

**`cancel-event.ts` — `cancelEvent(organizerId, eventId, db = getDb())`** → `CancelEventResult`:

```text
{ outcome: "cancelled"; event: Event; refunded: number; cancelled: number }
| { outcome: "not-found" }
| { outcome: "not-published"; status: "draft" | "cancelled" }
```

1. `isEventId(eventId)` falso → `not-found`.
2. Transação (`maxWait`/`timeout` de 15 s, como a compra):
   1. `SELECT status FROM events WHERE id = $1 AND organizer_id = $2 FOR UPDATE`; ausente → `not-found`; `status ≠ published` → `not-published`.
   2. `SELECT id, status FROM tickets WHERE event_id = $1 FOR UPDATE`.
   3. `transitionPendingTickets(tx, ids pendentes, "cancelled")` → `cancelled`.
   4. `tx.ticket.updateMany({ where: { eventId, status: "confirmed" }, data: { status: "refunded" } })` → `refunded`.
   5. `tx.event.update({ where: { id }, data: { status: "cancelled", cancelledAt: now } })`.
3. Loga e devolve. Qualquer exceção desfaz a transação e é propagada (a rota responde 500; nada fica parcial).

**`messages.ts` — `CANCELLATION_MESSAGES`**: `irreversible` ("Esta ação é irreversível"), `effect`, `confirm` ("Confirmar cancelamento"), `back` ("Voltar"), `start` ("Cancelar evento"), `onlyPublished` ("Só é possível cancelar um evento publicado"), `draftHint` ("Só eventos publicados podem ser cancelados."), `cancelledAt(date)`, `done(refunded, cancelled)`.

**Rota `POST /api/organizer/events/{id}/cancel`**
1. `rejectsCrossOrigin` → `403`.
2. `authorizeRoute(request, "organizer", eventPagePath(id))`: visitante → `303 /login?next=…`; participante → `303 /`.
3. `findOwnedEvent(user.id, id)` nulo → `eventNotFound()` (`404`, "Evento não encontrado").
4. `formField(form, "confirm") !== "yes"` → `303` para `/organizer/events/{id}?cancelar=1`.
5. `cancelEvent`: `not-found` → `404`; `not-published` → `seeOtherWithFlash(pagePath, { errors: { cancel: onlyPublished } })`; `cancelled` → `seeOtherWithFlash(pagePath, { notice: done(refunded, cancelled) })`.

**`cancel-section.tsx`** (Server Component; recebe `event`, `confirming: boolean`, `error?: string`):
- `<section id="cancelamento">` com `<h2>Cancelamento</h2>`.
- `draft`: `<p>Só eventos publicados podem ser cancelados.</p>`, sem botão.
- `published` e não `confirming`: `<form method="get" action="/organizer/events/{id}#cancelamento">` com `<input type="hidden" name="cancelar" value="1">` e botão "Cancelar evento".
- `published` e `confirming`: `<p role="alert">Esta ação é irreversível</p>`, o texto do efeito, `<form method="post" action="/api/organizer/events/{id}/cancel">` com `<input type="hidden" name="confirm" value="yes">` e botão "Confirmar cancelamento", e `<a href="/organizer/events/{id}">Voltar</a>`.
- `cancelled`: `<p>Cancelado em <data e hora em APP_TIMEZONE></p>`, sem botão.
- `error` presente: `<p class="form-error" role="alert">` com o texto.

**`page.tsx`** (alterações):
- Recebe `searchParams`; `confirming = searchParams.cancelar === "1"`.
- `event.status === "cancelled"`: não renderiza `EventForm` nem o formulário "Publicar"; renderiza `flash.errors.form` em `<p class="form-error" role="alert">` abaixo do título.
- Substitui o placeholder de `cancelamento` por `<CancelSection …>`; `#checkin` e `#painel` seguem com quem os implementa (F07, F09).

**Rota de edição** — após `findOwnedEvent`, `event.status === "cancelled"` → `seeOtherWithFlash(pagePath, { errors: { form: EVENT_MESSAGES.cancelledNotEditable } })` sem ler o formulário.

**`publishEvent`** — quando `count = 0` e o evento existe com `status = cancelled` → `{ outcome: "cancelled" }`; a rota de publicação mapeia para `errors.form` com `cancelledNotEditable`.

## 5. API Contracts

**`POST /api/organizer/events/{id}/cancel`** — `application/x-www-form-urlencoded`, `Origin` igual à aplicação, cookie `catraca_session` de organizador.

| Campo | Tipo | Obrigatório | Validação | Descrição |
|---|---|---|---|---|
| `confirm` | string | Sim | igual a `yes` | Confirmação explícita da ação irreversível |

**Request Example:**
```text
POST /api/organizer/events/evt_x7k2m9q4r1t8w3y5z6ab/cancel
Origin: http://localhost:3000
Cookie: catraca_session=…
Content-Type: application/x-www-form-urlencoded

confirm=yes
```

**Responses:**

| Situação | Status | `Location` / corpo | Efeito |
|---|---|---|---|
| Publicado, confirmado | 303 | `/organizer/events/{id}` + flash `notice` "Cancelamento concluído. Estornados: N. Cancelados: M." | evento `cancelled`, `cancelled_at` preenchido; `confirmed → refunded`; `pending → cancelled` |
| Sem `confirm=yes` | 303 | `/organizer/events/{id}?cancelar=1` | nenhum |
| Rascunho ou já cancelado | 303 | `/organizer/events/{id}` + flash `errors.cancel` "Só é possível cancelar um evento publicado" | nenhum |
| Evento alheio, inexistente ou id mal formado | 404 | `Evento não encontrado` (`text/plain`) | nenhum |
| Visitante | 303 | `/login?next=%2Forganizer%2Fevents%2F{id}` | nenhum |
| Participante | 303 | `/` | nenhum |
| `Origin` de outro site | 403 | vazio | nenhum |

**Flash de sucesso (decodificado):**
```json
{ "errors": {}, "values": {}, "notice": "Cancelamento concluído. Estornados: 1. Cancelados: 1." }
```

**Rotas existentes alteradas:**

| Rota | Evento cancelado | Resposta |
|---|---|---|
| `POST /api/organizer/events/{id}` | qualquer corpo | 303 para a gestão + flash `errors.form` "Evento cancelado não pode ser alterado"; nada é gravado |
| `POST /api/organizer/events/{id}/publish` | — | 303 para a gestão + flash `errors.form` "Evento cancelado não pode ser alterado"; status continua `cancelled` |

## 6. Data Model

Sem migration. Colunas e índices usados:

| Tabela | Colunas | Uso |
|---|---|---|
| `events` | `status` (`event_status`), `cancelled_at` (`TIMESTAMPTZ`), `organizer_id` | transição para `cancelled`; escopo do dono |
| `tickets` | `status` (`ticket_status`), `event_id`; índice `tickets_event_id_status_idx` | trava e transições em lote |
| `payment_attempts` | `processed_at` | inalterada pelo cancelamento; o worker marca como processada sem mudar o ingresso |

Estado esperado depois do cancelamento:

```sql
SELECT status, cancelled_at IS NOT NULL AS has_cancelled_at FROM events WHERE id = $1;
-- cancelled | t
SELECT status, count(*) FROM tickets WHERE event_id = $1 GROUP BY status;
-- refunded | <confirmados antes>
-- cancelled | <pendentes antes>
-- declined | <recusados antes, inalterados>
```

## 7. Testing Strategy

| Test File | Test Type | Target | Coverage Goal |
|---|---|---|---|
| `__tests__/server/cancellation/cancel-event.int.test.ts` | Integration | `cancelEvent` contra `db-test` | 95% |
| `__tests__/app/api/organizer/events/[id]/cancel/route.int.test.ts` | Integration | rota de cancelamento | 95% |
| `__tests__/app/api/organizer/events/[id]/route.int.test.ts` | Integration (alterado) | edição de cancelado | — |
| `__tests__/app/api/organizer/events/[id]/publish/route.int.test.ts` | Integration (alterado) | publicação de cancelado | — |
| `__tests__/server/events/repository.int.test.ts` | Integration (alterado) | `publishEvent` com `outcome: "cancelled"` | — |

**`cancel-event.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `cancels published event and its tickets` | evento publicado com `confirmed`, `pending`, `declined` | evento `cancelled` com `cancelled_at`; `refunded`, `cancelled`, `declined`; contagens devolvidas 1 e 1 |
| `rejects draft` | rascunho | `not-published`; nada muda |
| `rejects already cancelled` | cancelar duas vezes | segunda chamada `not-published`; `cancelled_at` igual ao da primeira |
| `hides other organizers events` | evento de `org.a`, chamada por `org.b`; id mal formado | `not-found`; nada muda |
| `rolls back on failure` | fake de `db` que lança na transição de confirmados | evento `published`; ingressos inalterados |
| `late gateway response keeps cancelled` | tentativa `approved` vencida de ingresso cancelado; `runGatewayCycle` | ingresso `cancelled`; `processed_at` preenchido |
| `never leaves confirmed ticket on cancelled event` | 10 rodadas: tentativa `approved` vencida, `runGatewayCycle` e `cancelEvent` disparados juntos | em todas, nenhum ingresso `confirmed` ou `pending` no evento cancelado |
| `purchase after cancel is not available` | `purchaseTicket` depois do cancelamento | `event_not_available`; nenhum ingresso novo |
| `seats are zero after cancel` | `getSeatAvailability` | `available = 0` |

**`cancel/route.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `rejects cross origin` | `Origin` estranho | 403; nada muda |
| `redirects visitor and participant` | sem sessão; sessão de participante | 303 `/login?next=…`; 303 `/` |
| `returns not found for other organizer` | sessão de `org.b` | 404 "Evento não encontrado"; nada muda |
| `requires confirmation` | sem `confirm` | 303 `?cancelar=1`; nada muda |
| `rejects draft with flash` | rascunho com `confirm=yes` | 303; flash `errors.cancel` |
| `cancels with notice` | publicado com `confirm=yes` | 303; flash `notice` com as contagens |

**Alterações em testes existentes:** a rota de edição espera "Evento cancelado não pode ser alterado" e passa a cobrir corpo inválido em evento cancelado; a rota de publicação cobre evento cancelado com a mesma mensagem.

**E2E (navegador, fora do Jest):** na gestão de um evento publicado, "Cancelar evento" → confirmação com "Esta ação é irreversível" → "Voltar" não altera; "Confirmar cancelamento" → status "Cancelado", sem edição, sem "Publicar"; vitrine sem o evento; "Meus ingressos" mostra "estornado" e "cancelado".
