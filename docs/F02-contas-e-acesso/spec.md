# Spec: Contas e acesso

## 1. Technical Overview

**What:** identidade e controle de acesso do Catraca:
- cadastro de participante;
- login de participante e organizador;
- logout com encerramento da sessão no servidor;
- cabeçalho sensível ao papel;
- guard da área de organizador (`/organizer/**`) e da página "Meus ingressos" (`/my-tickets`).

A sessão é própria, persistida no banco, e fica em um cookie HTTP-only válido por 7 dias.

**Why:** a compra (F05), a gestão de eventos (F03) e todas as telas seguintes dependem de saber quem é o usuário e qual é o seu papel. A regra R13 começa aqui: nenhum conteúdo da área de organizador pode ser renderizado para quem não é organizador.

**Scope:**

**Included:**
- Tabela `sessions` e migration correspondente
- Route handlers `POST /api/auth/signup`, `POST /api/auth/login` e `POST /api/auth/logout`, que recebem formulário HTML (`application/x-www-form-urlencoded`) e respondem com redirecionamento `303`
- Páginas `/signup` e `/login`, com erros abaixo de cada campo e valores preservados (exceto a senha)
- Cabeçalho no layout raiz: "Entrar" e "Criar conta" para visitante; nome, "Meus ingressos" ou "Meus eventos" e "Sair" para usuário logado
- Módulo de identidade de servidor (`getCurrentUser`, `requireUser`, `requireRole`), usado pelas features seguintes
- Casca protegida de `/organizer` (layout com guard e página "Meus eventos" com estado vazio), cujo conteúdo é entregue pela F03
- Casca protegida de `/my-tickets` (página "Meus ingressos" com estado vazio), cujo conteúdo é entregue pela F05
- Validação do parâmetro `next` (somente caminho interno)
- Checagem de `Origin` nos `POST` de autenticação

**Input contracts (Consumes):**
- F01: contas da seed (`org-a`, `org-b`, `participante-seed`), com nome, e-mail normalizado, hash bcrypt da senha `catraca123` e papel; a função `normalizeEmail` de `prisma/seed.ts`

**Output contracts (Provides):**
- Identidade do usuário logado — `id`, `name`, `email` e `role` (`participant` ou `organizer`), obtida por `getCurrentUser()`; guards `requireUser()` e `requireRole()` (consumidos por F03 e F05)

**Excluded:**
- Cadastro de organizador pelo produto (organizadores vêm só da seed)
- Recuperação de senha, confirmação de e-mail, troca de senha e edição de perfil
- Limite de tentativas de login
- Conteúdo real de `/organizer` (F03) e de `/my-tickets` (F05)

## 2. Architecture Impact

| Componente | Caminho | Mudança |
|---|---|---|
| Schema Prisma | `prisma/schema.prisma` | novo modelo `Session`; relação `User.sessions` |
| Migration | `prisma/migrations/<ts>_sessions/migration.sql` | cria `sessions` |
| Módulo de sessão | `src/server/auth/session.ts` | criar, ler, validar e apagar sessões; cookie |
| Módulo de identidade | `src/server/auth/current-user.ts` | `getCurrentUser`, `requireUser`, `requireRole` |
| Validação | `src/server/auth/validation.ts` | schemas zod de cadastro e login, mensagens em português |
| Senhas | `src/server/auth/password.ts` | hash e verificação bcrypt (custo 10) |
| Redirecionamento seguro | `src/server/auth/safe-next.ts` | saneamento do parâmetro `next` |
| Flash de formulário | `src/server/auth/form-flash.ts` | cookie de vida curta com erros e valores do último envio |
| Origem | `src/server/auth/same-origin.ts` | checagem do cabeçalho `Origin` |
| Normalização de e-mail | `src/server/auth/email.ts` | `normalizeEmail`, reaproveitada pela seed |
| Rotas | `src/app/api/auth/{signup,login,logout}/route.ts` | route handlers `POST` |
| Páginas | `src/app/signup/page.tsx`, `src/app/login/page.tsx` | formulários |
| Cabeçalho | `src/app/_components/site-header.tsx` | componente de servidor no layout raiz |
| Layout raiz | `src/app/layout.tsx` | inclui o cabeçalho |
| Área do organizador | `src/app/organizer/layout.tsx`, `src/app/organizer/page.tsx` | guard e casca "Meus eventos" |
| Meus ingressos | `src/app/my-tickets/page.tsx` | guard e casca "Meus ingressos" |
| Seed | `prisma/seed.ts` | passa a importar `normalizeEmail` de `src/server/auth/email.ts` |

