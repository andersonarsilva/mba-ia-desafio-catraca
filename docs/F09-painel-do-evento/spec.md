# Spec: Painel do evento

## 1. Technical Overview

**What:** painel do evento na página de gestão `/organizer/events/{id}`, na seção reservada `<section id="painel">`, com seis números de rótulo fixo, contando as vendas da vitrine e da API de parceiros:
- **Confirmados** — ingressos `confirmed`, inclusive os que já passaram pelo check-in;
- **Pendentes** — ingressos `pending`;
- **Check-ins** — ingressos `confirmed` com `checked_in_at` preenchido;
- **Vagas disponíveis** — lotação − (pendentes + confirmados), e zero em evento `cancelled` (R05);
- **Receita** — soma de `tickets.price_cents` dos ingressos `confirmed` (preço gravado na compra), formatada em reais (`R$ 350,00`);
- **Estornados** — ingressos `refunded`.

**Why:** R12 é a regra em que a primeira tentativa "somou estorno como receita". Aqui os seis números saem de uma única consulta SQL sobre o estado atual dos ingressos, a cada carregamento da página, sem contador desnormalizado que possa divergir do estado real. A receita usa o `price_cents` gravado em cada ingresso (R03), nunca o preço atual do evento. A consulta filtra pelo `organizer_id` da sessão (R13), e a regra de vagas é a mesma da F04 (`getSeatAvailability`), então painel, vitrine, API de parceiros e CLI mostram o mesmo número.

**Scope:**

**Included:**
- Serviço `getEventDashboard(organizerId, eventId)` em `src/server/dashboard/`, com uma consulta agregada sobre `events` + `tickets` escopada pelo dono
- Montagem das seis métricas na ordem do brief, com rótulo, chave estável (`data-metric`) e valor já formatado
- Reuso da regra de vagas disponíveis da F04: a função pura que hoje é privada em `src/server/tickets/seats.ts` passa a ser exportada e usada pelo painel
- Seção "Painel" da página de gestão (substitui o placeholder "Ainda não disponível" da F03), sempre visível para o dono, inclusive com valores zero, em rascunho, publicado e cancelado
- Recálculo a cada carregamento da página (a página já é dinâmica por ler cookies; nenhuma camada de cache)
- Integrado de preocupações transversais: escopo do organizador (R13) por `organizer_id` na consulta; log estruturado não é necessário (leitura sem efeito colateral)

**Input contracts (Consumes):**
- F04: ingresso — `status` (`pending | confirmed | declined | cancelled | refunded`), `price_cents` gravado na compra, `event_id`; regra de vagas disponíveis (R05) em `src/server/tickets/seats.ts`
- F06: ingressos do canal `partner` — mesma tabela `tickets`, contados sem distinção de canal
- F07: `tickets.checked_in_at` (marcação de check-in)
- F08: evento com `status = cancelled`; ingressos `refunded` e `cancelled`
- F03 (transitivo): `findOwnedEvent`, página de gestão com a seção reservada `#painel`, `formatPriceCents`

**Output contracts (Provides):**
- Nenhum para outras features (F09 é folha do grafo). O painel é exibido apenas na página de gestão.

**Excluded:**
- Quebra por canal (vitrine × API), gráficos, histórico, exportação
- Lista de ingressos do evento na página de gestão
- Atualização em tempo real (o PRD aceita recarregar a página)
- Rota JSON ou comando de CLI para o painel

## 2. Architecture Impact

| Componente | Caminho | Mudança |
|---|---|---|
| Vagas (F04) | `src/server/tickets/seats.ts` | exporta `computeAvailableSeats(event, occupied)` (hoje a função privada `availableSeats`); `getSeatAvailability` e `listSeatAvailability` continuam iguais |
| Serviço | `src/server/dashboard/event-dashboard.ts` | `getEventDashboard(organizerId, eventId, db)` |
| Métricas | `src/server/dashboard/metrics.ts` | `DASHBOARD_METRICS` (chave + rótulo) e `toDashboardMetrics(dashboard)` com os valores formatados |
| Seção | `src/app/organizer/events/[id]/_components/dashboard-section.tsx` | `<section id="painel">` com a lista de métricas |
| Gestão | `src/app/organizer/events/[id]/page.tsx` | carrega o painel depois de `findOwnedEvent` e troca o placeholder de `#painel` por `<DashboardSection>` |
| Documentação | `README.md` | o que cada número do painel conta e como lê-lo por `curl` |

