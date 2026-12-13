# Catraca

Venda de ingressos para eventos pequenos. As regras de negócio (R01–R13) estão no [brief](docs/brief.md) e o escopo no [PRD](docs/PRD.md).

## Pré-requisitos

Docker com Docker Compose v2, Git e Node.js LTS (22 ou mais recente). Nenhum arquivo `.env` e nenhuma chave de pagamento são necessários: um clone limpo sobe com os defaults embutidos.

## Como rodar

| Ação | Comando |
|---|---|
| Subir (build, migrations, seed e espera do health) | `./scripts/up.sh` |
| Derrubar (containers e portas) | `./scripts/down.sh` |
| Derrubar e apagar o banco | `./scripts/down.sh --clean` |
| Reexecutar a seed com o ambiente no ar | `./scripts/seed.sh` |
| Gates (lint, typecheck, Jest `--maxWorkers=1`, checagens) | `./scripts/gates.sh` |
| Gates da entrega final (checagens estritas) | `./scripts/gates.sh --final` |

A primeira subida leva de 2 a 5 minutos por causa do build da imagem. O `up.sh` só termina quando `GET /api/health` responde 200 e imprime os endereços.

## Endereços

| Nome | Valor |
|---|---|
| `$WEB` (vitrine e área do organizador) | `http://localhost:3000` |
| `$API` (API de parceiros e health) | `http://localhost:3000` |
| Health | `GET http://localhost:3000/api/health` → `{ "status": "ok", "db": "ok", "gateway": "simulated" }` |

Nas branches `feat/F<NN>-*` o `scripts/lib/resolve-env.sh` isola cada worktree: projeto `catraca-f<nn>`, aplicação em `3000 + 10·NN` e banco de testes em `5433 + 10·NN` (ex.: `feat/F01-*` usa a porta `3010`). Valores já exportados de `COMPOSE_PROJECT_NAME`, `APP_PORT` e `TEST_DB_PORT` têm precedência. Nas demais branches valem `catraca`, `3000` e `5433`.

O banco de desenvolvimento não expõe porta no host:

```bash
docker compose exec db psql -U catraca -d catraca
```

Em branch `feat/F<NN>-*`, rode antes `source scripts/lib/resolve-env.sh` para que os comandos `docker compose` encontrem o projeto isolado.

## Credenciais de desenvolvimento

Criadas pela seed a cada subida (idempotente, preserva o `id` das contas):

| Conta | E-mail | Senha | Papel |
|---|---|---|---|
| Organizador A | `org.a@catraca.dev` | `catraca123` | `organizer` |
| Organizador B | `org.b@catraca.dev` | `catraca123` | `organizer` |
| Participante Seed | `participante@catraca.dev` | `catraca123` | `participant` |

API de parceiros: chave `catraca-partner-dev-key`, enviada no cabeçalho `X-Api-Key`.

## Contas e acesso

| Endereço | Quem acessa | Comportamento |
|---|---|---|
| `/signup` | visitante | cadastro de participante (nome de 1 a 100 caracteres, e-mail único sem diferenciar maiúsculas, senha de 8 a 72 caracteres); sucesso faz login e leva à vitrine `/` |
| `/login` | visitante | participante vai para `/` ou para o `next` interno de onde veio; organizador vai sempre para `/organizer` |
| `/organizer` e subpáginas | organizador | visitante é redirecionado para `/login?next=…`; participante, para `/` |
| `/my-tickets` | participante | visitante é redirecionado para `/login?next=%2Fmy-tickets`; organizador, para `/organizer` |

- Organizadores existem só pela seed; o cadastro cria sempre o papel `participant`.
- A sessão fica na tabela `sessions` (apenas o `sha256` do token) e no cookie `catraca_session` (`HttpOnly`, `SameSite=Lax`, 7 dias). "Sair" apaga a sessão no servidor e o cookie.
- Os formulários enviam `POST` para `/api/auth/signup`, `/api/auth/login` e `/api/auth/logout`, que respondem `303`. Envios por linha de comando precisam do cabeçalho `Origin: $WEB`; outra origem recebe `403`.

```bash
curl -i -X POST "$WEB/api/auth/login" -H "Origin: $WEB" \
  --data-urlencode email=org.a@catraca.dev --data-urlencode password=catraca123
```

## Eventos do organizador

