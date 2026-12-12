# Spec: Vitrine e Meus ingressos

## 1. Technical Overview

**What:** a face pública de vendas do Catraca:
- vitrine `/` com os eventos publicados e não cancelados, com nome, data e hora, local, preço e vagas disponíveis;
- página pública do evento `/events/{id}`, com os mesmos dados e o formulário de compra (número do cartão), ou "Ingressos esgotados" no lugar do formulário quando não há vaga;
- rota de formulário `POST /api/events/{id}/purchases`, que chama a operação de compra da F04 no canal `storefront` e responde `303` com flash, no padrão da F02;
- "Meus ingressos" `/my-tickets`, que deixa de ser a casca da F02 e lista os ingressos do participante logado com evento, data, status (rótulo em português) e código.

**Why:** é a superfície que exercita, para o participante, as regras R02 (só publicado e não cancelado aparece e vende), R05 (vagas disponíveis), R06 (compra pendente respondida sem esperar o gateway), R07 (a vitrine exibe exatamente "Ingressos esgotados"), R08 (o status muda com a resposta do gateway) e R09 (evento, status e código em "Meus ingressos"). Nenhuma regra de lotação ou transição de status é reimplementada aqui: tudo vem da F04.

**Scope:**

**Included:**
- Leitura do catálogo à venda em `src/server/storefront/`: lista ordenada por data de início e busca de um evento à venda, ambas com vagas disponíveis obtidas de `getSeatAvailability` (F04)
- Leitura dos ingressos do comprador logado, com o nome e a data do evento
- Rótulos de status do ingresso em português: pendente, confirmado, recusado, cancelado, estornado
- Página `/` (substitui o placeholder da F01) e página `/events/{id}` com `not-found.tsx` ("Evento não encontrado")
- Formulário de compra com o campo "Número do cartão" e o botão "Comprar"; para visitante o mesmo formulário leva ao login; para organizador o formulário não aparece
- Route handler `POST /api/events/{id}/purchases`: checagem de origem, exigência de participante, chamada a `purchaseTicket`, tradução dos erros em mensagens da vitrine
- Página `/my-tickets` com a lista real de ingressos e o aviso de compra registrada
- Extensão do `src/proxy.ts` para entregar o flash de formulário a `/events/{id}` e `/my-tickets`
- Integrado de preocupações transversais: proteção de origem e flash de formulário (F02), guard por papel (F02), formatação pt-BR de data e preço (F03)

**Input contracts (Consumes):**
- F02: identidade do usuário logado (`id`, `name`, `email`, `role`) via `getCurrentUser()`, `requireRole("participant", …)` e `authorizeRoute(request, "participant", next)`; `loginPath(next)`; padrões `form-flash`, `read-flash`, `http` (`seeOther`, `forbidden`, `rejectsCrossOrigin`, `readForm`, `formField`) e `same-origin`
- F03: evento — `id` (`evt_*`), `name`, `startsAt`, `venue`, `priceCents`, `status`; `isEventId`, `isEventOnSale`; `formatEventDateTime`, `formatPriceCents`; `APP_TIMEZONE`
- F04: `purchaseTicket({ eventId, channel: "storefront", buyer, cardNumber })` → `{ ok: true, ticket }` ou `{ ok: false, error: "invalid_request" | "event_not_available" | "sold_out" }`; ingresso (`id`, `code`, `eventId`, `status`, `buyerUserId`, `createdAt`); `getSeatAvailability(eventId)` → `{ capacity, occupied, available }`

**Output contracts (Provides):**
- Vitrine pública `/` e página pública do evento `/events/{id}`, exibidas apenas para eventos publicados e não cancelados; evento em rascunho, cancelado ou inexistente responde 404 "Evento não encontrado" (consumido por F08, que verifica que o evento cancelado sai da vitrine e deixa de oferecer a compra)
- Rótulos de status do ingresso em `src/server/tickets/labels.ts` (reutilizáveis por F07 e F09)

**Excluded:**
- Lotação, trava, código, preço gravado e gateway (F04)
- API de parceiros (F06), check-in (F07), cancelamento (F08), painel (F09)
- Atualização em tempo real, paginação, busca e filtros na vitrine
- Cancelamento ou transferência de ingresso pelo participante

