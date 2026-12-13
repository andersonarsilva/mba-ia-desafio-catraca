# Implementation Plan: Fundação e harness

**Prerequisites:**
- Docker com Docker Compose v2, Git e Node.js LTS (22 ou superior) no host
- Nenhuma variável de ambiente obrigatória; os defaults de desenvolvimento ficam no `docker-compose.yml` e em `src/config/env.ts`
- Branch de trabalho criada a partir de `develop`

### Stage 1: Aplicação base

**1. Scaffold do Next.js** - Criar o projeto Next.js com App Router, TypeScript strict, ESLint e a pasta `src/`, configurado para saída standalone e com o layout raiz e a página inicial mínima descritos na spec.

**2. Configuração validada** - Implementar o módulo de configuração como único ponto de leitura de variáveis de ambiente, com os defaults de desenvolvimento, o modo simulado do gateway e a chave de parceiro definidos na spec.

**3. Banco e Prisma** - Adicionar o Prisma com PostgreSQL, o modelo de usuários com papéis e a migration inicial, além do client compartilhado usado pela aplicação.

**4. Rota de health** - Expor a rota de health que confirma a conexão com o banco e informa o modo do gateway, respondendo erro quando o banco não está acessível.

### Stage 2: Container e scripts de ambiente

**5. Imagem da aplicação** - Escrever o Dockerfile multi-stage e o entrypoint, que aplica as migrations, executa a seed e inicia o servidor de produção, falhando de forma visível se qualquer passo falhar.

**6. Orquestração** - Definir o Docker Compose com o banco de desenvolvimento sem porta no host, a aplicação na porta configurável e o banco de testes efêmero no perfil de testes, todos com healthcheck.

**7. Scripts de subir e derrubar** - Criar os scripts de subida, derrubada e reexecução da seed, junto com o resolvedor de ambiente que isola nome do projeto e portas por branch de feature.

### Stage 3: Seed, gates e documentação

**8. Seed idempotente** - Implementar a seed das três contas do brief, segura para rodar várias vezes e preservando a identidade de cada conta.

**9. Testes e gates** - Configurar o Jest com os projetos de unidade e integração, sempre com um worker, e o script de gates que encadeia lint, typecheck, testes contra o banco efêmero e as checagens de artefatos, com o modo final estrito.

**10. Documentação de entrada** - Escrever o README inicial (como rodar, endereços, credenciais, mapa dos artefatos e esboço das decisões) e atualizar o AGENTS.md com os comandos reais.
