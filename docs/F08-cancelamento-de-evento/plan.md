# Implementation Plan: Cancelamento de evento

**Prerequisites:**
- F01 a F06 integradas em `develop`: página de gestão com a seção reservada de cancelamento, edição em transação que já rejeita evento cancelado, transição condicional de ingressos pendentes e worker do gateway, vitrine e API de parceiros filtrando eventos não publicados
- Branch de trabalho `feat/F08-cancelamento-de-evento` criada a partir de `develop`
- Nenhuma dependência nova de pacote e nenhuma migration

### Stage 1: Operação de cancelamento

**1. Mensagens do cancelamento** - Criar o catálogo de textos da seção e da rota de cancelamento e alinhar a mensagem de evento cancelado da F03 ao texto do PRD.

**2. Serviço de cancelamento** - Implementar a operação transacional que localiza o evento do organizador, trava o evento e os seus ingressos, cancela os pendentes pela transição condicional da F04, estorna os confirmados e marca o evento como cancelado, rejeitando rascunho e evento já cancelado, conforme a spec.

### Stage 2: Rota e página de gestão

**3. Rota de cancelamento** - Criar a rota de formulário com checagem de origem, papel, dono e confirmação explícita, que responde "Evento não encontrado" para evento alheio e redireciona à página de gestão com o resultado no flash nos demais casos.

**4. Bloqueio de alteração** - Fazer a edição rejeitar evento cancelado antes de validar os campos e a publicação distinguir evento cancelado, ambas com a mensagem de evento cancelado.

**5. Seção de cancelamento** - Substituir o placeholder da seção de cancelamento pelo botão "Cancelar evento", a etapa de confirmação com "Esta ação é irreversível", o estado de evento cancelado e a mensagem de erro do flash.

**6. Página de gestão de evento cancelado** - Esconder o formulário de edição e o botão "Publicar" quando o evento está cancelado e exibir no topo o erro de alteração vindo do flash.

### Stage 3: Documentação

**7. Documentação** - Atualizar o README com o cancelamento pela interface e por linha de comando e com o efeito sobre vitrine, API de parceiros e ingressos.
