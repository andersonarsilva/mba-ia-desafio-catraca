# Spec: Fundação e harness

## 1. Technical Overview

**What:** base do produto Catraca. Inclui:
- aplicação Next.js (App Router) com TypeScript `strict`, Prisma e PostgreSQL;
- execução inteira em Docker Compose;
- scripts de harness: subir (`up.sh`), derrubar (`down.sh`), gates (`gates.sh`) e seed (`seed.sh`);
- seed idempotente com as três contas do brief;
- rota `GET /api/health`;
- validação de variáveis de ambiente no boot;
- Jest configurado com `--maxWorkers=1`;
- README inicial.

**Why:** todas as features seguintes, além dos agentes, do avaliador e do corretor, precisam de um ambiente que suba e desça de forma determinística a partir de um clone limpo, sem depender de nada instalado no host além de Docker, Git e Node.js LTS. A F01 também estabelece as convenções (estrutura de pastas, testes, seed, configuração) que as próximas specs vão reutilizar.

**Scope:**

**Included:**
- Scaffold Next.js com `src/`, App Router, saída `standalone`, ESLint e TypeScript `strict`
- Prisma com PostgreSQL 16, migration inicial com a tabela `users` (papéis `participant` e `organizer`)
- Seed idempotente: organizador A, organizador B e participante
- `src/config/env.ts` com schema zod e defaults de desenvolvimento, incluindo a configuração do gateway simulado e a chave de parceiro
- `GET /api/health` com checagem do banco
- Página inicial mínima (`/`) com o nome do produto (a vitrine real chega na F05)
- Dockerfile multi-stage, `docker-compose.yml` (`db`, `app` e `db-test` no perfil `test`) e entrypoint que migra, executa a seed e inicia o servidor
- `scripts/up.sh`, `scripts/down.sh`, `scripts/gates.sh`, `scripts/seed.sh` e `scripts/lib/resolve-env.sh`
- Jest com ts-jest, projetos `unit` e `integration`, sempre com `--maxWorkers=1`
- README inicial com como rodar, endereços, credenciais, mapa dos artefatos e um esboço das decisões; ajuste do `AGENTS.md`

**Output contracts (Provides):**
- Contas da seed — organizador A, organizador B e participante, com nome, e-mail, senha (hash) e papel (consumido por F02)
- Banco migrado e aplicação em execução em `http://localhost:3000` (consumido por F02 e por todas as features seguintes)

**Excluded:**
- Sessão, login e cadastro (F02); eventos (F03); compra e gateway (F04); demais telas

## 2. Architecture Impact

| Componente | Caminho |
|---|---|
| App Next.js | `src/app/` |
| Configuração | `src/config/env.ts` |
| Acesso a dados | `src/server/db.ts`, `prisma/schema.prisma`, `prisma/migrations/` |
| Seed | `prisma/seed.ts` |
| Container | `Dockerfile`, `docker/entrypoint.sh`, `docker-compose.yml`, `.dockerignore` |
| Harness | `scripts/up.sh`, `scripts/down.sh`, `scripts/gates.sh`, `scripts/seed.sh`, `scripts/lib/resolve-env.sh` |
| Testes | `jest.config.ts`, `__tests__/` |

```mermaid
graph TD
    Dev["Avaliador / agente"] --> Up["scripts/up.sh"]
    Up --> Compose["docker compose"]
    Compose --> Db["db (postgres:16, rede interna)"]
    Compose --> App["app (Next.js standalone, :3000)"]
    App --> Entry["docker/entrypoint.sh"]
    Entry --> Migrate["prisma migrate deploy"]
    Entry --> Seed["seed idempotente"]
    Entry --> Server["node server.js"]
    Server --> Health["GET /api/health"]
    Health --> Db
    Gates["scripts/gates.sh"] --> Lint["lint + typecheck"]
    Gates --> Jest["jest --maxWorkers=1"]
    Jest --> DbTest["db-test (perfil test, :5433, tmpfs)"]
    Gates --> Checks["check-traceability / check-state / check-reports-immutable"]
```

## 3. Technical Decisions