| Endereço | O que faz |
|---|---|
| `/organizer` | "Meus eventos": só os eventos do organizador logado, por data de início, com status e link "Gerenciar" |
| `/organizer/events/new` | formulário de criação; o evento nasce em rascunho |
| `/organizer/events/{id}` | gestão: dados, "À venda: Sim/Não", edição (exceto em evento cancelado), botão "Publicar" (só em rascunho), as seções Check-in, Cancelamento e Painel |

Fluxo: criar (rascunho) → publicar (fica à venda) → editar a qualquer momento, inclusive o preço de um evento publicado, que passa a valer para as próximas compras [R03]. A data e hora de início é lida no fuso `APP_TIMEZONE` e precisa estar no futuro; a lotação é um inteiro de 1 a 100.000; o preço aceita `100`, `100,00` ou `100.00` e precisa ser maior que zero.

Evento de outro organizador, inexistente ou com id mal formado responde `404` "Evento não encontrado", na página e nas rotas [R13].

| Rota (`POST`, formulário) | Sucesso | Erro |
|---|---|---|
| `/api/organizer/events` | `303` para `/organizer/events/evt_…` | `303` para `/organizer/events/new` com os erros por campo |
| `/api/organizer/events/{id}` | `303` para a gestão | `303` para a gestão com os erros ("Evento cancelado não pode ser alterado" em evento cancelado); `404` se não for do organizador |
| `/api/organizer/events/{id}/publish` | `303` para a gestão | `303` com "Só é possível publicar um rascunho" ou "Evento cancelado não pode ser alterado"; `404` se não for do organizador |
| `/api/organizer/events/{id}/cancel` | `303` para a gestão com "Cancelamento concluído. Estornados: N. Cancelados: M." | sem `confirm=yes`: `303` para `?cancelar=1`; rascunho ou já cancelado: `303` com "Só é possível cancelar um evento publicado"; `404` se não for do organizador |

```bash
curl -i -X POST "$WEB/api/organizer/events" -H "Origin: $WEB" -b "catraca_session=<token>" \
  --data-urlencode "name=Show" --data-urlencode startsAt=2027-03-10T20:00 \
  --data-urlencode venue=Teatro --data-urlencode capacity=50 --data-urlencode price=100,00
```

## Compra e gateway simulado

A compra (`src/server/tickets/purchase.ts`) é a mesma operação para a vitrine e para a API de parceiros. Ela valida o cartão (16 dígitos) e o comprador antes de abrir a transação; depois trava a linha do evento com `SELECT … FOR UPDATE`, conta os ingressos `pending` + `confirmed` na mesma transação e só então cria o ingresso `pending`, com código de 8 caracteres `A–Z0–9` e o preço vigente do evento [R03, R05, R07, R09]. Erros, nesta ordem: `invalid_request`, `event_not_available` (inexistente, rascunho ou cancelado), `sold_out`. A resposta não espera o gateway.

O gateway simulado agenda a resposta em `payment_attempts.respond_at`; só os 4 últimos dígitos do cartão são gravados.

| Final do cartão | Resultado | Atraso |
|---|---|---|
| `0001` | aprovado → `confirmed` | 2–5 s |
| `0002` | recusado → `declined` | 2–5 s |
| `0003` | aprovado → `confirmed` | 30–40 s |
| `0004` | recusado → `declined` | 30–40 s |
| outro | recusado → `declined` | 2–5 s |

O atraso é multiplicado por `GATEWAY_DELAY_SCALE`. Um worker iniciado em `src/instrumentation.ts` (só no runtime Node do servidor) aplica a cada 500 ms as respostas vencidas, com `FOR UPDATE SKIP LOCKED` e transição condicional `WHERE status = 'pending'`: ingresso cancelado ou estornado nunca muda [R08, R11]. Como o agendamento está no banco, uma resposta que vence com a aplicação parada é aplicada logo depois da subida; uma falha no processamento incrementa `attempts`, grava `last_error` e a tentativa volta no ciclo seguinte.

Vagas disponíveis = lotação − (`pending` + `confirmed`), e zero em evento cancelado. A edição de lotação abaixo das vagas ocupadas é rejeitada com "A lotação não pode ser menor que as vagas ocupadas (N)".

### CLI de diagnóstico

