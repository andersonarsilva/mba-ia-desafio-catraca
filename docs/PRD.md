# Catraca

## 1. Executive Summary

Catraca é uma plataforma web de venda de ingressos para eventos pequenos — shows em bar, workshops e meetups — com lotação de dezenas a poucas centenas de pessoas. Atende quatro perfis: o visitante, que navega pela vitrine sem login; o participante, que cria a própria conta, compra ingressos e acompanha "Meus ingressos"; o organizador, que cria, publica, edita, cancela e opera os próprios eventos; e o parceiro, um sistema externo que vende ingressos por uma API autenticada por chave.

O valor central é vender sem overbooking e operar o evento com números confiáveis. Toda compra, da vitrine ou da API, reserva uma vaga na hora e é respondida sem esperar o gateway de pagamento; a lotação vale mesmo sob compras simultâneas. O organizador faz o check-in pelo código do ingresso e acompanha um painel por evento (confirmados, pendentes, check-ins, vagas, receita e estornos). O cancelamento de um evento é irreversível e se propaga para a vitrine, a API, o check-in e o painel.

O MVP roda localmente com um único comando em Docker, com contas de organizador criadas pela seed e um gateway de pagamento simulado, cujo resultado e tempo de resposta dependem do final do número do cartão. Todas as regras de negócio do brief da fundadora (R01–R13, em `docs/brief.md`) são rastreadas até critérios de aceite verificáveis.

## 2. Problem and Opportunity

### The Problem

**Overbooking em picos de venda**
- Sem controle transacional, compras simultâneas leem a mesma vaga livre: na primeira tentativa, um show de 100 lugares vendeu 112 ingressos (12% acima da lotação)
- Cada ingresso excedente vira cliente barrado na porta ou estorno manual
- O problema só aparece com concorrência real, nunca em testes sequenciais

**Cancelamento que não se propaga**
- Evento cancelado continuava liberando entrada no check-in
- Ingressos pagos precisam virar estorno e pendentes precisam ser cancelados, sem que uma resposta tardia do gateway reverta o estado
- Vitrine e canais de parceiros precisam parar de vender no mesmo instante

**Números financeiros errados**
- O painel somava estornos como receita, inflando o faturamento do organizador
- Mudança de preço no meio da venda alterava retroativamente o valor de compras antigas
- Vendas de parceiros ficavam fora da contagem de lotação e de receita

**Operação fragmentada entre canais**
- Venda direta e venda por parceiros seguem regras diferentes quando não compartilham o mesmo núcleo de compra
- Ingressos de parceiros precisam valer no check-in, no painel e no cancelamento exatamente como os da vitrine

**Acesso indevido a dados de outros organizadores**
- Sem isolamento por dono, um organizador que acessa o endereço direto da página de gestão vê dados de evento alheio

### The Opportunity

- **Overbooking** → toda compra trava o evento e conta as vagas ocupadas na mesma transação; 30 compras simultâneas em lotação 5 resultam em exatamente 5 ingressos
- **Cancelamento** → uma única operação muda o evento e todos os ingressos em até 10 segundos, e transições do gateway só se aplicam a ingressos ainda pendentes
- **Números financeiros** → receita calculada só sobre ingressos confirmados, com o preço gravado no momento de cada compra
- **Canais** → vitrine e API de parceiros usam o mesmo motor de compra, então lotação, painel, check-in e cancelamento tratam os dois canais da mesma forma
- **Acesso** → toda consulta da área de organizador é filtrada pelo dono do evento; evento alheio é tratado como inexistente

## 3. Target Audience

### Primary Users

**Participante**
- Pessoa que descobre o evento pela vitrine e compra um ingresso por vez com cartão
- Precisa saber se a compra foi confirmada e ter o código à mão na porta do evento
- Cria a própria conta com nome, e-mail e senha

**Organizador de eventos pequenos**
- Dono de bar, produtor de workshop ou organizador de meetup que opera de 1 a 10 eventos por mês
- Precisa publicar rápido, ajustar preço e lotação durante a venda e validar a entrada na porta pelo código
- Recebe a conta pronta (não se cadastra pelo produto) e só pode ver os próprios eventos

**Visitante**
- Navega pela vitrine sem login para conhecer os eventos à venda
- Converte em participante quando decide comprar

**Parceiro (sistema externo)**
- Plataforma de terceiros que revende ingressos por integração de linha de comando ou servidor
- Autentica-se com uma chave no cabeçalho `X-Api-Key` e depende de um contrato HTTP fixo
- Consulta o status do ingresso depois da compra, sem vínculo com contas de participante

### Behavioral Profile

- Uso em navegador de desktop ou notebook; não há app mobile nesta versão
- Esperam resposta imediata na compra e aceitam recarregar a página para ver o status novo
- Valorizam números corretos e regras previsíveis mais do que acabamento visual

## 4. Objectives

### Product Objectives

- **Garantir** que as vagas ocupadas nunca passem da lotação, inclusive sob compras simultâneas pelos dois canais
- **Propagar** o cancelamento de um evento para vitrine, API, check-in e painel em até 10 segundos, sem reversão por resposta tardia do gateway
- **Calcular** o painel do evento exclusivamente a partir do estado dos ingressos, com receita sobre o preço vigente em cada compra
- **Isolar** os dados de cada organizador, inclusive no acesso pelo endereço direto da página de gestão
- **Subir** o produto completo com um único comando a partir de um clone limpo, com seed e gateway simulado

### Success Metrics

- **Lotação:** 30 compras simultâneas em evento com lotação 5 resultam em exatamente 5 respostas 202 e 25 respostas 409, em 10 de 10 rodadas com eventos novos
- **Cancelamento:** 100% dos ingressos confirmados ficam estornados e 100% dos pendentes ficam cancelados em até 10 segundos após o cancelamento, e continuam assim 45 segundos depois
- **Painel:** os 6 números do painel batem com a contagem direta dos ingressos em 100% dos cenários do fluxo de avaliação
- **Isolamento:** 0 dados (nome, números, ingressos) de evento alheio exibidos para outro organizador, participante ou visitante
- **Subida:** o comando de subida deixa o produto acessível com a seed carregada em até 5 minutos num clone limpo, sem nenhum outro passo, e o comando de derrubar deixa 0 containers e 0 portas do projeto ativos