| Decision | Chosen Approach | Alternative Considered | Trade-off |
|---|---|---|---|
| Execução | Tudo em Docker Compose; host só com Docker, Git e Node LTS | Servidores no host com Postgres local | Build de imagem mais lento na primeira subida, mas reprodutível em qualquer máquina |
| Modo da app no container | Build de produção (`next build`, `output: "standalone"`) e entrypoint com migrate, seed e `node server.js` | `next dev` com volume | Primeira subida de 2–3 min; em troca, comportamento estável sob a rajada concorrente e igual ao observado pelo avaliador |
| Portas expostas | Só `APP_PORT` (padrão 3000); `db` sem porta no host; `db-test` em `TEST_DB_PORT` (padrão 5433) apenas durante os gates | Expor `db` em 5432 | Inspeção do banco via `docker compose exec db psql`; nenhum conflito com Postgres local |
| Onde rodam os gates | Lint, typecheck e Jest no host (`npm ci` quando necessário); integração contra `db-test` efêmero com `tmpfs` | Tudo em container de testes | Exige Node LTS no host (já é pré-requisito do brief); ciclo mais rápido |
| Seed | `prisma/seed.ts` com `upsert` por e-mail; executada no entrypoint a cada subida e disponível em `scripts/seed.sh` | Seed apenas na primeira subida | Idempotente por construção; rodar de novo nunca falha nem duplica |
| Hash de senha | `bcryptjs` com custo 10 | `argon2` | JS puro, sem compilação nativa na imagem Alpine; segurança suficiente para o MVP |
| Configuração | `src/config/env.ts` com zod, único ponto que lê `process.env`; defaults de desenvolvimento no `docker-compose.yml` | Arquivo `.env` obrigatório | Clone limpo sobe sem nenhum arquivo extra; valores fixos documentados no README |
| Gateway no modo padrão | `GATEWAY_MODE=simulated` (padrão, único valor aceito no MVP) e `GATEWAY_DELAY_SCALE` (padrão `1`, faixa `(0, 1]`) | Variável de chave de pagamento | Nenhuma chave real existe ou é lida; a escala só é reduzida pelos testes |
| Isolamento entre worktrees | `scripts/lib/resolve-env.sh` deriva `COMPOSE_PROJECT_NAME`, `APP_PORT` e `TEST_DB_PORT` da branch `feat/F<NN>-*` (`catraca-f<nn>`, `3000+10·NN`, `5433+10·NN`); nas demais branches usa `catraca`, 3000 e 5433 | Portas fixas | Várias worktrees da wave paralela sobem ao mesmo tempo sem colisão; a máquina do avaliador usa os padrões |
| Testes | Jest + ts-jest; projetos `unit` (`*.test.ts`) e `integration` (`*.int.test.ts`) em `__tests__/` espelhando `src/`; sempre `--maxWorkers=1` | Vitest | Segue a convenção do usuário; integração roda serialmente contra o mesmo banco |
| Checagens de artefatos nos gates | `check-traceability` e `check-state` em modo normal; `./scripts/gates.sh --final` ativa `--strict` e `--final` | Sempre estrito | Os gates passam durante a construção wave a wave; o modo final cobra a entrega completa |

**Assumptions (decisões tomadas sem pergunta explícita):**
- Versões: Node.js 22 LTS na imagem (`node:22-alpine`); no host, qualquer Node.js LTS a partir do 22 (o brief exige apenas "Node.js LTS"); Next.js, Prisma e Jest nas versões estáveis mais recentes no momento da implementação, fixadas no `package-lock.json`.
- Gerenciador de pacotes: npm, com `package-lock.json` versionado.
- IDs de usuário: `cuid` gerado pelo Prisma. Os prefixos `evt_` e `tkt_` são responsabilidade de F03 e F04.
- Fuso: `TZ=America/Sao_Paulo` no container da app e datas armazenadas em UTC (`timestamptz`).
- Convenção de fixtures (`tests/fixtures/`) e de mocks (`__tests__/fakes/`, com classes fake nomeadas): estabelecidas aqui para as features seguintes, embora a F01 não use nenhuma.
- A seed reaplica nome, papel e hash de senha a cada execução, mas preserva o `id` de cada conta.

