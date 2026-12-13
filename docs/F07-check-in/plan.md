# Implementation Plan: Check-in

**Prerequisites:**
- F01, F02, F03 e F04 integradas em `develop`: página de gestão com a seção reservada de check-in, tabela de ingressos com código e data de check-in, CLI `./scripts/catraca.sh`
- Branch de trabalho `feat/F07-check-in` criada a partir de `develop`
- Nenhuma dependência nova de pacote e nenhuma migration

### Stage 1: Regra de check-in

**1. Código e mensagens** - Implementar a normalização e a checagem de formato do código do ingresso e o catálogo de resultados com as mensagens exatas de R10 e a mensagem de código vazio.

**2. Serviço de check-in** - Implementar a operação que localiza o evento do organizador, busca o ingresso restrito a esse evento, aplica a ordem de R10 e marca o check-in de forma condicional, reaplicando a ordem quando a marcação não acontece, conforme a spec.

### Stage 2: Rota e página de gestão

**3. Resultado no flash** - Estender o flash de formulário com o resultado opcional do check-in, mantendo compatíveis os formulários existentes.

**4. Rota de check-in** - Criar a rota de formulário com checagem de origem, papel e dono, que devolve "Evento não encontrado" para evento alheio e redireciona à página de gestão com o resultado nos demais casos.

**5. Seção de check-in** - Substituir o placeholder da seção de check-in na página de gestão pelo campo "Código do ingresso", o botão "Validar" e a mensagem do último resultado, mostrando "Evento cancelado" no lugar do campo em evento cancelado.

### Stage 3: Observabilidade e documentação

**6. Consulta de ingresso na CLI** - Incluir a indicação de check-in na saída da consulta de ingresso da CLI de diagnóstico.

**7. Documentação** - Atualizar o README com o fluxo de check-in e com o preparo de ingressos de cada canal e status pela CLI e pelo banco para exercitar o contrato.