## 5. User Stories

### F01. Fundação e harness
- Como avaliador, quero subir o produto inteiro com um único comando a partir de um clone limpo para testar sem passos manuais
- Como avaliador, quero derrubar tudo que a subida iniciou com um comando para deixar a máquina limpa
- Como agente de código, quero um comando de gates que rode lint, typecheck e testes para saber se o projeto está íntegro
- Como avaliador, quero contas de organizador e participante prontas pela seed para seguir o fluxo de avaliação
- Como agente de código, quero um AGENTS.md com comandos, regras e mapa dos artefatos para começar qualquer tarefa sem contexto prévio

### F02. Contas e acesso
- Como visitante, quero criar uma conta com nome, e-mail e senha para poder comprar ingressos
- Como participante, quero entrar e sair da minha conta para proteger meus ingressos
- Como organizador, quero entrar com a conta criada pela seed para acessar a área de organizador
- Como sistema, quero impedir que participantes e visitantes acessem a área de organizador

### F03. Eventos do organizador
- Como organizador, quero criar um evento com nome, data e hora, local, lotação e preço para colocá-lo à venda depois
- Como organizador, quero que o evento nasça como rascunho para revisá-lo antes de publicar
- Como organizador, quero publicar um evento para que ele apareça na vitrine e na API de parceiros
- Como organizador, quero editar nome, data, local, lotação e preço de um evento para corrigir ou ajustar a venda
- Como organizador, quero ver a lista dos meus eventos e abrir a página de gestão de cada um em um endereço próprio

### F04. Motor de compra e gateway simulado
- Como sistema, quero reservar a vaga no momento da compra para que nenhum evento venda acima da lotação
- Como sistema, quero responder a compra sem esperar o gateway para que o comprador não fique bloqueado
- Como sistema, quero aplicar a resposta do gateway (aprovado ou recusado) ao ingresso pendente e liberar a vaga na recusa
- Como sistema, quero gerar um código único por ingresso para uso no check-in
- Como sistema, quero gravar o preço vigente em cada compra para que mudanças de preço não afetem compras anteriores

### F05. Vitrine e Meus ingressos
- Como visitante, quero ver os eventos publicados com data, local, preço e vagas disponíveis
- Como participante, quero comprar um ingresso informando o número do cartão
- Como participante, quero ver "Ingressos esgotados" quando não houver mais vagas
- Como participante, quero ver em "Meus ingressos" o evento, o status e o código de cada ingresso que comprei

### F06. API de parceiros
- Como parceiro, quero listar os eventos à venda com as vagas disponíveis para oferecê-los aos meus clientes
- Como parceiro, quero comprar um ingresso informando o e-mail do comprador e o cartão e receber o código na hora
- Como parceiro, quero consultar um ingresso pelo id para saber se foi confirmado, recusado, cancelado ou estornado e se já passou pelo check-in
- Como sistema, quero recusar chamadas sem chave válida com 401

### F07. Check-in
- Como organizador, quero informar o código de um ingresso na página de gestão e ver se a entrada está liberada
- Como organizador, quero saber quando um ingresso é inválido, não confirmado, já utilizado ou de evento cancelado

### F08. Cancelamento de evento
- Como organizador, quero cancelar um evento publicado para interromper a venda de vez
- Como participante ou parceiro, quero que meu ingresso confirmado vire estornado e o pendente vire cancelado quando o evento for cancelado
- Como sistema, quero ignorar respostas do gateway que cheguem depois do cancelamento

### F09. Painel do evento
- Como organizador, quero ver na página de gestão quantos ingressos estão confirmados e pendentes, quantos check-ins foram feitos e quantas vagas restam
- Como organizador, quero ver a receita e a quantidade de estornos do evento, considerando vendas da vitrine e da API

## 6. Functionalities

### F01. Fundação e harness

**Provides:**
- Contas da seed — organizador A, organizador B e participante, com nome, e-mail, senha e papel (used by F02)
- Banco de dados migrado e aplicação web em execução na origem única `http://localhost:3000` (used by F02)

**Capabilities:**
- Aplicação Next.js (App Router) + TypeScript `strict` + Prisma + PostgreSQL, executada inteiramente em Docker Compose; o host precisa apenas de Docker, Git e Node.js LTS
- `./scripts/up.sh`: constrói as imagens, sobe banco e aplicação, aplica migrations, executa a seed e só retorna quando `GET /api/health` responde 200 com `{"status":"ok"}`; tempo máximo de espera de 180 segundos
- `./scripts/down.sh`: executa `docker compose down --remove-orphans`; ao terminar, nenhuma porta do produto (3000 e 5432 mapeadas) responde e nenhum container do projeto aparece em `docker ps`
- `./scripts/gates.sh`: instala dependências quando necessário e roda lint, typecheck, testes Jest (`--maxWorkers=1`, unitários e de integração com Postgres em container) e as checagens de artefatos (`check-traceability`, `check-state`, `check-reports-immutable`); termina com código 0 apenas se todos passarem
- Seed idempotente por `upsert`, executável quantas vezes for preciso sem erro:
  - Organizador A: `org.a@catraca.dev` / `catraca123`
  - Organizador B: `org.b@catraca.dev` / `catraca123`
  - Participante: `participante@catraca.dev` / `catraca123`
- Chave de parceiro padrão `catraca-partner-dev-key` (variável `PARTNER_API_KEY`), documentada no README
- Gateway de pagamento em modo simulado por padrão, sem nenhuma chave de pagamento; variável `GATEWAY_DELAY_SCALE` com padrão `1`, reduzida apenas em testes
- Variáveis de ambiente validadas no boot; valores padrão de desenvolvimento embutidos no `docker-compose.yml`, sem arquivo `.env` obrigatório
- `AGENTS.md` na raiz com os comandos de subir, derrubar e gates, as regras do projeto e o mapa dos artefatos; `CLAUDE.md` aponta para ele