## 4. Component Overview

**Aplicação:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|---|---|---|---|
| `package.json` | New | Manifesto | Scripts `dev`, `build`, `start`, `lint`, `typecheck`, `test`, `test:unit`, `test:integration`, `db:migrate`, `db:seed`; `engines.node >=22` |
| `tsconfig.json` | New | Compilador | `strict: true`, alias `@/*` → `src/*` |
| `next.config.ts` | New | Next.js | `output: "standalone"` |
| `eslint.config.mjs` | New | Lint | Regras Next.js + TypeScript, `--max-warnings=0` |
| `src/app/layout.tsx` | New | Layout raiz | `lang="pt-BR"`, título "Catraca" |
| `src/app/page.tsx` | New | Página inicial | Exibe "Catraca"; substituída pela vitrine na F05 |
| `src/app/api/health/route.ts` | New | Health | Executa `SELECT 1`; responde 200 ou 503 |
| `src/config/env.ts` | New | Configuração | Schema zod; falha no boot com mensagem citando a variável e o valor recebido |
| `src/server/db.ts` | New | Prisma client | Singleton reutilizado entre requisições |

**Banco:**

| Migration File | Tables Affected | Operation | Notes |
|---|---|---|---|
| `prisma/migrations/<ts>_init/migration.sql` | `users` | CREATE | Enum `user_role`, índice único em e-mail normalizado |

**Container e harness:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|---|---|---|---|
| `Dockerfile` | New | Imagem da app | Estágios `deps`, `build` e `runner`; inclui o CLI do Prisma e a seed compilada |
| `docker/entrypoint.sh` | New | Boot do container | `prisma migrate deploy`, depois a seed, depois `node server.js`; falha visível se algum passo falhar |
| `docker-compose.yml` | New | Orquestração | `db` (healthcheck `pg_isready`, volume nomeado), `app` (porta `${APP_PORT:-3000}:3000`, `depends_on: db healthy`, healthcheck em `/api/health`), `db-test` (perfil `test`, `${TEST_DB_PORT:-5433}:5432`, `tmpfs`) |
| `.dockerignore` | New | Contexto de build | Exclui `node_modules`, `.next`, `.git`, `docs`, `.core` |
| `scripts/lib/resolve-env.sh` | New | Ambiente por branch | Exporta `COMPOSE_PROJECT_NAME`, `APP_PORT` e `TEST_DB_PORT` |
| `scripts/up.sh` | New | Subir | `docker compose up -d --build --wait`, depois aguarda o health (até 180 s); imprime `$WEB`/`$API` |
| `scripts/down.sh` | New | Derrubar | `docker compose --profile test down --remove-orphans`; `--clean` também remove os volumes |
| `scripts/seed.sh` | New | Reexecutar a seed | Executa a seed dentro do container `app` em execução |
| `scripts/gates.sh` | New | Gates | `npm ci` se necessário → lint → typecheck → sobe `db-test` → migrate no banco de teste → Jest `--maxWorkers=1` → derruba `db-test` (com `trap`) → checagens de artefatos; `--final` ativa o modo estrito |

**Testes e documentação:**

| File Path | New/Modified | Purpose | Key Responsibilities |
|---|---|---|---|
| `jest.config.ts` | New | Jest | Projetos `unit` e `integration`, ts-jest, alias `@/` |
| `__tests__/setup/integration-global-setup.ts` | New | Setup de integração | Aplica as migrations no banco de teste antes da suíte |
| `README.md` | New | Documentação | Como rodar, endereços, credenciais, mapa dos artefatos, decisões |
| `AGENTS.md` | Modified | Porta de entrada | Remove a nota "entregues pela F01"; documenta `seed.sh`, `--final` e o acesso ao banco |

## 5. API Contracts

**Endpoint: Health**
- **Method:** GET
- **Path:** `/api/health`
- **Authentication:** nenhuma

**Response (Success - 200):**

