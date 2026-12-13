# Spec: Eventos do organizador

## 1. Technical Overview

**What:** cadastro e gestão de eventos pelo organizador:
- criação com nome, data e hora de início, local, lotação e preço, sempre em rascunho;
- publicação;
- edição em rascunho ou publicado;
- lista `/organizer` com os eventos do organizador logado;
- página de gestão `/organizer/events/{id}`, com os dados, o formulário de edição, o botão "Publicar" e as seções reservadas de check-in, cancelamento e painel.

Toda leitura e escrita filtra pelo organizador dono; evento alheio é tratado como inexistente.

**Why:** o evento é a entidade central que a compra (F04), a vitrine (F05), a API de parceiros (F06), o check-in (F07), o cancelamento (F08) e o painel (F09) consomem. As regras R01, R02, R03 (parte do preço), R04 e R13 começam aqui.

**Scope:**

**Included:**
- Tabela `events` com o enum de status (`draft`, `published`, `cancelled`) e migration
- Domínio de eventos em `src/server/events/`: validação, criação, edição, publicação, leitura escopada pelo dono e o predicado "à venda"
- Ponto de extensão de lotação: a edição trava a linha do evento (`SELECT … FOR UPDATE`) e compara a nova lotação com as vagas ocupadas, obtidas de `countOccupiedSeats`, que nesta feature devolve 0 e é substituída pela F04
- Route handlers de formulário: `POST /api/organizer/events`, `POST /api/organizer/events/{id}` e `POST /api/organizer/events/{id}/publish`
- Páginas `/organizer` (lista), `/organizer/events/new` (formulário) e `/organizer/events/{id}` (gestão)
- Página "Evento não encontrado" (404) para id inexistente, mal formado ou de outro organizador
- Extensão do `src/proxy.ts` para entregar o flash de formulário às páginas de evento

**Input contracts (Consumes):**
- F02: identidade do usuário logado (`id`, `role`) via `requireRole("organizer", …)` e `getCurrentUser()`; guard do layout de `/organizer`; padrões de formulário (`form-flash`, `same-origin`, `http`)

**Output contracts (Provides):**
- Evento — `id` (`evt_*`), `name`, `startsAt`, `venue`, `capacity`, `priceCents`, `status`, `organizerId` (consumido por F04, F05, F06, F07, F08)
- `isEventOnSale(event)` — verdadeiro só para `published` (consumido por F04, F05, F06)
- Edição com validação de lotação extensível via `countOccupiedSeats(tx, eventId)` (consumido por F04)
- Página de gestão `/organizer/events/{id}` com seções reservadas `#checkin`, `#cancelamento` e `#painel` (consumidas por F07, F08, F09)

**Excluded:**
- Contagem real de vagas ocupadas e preço gravado na compra (F04)
- Vitrine e listagem da API (F05, F06)
- Check-in, cancelamento e painel (F07, F08, F09); aqui só as seções reservadas
- Exclusão de evento, imagens, descrição longa, categorias

## 2. Architecture Impact

| Componente | Caminho | Mudança |
|---|---|---|
| Schema Prisma | `prisma/schema.prisma` | enum `EventStatus`; modelo `Event`; relação `User.events` |
| Migration | `prisma/migrations/<ts>_events/migration.sql` | cria `events`, checks e índices |
| Identificador | `src/server/events/event-id.ts` | gera `evt_` + 20 caracteres base32 minúsculos; valida o formato |
| Validação | `src/server/events/validation.ts` | schema zod do formulário; conversão do preço para centavos e da data local para UTC |
| Fuso | `src/server/events/local-datetime.ts` | converte `YYYY-MM-DDTHH:mm` em `APP_TIMEZONE` para instante UTC e o inverso, sem dependência nova |
| Repositório | `src/server/events/repository.ts` | `listEventsByOrganizer`, `findOwnedEvent`, `createEvent`, `updateEvent`, `publishEvent` |
| Lotação | `src/server/events/occupancy.ts` | `countOccupiedSeats(tx, eventId)` (0 nesta feature) |
| Regras de venda | `src/server/events/on-sale.ts` | `isEventOnSale(event)` |
| Rótulos | `src/server/events/labels.ts` | status em português; formatação de data e preço em pt-BR |
| Rotas | `src/app/api/organizer/events/route.ts`, `.../[id]/route.ts`, `.../[id]/publish/route.ts` | `POST` de formulário |
| Lista | `src/app/organizer/page.tsx` | substitui a casca da F02 |
| Novo evento | `src/app/organizer/events/new/page.tsx` | formulário |
| Gestão | `src/app/organizer/events/[id]/page.tsx` | dados, edição, publicar, seções reservadas |
| Não encontrado | `src/app/organizer/events/[id]/not-found.tsx` | "Evento não encontrado" |
| Formulário | `src/app/organizer/_components/event-form.tsx` | campos compartilhados por criação e edição |
| Proxy | `src/proxy.ts` | flash também em `/organizer/events/new` e `/organizer/events/{id}` |