## 2. Architecture Impact

| Componente | Caminho | Mudança |
|---|---|---|
| Catálogo | `src/server/storefront/catalog.ts` | `listOnSaleEvents()`, `findOnSaleEvent(id)` com vagas disponíveis |
| Ingressos do comprador | `src/server/storefront/my-tickets.ts` | `listTicketsForBuyer(userId)` |
| Mensagens | `src/server/storefront/messages.ts` | textos da vitrine e tradução dos erros da compra em flash |
| Rótulos | `src/server/tickets/labels.ts` | `TICKET_STATUS_LABELS` |
| Vitrine | `src/app/page.tsx` | substitui o placeholder pela lista |
| Página do evento | `src/app/events/[id]/page.tsx` | dados, vagas, formulário ou "Ingressos esgotados" |
| Não encontrado | `src/app/events/[id]/not-found.tsx` | "Evento não encontrado" e, se houver, a mensagem do flash |
| Formulário | `src/app/events/_components/purchase-form.tsx` | campo do cartão, botão "Comprar", erros |
| Rota de compra | `src/app/api/events/[id]/purchases/route.ts` | `POST` de formulário |
| Meus ingressos | `src/app/my-tickets/page.tsx` | substitui a casca da F02 |
| Proxy | `src/proxy.ts` | flash também em `/events/{id}` e `/my-tickets` |
| Estilos | `src/app/globals.css` | lista de eventos e tabela de ingressos |
| Documentação | `README.md` | endereços e comportamento da vitrine e da compra |

```mermaid
graph TD
    V[Visitante ou participante] --> H["/ (vitrine)"]
    V --> P["/events/{id}"]
    P -->|"POST cardNumber"| R["/api/events/{id}/purchases"]
    R --> G["authorizeRoute participant (F02)"]
    R --> PT["purchaseTicket storefront (F04)"]
    PT --> DB[(PostgreSQL)]
    R -->|"303 + flash"| M["/my-tickets"]
    R -->|"303 + flash"| P
    H --> C["catalog.ts"]
    P --> C
    C --> SA["getSeatAvailability (F04)"]
    M --> MT["my-tickets.ts"]
    C --> DB
    MT --> DB
    SA --> DB
```

## 3. Technical Decisions