## 3. Technical Decisions

| Decisão | Escolha | Alternativas | Motivo |
|---|---|---|---|
| Sessão | Sessão própria no banco: token aleatório de 32 bytes (base64url) no cookie, `sha256` do token no banco | JWT sem estado; Auth.js; iron-session | O PRD exige encerrar a sessão no servidor; sem dependência nova |
| Cookie | `catraca_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age` de 7 dias, `Secure` só quando `NODE_ENV=production` e a requisição for HTTPS | Cookie de sessão de navegador | Validade de 7 dias definida no PRD; ambiente local em HTTP |
| Transporte dos formulários | Route handlers `POST` com formulário HTML nativo, resposta `303` | Server Actions com `useActionState` | Verificável por `curl` e por navegador; funciona sem JavaScript |
| Exibição de erros | Cookie flash `catraca_flash` (HttpOnly, `Max-Age` 60 s, `Path` da página do formulário) com erros por campo e valores, sem a senha; apagado na leitura | Query string; estado no cliente | Não expõe dados na URL; renderização no servidor |
| Guard | Checagem no servidor, no layout de `/organizer` e na página `/my-tickets`, consultando a sessão no banco | Middleware/proxy do Next | Nada da área é renderizado antes da checagem; acesso direto ao banco |
| `next` | Aceito só quando começa com `/`, não começa com `//` nem com `/\`; caso contrário é ignorado | Lista fixa de destinos | Evita redirecionamento aberto |
| CSRF | `SameSite=Lax` + `Origin` igual ao host da requisição nos `POST`; origem divergente → `403` | Token CSRF em formulário | Suficiente para formulários de mesma origem; sem estado extra |
| E-mail | `normalizeEmail` (trim + minúsculas) antes de validar e gravar; até 254 caracteres | Coluna `citext` | Reaproveita a convenção da F01; unicidade garantida pelo índice existente |
| Senha | 8 a 72 caracteres; bcrypt custo 10 | Argon2 | bcrypt já é dependência; 72 bytes é o limite do bcrypt |
| Corrida no cadastro | Violação do índice único (`P2002`) vira o erro "Já existe uma conta com este e-mail" | Lock explícito | O índice único já é a garantia |
| Limpeza de sessões | Sessão expirada é apagada quando lida | Job periódico | Volume pequeno; sem worker extra |

**Assumptions:**
- Mensagens de erro de nome e de senha longa (não definidas no PRD): "Informe seu nome (até 100 caracteres)" e "A senha deve ter no máximo 72 caracteres".
- Organizador que acessa `/my-tickets` é redirecionado para `/organizer`.
- Organizador que faz login vai sempre para `/organizer`, ignorando `next`; o participante vai para `next`, quando válido, ou para `/`.
- Usuário já logado que abre `/login` ou `/signup` é redirecionado para o destino do seu papel (`/` ou `/organizer`).

## 4. Component Overview

**`src/server/auth/session.ts`**
- `createSession(userId)` → gera o token, grava `token_hash` e `expires_at = now + 7 dias` e devolve o token e a expiração.
- `readSession(token)` → busca por `token_hash`; quando a sessão está expirada, apaga e devolve `null`; caso contrário, devolve a sessão com o usuário.
- `deleteSession(token)` → apaga a linha (idempotente).
- Constantes `SESSION_COOKIE = "catraca_session"` e `SESSION_TTL_DAYS = 7`; helpers para montar o cookie de criação e o de remoção (`Max-Age=0`).

**`src/server/auth/current-user.ts`**
- `getCurrentUser()` → lê o cookie via `cookies()`, chama `readSession` e devolve `{ id, name, email, role } | null`. Cookie inválido ou expirado é removido quando o contexto permite (route handler) e, nos demais casos, simplesmente ignorado.
- `requireUser(next)` → visitante vai para `/login?next=<next>`.
- `requireRole(role, next)` → visitante vai para `/login?next=<next>`; papel diferente vai para o destino do papel (`participant` → `/`, `organizer` → `/organizer`).

**`src/server/auth/validation.ts`**
- `signupSchema`: `name` (trim, 1–100), `email` (normalizado, formato de e-mail, até 254), `password` (8–72).
- `loginSchema`: `email` (normalizado, não vazio) e `password` (não vazio). Qualquer falha de login resulta na mensagem genérica.

**Route handlers**
- `signup`: checa a origem, valida, cria o usuário `participant`, cria a sessão e responde `303 Location: /` com `Set-Cookie`. Em caso de erro, `303 Location: /signup` com o flash.
- `login`: checa a origem, valida, busca pelo e-mail normalizado, compara o hash (comparação contra um hash fictício quando o e-mail não existe, para tempo constante), cria a sessão e responde `303` para o destino. Em caso de erro, `303 Location: /login[?next=…]` com o flash "E-mail ou senha inválidos".
- `logout`: checa a origem, apaga a sessão quando existe, remove o cookie e responde `303 Location: /`.

**Páginas**
- `/signup`: campos Nome (`name`), E-mail (`email`) e Senha (`password`); cada erro aparece em um elemento logo abaixo do campo; botão "Criar conta".
- `/login`: campos E-mail e Senha, campo oculto `next`; erro geral acima do botão "Entrar".
- `site-header`: visitante → links "Entrar" (`/login`) e "Criar conta" (`/signup`); participante → nome, "Meus ingressos" (`/my-tickets`) e "Sair"; organizador → nome, "Meus eventos" (`/organizer`) e "Sair". "Sair" é um `<form method="post" action="/api/auth/logout">`.
- `/organizer/layout.tsx`: `requireRole("organizer", "/organizer")` antes de renderizar `children`.
- `/organizer/page.tsx`: título "Meus eventos" e estado vazio "Nenhum evento criado".
- `/my-tickets/page.tsx`: `requireRole("participant", "/my-tickets")`; título "Meus ingressos" e estado vazio "Você ainda não tem ingressos".

**Logs:** linhas JSON `{ level, component: "auth", msg, userId? }` para cadastro, login com sucesso, login com falha (sem o e-mail nem a senha) e logout.

## 5. API Contracts

Todas as rotas recebem `Content-Type: application/x-www-form-urlencoded` e exigem `Origin` igual à origem da aplicação.

**`POST /api/auth/signup`** — campos `name`, `email` e `password`.

| Caso | Status | `Location` | Cookies |
|---|---|---|---|
| Sucesso | 303 | `/` | `catraca_session=<token>; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800` |
| Validação ou e-mail duplicado | 303 | `/signup` | `catraca_flash=…` |
| Origem divergente | 403 | — | — |

Conteúdo do flash, por exemplo:

```json
{ "errors": { "email": "Já existe uma conta com este e-mail" }, "values": { "name": "Ana", "email": "ana@exemplo.com" } }
```

**`POST /api/auth/login`** — campos `email`, `password` e `next` (opcional).

| Caso | Status | `Location` |
|---|---|---|
| Organizador | 303 | `/organizer` |
| Participante com `next` válido | 303 | `next` |
| Participante sem `next` válido | 303 | `/` |
| Credenciais inválidas | 303 | `/login` (mantendo `?next=` válido) + flash `{ "errors": { "form": "E-mail ou senha inválidos" } }` |
| Origem divergente | 403 | — |

**`POST /api/auth/logout`** — sem campos. Sempre `303 Location: /`, com `catraca_session=; Max-Age=0`. Origem divergente → `403`.

## 6. Data Model

```sql
CREATE TABLE "sessions" (
  "id"          TEXT PRIMARY KEY,
  "user_id"     TEXT NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
  "token_hash"  CHAR(64) NOT NULL,
  "expires_at"  TIMESTAMPTZ(6) NOT NULL,
  "created_at"  TIMESTAMPTZ(6) NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX "sessions_token_hash_key" ON "sessions"("token_hash");
CREATE INDEX "sessions_user_id_idx" ON "sessions"("user_id");
```

- `id` segue o padrão `cuid()` do Prisma, como em `users`.
- `users.email` continua `UNIQUE` e é sempre gravado normalizado.
- O token em claro nunca é gravado nem logado.

## 7. Testing Strategy

| Test File | Test Type | Target | Coverage Goal |
|---|---|---|---|
| `__tests__/server/auth/validation.test.ts` | Unit | schemas de cadastro e login | 95% |
| `__tests__/server/auth/safe-next.test.ts` | Unit | saneamento de `next` | 100% |
| `__tests__/server/auth/same-origin.test.ts` | Unit | checagem de `Origin` | 100% |
| `__tests__/server/auth/session.int.test.ts` | Integration | sessões contra `db-test` | 85% |
| `__tests__/app/api/auth/signup/route.int.test.ts` | Integration | `POST /api/auth/signup` | 85% |
| `__tests__/app/api/auth/login/route.int.test.ts` | Integration | `POST /api/auth/login` | 85% |
| `__tests__/app/api/auth/logout/route.int.test.ts` | Integration | `POST /api/auth/logout` | 85% |
| `__tests__/server/auth/current-user.int.test.ts` | Integration | `getCurrentUser`, `requireRole` | 85% |

**`validation.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `accepts a valid signup` | nome, e-mail e senha válidos | dados normalizados (e-mail em minúsculas, nome sem espaços nas pontas) |
| `rejects short password` | senha de 7 caracteres | "A senha deve ter pelo menos 8 caracteres" |
| `rejects long password` | senha de 73 caracteres | "A senha deve ter no máximo 72 caracteres" |
| `rejects malformed email` | `ana@` | "Informe um e-mail válido" |
| `rejects empty or long name` | `""` e 101 caracteres | "Informe seu nome (até 100 caracteres)" |

**`safe-next.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `keeps internal paths` | `/my-tickets` | devolve o mesmo caminho |
| `drops external targets` | `//evil.com`, `https://evil.com`, `/\evil.com`, vazio | devolve `null` |

**`session.int.test.ts`**

| Test Function | Description | Assertions |
|---|---|---|
| `creates a session with 7-day expiry` | `createSession` | linha com `token_hash` de 64 caracteres; expira em 7 dias (±1 min); token em claro ausente do banco |
| `reads a valid session` | `readSession(token)` | devolve o usuário |
| `deletes expired session on read` | `expires_at` no passado | `null`; linha apagada |
| `deletes session` | `deleteSession` | linha removida; segunda chamada não falha |

**Route handlers (integração)**

| Test Function | Description | Assertions |
|---|---|---|
| `signup creates participant and logs in` | dados válidos | 303 para `/`; `Set-Cookie` de sessão; usuário com papel `participant` e hash bcrypt |
| `signup rejects duplicate email ignoring case` | e-mail da seed em maiúsculas | 303 para `/signup`; flash com a mensagem; contagem de usuários inalterada |
| `signup rejects invalid input` | e-mail mal formado / senha curta | 303 para `/signup`; nenhuma conta criada |
| `login redirects organizer to /organizer` | `org.a@catraca.dev` | 303 para `/organizer`, mesmo com `next` |
| `login honors safe next for participant` | `next=/my-tickets` e `next=//evil.com` | `/my-tickets` e `/` |
| `login rejects bad credentials generically` | senha errada e e-mail inexistente | mesma resposta e mesma mensagem flash |
| `logout deletes the session` | sessão válida | linha removida; cookie `Max-Age=0`; 303 para `/` |
| `rejects cross-origin posts` | `Origin: https://evil.com` | 403 nas três rotas |

**E2E (navegador, fora do Jest):** cadastro → vitrine com nome no cabeçalho; login do organizador → `/organizer`; participante em `/organizer` → `/`; visitante em `/organizer/qualquer` → `/login`; logout → `/my-tickets` leva ao login.