## 3. Technical Decisions

| Decisão | Escolha | Alternativas | Motivo |
|---|---|---|---|
| Identificador | `evt_` + 20 caracteres base32 (`crypto.randomBytes`), gerado na aplicação | `cuid()` sem prefixo | O PRD e o contrato da API de parceiros usam `evt_*` |
| Data e hora | Campo `datetime-local`, interpretado em `APP_TIMEZONE` (`America/Sao_Paulo`) e gravado em `timestamptz` UTC | Exigir ISO com offset | Formulário nativo; o fuso já é configuração da F01 |
| "No futuro" | `startsAt > now()` no momento da validação, ao criar e ao editar | Margem mínima | Regra literal de R01 |
| Preço | Aceita `100`, `100,00`, `100,5` e `100.00`; até R$ 1.000.000,00; grava `price_cents` inteiro | Campo em centavos | PRD exige `100` ou `100,00` |
| Lotação | Inteiro de 1 a 100.000 | Sem teto | Evita overflow e entradas absurdas |
| Transporte | Route handlers `POST` com formulário HTML e `303`, flash em cookie (padrão da F02) | Server Actions | Verificável por `curl` e navegador; mesmo padrão da F02 |
| Evento alheio | Toda consulta usa `WHERE id = $1 AND organizer_id = $2`; ausência → `404` com "Evento não encontrado" (página e rotas `POST`) | `403` | R13: alheio é tratado como inexistente, sem revelar existência |
| Publicar inválido | Publicar `published` ou `cancelled` → `303` para a gestão com o flash "Só é possível publicar um rascunho", sem alteração | `409` | Experiência de formulário; o estado não muda |
| Editar cancelado | Rejeitado com o flash "Evento cancelado não pode ser editado" (o estado `cancelled` só surge na F08) | — | Prepara R11 sem depender da F08 |
| Lotação extensível | Edição em transação: `SELECT … FOR UPDATE` no evento, `countOccupiedSeats(tx, id)`, rejeição "A lotação não pode ser menor que as vagas ocupadas (N)" | Checagem fora da transação | Alinha com a regra de concorrência do AGENTS.md (R07/R03) |
| "À venda" | `isEventOnSale` = `status === "published"` | Checar data | R02; data passada é assunto da F04/F05 |
| Indicador na gestão | A página mostra "À venda: Sim/Não" calculado por `isEventOnSale` | — | Torna R02 observável nesta feature, antes de existir a vitrine |
| Seções reservadas | `<section id="checkin">`, `id="cancelamento"` e `id="painel"` com títulos "Check-in", "Cancelamento" e "Painel" e o texto "Ainda não disponível" | Omitir até as features chegarem | R04 exige as seções na página de gestão |

**Assumptions:**
- Decisões aplicadas sem entrevista, por instrução do usuário de seguir o fluxo completo; todas seguem as recomendações acima e podem ser revistas.
- Mensagens não fixadas pelo PRD: "Informe o nome (até 120 caracteres)", "Informe o local (até 200 caracteres)", "Informe a data e hora de início", "Só é possível publicar um rascunho", "Evento cancelado não pode ser editado", "Evento salvo", "Evento publicado".
- A lista `/organizer` é ordenada por data de início crescente; mostra nome, data e hora, status e link "Gerenciar".
- Rótulos de status: Rascunho, Publicado, Cancelado.

## 4. Component Overview