| Decisão | Escolha | Alternativas | Motivo |
|---|---|---|---|
| Transporte da compra | Route handler `POST /api/events/{id}/purchases` com formulário HTML, `303` e flash em cookie (padrão da F02/F03) | Server Action | Verificável por `curl` e navegador; mesmo padrão já avaliado nas features anteriores |
| Caminho da rota | `/api/events/{id}/purchases` | `/api/storefront/...` | Espelha o recurso da API de parceiros sem colidir com `/api/partner/*` |
| Exigência de login | `authorizeRoute(request, "participant", "/events/{id}")`: visitante ou sessão expirada → `303 /login?next=%2Fevents%2F{id}`; organizador → `303 /organizer` | Página intermediária | Reaproveita o guard da F02; o login da F02 já devolve o participante ao `next` |
| Formulário para visitante | O formulário aparece também para o visitante, com a nota "Entre para comprar"; o envio leva ao login | Esconder o formulário | O PRD fala em "visitante que tenta comprar"; a tentativa precisa existir |
| Organizador na página do evento | Sem formulário; texto "Organizadores não compram ingressos" | Mostrar e rejeitar | PRD: "Organizador logado vê a vitrine, mas não compra" |
| Comprador | `buyer` com o `id` e o e-mail da conta da sessão, no formato exigido por `purchaseTicket` | Pedir e-mail no formulário | O ingresso fica vinculado à conta e aparece só em "Meus ingressos" do comprador |
| Tradução de erros | `invalid_request` → erro do campo `cardNumber` "Informe um número de cartão com 16 dígitos"; `sold_out` → erro geral "Ingressos esgotados"; `event_not_available` → erro geral "Este evento não está mais à venda"; todos `303 /events/{id}` | `4xx` com página | Experiência de formulário; mensagens do PRD |
| Evento indisponível na compra | O redirecionamento leva a `/events/{id}`, que responde 404 "Evento não encontrado"; o `not-found.tsx` lê o flash e mostra também "Este evento não está mais à venda" | Redirecionar para `/` | A mensagem do PRD chega ao usuário sem expor dados do evento |
| Sucesso | `303 /my-tickets` com o aviso "Compra registrada. Recarregue a página para acompanhar o pagamento." | Página de confirmação | PRD: o participante é levado a "Meus ingressos" |
| Vagas na vitrine | `getSeatAvailability` (F04) para cada evento, em paralelo | `GROUP BY` próprio | Uma única fonte da fórmula de R05; a vitrine tem poucos eventos |
| Esgotado | `available === 0` → "Ingressos esgotados" no lugar do formulário na página e no lugar de "Vagas disponíveis" na vitrine | Só na página | R07 exige o texto exato; mostrar também na lista não custa nada |
| Filtro da vitrine | `status = 'published'` (via `isEventOnSale`), ordenado por `starts_at` e `created_at`; sem filtro de data | Esconder eventos passados | Mesma regra de "à venda" da F03/F04; o fluxo usa datas futuras |
| Evento inválido na página | `isEventId` falso, inexistente, `draft` ou `cancelled` → `notFound()` (HTTP 404) | Página com status 200 | Não revela existência de rascunhos |
| Renderização | Páginas dinâmicas (leem cookies e banco a cada requisição); sem cache | ISR | "Recarregar a página basta" exige dado fresco |
| Ingressos listados | `buyer_user_id = sessão`, ordenados por `created_at` decrescente; inclui ingressos de eventos cancelados | Filtrar por status | R09: cada ingresso que o participante comprou |
| Rótulos | Minúsculos, exatamente: pendente, confirmado, recusado, cancelado, estornado | Capitalizados | Texto do brief e do PRD |

**Assumptions:**
- Decisões aplicadas sem entrevista (Auto-Accept Policy do modo batch), por instrução do usuário de seguir o fluxo completo sem pausas; todas seguem as recomendações acima e podem ser revistas.
- Escopo: o PRD não separa Core e Full Scope para a F05; a feature inteira está no escopo.
- A F04 está sendo implementada em paralelo; esta spec usa a assinatura documentada em `docs/F04-motor-de-compra-e-gateway-simulado/spec.md`. Se o tipo de `buyer` diferir, vale o tipo exportado pela F04, sem mudar o comportamento.
- Mensagens não fixadas pelo PRD: "Nenhum evento à venda no momento", "Vagas disponíveis: N", "Entre para comprar", "Organizadores não compram ingressos", "Compra registrada. Recarregue a página para acompanhar o pagamento.", "Você ainda não tem ingressos" (já existente).
- Campos do formulário: `cardNumber` (rótulo "Número do cartão"); espaços digitados no número são mantidos e rejeitados pela validação da F04 (16 dígitos exatos).
- Superfícies do contrato: HTTP API (páginas e rota de formulário por `curl`) e UI (`playwright-cli`), as duas com sinal no PRD; não há `## Service`, porque a F08 consome as páginas, não uma função.
- Estados que só outras features produzem (evento cancelado pela F08; ingressos `cancelled` e `refunded`) são preparados no banco para exercitar esta feature, como no contrato da F04. Ingressos do canal `partner` (F06, fora do fecho de dependências) são criados pela CLI da F04 com `--buyer-email`, que executa a mesma operação no canal `partner`.
- Quality gate único detectado e aplicado: `./scripts/gates.sh`.
- Nenhuma dependência nova de pacote; nenhuma mudança de schema.

## 4. Component Overview

**`catalog.ts`**
- `listOnSaleEvents(db = getDb())` → `Array<{ id, name, startsAt, venue, priceCents, available }>` dos eventos `published`, ordenados por `starts_at` e `created_at`.
- `findOnSaleEvent(eventId, db = getDb())` → o mesmo formato com `capacity` e `available`, ou `null` quando o id é mal formado, o evento não existe ou não está à venda.