`./scripts/catraca.sh` executa a CLI compilada dentro do container `app` (exige `./scripts/up.sh`) e imprime uma linha JSON. Código de saída: `0` sucesso, `3` erro de domínio, `2` uso inválido.

```bash
./scripts/catraca.sh purchase --event evt_… --card 4000000000000001 --buyer-email ana@example.com   # canal partner
./scripts/catraca.sh purchase --event evt_… --card 4000000000000001 --user participante@catraca.dev # canal storefront
./scripts/catraca.sh purchase --event evt_… --card 4000000000000001 --buyer-email b@example.com --concurrent 30
# {"requested":30,"created":5,"sold_out":25,"other":0}
./scripts/catraca.sh seats evt_…     # {"eventId":"evt_…","capacity":5,"occupied":2,"available":3}
./scripts/catraca.sh ticket tkt_…    # {"ticketId":"tkt_…","code":"…","status":"confirmed","priceCents":10000,"channel":"partner","checkedIn":false}
```

## Check-in

Na gestão do evento (`/organizer/events/{id}`), a seção "Check-in" tem o campo "Código do ingresso" e o botão "Validar". O código é aceito com espaços nas pontas e em minúsculas, e só vale para ingressos do próprio evento. O resultado aparece logo abaixo do campo (`.checkin-result`), seguido de "Código informado: …", e o campo volta vazio para o próximo código. Em evento cancelado, a seção mostra "Evento cancelado" no lugar do campo.

Ordem de avaliação [R10], sempre a partir do estado atual do evento e do ingresso:

| Situação | Mensagem |
|---|---|
| Código vazio | Informe o código do ingresso |
| Código inexistente ou de outro evento | Ingresso inválido para este evento |
| Evento cancelado | Evento cancelado |
| Ingresso `pending`, `declined`, `cancelled` ou `refunded` | Ingresso não confirmado |
| Check-in já feito | Ingresso já utilizado |
| Ingresso `confirmed` sem check-in | Entrada liberada |

A marcação é um `UPDATE … WHERE status = 'confirmed' AND checked_in_at IS NULL`: duas validações simultâneas do mesmo código liberam uma única entrada, e o status do ingresso continua `confirmed`. Evento de outro organizador responde `404` "Evento não encontrado" [R13].

```bash
curl -s -L -b jar -c jar -X POST "$WEB/api/organizer/events/evt_…/checkin" -H "Origin: $WEB" --data-urlencode code=K7Q2M9XA \
  | grep -o '<p class="checkin-result"[^<]*'
./scripts/catraca.sh ticket tkt_…    # "checkedIn":true depois do check-in
```

Preparar ingressos para exercitar o check-in:

