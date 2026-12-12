# AGENTS.md — Catraca

Porta de entrada de qualquer agente (Claude Code, Codex) neste repositório. Leia inteiro antes de agir.

Catraca vende ingressos para eventos pequenos. O brief da fundadora, com as regras R01–R13, está em [`docs/brief.md`](docs/brief.md) e é a fonte de verdade do comportamento.

## Comandos

| Ação | Comando | O que garante |
|---|---|---|
| Subir | `./scripts/up.sh` | Sobe tudo em Docker a partir de um clone limpo, com migrations e seed; espera o health ficar verde e imprime `$WEB`/`$API` |
| Derrubar | `./scripts/down.sh` | Encerra tudo que a subida iniciou (containers e portas); `--clean` também apaga o banco |
| Seed | `./scripts/seed.sh` | Reexecuta a seed idempotente dentro do container `app` em execução |
| Gates | `./scripts/gates.sh` | Lint, typecheck, testes (Jest, `--maxWorkers=1`, com `db-test` efêmero) e checagens de artefatos |
| Gates finais | `./scripts/gates.sh --final` | Igual aos gates, com rastreabilidade `--strict` e estado `--final` |
| Avaliar feature | `./scripts/evaluate.sh docs/F<ID>-<slug>` | Avaliação independente em sessão nova do Codex; commita só o relatório |
| Rastreabilidade | `node scripts/check-traceability.mjs [--strict]` | PRD ↔ R01–R13 ↔ critérios cross-feature ↔ contratos |
| Estado | `node scripts/check-state.mjs [--final]` | `docs/prd_progress.json` bate com os relatórios |
| Imutabilidade | `./scripts/check-reports-immutable.sh` | Cada `eval-report-*.md` aparece em um único commit |
| CLI de diagnóstico | `./scripts/catraca.sh <purchase\|seats\|ticket> …` | Executa a compra real dentro do container `app` e imprime uma linha JSON (ver `README.md`) |

- Não rode servidores de desenvolvimento direto no host; use `./scripts/up.sh`.
- Banco de desenvolvimento sem porta no host: `docker compose exec db psql -U catraca -d catraca` (em branch `feat/F<NN>-*`, rode antes `source scripts/lib/resolve-env.sh` para o Compose achar o projeto).
- Portas e nome do projeto Compose vêm de `scripts/lib/resolve-env.sh`: `3000`/`5433`/`catraca` por padrão; nas branches `feat/F<NN>-*`, `3000+10·NN`/`5433+10·NN`/`catraca-f<nn>`. Credenciais e chave de parceiro de desenvolvimento estão no `README.md`.
- Gateway de pagamento: o modo padrão é **simulado** e não precisa de chave. `GATEWAY_DELAY_SCALE` (default `1`) só pode ser reduzido em testes.

## Fluxo de trabalho (SDD + harness)

1. **PRD**: `docs/PRD.md` (skill `prd-writer`). Features `F01…`, Consumes/Provides, grafo, waves, critérios `AC-F<ID>-NN` e `XF-<consumidor>-<provedor>-NN`, com as regras citadas como `[R05]`.
2. **Spec, plano e contrato** por feature em `docs/F<ID>-<slug>/` (skill `spec-writer`).
3. **Implementação** na branch `feat/F<ID>-<slug>` (skill `implement-feature`), com um commit por fase do plano.
4. **Avaliação independente**: só via `./scripts/evaluate.sh`. Quem implementou não avalia. Cada avaliação gera um `eval-report-<ts>.md` **novo**, commitado sozinho e nunca editado depois.
5. **Correção** de itens reprovados (skill `fix-runner`), seguida de nova avaliação, até o relatório mais recente aprovar tudo.
6. **PR** da feature para `develop`. Orquestração de ponta a ponta: `/implement-and-evaluate F<ID>`. Wave paralela: `/implement-and-evaluate-tmux wave <N>`.

## Branches

- **Branch de integração: `develop`.** Todo PR de feature tem `develop` como base. As worktrees da wave paralela partem de `develop`.
- `main` só recebe o PR final `develop → main`, feito manualmente pelo responsável. Nenhum agente faz push, PR ou merge para `main`.
- Merge dos PRs da wave paralela com merge commit (sem rebase e sem squash), para preservar a lista de commits.
- Nunca use `git push --force`.

## Regras do projeto