**`my-tickets.ts`**
- `listTicketsForBuyer(userId, db = getDb())` → `Array<{ id, code, status, createdAt, event: { id, name, startsAt } }>`, apenas `buyer_user_id = userId`, mais recentes primeiro.

**`messages.ts`**
- `STOREFRONT_MESSAGES` com `invalidCard`, `soldOut`, `notAvailable`, `purchased`, `noEvents`, `loginToBuy`, `organizerCannotBuy`.
- `purchaseErrorFlash(error)` → `{ errors: { cardNumber } }` para `invalid_request`, `{ errors: { form } }` para `sold_out` e `event_not_available`.

**`labels.ts` (tickets)** — `TICKET_STATUS_LABELS: Record<TicketStatus, string>`.

**Rota `POST /api/events/{id}/purchases`**
1. Origem diferente → `403`.
2. `authorizeRoute(request, "participant", "/events/{id}")` → visitante `303 /login?next=%2Fevents%2F{id}`; organizador `303 /organizer`.
3. Lê `cardNumber` do formulário.
4. `purchaseTicket({ eventId: id, channel: "storefront", buyer: { userId, email }, cardNumber })`.
5. Sucesso → `303 /my-tickets` com flash `notice`. Erro → `303 /events/{id}` com `purchaseErrorFlash(error)`.
6. Log JSON (`component: "storefront"`, `eventId`, `outcome`) sem o número do cartão.

**Páginas**
- `/`: título "Eventos à venda"; para cada evento, link com o nome para `/events/{id}`, data e hora (`formatEventDateTime`), local, preço (`formatPriceCents`) e "Vagas disponíveis: N" ou "Ingressos esgotados"; estado vazio "Nenhum evento à venda no momento".
- `/events/{id}`: título com o nome; data e hora, local, preço e "Vagas disponíveis: N"; se `available = 0`, "Ingressos esgotados" no lugar do formulário; senão, para visitante e participante, o formulário (com "Entre para comprar" para o visitante); para organizador, "Organizadores não compram ingressos"; erros do flash: `cardNumber` abaixo do campo, `form` como alerta.
- `not-found.tsx`: "Evento não encontrado" e, se o flash trouxer `errors.form`, essa mensagem; nenhum dado do evento.
- `/my-tickets`: `requireRole("participant", "/my-tickets")`; aviso do flash; tabela com Evento, Data, Status (rótulo) e Código (`<code>`); estado vazio "Você ainda não tem ingressos".

**Proxy** — `matcher` inclui `/events/:path*` e `/my-tickets`; o flash é entregue em `/events/{id}` e `/my-tickets`.

## 5. API Contracts

**`POST /api/events/{id}/purchases`** — `application/x-www-form-urlencoded`, `Origin` igual à aplicação, cookie `catraca_session`.

| Field | Type | Required | Validation | Description |
|---|---|---|---|---|
| `cardNumber` | string | sim | 16 dígitos (validado pela F04) | número do cartão |

Exemplo:

```text
cardNumber=4000000000000001
```

| Caso | Status | `Location` | Flash |
|---|---|---|---|
| Compra criada | 303 | `/my-tickets` | `{ "notice": "Compra registrada. Recarregue a página para acompanhar o pagamento." }` |
| Cartão inválido | 303 | `/events/{id}` | `{ "errors": { "cardNumber": "Informe um número de cartão com 16 dígitos" } }` |
| Esgotado | 303 | `/events/{id}` | `{ "errors": { "form": "Ingressos esgotados" } }` |
| Evento indisponível | 303 | `/events/{id}` | `{ "errors": { "form": "Este evento não está mais à venda" } }` |
| Visitante ou sessão inválida | 303 | `/login?next=%2Fevents%2F{id}` | — |
| Organizador | 303 | `/organizer` | — |
| Origem divergente | 403 | — | — |

Exemplo de flash decodificado:

```json
{ "errors": { "cardNumber": "Informe um número de cartão com 16 dígitos" }, "values": {} }
```

**Páginas (GET)**