**`validation.ts`** — `eventFormSchema` recebe `name`, `startsAt`, `venue`, `capacity` e `price` (strings do formulário) e devolve `{ name, startsAt: Date, venue, capacity, priceCents }` ou erros por campo:
- `name`: trim, 1–120 → "Informe o nome (até 120 caracteres)"
- `startsAt`: formato `YYYY-MM-DDTHH:mm` → "Informe a data e hora de início"; no passado ou agora → "A data de início precisa estar no futuro"
- `venue`: trim, 1–200 → "Informe o local (até 200 caracteres)"
- `capacity`: `^\d+$`, 1–100000 → "A lotação deve ser um número inteiro maior ou igual a 1"
- `price`: `^\d{1,7}([.,]\d{1,2})?$`, > 0 → "O preço deve ser maior que zero"

**`repository.ts`**
- `listEventsByOrganizer(organizerId)` → eventos do dono ordenados por `starts_at`.
- `findOwnedEvent(organizerId, eventId)` → evento ou `null` (id mal formado também devolve `null`).
- `createEvent(organizerId, data)` → `status = draft`.
- `updateEvent(organizerId, eventId, data)` → em transação: trava a linha com `FOR UPDATE` filtrando pelo dono; `null` se não achou; erro de domínio se cancelado ou se `capacity < countOccupiedSeats(tx, id)`; grava.
- `publishEvent(organizerId, eventId)` → `UPDATE … SET status = 'published', published_at = now() WHERE id = $1 AND organizer_id = $2 AND status = 'draft'`; distingue "não encontrado" de "estado inválido".

**Rotas** (todas: checagem de origem; visitante → `303 /login?next=…`; participante → `303 /`):
- `POST /api/organizer/events` → sucesso `303 /organizer/events/{id}` com flash "Evento salvo"; erro `303 /organizer/events/new` com flash de erros e valores.
- `POST /api/organizer/events/{id}` → sucesso `303 /organizer/events/{id}` com "Evento salvo"; erro de validação `303` para a mesma página com erros; alheio ou inexistente `404`.
- `POST /api/organizer/events/{id}/publish` → sucesso `303 /organizer/events/{id}` com "Evento publicado"; estado inválido `303` com o erro; alheio ou inexistente `404`.

**Páginas**
- `/organizer`: título "Meus eventos", botão "Novo evento" (`/organizer/events/new`), tabela com nome, data, status e "Gerenciar"; estado vazio "Nenhum evento criado".
- `/organizer/events/new`: título "Novo evento", campos Nome, Data e hora de início, Local, Lotação e Preço (R$), botão "Salvar"; erro abaixo de cada campo.
- `/organizer/events/{id}`: título com o nome; status; "À venda: Sim/Não"; data e hora, local, lotação e preço formatados (`R$ 100,00`); formulário de edição preenchido e botão "Salvar alterações"; botão "Publicar" apenas em rascunho; seções reservadas.
- `not-found.tsx`: "Evento não encontrado", sem nenhum dado.

## 5. API Contracts

Formulário `application/x-www-form-urlencoded`, `Origin` igual à aplicação, cookie `catraca_session` de organizador.

**`POST /api/organizer/events`** — campos `name`, `startsAt` (`2027-03-10T20:00`), `venue`, `capacity`, `price` (`100,00`).

| Caso | Status | `Location` |
|---|---|---|
| Sucesso | 303 | `/organizer/events/evt_…` |
| Validação | 303 | `/organizer/events/new` (+ `catraca_flash`) |
| Visitante | 303 | `/login?next=%2Forganizer%2Fevents%2Fnew` |
| Participante | 303 | `/` |
| Origem divergente | 403 | — |

**`POST /api/organizer/events/{id}`** — mesmos campos.

| Caso | Status | `Location` |
|---|---|---|
| Sucesso | 303 | `/organizer/events/{id}` |
| Validação, cancelado ou lotação abaixo das vagas ocupadas | 303 | `/organizer/events/{id}` (+ flash) |
| Evento alheio, inexistente ou id mal formado | 404 | — (corpo "Evento não encontrado") |

**`POST /api/organizer/events/{id}/publish`** — sem campos.