- **Stack**: Next.js (App Router) + TypeScript `strict` + Prisma + PostgreSQL, tudo em Docker Compose. Vitrine e API de parceiros na mesma origem.
- **Testes**: Jest (ts-jest), com pastas `__tests__/` espelhando `src/`. **Sempre `--maxWorkers=1`.** Teste de integração usa Postgres real em container; nunca chame serviço externo.
- **Concorrência (R07)**: toda compra trava a linha do evento (`SELECT … FOR UPDATE`) e conta as vagas ocupadas na mesma transação. Nunca valide a lotação fora da transação.
- **Gateway (R06/R08/R11)**: a transição de status do ingresso é sempre condicional (`WHERE status = 'pending'`). A resposta tardia do gateway nunca altera um ingresso cancelado ou estornado.
- **Compra e gateway (F04)**: toda compra passa por `purchaseTicket` (`src/server/tickets/purchase.ts`); toda transição de ingresso pendente passa por `src/server/tickets/transitions.ts`. O gateway simulado grava a resposta agendada em `payment_attempts` (só os 4 últimos dígitos do cartão; nunca grave nem logue o número completo) e o worker iniciado em `src/instrumentation.ts` a aplica, inclusive depois de um reinício.
- **Receita (R12)**: só ingressos `confirmed`, com o `price_cents` gravado no momento da compra.
- **Acesso (R13)**: toda consulta da área de organizador filtra por `organizer_id` da sessão; evento de outro organizador responde como inexistente.
- **API de parceiros**: o contrato é fixo (ver `docs/brief.md`); não mude campos, status HTTP ou códigos de erro.
- Variáveis de ambiente validadas no boot (zod). Nenhum segredo real no repositório; os valores de desenvolvimento ficam no README.
- Código e identificadores em inglês; documentação e mensagens de commit em português.
- Sem comentários óbvios; comentário só para explicar o *porquê*.
- Não crie arquivos temporários na raiz do projeto.

## Padrão de commit

Todo commit segue o formato da skill `commit-generator` e **prevalece sobre qualquer formato citado nas skills do processo**:

```txt
type(scope): descrição curta em português, minúscula, sem ponto final

Resumo do que mudou e por quê (1–3 linhas, wrap em 72 colunas).

Technical-Details:
- caminho/arquivo: alteração objetiva
```

- Tipos: `feat`, `fix`, `refactor`, `perf`, `docs`, `test`, `build`, `ci`, `chore`, `style`, `revert`. O cabeçalho tem no máximo 72 caracteres.
- O escopo é o ID da feature (`F03`) ou a área (`harness`, `agents`, `prd`).
- Sem footer `Demand`/`Task` (o projeto não tem demanda) e **sem `Co-Authored-By`** nem qualquer assinatura de IA.
- Formatos usados pelo processo:
  - fase do plano: `feat(F03): implementar fase 2 — <nome da fase>`
  - correção: `fix(F03): corrigir itens do ciclo 1 — <IDs>`
  - conflito: `fix(F03): resolver conflitos de merge com develop`
  - avaliação: `test(F03): registrar avaliação <status> do contrato`, gerado pelo `evaluate.sh`
  - diário: `docs(F03): registrar diário de orquestração <run-id>`
  - início da wave paralela: `chore(F05): iniciar time da wave paralela <run-id>`
- **Commit automático:** todo agente, inclusive em sessão interativa, commita direto ao concluir cada unidade de trabalho, sem pedir confirmação. Isso prevalece sobre a etapa de confirmação da skill `commit-generator`; a mensagem continua sendo exibida antes do commit. Commits na `develop` são enviados ao GitHub (`git push origin develop`) logo em seguida, também sem pedir confirmação. Branches de feature são enviadas e viram PR pelo fluxo de branches acima; `main` continua intocada.

## Mapa dos artefatos

| Artefato | Caminho |
|---|---|
| Brief (regras R01–R13) | `docs/brief.md` |
| PRD | `docs/PRD.md` |
| Estado do projeto | `docs/prd_progress.json` |
| Spec, plano e contrato da feature | `docs/F<ID>-<slug>/{spec,plan,contract}.md` |
| Relatórios de avaliação | `docs/F<ID>-<slug>/eval-report-<ts>.md` (+ `eval-screenshots-<ts>/`) |
| Diário de orquestração | `docs/F<ID>-<slug>/orchestration-<ts>.md` |
| Skills do processo | `.claude/skills/` (espelhado em `.agents/skills/` para o Codex) |
| Scripts de harness | `scripts/` |