**Experience:**
- O avaliador clona o repositório em uma pasta vazia, executa `./scripts/up.sh` e acessa `http://localhost:3000` com a seed carregada
- Executa `./scripts/down.sh` e depois `./scripts/up.sh` de novo: sobe sem erro e as credenciais da seed continuam funcionando
- O README traz pré-requisitos, comandos, endereços, credenciais, mapa dos artefatos e decisões

### F02. Contas e acesso

**Consumes:**
- F01: contas da seed — organizador A, organizador B e participante, com nome, e-mail, senha e papel

**Provides:**
- Identidade do usuário logado — id, nome, e-mail e papel (`participant` ou `organizer`) (used by F03, F05)

**Capabilities:**
- Cadastro de participante com nome (1–100 caracteres), e-mail válido e único (comparação sem diferenciar maiúsculas) e senha de no mínimo 8 caracteres, armazenada com hash
- Login com e-mail e senha para participantes e organizadores; sessão em cookie HTTP-only com validade de 7 dias
- Logout encerra a sessão no servidor e remove o cookie
- Papéis: `participant` (criado pelo cadastro) e `organizer` (criado apenas pela seed); não existe cadastro de organizador pelo produto
- Guard da área de organizador (`/organizer` e subpáginas): exige sessão com papel `organizer`

**Experience:**
- `/signup`: campos Nome, E-mail e Senha; erros aparecem abaixo de cada campo; sucesso faz login automático e redireciona para a vitrine `/`
- `/login`: campos E-mail e Senha; após o login, participante vai para `/` (ou para a página de onde veio) e organizador vai para `/organizer`
- Cabeçalho mostra "Entrar" e "Criar conta" para visitante; o nome do usuário, "Meus ingressos" (participante) ou "Meus eventos" (organizador) e "Sair" para usuário logado
- Participante ou visitante que acessa qualquer endereço de `/organizer` é redirecionado (visitante para `/login`, participante para `/`) sem ver conteúdo da área

**Error Handling:**
- Credenciais inválidas: "E-mail ou senha inválidos", sem indicar qual campo está errado
- E-mail já cadastrado: "Já existe uma conta com este e-mail"
- Senha curta: "A senha deve ter pelo menos 8 caracteres"
- E-mail mal formado: "Informe um e-mail válido"
- Sessão expirada ou inválida: o cookie é descartado e o usuário é tratado como visitante

### F03. Eventos do organizador

**Consumes:**
- F02: identidade do usuário logado — id e papel (o id do organizador define o dono do evento)

**Provides:**
- Evento — id (`evt_*`), nome, data e hora de início, local, lotação, preço em centavos, status (`draft`, `published`, `cancelled`) e organizador dono (used by F04, F05, F06, F07, F08)
- Operação de edição de evento com validação de lotação extensível (used by F04)
- Página de gestão do evento em `/organizer/events/{id}`, com seções reservadas para check-in, cancelamento e painel (used by F07, F08, F09)

**Capabilities:**
- Criação com nome (1–120 caracteres), data e hora de início no futuro, local (1–200 caracteres), lotação inteira ≥ 1 e preço em reais > 0 (aceita `100` ou `100,00`; armazenado em centavos) [R01]
- Todo evento nasce com status `draft` (rascunho) [R02]
- Publicar muda `draft` para `published`; só eventos publicados e não cancelados aparecem na vitrine e na API e aceitam compras [R02]
- Edição de nome, data, local, lotação e preço em eventos `draft` ou `published`; a data continua precisando estar no futuro [R01]
- Mudança de preço vale apenas para compras feitas depois dela [R03]
- `/organizer`: lista apenas os eventos do organizador logado, com nome, data, status e link para a página de gestão
- Toda leitura e escrita filtra pelo organizador dono; evento de outro organizador é tratado como inexistente [R13]

**Experience:**
- Em `/organizer`, o botão "Novo evento" abre o formulário; ao salvar, o organizador é levado à página de gestão do evento, com o status "Rascunho"
- A página de gestão mostra os dados do evento, o formulário de edição, o botão "Publicar" (apenas em rascunho) e as seções de check-in, cancelamento e painel [R04]
- Erros de validação aparecem ao lado de cada campo e nada é salvo
- Um organizador que abre `/organizer/events/{id}` de evento alheio vê "Evento não encontrado", sem nome, números ou ingressos do evento [R13]

**Error Handling:**
- Data no passado: "A data de início precisa estar no futuro" [R01]
- Lotação inválida: "A lotação deve ser um número inteiro maior ou igual a 1" [R01]
- Preço inválido: "O preço deve ser maior que zero" [R01]
- Ação sobre evento alheio (editar, publicar): rejeitada como evento não encontrado, sem alterar nada [R13]
- Tentativa de publicar evento já publicado ou cancelado: rejeitada sem alteração [R02]

### F04. Motor de compra e gateway simulado

**Consumes:**
- F03: evento — id, status, lotação, preço em centavos e organizador dono
- F03: operação de edição de evento com validação de lotação extensível

**Provides:**
- Operação de compra — recebe evento, canal (`storefront` ou `partner`), comprador (conta do participante ou e-mail) e número do cartão; retorna ingresso pendente ou o erro `sold_out` / `event_not_available` / `invalid_request` (used by F05, F06)
- Ingresso — id (`tkt_*`), código, evento, status (`pending`, `confirmed`, `declined`, `cancelled`, `refunded`), preço pago em centavos, canal, comprador, data de check-in (used by F05, F06, F07, F08, F09)
- Cálculo de vagas ocupadas e vagas disponíveis do evento (used by F05, F06, F09)
- Transição de status condicional a ingresso pendente, usada pelo processamento do gateway (used by F08)

**Capabilities:**
- Vagas ocupadas = ingressos `pending` + `confirmed`; vagas disponíveis = lotação − ocupadas; em evento cancelado, disponíveis = 0 [R05]
- Cada compra é de um ingresso; nasce `pending`, ocupa vaga imediatamente e é respondida sem esperar o gateway [R06]
- A compra trava o evento e conta as vagas ocupadas na mesma transação; sem vaga, retorna `sold_out` sem criar ingresso; as vagas ocupadas nunca passam da lotação, mesmo com compras simultâneas [R07]
- Número do cartão com exatamente 16 dígitos; fora disso a compra é rejeitada antes de criar o ingresso [R06]
- Gateway simulado, com resposta agendada pelo final do cartão:
  - `0001`: aprovado em 2–5 segundos
  - `0002`: recusado em 2–5 segundos
  - `0003`: aprovado em 30–40 segundos
  - `0004`: recusado em 30–40 segundos
  - qualquer outro final: recusado em 2–5 segundos