| Ingresso | Como |
|---|---|
| Confirmado, canal `storefront` | `purchase --user participante@catraca.dev --card 4000000000000001` e aguardar até 5 s |
| Confirmado, canal `partner` | `purchase --buyer-email ana@example.com --card 4000000000000001` e aguardar até 5 s |
| Recusado | `purchase … --card 4000000000000002` e aguardar até 5 s |
| Pendente | `purchase … --card 4000000000000003` e usar antes de 30 s |
| Evento cancelado | cancelar pela seção "Cancelamento" da gestão ou pela rota (ver [Cancelamento de evento](#cancelamento-de-evento)) |

## Cancelamento de evento

Na gestão de um evento publicado, a seção "Cancelamento" tem o botão "Cancelar evento". Ele abre a etapa de confirmação (`/organizer/events/{id}?cancelar=1`), com "Esta ação é irreversível", o botão "Confirmar cancelamento" e o link "Voltar". Confirmado, o evento vira `cancelled` com `cancelled_at`, e a página mostra "Cancelamento concluído. Estornados: N. Cancelados: M." e, na seção, "Cancelado em <data e hora>". Rascunho mostra "Só eventos publicados podem ser cancelados." e não oferece o botão.

O cancelamento é uma única transação [R11]: trava a linha do evento (`FOR UPDATE`, serializando com as compras) e as linhas dos ingressos do evento (serializando com o worker do gateway), muda `pending → cancelled` e `confirmed → refunded` com `UPDATE` condicionais e só então marca o evento. Ingressos `declined` não mudam. Uma falha no meio desfaz tudo. A resposta tardia do gateway (cartão `4000000000000003`) encontra o ingresso `cancelled`, e o `UPDATE … WHERE status = 'pending'` do worker não o altera; a tentativa fica com `processed_at` preenchido.

Depois do cancelamento:

- a gestão não tem mais o formulário de edição, o botão "Publicar" nem "Cancelar evento"; edição e publicação por requisição direta respondem `303` com "Evento cancelado não pode ser alterado", sem gravar nada;
- o evento sai da vitrine `/` e `/events/{id}` responde `404`; uma compra feita a partir de uma página aberta antes responde "Este evento não está mais à venda";
- o evento sai de `GET /api/partner/events` e a compra pela API responde `404 {"error":"event_not_available"}`; `GET /api/partner/tickets/{id}` mostra `refunded` ou `cancelled`;
- "Meus ingressos" mostra "estornado" e "cancelado"; `./scripts/catraca.sh seats evt_…` mostra `available` 0.

```bash
curl -s -c jar -X POST "$WEB/api/auth/login" -H "Origin: $WEB" --data-urlencode email=org.a@catraca.dev --data-urlencode password=catraca123 -o /dev/null
curl -i -b jar -X POST "$WEB/api/organizer/events/evt_…/cancel" -H "Origin: $WEB" --data confirm=yes
```
## Painel do evento

Na gestão do evento (`/organizer/events/{id}`), a seção "Painel" (`<section id="painel">`) mostra seis números, recalculados a cada carregamento da página (recarregue para atualizar), em qualquer status do evento e inclusive quando são zero. Vendas da vitrine e da API de parceiros contam juntas [R12]:

| Número | `data-metric` | O que conta |
|---|---|---|
| Confirmados | `confirmed` | ingressos `confirmed`, inclusive os que já passaram pelo check-in |
| Pendentes | `pending` | ingressos `pending` (aguardando o gateway) |
| Check-ins | `checked-in` | ingressos `confirmed` com check-in feito |
| Vagas disponíveis | `available` | lotação − (pendentes + confirmados), a mesma regra da vitrine, da API e da CLI; 0 em evento cancelado [R05] |
| Receita | `revenue` | soma do preço gravado em cada ingresso `confirmed` no momento da compra, em reais (`R$ 350,00`) [R03] |
| Estornados | `refunded` | ingressos `refunded` (cancelamento do evento) |

Ingressos `declined` e `cancelled` não aparecem em nenhum número, e nenhum ingresso estornado, cancelado ou recusado entra na receita. Os seis números saem de uma única consulta agregada sobre `events` e `tickets`, filtrada pelo `organizer_id` da sessão: evento de outro organizador responde `404` "Evento não encontrado", sem o painel [R13].

```bash
curl -s -c jar -X POST "$WEB/api/auth/login" -H "Origin: $WEB" --data-urlencode email=org.a@catraca.dev --data-urlencode password=catraca123 -o /dev/null
curl -s -b jar "$WEB/organizer/events/evt_…" | grep -o '<div data-metric="[^"]*"><dt>[^<]*</dt><dd>[^<]*</dd>'
# <div data-metric="confirmed"><dt>Confirmados</dt><dd>3</dd> … <div data-metric="revenue"><dt>Receita</dt><dd>R$ 350,00</dd> …
```

Conferência no banco: `SELECT status, count(*), sum(price_cents), count(checked_in_at) FROM tickets WHERE event_id = 'evt_…' GROUP BY status;`

## Vitrine e Meus ingressos

| Endereço | Quem acessa | O que mostra |
|---|---|---|
| `/` | todos | "Eventos à venda": eventos publicados e não cancelados, por data de início, com nome (link para a página do evento), data e hora, local, preço e "Vagas disponíveis: N" ou "Ingressos esgotados"; sem eventos, "Nenhum evento à venda no momento" [R02, R05] |
| `/events/{id}` | todos | dados do evento, "Vagas disponíveis: N" e o formulário de compra ("Número do cartão" e "Comprar"); sem vaga, "Ingressos esgotados" no lugar do formulário [R07]; visitante vê a nota "Entre para comprar"; organizador vê "Organizadores não compram ingressos". Rascunho, cancelado, inexistente ou id mal formado responde `404` "Evento não encontrado" |
| `/my-tickets` | participante | "Meus ingressos": os ingressos comprados pela conta logada, mais recentes primeiro, com evento, data, status (pendente, confirmado, recusado, cancelado, estornado) e código [R09] |

O formulário envia `POST /api/events/{id}/purchases` (campo `cardNumber`, cabeçalho `Origin: $WEB` e cookie de participante), que chama a compra no canal `storefront` e responde sem esperar o gateway [R06]:

| Caso | Resposta |
|---|---|
| Compra criada | `303` para `/my-tickets` com "Compra registrada. Recarregue a página para acompanhar o pagamento." |
| Cartão fora de 16 dígitos | `303` para `/events/{id}` com "Informe um número de cartão com 16 dígitos"; nenhum ingresso |
| Sem vaga | `303` para `/events/{id}` com "Ingressos esgotados" |
| Evento fora de venda | `303` para `/events/{id}`, que responde `404` "Evento não encontrado" com "Este evento não está mais à venda" |
| Visitante ou sessão expirada | `303` para `/login?next=%2Fevents%2F{id}`; depois do login, o participante volta ao evento |
| Organizador | `303` para `/organizer` |
| Outra origem | `403` |

O status muda quando o gateway responde; recarregar "Meus ingressos" basta para ver a mudança [R08].

```bash
curl -i -X POST "$WEB/api/events/evt_…/purchases" -H "Origin: $WEB" -b "catraca_session=<token>" \
  --data-urlencode cardNumber=4000000000000001
```

## API de parceiros

Três rotas JSON na mesma origem (`$API`), com contrato fixo definido em `docs/brief.md`. Toda requisição envia `X-Api-Key: <PARTNER_API_KEY>` (em desenvolvimento, `catraca-partner-dev-key`); a chave é comparada em tempo constante e verificada antes de qualquer outra coisa. Todas as respostas, inclusive erros, têm `Content-Type: application/json` e `Cache-Control: no-store`; erros têm o corpo `{"error":"<código>"}`.

| Rota | Sucesso | Erros |
|---|---|---|
| `GET /api/partner/events` | `200` com `[{id, name, startsAt, priceCents, availableSeats}]` | `401 unauthorized` |
| `POST /api/partner/events/{eventId}/purchases` | `202 {"ticketId","code","status":"pending"}` | `401 unauthorized` → `422 invalid_request` → `404 event_not_available` → `409 sold_out` |
| `GET /api/partner/tickets/{ticketId}` | `200 {"ticketId","code","eventId","status","checkedIn"}` | `401 unauthorized`, `404 ticket_not_found` |

- A listagem traz só eventos publicados e não cancelados, em ordem de data; `startsAt` sai em ISO 8601 com o offset de `APP_TIMEZONE` (ex.: `2026-12-05T21:00:00-03:00`) e `availableSeats` = lotação − (`pending` + `confirmed`), nunca negativo [R02, R05]. Evento esgotado continua listado com `0`.
- A compra recebe `{"buyerEmail": "...", "cardNumber": "..."}` (ambos strings; campos extras são ignorados) e usa a mesma operação de compra da vitrine, no canal `partner` [R06, R07, R09]. A ordem dos erros é fixa: chave, depois corpo (vazio, JSON inválido, campo ausente ou não string, e-mail mal formado, cartão sem 16 dígitos), depois evento (inexistente, id malformado, rascunho ou cancelado), depois vaga. A resposta não espera o gateway.
- A consulta aceita ingresso de qualquer canal; `checkedIn` é `true` quando o ingresso tem check-in registrado.
- Falha inesperada responde `500 {"error":"internal_error"}`. Os logs (`component: "partner"`) nunca contêm a chave, o cartão nem o e-mail.

```bash
KEY=catraca-partner-dev-key
curl -s "$API/api/partner/events" -H "X-Api-Key: $KEY"
curl -s -X POST "$API/api/partner/events/evt_…/purchases" -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"buyerEmail":"ana@example.com","cardNumber":"4000000000000001"}'
curl -s "$API/api/partner/tickets/tkt_…" -H "X-Api-Key: $KEY"

# Rajada concorrente (R07): em evento novo com lotação 5, a saída é exatamente "5 202" e "25 409"
seq 30 | xargs -P 30 -I{} curl -s -o /dev/null -w "%{http_code}\n" -X POST "$API/api/partner/events/evt_…/purchases" \
  -H "X-Api-Key: $KEY" -H "Content-Type: application/json" \
  -d '{"buyerEmail":"carga{}@example.com","cardNumber":"4000000000000001"}' | sort | uniq -c
```

A mesma prova roda no Jest em `__tests__/app/api/partner/events/[eventId]/purchases/concurrency.int.test.ts`: duas rodadas de 30 compras simultâneas pela rota, cada uma em evento novo de lotação 5.

## Configuração

Validada no boot por `src/config/env.ts` (zod); um valor inválido derruba a subida com a variável e o valor recebido na mensagem.

| Variável | Default | Observação |
|---|---|---|
| `DATABASE_URL` | definido no `docker-compose.yml` | URL `postgresql://` |
| `PARTNER_API_KEY` | `catraca-partner-dev-key` | mínimo de 16 caracteres |
| `GATEWAY_MODE` | `simulated` | único modo do MVP; nenhuma chave de pagamento existe |
| `GATEWAY_DELAY_SCALE` | `1` | faixa `(0, 1]`; só é reduzida nos testes |
| `APP_TIMEZONE` | `America/Sao_Paulo` | datas gravadas em UTC |

## Testes

Jest com ts-jest, sempre com `--maxWorkers=1`. Testes em `__tests__/` espelhando `src/`: `*.test.ts` (projeto `unit`) e `*.int.test.ts` (projeto `integration`, contra o Postgres efêmero `db-test`). Fakes nomeados ficam em `__tests__/fakes/` e fixtures em `tests/fixtures/`. Use `./scripts/gates.sh`, que sobe e derruba o `db-test` sozinho.

## Fluxo do avaliador automatizado

`scripts/flow.mjs` executa por HTTP os passos 2 a 16 do [Fluxo do avaliador](docs/brief.md), com o produto no ar. Ele usa as contas da seed, cria eventos com nomes únicos a cada execução e respeita as janelas de 5, 10, 30 e 45 segundos do gateway simulado. Cada verificação imprime `PASS` ou `FAIL`, e a saída é diferente de zero se alguma falhar.

```bash
./scripts/up.sh
node scripts/flow.mjs                                # passos 2–16 (≈ 2 min), rajada do passo 15 em E4 e E5
node scripts/flow.mjs --burst-only --burst-rounds 10 # só a rajada R07, em 10 eventos novos
```

`WEB`, `API` e `KEY` podem ser sobrescritos por variável de ambiente. Os passos 1 (clone limpo e subida), 17 (gates, derrubar e subir de novo) e 18 (artefatos) são feitos com os comandos de [Como rodar](#como-rodar) e o [Mapa dos artefatos](#mapa-dos-artefatos).

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| Porta de entrada dos agentes | [`AGENTS.md`](AGENTS.md) (o `CLAUDE.md` aponta para ele) |
| Brief (regras R01–R13) | [`docs/brief.md`](docs/brief.md) |
| PRD (features, Consumes/Provides, grafo, waves, critérios `AC-*`/`XF-*`, fora de escopo) | [`docs/PRD.md`](docs/PRD.md) |
| Estado do projeto (status e relatório mais recente de cada feature) | [`docs/prd_progress.json`](docs/prd_progress.json) |
| Skills do processo (PRD, spec, implementação, avaliação, correção, orquestração) | `.claude/skills/`, espelhadas em `.agents/skills/` para o Codex |
| Scripts de harness | `scripts/` (`up.sh`, `down.sh`, `seed.sh`, `gates.sh`, `evaluate.sh`, `check-*.mjs`, `flow.mjs`) |
| CLI de diagnóstico | `src/cli/catraca.ts`, `scripts/catraca.sh` |

Cada feature tem uma pasta com `spec.md`, `plan.md`, `contract.md`, os relatórios `eval-report-<ts>.md` (com `eval-screenshots-<ts>/` quando há evidência visual) e o diário `orchestration-<ts>.md` de cada execução do orquestrador:

| Feature | Pasta | Wave | PR |
|---|---|---|---|
| F01 Fundação e harness | [`docs/F01-fundacao-e-harness/`](docs/F01-fundacao-e-harness/) | 1 | [#1](https://github.com/andersonarsilva/mba-ia-desafio-catraca/pull/1) |
| F02 Contas e acesso | [`docs/F02-contas-e-acesso/`](docs/F02-contas-e-acesso/) | 2 | [#2](https://github.com/andersonarsilva/mba-ia-desafio-catraca/pull/2) |
| F03 Eventos do organizador | [`docs/F03-eventos-do-organizador/`](docs/F03-eventos-do-organizador/) | 3 | [#3](https://github.com/andersonarsilva/mba-ia-desafio-catraca/pull/3) |
| F04 Motor de compra e gateway simulado | [`docs/F04-motor-de-compra-e-gateway-simulado/`](docs/F04-motor-de-compra-e-gateway-simulado/) | 4 | [#4](https://github.com/andersonarsilva/mba-ia-desafio-catraca/pull/4) |
| F05 Vitrine e Meus ingressos | [`docs/F05-vitrine-e-meus-ingressos/`](docs/F05-vitrine-e-meus-ingressos/) | 5 (paralela) | [#6](https://github.com/andersonarsilva/mba-ia-desafio-catraca/pull/6) |
| F06 API de parceiros | [`docs/F06-api-de-parceiros/`](docs/F06-api-de-parceiros/) | 5 (paralela) | [#5](https://github.com/andersonarsilva/mba-ia-desafio-catraca/pull/5) |
| F07 Check-in | [`docs/F07-check-in/`](docs/F07-check-in/) | 5 (paralela) | [#7](https://github.com/andersonarsilva/mba-ia-desafio-catraca/pull/7) |
| F08 Cancelamento de evento | [`docs/F08-cancelamento-de-evento/`](docs/F08-cancelamento-de-evento/) | 6 | [#8](https://github.com/andersonarsilva/mba-ia-desafio-catraca/pull/8) |
| F09 Painel do evento | [`docs/F09-painel-do-evento/`](docs/F09-painel-do-evento/) | 7 | [#9](https://github.com/andersonarsilva/mba-ia-desafio-catraca/pull/9) |

### Branches e PRs

A `develop` é a branch de integração: todo PR de feature tem `develop` como base e é mergeado com merge commit, preservando a lista de commits. A `main` recebe tudo pelo PR final `develop → main` ([#11](https://github.com/andersonarsilva/mba-ia-desafio-catraca/pull/11)).

### Wave paralela

A wave 5 (F05, F06 e F07) foi implementada ao mesmo tempo: uma worktree e uma branch por feature, a partir da `develop`, cada uma com um time do Claude Code numa janela do tmux (`/implement-and-evaluate-tmux wave 5`). Os três PRs foram mergeados com merge commit, e os conflitos no `README.md` foram resolvidos nas branches (`fix(F05)`/`fix(F07): resolver conflitos de merge com develop`) e reavaliados antes do merge.

| PR | Primeiro commit | Último commit |
|---|---|---|
| [#5 F06 API de parceiros](https://github.com/andersonarsilva/mba-ia-desafio-catraca/pull/5) | 2026-12-12 19:21:43Z | 2026-12-12 19:38:51Z |
| [#6 F05 Vitrine e Meus ingressos](https://github.com/andersonarsilva/mba-ia-desafio-catraca/pull/6) | 2026-12-12 19:21:43Z | 2026-12-12 21:29:59Z |
| [#7 F07 Check-in](https://github.com/andersonarsilva/mba-ia-desafio-catraca/pull/7) | 2026-12-12 19:21:43Z | 2026-12-12 21:51:04Z |

O primeiro commit de cada PR é anterior ao último commit dos outros dois. Um relatório nunca alterado aparece em um único commit: `git log --format="%h %ad" --date=iso -- <relatório>` (verificado para todos por `./scripts/check-reports-immutable.sh`).

## Decisões

### Stack

Next.js (App Router) + TypeScript `strict` + Prisma + PostgreSQL, tudo em Docker Compose.
- **Uma origem só:** um único processo Node serve a vitrine, a área do organizador e a API de parceiros. A máquina do avaliador só precisa de Docker, Git e Node LTS.
- **Formulários server-side:** são formulários HTML com POST e redirect 303, e as mensagens de erro vão num cookie de flash. Assim cada regra fica verificável com `curl` e não depende de JavaScript no cliente.
- **Banco:** PostgreSQL, por oferecer trava de linha e transações fortes para R07.
- **Prisma:** migrations versionadas e tipos gerados. O SQL cru fica só nos pontos críticos (trava, contagem e agregação do painel).
- **Imagem e configuração:** a imagem usa o build `standalone` do Next.js. A configuração é validada no boot com zod.

### R07 sob concorrência

Toda compra, pela vitrine ou pela API, passa por `purchaseTicket` (`src/server/tickets/purchase.ts`). Ela abre uma transação e trava a linha do evento com `SELECT … FOR UPDATE`. Ainda dentro da mesma transação, conta os ingressos `pending` e `confirmed` e só então insere o novo ingresso.
- **Serialização:** compras concorrentes no mesmo evento esperam a trava e veem a contagem já atualizada. Eventos diferentes não se bloqueiam entre si.
- **Por que não outras saídas:** descartei contador desnormalizado (pode divergir) e `SERIALIZABLE` com retry (gera erros de serialização sob rajada).

Como a garantia foi provada:
- **Teste de integração:** `__tests__/server/tickets/purchase-concurrency.int.test.ts` faz 10 rodadas de 30 compras simultâneas em lotação 5, contra Postgres real e com pool de 30 conexões.
- **Avaliação independente:** a F04 e a F06 rodaram a rajada do brief.
- **Fluxo completo:** `scripts/flow.mjs --burst-only --burst-rounds 10` e o `xargs`/`curl` literal do passo 15 deram exatamente 5×202 e 25×409 nas 10 rodadas, cada uma em evento novo.

### Resposta assíncrona do gateway

O gateway simulado não responde dentro da requisição de compra.
- **Agendamento:** na compra, ele sorteia o atraso conforme o final do cartão e grava a resposta futura em `payment_attempts`: resultado, `respond_at` e só os 4 últimos dígitos do cartão.
- **Worker:** iniciado em `src/instrumentation.ts`, verifica a cada 500 ms as respostas vencidas, com `FOR UPDATE SKIP LOCKED`, e as aplica por `src/server/tickets/transitions.ts`.
- **Transição condicional:** a mudança de status só acontece `WHERE status = 'pending'`. Uma resposta tardia não mexe em ingresso cancelado ou estornado (R11), e reaplicar a mesma resposta não tem efeito.
- **Reinício:** como o agendamento fica no banco, uma resposta pendente sobrevive ao reinício do container e é aplicada na subida seguinte.
- **Testes:** `GATEWAY_DELAY_SCALE` só reduz os atrasos nos testes. O modo padrão segue a tabela do brief.

### Avaliação isolada do implementador

Quem implementa é o Claude Code. Quem avalia é o Codex CLI (modelo `gpt-6-luna`, raciocínio `medium`), numa sessão nova e de contexto vazio, iniciada só por `./scripts/evaluate.sh docs/F<ID>-<slug>`.
- **Escopo do avaliador:** ele recebe apenas o contrato e o repositório no commit avaliado. Sobe o ambiente efêmero da branch (`down.sh --clean` e `up.sh`) e exercita cada item com `curl`, SQL e `playwright-cli`.
- **Relatório:** registra a data, o commit, a ferramenta, o modelo, a sessão e o veredito de cada item, com evidência.
- **Controle do wrapper:** rejeita qualquer alteração fora do relatório, dos screenshots e de `docs/prd_progress.json`. Commita o relatório sozinho (`test(F<ID>): registrar avaliação …`) e nunca o reescreve.
- **Reprovação:** um item reprovado volta para correção pelo `fix-runner` e gera nova avaliação, até o relatório mais recente aprovar tudo.
- **Checagens:** `check-reports-immutable.sh` garante que cada relatório aparece em um único commit, e `check-state.mjs --final` confere que o arquivo de estado bate com os relatórios.

### Outras decisões

- **Sessão própria no banco**, em vez de JWT, para que o logout encerre a sessão no servidor. Há guards de papel no servidor em cada layout, página e rota, e toda consulta da área do organizador filtra por `organizer_id` (R13).
- **Seed idempotente**, por `upsert` no e-mail e com senha em `bcryptjs`. Ela roda a cada subida.
- **Só a porta da aplicação é exposta.** O banco de testes (`db-test`) existe apenas durante os gates.
- **Débito conhecido de dependências:** `npm audit` aponta um ReDoS (GHSA-7589-6fvf-x4pw) no `effect`, dependência transitiva de `@prisma/config`. Ele é usado só pela CLI do Prisma ao ler a configuração, e nenhuma entrada de usuário chega a ele. A correção exige migrar para o Prisma 7, uma mudança incompatível, e fica para depois da entrega.