| Caso | Status | `Location` |
|---|---|---|
| Rascunho publicado | 303 | `/organizer/events/{id}` |
| Já publicado ou cancelado | 303 | `/organizer/events/{id}` (+ flash "Só é possível publicar um rascunho") |
| Evento alheio, inexistente ou id mal formado | 404 | — |

Exemplo de flash de erro:

```json
{ "errors": { "startsAt": "A data de início precisa estar no futuro" }, "values": { "name": "Show", "startsAt": "2020-01-01T20:00", "venue": "Teatro", "capacity": "50", "price": "100,00" } }
```

## 6. Data Model

```sql
CREATE TYPE "event_status" AS ENUM ('draft', 'published', 'cancelled');

CREATE TABLE "events" (
  "id"            VARCHAR(24) PRIMARY KEY,
  "organizer_id"  TEXT NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "name"          VARCHAR(120) NOT NULL,
  "starts_at"     TIMESTAMPTZ(6) NOT NULL,
  "venue"         VARCHAR(200) NOT NULL,
  "capacity"      INTEGER NOT NULL CHECK ("capacity" >= 1),
  "price_cents"   INTEGER NOT NULL CHECK ("price_cents" > 0),
  "status"        "event_status" NOT NULL DEFAULT 'draft',
  "published_at"  TIMESTAMPTZ(6),
  "cancelled_at"  TIMESTAMPTZ(6),
  "created_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  "updated_at"    TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE INDEX "events_organizer_id_starts_at_idx" ON "events"("organizer_id", "starts_at");
CREATE INDEX "events_status_starts_at_idx" ON "events"("status", "starts_at");
```

- Os checks do banco repetem R01 como última barreira; a validação da aplicação é a fonte das mensagens.
- `cancelled_at` existe desde já para a F08.

## 7. Testing Strategy

| Test File | Test Type | Target | Coverage Goal |
|---|---|---|---|
| `__tests__/server/events/validation.test.ts` | Unit | schema do formulário | 95% |
| `__tests__/server/events/local-datetime.test.ts` | Unit | conversão de fuso | 100% |
| `__tests__/server/events/event-id.test.ts` | Unit | geração e validação do id | 100% |
| `__tests__/server/events/repository.int.test.ts` | Integration | repositório contra `db-test` | 90% |
| `__tests__/app/api/organizer/events/route.int.test.ts` | Integration | criação | 85% |
| `__tests__/app/api/organizer/events/[id]/route.int.test.ts` | Integration | edição | 85% |
| `__tests__/app/api/organizer/events/[id]/publish/route.int.test.ts` | Integration | publicação | 85% |

**`validation.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `parses price formats` | `100`, `100,00`, `100,5`, `100.00` | 10000, 10000, 10050, 10000 |
| `rejects non-positive price` | `0`, `0,00`, `-1`, `abc` | "O preço deve ser maior que zero" |
| `rejects invalid capacity` | `0`, `1.5`, `-3`, `abc` | "A lotação deve ser um número inteiro maior ou igual a 1" |
| `rejects past start` | ontem e agora | "A data de início precisa estar no futuro" |
| `interprets local time in app timezone` | `2027-03-10T20:00` | `2027-03-10T23:00:00Z` |

**`repository.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `creates draft owned by organizer` | criação | `status = draft`; `id` com prefixo `evt_` |
| `scopes reads by owner` | `findOwnedEvent` com outro organizador | `null` |
| `lists only own events` | eventos de A e B | lista de A sem eventos de B |
| `publishes only drafts` | publicar duas vezes | segunda chamada retorna estado inválido; `published_at` inalterado |
| `rejects capacity below occupied seats` | `countOccupiedSeats` substituído por fake que devolve 5 | erro de lotação; evento inalterado |
| `rejects foreign update` | B edita evento de A | `null`; evento inalterado |

**Rotas (integração):** sucesso de criação com `Location` e linha gravada; erros por campo sem gravar; edição de preço em publicado; publicação; `404` para B em edição e publicação, com evento inalterado; visitante e participante redirecionados; `403` de origem.

**E2E (navegador, fora do Jest):** criar → gestão com "Rascunho" e "À venda: Não"; publicar → "Publicado" e "À venda: Sim"; B abre a URL de A → "Evento não encontrado".