- Aprovação → `confirmed`; recusa → `declined`, liberando a vaga [R08]
- A resposta do gateway só altera ingresso ainda `pending`; ingresso `cancelled` ou `refunded` nunca muda por resposta tardia [R11]
- As tentativas de pagamento ficam persistidas com o horário previsto de resposta; respostas vencidas são processadas também após reinício da aplicação
- Código do ingresso com 8 caracteres de `A–Z` e `0–9`, único em todo o sistema [R09]
- O ingresso grava o preço vigente do evento no momento da compra [R03]
- Na edição do evento, lotação menor que as vagas ocupadas é rejeitada; igual ou maior é aceita [R03]

**Experience:**
- Não tem interface própria; é exercido pela vitrine (F05), pela API de parceiros (F06), pelo check-in (F07), pelo cancelamento (F08) e pelo painel (F09)
- A edição de lotação na página de gestão (F03) passa a mostrar o erro de vagas ocupadas

**Error Handling:**
- Lotação esgotada: erro `sold_out`, nenhum ingresso criado [R07]
- Evento inexistente, em rascunho ou cancelado: erro `event_not_available` [R02]
- Cartão fora de 16 dígitos ou e-mail mal formado: erro `invalid_request`, nenhum ingresso criado [R06]
- Redução de lotação abaixo das vagas ocupadas: "A lotação não pode ser menor que as vagas ocupadas (N)" [R03]
- Falha ao processar uma resposta do gateway: a tentativa permanece pendente e é reprocessada no ciclo seguinte do worker

### F05. Vitrine e Meus ingressos

**Consumes:**
- F02: identidade do usuário logado — id, nome, e-mail e papel
- F03: evento — id, nome, data e hora de início, local, preço em centavos e status
- F04: operação de compra; ingresso (código, status, evento); cálculo de vagas disponíveis

**Provides:**
- Vitrine pública e página pública do evento, exibidas apenas para eventos publicados e não cancelados (used by F08)

**Capabilities:**
- `/`: lista os eventos publicados e não cancelados com nome, data e hora, local, preço em reais e vagas disponíveis, ordenados pela data de início [R02, R05]
- `/events/{id}`: página do evento com os mesmos dados e o formulário de compra (número do cartão); evento em rascunho, cancelado ou inexistente responde "Evento não encontrado" [R02]
- Compra exige participante logado; visitante que tenta comprar é levado ao login e volta à página do evento [R06]
- Sem vaga disponível, a página mostra "Ingressos esgotados" no lugar do formulário; se a vaga acabar durante a tentativa, a resposta é "Ingressos esgotados" [R07]
- `/my-tickets`: lista os ingressos do participante logado com nome do evento, data, status (rótulo) e código [R09]
- Rótulos de status: pendente, confirmado, recusado, cancelado, estornado
- Atualização por recarregamento da página; não há tempo real

**Experience:**
- O participante abre o evento na vitrine, digita o número do cartão e clica em "Comprar"; é levado a "Meus ingressos" com o novo ingresso "pendente" e o código
- Ao recarregar a página depois de alguns segundos, o status muda para "confirmado" ou "recusado"
- Organizador logado vê a vitrine, mas não compra

**Error Handling:**
- Cartão inválido: "Informe um número de cartão com 16 dígitos", sem criar ingresso [R06]
- Esgotado no momento da compra: "Ingressos esgotados" [R07]
- Evento indisponível (cancelado entre a abertura da página e a compra): "Este evento não está mais à venda" [R11]
- Sessão expirada na compra: redireciona para o login

### F06. API de parceiros

**Consumes:**
- F03: evento — id, nome, data e hora de início, preço em centavos e status
- F04: operação de compra; ingresso (id, código, evento, status, data de check-in); cálculo de vagas disponíveis

**Provides:**
- Listagem de eventos à venda e rota de compra do canal parceiro (used by F08)
- Ingressos vendidos pelo canal `partner`, com o e-mail do comprador (used by F09)

**Capabilities:**
- Toda rota exige o cabeçalho `X-Api-Key` igual à chave de parceiro; sem ele ou com chave inválida: `401 {"error":"unauthorized"}`
- `GET /api/partner/events` → `200`, lista de `{ id, name, startsAt, priceCents, availableSeats }` apenas de eventos publicados e não cancelados; `startsAt` em ISO 8601 com offset (`2026-12-05T21:00:00-03:00`); `availableSeats` conforme R05 [R02, R05]
- `POST /api/partner/events/{eventId}/purchases` com `{ "buyerEmail", "cardNumber" }` → `202 { ticketId, code, status: "pending" }` [R06, R09]
- Ordem de verificação dos erros da compra, depois da chave:
  1. corpo inválido (campo faltando, e-mail mal formado ou cartão sem 16 dígitos) → `422 {"error":"invalid_request"}`
  2. evento inexistente, em rascunho ou cancelado → `404 {"error":"event_not_available"}`
  3. falta de vaga → `409 {"error":"sold_out"}` [R07]
- `GET /api/partner/tickets/{ticketId}` → `200 { ticketId, code, eventId, status, checkedIn }` para ingresso de qualquer canal; inexistente → `404 {"error":"ticket_not_found"}` [R09]
- IDs são strings com prefixo (`evt_`, `tkt_`); compras pela API não ficam vinculadas a contas de participante

**Experience:**
- O parceiro conversa com a API pela linha de comando (`curl`) em `http://localhost:3000`
- Respostas sempre em JSON com `Content-Type: application/json`