```mermaid
graph TD
    A[Organizador] -->|"GET (recarregar)"| B["/organizer/events/{id}"]
    B --> C["requireRole organizer (F02)"]
    B --> D["findOwnedEvent (F03)"]
    D -->|"alheio"| E["notFound: Evento não encontrado"]
    D -->|"dono"| F["getEventDashboard(organizerId, eventId)"]
    F --> G[("events JOIN tickets, uma consulta")]
    F --> H["computeAvailableSeats (F04)"]
    F --> I["toDashboardMetrics + formatPriceCents"]
    I --> J["section #painel: 6 métricas"]
    K["Compra F04/F05/F06"] --> G
    L["Gateway F04"] --> G
    M["Check-in F07"] --> G
    N["Cancelamento F08"] --> G
```

## 3. Technical Decisions

| Decisão | Escolha | Alternativa considerada | Trade-off |
|---|---|---|---|
| Fonte dos números | Uma única consulta agregada (`COUNT(*) FILTER (WHERE …)` e `SUM(price_cents) FILTER (WHERE status = 'confirmed')`) sobre `events LEFT JOIN tickets`, a cada carregamento | Contadores desnormalizados em `events`; várias consultas `count` separadas | Uma instrução SQL lê um único snapshot do Postgres: os seis números são coerentes entre si mesmo com o worker do gateway escrevendo; custo O(ingressos do evento), coberto pelo índice `tickets(event_id, status)` e irrelevante para eventos pequenos |
| Receita | `SUM(tickets.price_cents)` dos `confirmed`, nunca `events.price_cents × confirmados` | Preço atual do evento | R03/R12: mudança de preço vale só para compras novas; o preço pago já está gravado no ingresso (F04) |
| Check-ins | `status = 'confirmed' AND checked_in_at IS NOT NULL` | `checked_in_at IS NOT NULL` | Ingresso com check-in estornado no cancelamento continua com `checked_in_at`, mas não é mais confirmado; o PRD define Check-ins como "confirmados com check-in" |
| Vagas disponíveis | `computeAvailableSeats({ capacity, status }, pendentes + confirmados)` exportada de `seats.ts` (F04) | Reimplementar a fórmula no painel; chamar `getSeatAvailability` | Uma única regra de R05 para painel, vitrine, API e CLI, sem consulta extra |
| Escopo (R13) | A consulta filtra `events.organizer_id = $organizerId`; a página só a chama depois de `findOwnedEvent` | Confiar só no `findOwnedEvent` da página | AGENTS.md: toda consulta da área de organizador filtra pelo dono; defesa em profundidade |
| Formatação da receita | `formatPriceCents` da F03 (`Intl.NumberFormat pt-BR BRL`, espaço comum) → `R$ 0,00`, `R$ 350,00`, `R$ 2.469,12` | Formatação própria | Mesmo formato do preço exibido na gestão e na vitrine |
| Marcação HTML | `<dl class="dashboard">` com um `<div data-metric="<chave>">` por número, contendo `<dt>` (rótulo) e `<dd>` (valor); chaves `confirmed`, `pending`, `checked-in`, `available`, `revenue`, `refunded` | Tabela; só texto | Acessível e legível por navegador e por `curl` sem depender da ordem do HTML |
| Posição na página | Mantém a seção reservada `#painel` da F03, depois de check-in e cancelamento | Mover o painel para o topo | Não mexe no layout das features anteriores; R04 só exige que o painel esteja na página de gestão |
| Atualização | Server Component sem cache; recarregar a página recalcula | Polling no cliente | Fora de escopo do PRD (tempo real); zero JavaScript |

**Assumptions:**
- Decisões aplicadas sem entrevista (Auto-Accept Policy do `spec-writer`, Batch Mode), porque o usuário pediu para rodar o fluxo completo sem pausas; todas podem ser revistas.
- Escopo: o PRD não separa Core e Full Scope para a F09; a spec cobre a feature inteira.
- Superfícies do contrato: HTTP API (página de gestão lida por `curl`, rotas das features anteriores para preparar o estado, `psql` para conferir), UI (página de gestão por `playwright-cli`) e E2E (passos 9–10, 12–14 e 15 do fluxo do avaliador), por haver sinal de cada uma no PRD. Não há superfície CLI nem rota JSON nova.
- Quality gate: apenas `./scripts/gates.sh`, detectado no AGENTS.md e usado pelos contratos anteriores.
- Rótulos exatos: "Confirmados", "Pendentes", "Check-ins", "Vagas disponíveis", "Receita", "Estornados" (brief, R12), na ordem do brief; título da seção "Painel" (já reservado pela F03).
- Chaves `data-metric` (`confirmed`, `pending`, `checked-in`, `available`, `revenue`, `refunded`) são decisão desta spec, para leitura estável por `curl`.
- O painel aparece também em evento rascunho (todos os ingressos zero, Vagas disponíveis = lotação), porque a seção é sempre visível na página de gestão e R05 só zera as vagas em evento cancelado.
- Ingressos `declined` e `cancelled` não aparecem em nenhum dos seis números (não são pedidos pelo brief) e não entram na receita.
- Sem migration: `tickets.price_cents`, `tickets.checked_in_at`, `events.cancelled_at` e o índice `tickets(event_id, status)` vêm da F04, F07 e F03.
- A F08 está sendo implementada em paralelo a esta spec; o contrato usa a rota e os botões descritos em `docs/F08-cancelamento-de-evento/contract.md` (`POST /api/organizer/events/{id}/cancel` com `confirm=yes`; "Cancelar evento" → "Confirmar cancelamento"). A F08 altera `page.tsx` (seção de cancelamento e lista de seções reservadas); a F09 parte de `develop` com a F08 integrada e substitui apenas o placeholder de `#painel`, na forma que ele tiver depois da F08.
- O contrato prepara todo o estado pelas rotas reais da F03–F08 (todas no fecho de dependências da F09 pela Seção 8 do PRD: F04, F06, F07, F08 e, transitivamente, F01, F02, F03 e F05); SQL é usado só para conferir.

