# Implementation Plan: API de parceiros

**Prerequisites:**
- F01, F02, F03 e F04 integradas em `develop`: eventos com status, operação de compra, ingressos, vagas e CLI de diagnóstico
- Branch de trabalho `feat/F06-api-de-parceiros` criada a partir de `develop`
- `PARTNER_API_KEY` já validada no boot (default `catraca-partner-dev-key`); nenhuma variável nova
- Nenhuma dependência nova de pacote

### Stage 1: Base da API de parceiros

**1. Autenticação por chave** - Implementar a verificação do cabeçalho `X-Api-Key` contra a chave configurada, em tempo constante, tratando ausência e valor vazio como chave inválida.

**2. Respostas e envoltório das rotas** - Criar os auxiliares de resposta JSON e de erro com os códigos e status do contrato fixo, e o envoltório que aplica a autenticação antes de qualquer leitura, captura falhas inesperadas e registra logs estruturados sem dados sensíveis.

**3. Leitura do corpo da compra** - Implementar a leitura do corpo como JSON com limite de tamanho e a validação de presença e tipo dos campos, devolvendo `invalid_request` em qualquer desvio.

### Stage 2: Rotas do contrato fixo

**4. Listagem de eventos à venda** - Acrescentar ao módulo de vagas da F04 o cálculo em lote e ao módulo de datas da F03 a serialização com offset, e expor a rota de listagem com os eventos publicados e não cancelados no formato fixo.

**5. Compra pelo canal parceiro** - Expor a rota de compra que valida o corpo, rejeita id de evento malformado e delega ao motor de compra da F04, mapeando cada resultado para o status e o corpo do contrato fixo, na ordem definida na spec.

**6. Consulta de ingresso** - Expor a rota de consulta de ingresso de qualquer canal, com `checkedIn` derivado da data de check-in e `ticket_not_found` para id inexistente ou malformado.

### Stage 3: Concorrência e documentação

**7. Prova de lotação pela rota** - Escrever o teste de integração com duas rodadas de 30 compras simultâneas pela rota em eventos novos de lotação 5 e, se surgirem respostas diferentes de 202 e 409, ajustar os parâmetros da transação de compra ou do pool de conexões conforme a spec.

**8. Documentação** - Atualizar o README com a seção da API de parceiros (rotas, chave, ordem dos erros e exemplos `curl`, inclusive a rajada concorrente) e conferir que o AGENTS.md continua apontando para ela.