**Error Handling:**
- Chave ausente ou inválida: `401 {"error":"unauthorized"}` nas três rotas
- JSON mal formado no corpo: `422 {"error":"invalid_request"}`
- Evento indisponível: `404 {"error":"event_not_available"}` [R02]
- Esgotado: `409 {"error":"sold_out"}` [R07]
- Ingresso inexistente: `404 {"error":"ticket_not_found"}`

### F07. Check-in

**Consumes:**
- F03: evento — id, status e organizador dono; página de gestão do evento (seção de check-in)
- F04: ingresso — código, evento, status e data de check-in

**Provides:**
- Marcação de check-in do ingresso (data de check-in, exposta como `checkedIn`) (used by F09)

**Capabilities:**
- Na página de gestão, o organizador informa o código e recebe uma mensagem; vale a primeira situação verdadeira, nesta ordem [R10]:
  1. código não existe ou é de outro evento → "Ingresso inválido para este evento"
  2. evento cancelado → "Evento cancelado"
  3. ingresso não confirmado → "Ingresso não confirmado"
  4. ingresso já passou pelo check-in → "Ingresso já utilizado"
  5. nenhuma das anteriores → "Entrada liberada" (marca o check-in)
- Em evento cancelado, a seção mostra "Evento cancelado" no lugar do campo de código [R10]
- O check-in não altera o status do ingresso; é uma informação à parte (`checkedIn`)
- A marcação é condicional: dois check-ins simultâneos do mesmo código resultam em um "Entrada liberada" e um "Ingresso já utilizado"
- Só o organizador dono do evento faz check-in [R13]

**Experience:**
- Campo "Código do ingresso" e botão "Validar"; a mensagem aparece logo abaixo e o campo é limpo para o próximo código
- O código é aceito em maiúsculas ou minúsculas, sem espaços nas pontas

**Error Handling:**
- Código vazio: "Informe o código do ingresso", sem consulta
- Check-in em evento alheio pelo endereço direto: "Evento não encontrado" [R13]
- Código de outro evento: "Ingresso inválido para este evento" [R10]

### F08. Cancelamento de evento

**Consumes:**
- F03: evento — id, status e organizador dono; página de gestão do evento (seção de cancelamento)
- F04: ingresso — status; transição de status condicional a ingresso pendente
- F05: vitrine pública e página pública do evento
- F06: listagem de eventos à venda e rota de compra do canal parceiro

**Provides:**
- Evento com status `cancelled` e data de cancelamento; ingressos `refunded` e `cancelled` (used by F09)

**Capabilities:**
- Só evento publicado pode ser cancelado; o cancelamento é irreversível [R11]
- Em uma única transação: evento → `cancelled`, ingressos `confirmed` → `refunded`, ingressos `pending` → `cancelled`; concluído em até 10 segundos [R11]
- Depois do cancelamento, o evento sai da vitrine e da listagem da API, não vende mais (`404 event_not_available` na API) e não pode ser editado nem republicado [R11]
- Vagas disponíveis do evento cancelado = 0 [R05]
- Respostas do gateway que cheguem depois não alteram nenhum ingresso [R11]

**Experience:**
- Na página de gestão de um evento publicado, o botão "Cancelar evento" pede confirmação ("Esta ação é irreversível")
- Após confirmar, a página mostra o status "Cancelado", esconde o formulário de edição e o botão "Publicar" e mostra "Evento cancelado" na seção de check-in

**Error Handling:**
- Cancelar rascunho ou evento já cancelado: rejeitado sem alteração [R11]
- Editar ou publicar evento cancelado (inclusive por requisição direta): rejeitado com "Evento cancelado não pode ser alterado" [R11]
- Cancelar evento alheio: tratado como evento não encontrado [R13]
- Falha no meio do cancelamento: a transação é desfeita por inteiro; nenhum ingresso fica em estado parcial

### F09. Painel do evento

**Consumes:**
- F04: ingresso — status, preço pago em centavos e evento; cálculo de vagas disponíveis
- F06: ingressos vendidos pelo canal `partner`
- F07: marcação de check-in do ingresso
- F08: evento com status `cancelled`; ingressos `refunded` e `cancelled`

**Capabilities:**
- Na página de gestão, o painel mostra, contando vitrine e API [R12]:
  - Confirmados: ingressos `confirmed`, inclusive os que já passaram pelo check-in
  - Pendentes: ingressos `pending`
  - Check-ins: ingressos `confirmed` com check-in
  - Vagas disponíveis: conforme R05 [R05]
  - Receita: soma do preço pago pelos ingressos `confirmed`, com o preço vigente no momento de cada compra, em reais (`R$ 350,00`) [R03]
  - Estornados: ingressos `refunded`
- Ingressos `refunded`, `cancelled` e `declined` nunca entram na receita
- Calculado a cada carregamento da página, direto do estado dos ingressos
- Visível apenas para o organizador dono do evento [R13]

**Experience:**
- Seis números com rótulos fixos, sempre visíveis na página de gestão, inclusive com valor zero
- Recarregar a página atualiza os números

## 7. Out of Scope

**Ambiente e operação**
- Deploy e qualquer ambiente além do local
- Monitoramento, alertas e observabilidade de produção

**Pagamentos e comunicação**
- Gateway de pagamento real; apenas o gateway simulado
- E-mail e notificações de qualquer tipo
- Reembolso financeiro real (o estorno é apenas um status do ingresso)

**Plataformas e interface**
- App mobile
- Qualidade visual: nenhum critério avalia design
- Atualização em tempo real; recarregar a página para ver o status novo basta

**Contas**
- Cadastro de organizador pelo produto; as contas de organizador vêm da seed
- Recuperação de senha e edição de perfil

**Ingressos**
- Mais de um ingresso por compra
- Mapa de assentos
- Cancelamento ou transferência de ingresso pelo participante

**Datas**
- Tratamento de fuso horário; o produto usa America/Sao_Paulo e o fluxo usa datas com pelo menos um dia de folga

## 8. Dependency Graph