## 4. Component Overview

**Backend:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|---|---|---|---|
| `src/server/tickets/seats.ts` | Modified | Regra de vagas (F04) | Exportar `computeAvailableSeats(event: { capacity; status }, occupied)`: `cancelled` → 0; senão `max(capacity − occupied, 0)`; usada por `getSeatAvailability`, `listSeatAvailability` e pelo painel |
| `src/server/dashboard/event-dashboard.ts` | New | Leitura do painel | `getEventDashboard(organizerId, eventId, db = getDb())` → `EventDashboard \| null`; `isEventId` falso → `null`; uma consulta `$queryRaw` agregada escopada pelo dono; converte `bigint` em `number`; calcula `availableSeats` com `computeAvailableSeats` |
| `src/server/dashboard/metrics.ts` | New | Rótulos e valores | `DASHBOARD_METRICS` (ordem fixa: chave + rótulo); `toDashboardMetrics(dashboard)` → `{ key, label, value }[]`, com contagens como texto e `revenue` por `formatPriceCents` |

Tipo `EventDashboard`:

```text
{
  confirmed: number;      // status = confirmed
  pending: number;        // status = pending
  checkedIn: number;      // status = confirmed AND checked_in_at IS NOT NULL
  availableSeats: number; // computeAvailableSeats({ capacity, status }, pending + confirmed)
  revenueCents: number;   // SUM(price_cents) WHERE status = confirmed
  refunded: number;       // status = refunded
}
```

**Frontend:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|---|---|---|---|
| `src/app/organizer/events/[id]/_components/dashboard-section.tsx` | New | Seção "Painel" | `<section id="painel" aria-labelledby="painel-titulo">`, `<h2>Painel</h2>`, `<dl class="dashboard">` com um `<div data-metric>` por métrica (`<dt>` rótulo, `<dd>` valor); sem estado vazio: zeros são exibidos |
| `src/app/organizer/events/[id]/page.tsx` | Modified | Página de gestão | Depois de `findOwnedEvent`, chama `getEventDashboard(organizer.id, event.id)`; troca o placeholder de `#painel` por `<DashboardSection metrics={toDashboardMetrics(dashboard)} />`; o painel é renderizado em todos os status do evento |

**Documentação:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|---|---|---|---|
| `README.md` | Modified | Uso | O que cada número conta; leitura por `curl` com o cookie do organizador e `data-metric` |

**Database:** sem migration.

## 5. API Contracts

Não há endpoint novo. A superfície é a página existente:

**`GET /organizer/events/{id}`** — cookie `catraca_session` de organizador.

| Situação | Status | Corpo |
|---|---|---|
| Dono do evento | 200 | página de gestão com `<section id="painel">` e as seis métricas |
| Organizador que não é o dono, id inexistente ou mal formado | 404 | "Evento não encontrado", sem nome, números ou seção "Painel" |
| Participante | 3xx | redireciona para `/` |
| Visitante | 3xx | redireciona para `/login?next=%2Forganizer%2Fevents%2F{id}` |

**Fragmento HTML esperado (evento E1 do passo 9 do fluxo):**

```html
<section id="painel" aria-labelledby="painel-titulo">
  <h2 id="painel-titulo">Painel</h2>
  <dl class="dashboard">
    <div data-metric="confirmed"><dt>Confirmados</dt><dd>3</dd></div>
    <div data-metric="pending"><dt>Pendentes</dt><dd>0</dd></div>
    <div data-metric="checked-in"><dt>Check-ins</dt><dd>0</dd></div>
    <div data-metric="available"><dt>Vagas disponíveis</dt><dd>0</dd></div>
    <div data-metric="revenue"><dt>Receita</dt><dd>R$ 350,00</dd></div>
    <div data-metric="refunded"><dt>Estornados</dt><dd>0</dd></div>
  </dl>
</section>
```

