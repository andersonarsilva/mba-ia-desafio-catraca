# Implementation Plan: Vitrine e Meus ingressos

**Prerequisites:**
- F01, F02, F03 e F04 integradas em `develop`: sessão e guard por papel, flash de formulário, eventos com status e formatação pt-BR, operação de compra, ingressos e cálculo de vagas
- Branch de trabalho `feat/F05-vitrine-e-meus-ingressos` criada a partir de `develop`
- Nenhuma dependência nova de pacote e nenhuma mudança de schema

### Stage 1: Leitura da vitrine e dos ingressos

**1. Rótulos e mensagens** - Criar os rótulos em português dos cinco status do ingresso e as mensagens da vitrine, incluindo a tradução dos erros da operação de compra em flash de formulário, conforme a spec.

**2. Catálogo à venda** - Implementar a lista dos eventos publicados ordenada por data de início e a busca de um evento à venda, ambas com as vagas disponíveis obtidas da F04.

**3. Ingressos do comprador** - Implementar a leitura dos ingressos da conta logada com o nome e a data do evento, mais recentes primeiro.

### Stage 2: Páginas públicas e compra

**4. Vitrine** - Substituir o placeholder de `/` pela lista de eventos à venda com nome, data e hora, local, preço e vagas disponíveis ou "Ingressos esgotados", com estado vazio.

**5. Página do evento** - Criar `/events/{id}` com os dados do evento, o formulário de compra para visitante e participante, "Ingressos esgotados" no lugar do formulário quando não há vaga, o aviso para organizador e a página "Evento não encontrado" que também exibe a mensagem do flash.

**6. Rota de compra** - Criar a rota de formulário que verifica a origem, exige participante, chama a operação de compra da F04 no canal da vitrine e redireciona com flash para "Meus ingressos" ou de volta à página do evento.

**7. Flash nas novas páginas** - Estender o proxy para entregar o flash de formulário à página do evento e a "Meus ingressos".

### Stage 3: Meus ingressos e documentação

**8. Meus ingressos** - Substituir a casca da F02 pela tabela de ingressos do participante com evento, data, status em português e código, exibindo o aviso de compra registrada.

**9. Documentação** - Atualizar o README com os endereços da vitrine, da página do evento e de "Meus ingressos", a rota de compra e as mensagens exibidas.