| # | Feature | Priority | Dependencies |
|---|---------|----------|--------------|
| F01 | Fundação e harness | 1 | None |
| F02 | Contas e acesso | 1 | F01 |
| F03 | Eventos do organizador | 1 | F02 |
| F04 | Motor de compra e gateway simulado | 1 | F03 |
| F05 | Vitrine e Meus ingressos | 1 | F02, F03, F04 |
| F06 | API de parceiros | 1 | F03, F04 |
| F07 | Check-in | 1 | F03, F04 |
| F08 | Cancelamento de evento | 1 | F03, F04, F05, F06 |
| F09 | Painel do evento | 1 | F04, F06, F07, F08 |

### Foundation Features
These features set up shared project infrastructure. In a greenfield project they must be implemented sequentially before or alongside any feature that depends on them:
- **F01 Fundação e harness** — scaffolding do Next.js, Prisma e PostgreSQL, Docker Compose, scripts de subir/derrubar/gates, seed, rota de health, Jest e AGENTS.md
- **F02 Contas e acesso** — modelo de usuário e sessão, middleware de autenticação e guard por papel usados por todas as features com usuário logado

### Execution Waves
Features within the same wave can be built in parallel. A wave starts only after every feature in earlier waves is complete.

**Note:** Foundation features (see "Foundation Features" above) cannot run in parallel in a greenfield project even if they appear together in a wave — they share scaffolding files and must be implemented sequentially until the base is in place.

- **Wave 1**: F01
- **Wave 2**: F02
- **Wave 3**: F03
- **Wave 4**: F04
- **Wave 5**: F05, F06, F07
- **Wave 6**: F08
- **Wave 7**: F09

### Priority levels
- **1** = Essential — product does not work without it
- **2** = Important — significant value addition
- **3** = Desirable — incremental improvement

```mermaid
graph TD
  F01[F01 Fundação] --> F02[F02 Contas]
  F02 --> F03[F03 Eventos]
  F03 --> F04[F04 Compra]
  F02 --> F05[F05 Vitrine]
  F03 --> F05
  F04 --> F05
  F03 --> F06[F06 API Parceiros]
  F04 --> F06
  F03 --> F07[F07 Check-in]
  F04 --> F07
  F03 --> F08[F08 Cancelamento]
  F04 --> F08
  F05 --> F08
  F06 --> F08
  F04 --> F09[F09 Painel]
  F06 --> F09
  F07 --> F09
  F08 --> F09
```

## 9. Acceptance Criteria

### F01. Fundação e harness
- [ ] AC-F01-01 Em um clone limpo, `./scripts/up.sh` deixa o produto acessível em `http://localhost:3000`, com `GET /api/health` respondendo 200 e a seed carregada, sem nenhum outro passo
- [ ] AC-F01-02 Depois de `./scripts/down.sh`, nenhuma porta aberta pela subida responde e `docker ps` não lista nenhum container do projeto
- [ ] AC-F01-03 `./scripts/up.sh` executado depois de `./scripts/down.sh` sobe sem erro, inclusive na seed, e a seed executada duas vezes seguidas não falha nem duplica contas
- [ ] AC-F01-04 `./scripts/gates.sh` termina com código 0 e executa testes automatizados Jest com `--maxWorkers=1`; um teste quebrado faz o comando terminar com código diferente de 0
- [ ] AC-F01-05 O produto sobe e processa compras no modo simulado sem nenhuma chave ou variável de pagamento definida
- [ ] AC-F01-06 A seed cria o organizador A, o organizador B e o participante com as credenciais documentadas no README, e a chave de parceiro padrão do README é aceita pela aplicação
- [ ] AC-F01-07 O `AGENTS.md` da raiz contém os comandos de subir, derrubar e gates e o mapa dos artefatos, e o `CLAUDE.md` aponta para ele

### F02. Contas e acesso
- [ ] AC-F02-01 Cadastro com nome, e-mail e senha válidos cria uma conta de participante, faz login automático e redireciona para a vitrine
- [ ] AC-F02-02 Cadastro com e-mail já existente, e-mail mal formado ou senha com menos de 8 caracteres é rejeitado com a mensagem correspondente e não cria conta
- [ ] AC-F02-03 Login com credenciais válidas cria a sessão; com senha errada ou e-mail inexistente exibe "E-mail ou senha inválidos"
- [ ] AC-F02-04 Logout encerra a sessão: depois dele, acessar "Meus ingressos" redireciona para o login
- [ ] AC-F02-05 Visitante e participante que acessam qualquer endereço de `/organizer` são redirecionados sem ver conteúdo da área de organizador [R13]
- [ ] AC-F02-06 Organizador que faz login é levado à área de organizador `/organizer`

### F03. Eventos do organizador
- [ ] AC-F03-01 Organizador cria evento com nome, data e hora futuras, local, lotação inteira ≥ 1 e preço > 0, e o evento nasce com status rascunho [R01, R02]
- [ ] AC-F03-02 Criar ou editar evento com data de início no passado (ex.: ontem) é rejeitado com "A data de início precisa estar no futuro" [R01]
- [ ] AC-F03-03 Lotação menor que 1 ou não inteira e preço menor ou igual a zero são rejeitados ao criar e ao editar [R01]
- [ ] AC-F03-04 Publicar um rascunho muda o status para publicado; um rascunho não aparece para compra e um evento publicado sim [R02]
- [ ] AC-F03-05 Cada evento tem página de gestão em `/organizer/events/{id}` onde o organizador edita, publica e acessa as seções de check-in, cancelamento e painel [R04]
- [ ] AC-F03-06 Editar o preço de um evento publicado é aceito e o novo preço passa a ser exibido [R03]
- [ ] AC-F03-07 A lista `/organizer` mostra apenas os eventos do organizador logado [R13]
- [ ] AC-F03-08 Organizador B que abre o endereço da página de gestão de um evento do organizador A vê "Evento não encontrado", sem nome, números ou ingressos do evento, e requisições de edição ou publicação desse evento por B são rejeitadas sem alterá-lo [R04, R13]