| Caminho | Caso | Status |
|---|---|---|
| `/` | sempre | 200 |
| `/events/{id}` | publicado | 200 |
| `/events/{id}` | rascunho, cancelado, inexistente ou id mal formado | 404 com "Evento não encontrado" |
| `/my-tickets` | participante | 200 |
| `/my-tickets` | visitante | 3xx para `/login?next=%2Fmy-tickets` |
| `/my-tickets` | organizador | 3xx para `/organizer` |

## 6. Data Model

Sem mudança de schema. Consultas usadas:

```sql
SELECT id, name, starts_at, venue, price_cents, capacity
FROM events WHERE status = 'published' ORDER BY starts_at, created_at;

SELECT t.id, t.code, t.status, t.created_at, e.id, e.name, e.starts_at
FROM tickets t JOIN events e ON e.id = t.event_id
WHERE t.buyer_user_id = $1 ORDER BY t.created_at DESC;
```

O índice `events_status_starts_at_idx` (F03) atende a vitrine e `tickets_buyer_user_id_idx` (F04) atende "Meus ingressos".

## 7. Testing Strategy

| Test File | Test Type | Target | Coverage Goal |
|---|---|---|---|
| `__tests__/server/tickets/labels.test.ts` | Unit | rótulos | 100% |
| `__tests__/server/storefront/messages.test.ts` | Unit | tradução dos erros | 100% |
| `__tests__/server/storefront/catalog.int.test.ts` | Integration | catálogo contra `db-test` | 90% |
| `__tests__/server/storefront/my-tickets.int.test.ts` | Integration | ingressos do comprador | 90% |
| `__tests__/app/api/events/[id]/purchases/route.int.test.ts` | Integration | rota de compra | 90% |
| `__tests__/proxy.test.ts` | Unit | flash em `/events/{id}` e `/my-tickets` (extensão) | — |

**`labels.test.ts`**: os cinco status têm, respectivamente, pendente, confirmado, recusado, cancelado e estornado.

**`messages.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `maps invalid_request to card field` | erro de cartão | `errors.cardNumber` com a mensagem de 16 dígitos |
| `maps sold_out to form error` | esgotado | `errors.form = "Ingressos esgotados"` |
| `maps event_not_available to form error` | indisponível | `errors.form = "Este evento não está mais à venda"` |

**`catalog.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `lists only published events ordered by start` | rascunho, publicado, cancelado | só publicados, em ordem de `starts_at` |
| `includes available seats` | publicado com ingressos `pending`, `confirmed` e `declined` | `available = capacity − 2` |
| `reports zero when full` | lotação 1 ocupada | `available = 0` |
| `finds on-sale event` | publicado | dados e `available` |
| `returns null for unavailable` | rascunho, cancelado, inexistente, id mal formado | `null` |

**`my-tickets.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `lists only buyer tickets` | ingressos de dois participantes e um `partner` | só os do comprador |
| `includes event name and date` | ingresso de evento cancelado | evento presente |
| `orders newest first` | duas compras | a mais recente primeiro |

**`route.int.test.ts` (compra)**

| Test Function | Description | Assertions |
|---|---|---|
| `creates storefront ticket and redirects to my tickets` | participante, cartão válido | `303 /my-tickets`; ingresso `pending`, `channel = storefront`, `buyer_user_id` do participante |
| `rejects invalid card without ticket` | `123` e 15 dígitos | `303 /events/{id}`; flash `cardNumber`; nenhum ingresso |
| `reports sold out` | lotação 1 ocupada | flash "Ingressos esgotados"; um único ingresso |
| `reports unavailable event` | evento cancelado | flash "Este evento não está mais à venda"; nenhum ingresso |
| `redirects visitor to login with next` | sem cookie | `303 /login?next=%2Fevents%2F{id}`; nenhum ingresso |
| `redirects organizer` | cookie de organizador | `303 /organizer`; nenhum ingresso |
| `rejects cross origin` | `Origin` diferente | `403`; nenhum ingresso |

**E2E (navegador, fora do Jest):** visitante vê a vitrine; participante compra com `4000000000000001` e vê "pendente" e depois "confirmado" em "Meus ingressos"; cartão inválido mostra a mensagem; visitante que tenta comprar volta à página do evento depois do login; evento esgotado mostra "Ingressos esgotados".