| Field | Type | Description |
|---|---|---|
| `status` | `string` | Sempre `"ok"` |
| `db` | `string` | `"ok"` quando `SELECT 1` responde |
| `gateway` | `string` | Modo do gateway configurado: `"simulated"` |

```json
{ "status": "ok", "db": "ok", "gateway": "simulated" }
```

**Response (Failure - 503):**

```json
{ "status": "error", "db": "unreachable", "gateway": "simulated" }
```

| Code | HTTP Status | Description |
|---|---|---|
| `db: unreachable` | 503 | Banco não respondeu em 2 s |

## 6. Data Model

**Table: `users`**

| Column | Type | Nullable | Default | Description |
|---|---|---|---|---|
| `id` | `text` | No | `cuid()` | Chave primária |
| `name` | `varchar(100)` | No | - | Nome exibido |
| `email` | `varchar(254)` | No | - | E-mail normalizado (minúsculas, sem espaços) |
| `password_hash` | `text` | No | - | Hash bcrypt |
| `role` | `user_role` | No | `'participant'` | `participant` ou `organizer` |
| `created_at` | `timestamptz` | No | `now()` | Criação |
| `updated_at` | `timestamptz` | No | `now()` | Última alteração |

**Indexes / Constraints:**

| Name | Type | Definition | Purpose |
|---|---|---|---|
| `users_pkey` | PRIMARY KEY | `id` | Identidade |
| `users_email_key` | UNIQUE | `email` | Um usuário por e-mail; chave do `upsert` da seed |

**Seed (valores fixos, documentados no README):**

| Conta | Nome | E-mail | Senha | Papel |
|---|---|---|---|---|
| Organizador A | Organizador A | `org.a@catraca.dev` | `catraca123` | `organizer` |
| Organizador B | Organizador B | `org.b@catraca.dev` | `catraca123` | `organizer` |
| Participante | Participante Seed | `participante@catraca.dev` | `catraca123` | `participant` |

**Configuração (`src/config/env.ts`):**

| Variável | Default | Validação |
|---|---|---|
| `DATABASE_URL` | definido no compose | URL `postgresql://` |
| `PARTNER_API_KEY` | `catraca-partner-dev-key` | string com 16 caracteres ou mais |
| `GATEWAY_MODE` | `simulated` | enum `simulated` |
| `GATEWAY_DELAY_SCALE` | `1` | número em `(0, 1]` |
| `APP_TIMEZONE` | `America/Sao_Paulo` | string não vazia |

## 7. Testing Strategy

| Test File | Test Type | Target | Coverage Goal |
|---|---|---|---|
| `__tests__/config/env.test.ts` | Unit | `src/config/env.ts` | 90% |
| `__tests__/app/api/health/route.int.test.ts` | Integration | `GET /api/health` contra `db-test` | 80% |
| `__tests__/prisma/seed.int.test.ts` | Integration | Seed contra `db-test` | 80% |

**`__tests__/config/env.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `applies development defaults` | Ambiente só com `DATABASE_URL` | `PARTNER_API_KEY`, `GATEWAY_MODE` e `GATEWAY_DELAY_SCALE` com os defaults |
| `rejects delay scale out of range` | `GATEWAY_DELAY_SCALE=0` e `=2` | Erro cita a variável e o valor recebido |
| `rejects unknown gateway mode` | `GATEWAY_MODE=real` | Erro de validação |

**`__tests__/app/api/health/route.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `returns ok when database responds` | Banco de teste no ar | 200 com `{ status: "ok", db: "ok", gateway: "simulated" }` |
| `returns 503 when database is unreachable` | Prisma client apontando para porta fechada (fake nomeado) | 503 com `db: "unreachable"` |

**`__tests__/prisma/seed.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `creates the three seed accounts` | Seed em banco vazio | 3 usuários com e-mails e papéis esperados |
| `is idempotent` | Seed duas vezes seguidas | Sem erro; continuam 3 usuários; ids preservados |
| `stores verifiable password hashes` | Leitura dos hashes | `bcrypt.compare("catraca123", hash)` verdadeiro para as 3 contas |