### F04. Motor de compra e gateway simulado
- [ ] AC-F04-01 Compra em evento publicado com vaga cria ingresso `pending` com código único de 8 caracteres `A–Z0–9`, ocupa uma vaga e é respondida sem esperar o gateway (em menos de 1 segundo) [R05, R06, R09]
- [ ] AC-F04-02 Compra com número de cartão fora de 16 dígitos é rejeitada antes de criar o ingresso: nenhum ingresso novo existe depois da tentativa [R06]
- [ ] AC-F04-03 Final `0001` leva o ingresso a `confirmed` em 2–5 s; `0002` e finais não listados a `declined` em 2–5 s; `0003` a `confirmed` em 30–40 s; `0004` a `declined` em 30–40 s [R08]
- [ ] AC-F04-04 Ingresso pendente ocupa vaga até a resposta do gateway e a recusa libera a vaga: as vagas disponíveis voltam a subir após `declined` [R05, R08]
- [ ] AC-F04-05 Sem vaga disponível, a compra retorna `sold_out` e nenhum ingresso é criado [R07]
- [ ] AC-F04-06 30 compras simultâneas em evento novo com lotação 5 criam exatamente 5 ingressos e retornam 25 `sold_out`, em 10 rodadas com eventos novos no teste de integração [R07]
- [ ] AC-F04-07 O ingresso grava o preço vigente no momento da compra; mudar o preço do evento depois não altera o preço gravado nos ingressos existentes [R03]
- [ ] AC-F04-08 Editar a lotação para um valor menor que as vagas ocupadas (pendentes + confirmados) é rejeitado; igual ou maior é aceito [R03, R05]
- [ ] AC-F04-09 Compra em evento inexistente, em rascunho ou cancelado retorna `event_not_available` [R02]
- [ ] AC-F04-10 Resposta do gateway para ingresso que não está mais `pending` (cancelado ou estornado) não altera o status [R11]
- [ ] AC-F04-11 Vagas disponíveis = lotação − (pendentes + confirmados), e zero em evento cancelado [R05]
- [ ] AC-F04-12 Ingresso pendente cuja resposta do gateway vence durante um reinício da aplicação é processado depois que ela volta

### F05. Vitrine e Meus ingressos
- [ ] AC-F05-01 A vitrine, acessada deslogado, lista apenas eventos publicados e não cancelados, com nome, data, local, preço e vagas disponíveis [R02, R05]
- [ ] AC-F05-02 Participante compra na vitrine com o cartão `4000000000000001`; o ingresso aparece em "Meus ingressos" como "pendente" e, em até 5 segundos (recarregando a página), como "confirmado" [R06, R08, R09]
- [ ] AC-F05-03 "Meus ingressos" mostra, para cada ingresso do participante, o evento, o status com o rótulo em português e o código, e não mostra ingressos de outros compradores [R09]
- [ ] AC-F05-04 Em evento sem vaga disponível, a página do evento exibe "Ingressos esgotados" no lugar da compra, e uma tentativa de compra que encontra o evento esgotado exibe "Ingressos esgotados" [R07]
- [ ] AC-F05-05 Compra na vitrine com cartão fora de 16 dígitos exibe "Informe um número de cartão com 16 dígitos" e não cria ingresso [R06]
- [ ] AC-F05-06 Visitante que tenta comprar é levado ao login e, após entrar, volta à página do evento
- [ ] AC-F05-07 Os status aparecem com os rótulos pendente, confirmado, recusado, cancelado e estornado [R09]

### F06. API de parceiros
- [ ] AC-F06-01 Sem o cabeçalho `X-Api-Key` ou com chave inválida, as três rotas respondem `401 {"error":"unauthorized"}`
- [ ] AC-F06-02 `GET /api/partner/events` responde 200 com `id`, `name`, `startsAt`, `priceCents` e `availableSeats`, apenas para eventos publicados e não cancelados, com `availableSeats` conforme R05 [R02, R05]
- [ ] AC-F06-03 `POST /api/partner/events/{eventId}/purchases` com corpo válido responde `202 {"ticketId","code","status":"pending"}` [R06, R09]
- [ ] AC-F06-04 Compra com corpo inválido (campo faltando, e-mail mal formado ou `"cardNumber":"123"`) responde `422 {"error":"invalid_request"}`, mesmo para evento inexistente [R06]
- [ ] AC-F06-05 Compra de evento inexistente, em rascunho ou cancelado responde `404 {"error":"event_not_available"}`, e de evento sem vaga responde `409 {"error":"sold_out"}` [R02, R07]
- [ ] AC-F06-06 `GET /api/partner/tickets/{ticketId}` responde 200 com `ticketId`, `code`, `eventId`, `status` e `checkedIn`, e `404 {"error":"ticket_not_found"}` para id inexistente [R09]
- [ ] AC-F06-07 30 compras simultâneas pela API em evento novo com lotação 5 resultam em exatamente 5 respostas 202 e 25 respostas 409, repetido em duas rodadas com eventos novos [R07]

### F07. Check-in
- [ ] AC-F07-01 Código de ingresso confirmado e sem check-in resulta em "Entrada liberada" e marca o check-in [R10]
- [ ] AC-F07-02 O mesmo código informado de novo resulta em "Ingresso já utilizado" [R10]
- [ ] AC-F07-03 Código de ingresso pendente ou recusado resulta em "Ingresso não confirmado" [R10]
- [ ] AC-F07-04 Código inexistente (ex.: `ZZZZZZZZ`) ou de ingresso de outro evento resulta em "Ingresso inválido para este evento" [R10]
- [ ] AC-F07-05 Em evento cancelado, um código do próprio evento resulta em "Evento cancelado", ou a mensagem aparece no lugar do campo de check-in [R10]
- [ ] AC-F07-06 O check-in mantém o status `confirmed` do ingresso e passa `checkedIn` para verdadeiro [R10]
- [ ] AC-F07-07 Organizador B não consegue fazer check-in em evento do organizador A, nem pelo endereço direto [R13]

### F08. Cancelamento de evento
- [ ] AC-F08-01 Organizador cancela um evento publicado e o evento passa a cancelado de forma irreversível: editar ou publicar de novo é rejeitado [R11]
- [ ] AC-F08-02 Em até 10 segundos após o cancelamento, ingressos confirmados ficam `refunded` e pendentes ficam `cancelled` [R11]
- [ ] AC-F08-03 Ingresso pendente com cartão `4000000000000003` cancelado pelo cancelamento do evento continua `cancelled` 45 segundos depois da compra, mesmo após a resposta do gateway [R11]
- [ ] AC-F08-04 Evento cancelado tem vagas disponíveis igual a zero [R05, R11]
- [ ] AC-F08-05 Rascunho não pode ser cancelado: a ação não é oferecida e a requisição direta é rejeitada [R11]
- [ ] AC-F08-06 Organizador B não consegue cancelar evento do organizador A [R13]