**Retorno de `getEventDashboard` (mesmo estado):**

```json
{ "confirmed": 3, "pending": 0, "checkedIn": 0, "availableSeats": 0, "revenueCents": 35000, "refunded": 0 }
```

## 6. Data Model

Sem alteração de schema. Consulta usada pelo serviço:

```sql
SELECT e.capacity,
       e.status,
       COUNT(t.id) FILTER (WHERE t.status = 'confirmed')                              AS confirmed,
       COUNT(t.id) FILTER (WHERE t.status = 'pending')                                AS pending,
       COUNT(t.id) FILTER (WHERE t.status = 'confirmed' AND t.checked_in_at IS NOT NULL) AS checked_in,
       COUNT(t.id) FILTER (WHERE t.status = 'refunded')                               AS refunded,
       COALESCE(SUM(t.price_cents) FILTER (WHERE t.status = 'confirmed'), 0)::bigint  AS revenue_cents
FROM events e
LEFT JOIN tickets t ON t.event_id = e.id
WHERE e.id = $1 AND e.organizer_id = $2
GROUP BY e.id;
```

| Tabela | Colunas | Uso |
|---|---|---|
| `events` | `id`, `organizer_id`, `capacity`, `status` | escopo do dono; vagas; zero em `cancelled` |
| `tickets` | `event_id`, `status`, `price_cents`, `checked_in_at`; índice `tickets_event_id_status_idx` | contagens e receita |

Conferência equivalente (usada no contrato):

```sql
SELECT status, count(*), sum(price_cents), count(checked_in_at) FROM tickets WHERE event_id = $1 GROUP BY status;
```

## 7. Testing Strategy

| Test File | Test Type | Target | Coverage Goal |
|---|---|---|---|
| `__tests__/server/dashboard/event-dashboard.int.test.ts` | Integration (`db-test`) | `getEventDashboard` | 100% |
| `__tests__/server/dashboard/metrics.test.ts` | Unit | `toDashboardMetrics`, `DASHBOARD_METRICS` | 100% |
| `__tests__/server/tickets/seats.int.test.ts` | Integration (alterado) | `computeAvailableSeats` exportada | — |

**`event-dashboard.int.test.ts`** (dados por `seedEvent`/`seedTicket` de `__tests__/support/`):

| Test Function | Description | Assertions |
|---|---|---|
| `returns zeros for event without tickets` | evento publicado de lotação 50 | todas as contagens 0; `revenueCents` 0; `availableSeats` 50 |
| `counts each status once` | `confirmed` ×2, `pending`, `declined`, `cancelled`, `refunded` | `confirmed` 2, `pending` 1, `refunded` 1; `declined`/`cancelled` não aparecem |
| `counts both channels` | `confirmed` `storefront` e `confirmed` `partner` | `confirmed` 2; receita soma os dois |
| `revenue uses recorded price` | `confirmed` com 10000 e 15000; evento com `price_cents` 15000 | `revenueCents` 25000 |
| `revenue ignores non confirmed` | `refunded`, `cancelled`, `declined`, `pending` com preço | `revenueCents` 0 |
| `checked in counts only confirmed` | `confirmed` com check-in, `confirmed` sem, `refunded` com `checkedInAt` | `checkedIn` 1; `confirmed` 2 |
| `available seats follow R05` | lotação 5 com `pending` e `confirmed` | `availableSeats` 3 |
| `cancelled event has zero seats` | evento `cancelled` com `refunded` e `cancelled` | `availableSeats` 0; `confirmed` 0; `refunded` 1 |
| `returns null for other organizer` | evento de `org.a`, chamada com o id de `org.b` | `null` |
| `returns null for malformed or missing id` | `"x"` e `evt_` inexistente | `null` |

**`metrics.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `keeps label order` | qualquer painel | rótulos em ordem: Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita, Estornados |
| `formats revenue in reais` | 0, 35000, 246912 | `R$ 0,00`, `R$ 350,00`, `R$ 2.469,12` (espaço comum) |
| `formats counts as integers` | contagens 0 e 3 | `"0"` e `"3"` |

**Alteração em teste existente:** `seats.int.test.ts` cobre `computeAvailableSeats` (`cancelled` → 0; ocupadas acima da lotação → 0).

**E2E (navegador, fora do Jest):** passos 9–10 (painel de E1 com Receita R$ 350,00 e Check-ins 1 depois do check-in de C1), 12–14 (painel de E3 depois do cancelamento) e 15 (painel de E4 depois da rajada) do fluxo do avaliador; organizador B abrindo a gestão de E1 vê "Evento não encontrado" sem o painel.
