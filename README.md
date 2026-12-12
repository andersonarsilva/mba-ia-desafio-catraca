# Catraca

Venda de ingressos para eventos pequenos. As regras de negócio (R01–R13) estão no [brief](docs/brief.md) e o escopo no [PRD](docs/PRD.md).

## Pré-requisitos

Docker com Docker Compose v2, Git e Node.js 22 LTS. Nenhum arquivo `.env` e nenhuma chave de pagamento são necessários: um clone limpo sobe com os defaults embutidos.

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
| `/organizer/events/{id}` | gestão: dados, "À venda: Sim/Não", edição, botão "Publicar" (só em rascunho) e as seções Check-in, Cancelamento e Painel |

Fluxo: criar (rascunho) → publicar (fica à venda) → editar a qualquer momento, inclusive o preço de um evento publicado, que passa a valer para as próximas compras [R03]. A data e hora de início é lida no fuso `APP_TIMEZONE` e precisa estar no futuro; a lotação é um inteiro de 1 a 100.000; o preço aceita `100`, `100,00` ou `100.00` e precisa ser maior que zero.

Evento de outro organizador, inexistente ou com id mal formado responde `404` "Evento não encontrado", na página e nas rotas [R13].

| Rota (`POST`, formulário) | Sucesso | Erro |
|---|---|---|
| `/api/organizer/events` | `303` para `/organizer/events/evt_…` | `303` para `/organizer/events/new` com os erros por campo |
| `/api/organizer/events/{id}` | `303` para a gestão | `303` para a gestão com os erros; `404` se não for do organizador |
| `/api/organizer/events/{id}/publish` | `303` para a gestão | `303` com "Só é possível publicar um rascunho"; `404` se não for do organizador |

```bash
curl -i -X POST "$WEB/api/organizer/events" -H "Origin: $WEB" -b "catraca_session=<token>" \
  --data-urlencode "name=Show" --data-urlencode startsAt=2027-03-10T20:00 \
  --data-urlencode venue=Teatro --data-urlencode capacity=50 --data-urlencode price=100,00
```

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

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| Porta de entrada dos agentes | `AGENTS.md` |
| Brief (regras R01–R13) | `docs/brief.md` |
| PRD | `docs/PRD.md` |
| Estado do projeto | `docs/prd_progress.json` |
| Spec, plano e contrato de cada feature | `docs/F<ID>-<slug>/{spec,plan,contract}.md` |
| Relatórios de avaliação | `docs/F<ID>-<slug>/eval-report-<ts>.md` |
| Scripts de harness | `scripts/` |

## Decisões (esboço)

- **Tudo em Docker Compose**: a aplicação roda o build de produção do Next.js (`output: "standalone"`); o entrypoint aplica as migrations, executa a seed e inicia o servidor, falhando de forma visível em qualquer passo.
- **Só a porta da aplicação é exposta**; o banco de testes aparece apenas durante os gates.
- **Seed idempotente** por `upsert` no e-mail, com senha em `bcryptjs` (custo 10).
- **Sessão própria no banco** em vez de JWT, para que o logout encerre a sessão no servidor; guards no servidor (`requireRole`) em cada layout e página protegidos.
- **Configuração em um único ponto** (`src/config/env.ts`), com defaults de desenvolvimento.
- **Gateway simulado por padrão**, sem chave ou variável de pagamento.