### F09. Painel do evento
- [ ] AC-F09-01 A página de gestão exibe o painel com Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados, inclusive quando os valores são zero [R12]
- [ ] AC-F09-02 Confirmados inclui os ingressos que já passaram pelo check-in, e Check-ins conta apenas confirmados com check-in [R12]
- [ ] AC-F09-03 Receita soma o preço pago pelos ingressos confirmados com o preço vigente em cada compra, formatada em reais (ex.: `R$ 350,00`) [R03, R12]
- [ ] AC-F09-04 Estornados conta os ingressos `refunded`, e nenhum ingresso estornado, cancelado ou recusado entra na receita [R12]
- [ ] AC-F09-05 Vagas disponíveis do painel é igual à lotação menos pendentes e confirmados, e zero em evento cancelado [R05, R12]
- [ ] AC-F09-06 Organizador B não vê o painel de evento do organizador A [R13]

### Cross-Feature Integration
- [ ] XF-F02-F01-01 As credenciais da seed autenticam o organizador A, o organizador B e o participante, e continuam funcionando depois de derrubar e subir de novo
- [ ] XF-F03-F02-01 Apenas a sessão de organizador dá acesso à criação e à gestão de eventos; o organizador B não vê o evento E1 de A na lista nem pelo endereço direto, e o participante da seed e o visitante também não veem dados de E1 por esse endereço [R13]
- [ ] XF-F04-F03-01 A compra só é aceita em evento publicado pelo organizador: o mesmo evento recusa a compra enquanto rascunho e aceita depois de publicado [R02]
- [ ] XF-F04-F03-02 Na página de gestão, reduzir a lotação de E1 para menos que as vagas ocupadas é rejeitado; mudar o preço para R$ 150,00 e a lotação para 3 é aceito, e a próxima compra grava 15000 centavos enquanto as anteriores mantêm 10000 [R03]
- [ ] XF-F05-F02-01 A compra na vitrine exige participante logado e o ingresso fica vinculado à conta: ele aparece em "Meus ingressos" do comprador e não aparece para outro participante [R09]
- [ ] XF-F05-F03-01 Evento criado pelo organizador não aparece na vitrine enquanto rascunho e aparece com nome, data, local e preço depois de publicado [R02]
- [ ] XF-F05-F04-01 Compra na vitrine com o cartão `4000000000000001` nasce pendente e fica confirmada em até 5 segundos em "Meus ingressos", com o evento e o código gerados pelo motor de compra [R06, R08, R09]
- [ ] XF-F05-F04-02 Com as vagas ocupadas por um ingresso pendente vendido pela API (cartão `4000000000000004`), a vitrine exibe "Ingressos esgotados"; depois da recusa, a vitrine volta a vender [R05, R07, R08]
- [ ] XF-F06-F03-01 Evento em rascunho não aparece em `GET /api/partner/events`; depois de publicado aparece com `availableSeats` igual à lotação e `priceCents` igual ao preço definido pelo organizador [R02, R05]
- [ ] XF-F06-F04-01 Compra pela API com o cartão `4000000000000004` responde 202 pendente e zera `availableSeats` de um evento com lotação restante 1; antes de 30 segundos outra compra responde `409 sold_out`; 45 segundos depois o ingresso está `declined` e `availableSeats` volta a 1 [R05, R06, R07, R08]
- [ ] XF-F06-F04-02 Ingresso comprado na vitrine é consultável por `GET /api/partner/tickets/{ticketId}` com o mesmo código, status e `checkedIn` [R09]
- [ ] XF-F07-F03-01 O check-in na página de gestão de E1 só aceita ingressos de E1: o código C3 de um ingresso de E2 (organizador B) resulta em "Ingresso inválido para este evento" [R04, R10]
- [ ] XF-F07-F04-01 Ingressos de ambos os canais seguem a ordem de R10 no check-in: o código C1 da vitrine resulta em "Entrada liberada" e depois em "Ingresso já utilizado", e o código C2 recusado da API resulta em "Ingresso não confirmado" [R10]
- [ ] XF-F08-F03-01 Depois do cancelamento, a página de gestão do evento não permite editar nem publicar, e requisições diretas de edição são rejeitadas [R04, R11]
- [ ] XF-F08-F04-01 Com um ingresso `4000000000000003` pendente (T5) e um `4000000000000001` confirmado (T6) pela API, cancelar o evento antes de 30 segundos da compra de T5 deixa T6 `refunded` e T5 `cancelled` em até 10 segundos, e T5 continua `cancelled` 45 segundos após a compra [R11]
- [ ] XF-F08-F05-01 Evento cancelado sai da vitrine e sua página pública deixa de oferecer a compra [R02, R11]
- [ ] XF-F08-F06-01 Evento cancelado sai de `GET /api/partner/events`, e a compra pela API responde `404 {"error":"event_not_available"}` [R02, R11]
- [ ] XF-F09-F04-01 Depois de C1 pela vitrine, C2 recusado, T3 e T4 confirmados pela API e mudança de preço para R$ 150,00 com lotação 3, o painel de E1 mostra Confirmados 3, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 350,00 e Estornados 0 [R03, R05, R12]
- [ ] XF-F09-F06-01 Depois de 30 compras simultâneas pela API em E4 (lotação 5, cartão `4000000000000001`), o painel de E4 mostra Confirmados 5 e Vagas disponíveis 0 em até 10 segundos [R07, R12]
- [ ] XF-F09-F07-01 Um check-in liberado aumenta Check-ins em 1 e mantém Confirmados inalterado no painel [R10, R12]
- [ ] XF-F09-F08-01 Depois do cancelamento de E3 com T6 confirmado e T5 pendente, o painel de E3 mostra Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 0,00 e Estornados 1 [R11, R12]
