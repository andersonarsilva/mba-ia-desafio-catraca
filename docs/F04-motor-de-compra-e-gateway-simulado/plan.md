# Implementation Plan: Motor de compra e gateway simulado

**Prerequisites:**
- F01, F02 e F03 integradas em `develop`: eventos com status, edição em transação com ponto de extensão de lotação
- Branch de trabalho `feat/F04-motor-de-compra-e-gateway-simulado` criada a partir de `develop`
- Nenhuma dependência nova de pacote

### Stage 1: Ingressos e vagas

**1. Modelo de ingressos e pagamentos** - Adicionar ao schema os enums e os modelos de ingresso e de tentativa de pagamento, com os checks e índices da spec, e gerar a migration.

**2. Identificadores e validação** - Implementar a geração do id e do código do ingresso e a validação do cartão e do e-mail do comprador.

**3. Vagas** - Implementar a contagem de vagas ocupadas e o cálculo de vagas disponíveis, e ligar o ponto de extensão de lotação da F03 à contagem real.

### Stage 2: Compra e gateway

**4. Gateway simulado** - Implementar a tabela de finais do cartão com o resultado e a faixa de atraso, aplicando a escala configurada.

**5. Operação de compra** - Implementar a compra com validação prévia, trava do evento, contagem na mesma transação, ingresso pendente com preço vigente e tentativa de pagamento agendada, retornando os erros na ordem do contrato.

**6. Worker de respostas** - Implementar o ciclo que aplica as respostas vencidas com transição condicional a ingresso pendente, o reprocessamento em caso de falha e o início do worker no boot da aplicação.

### Stage 3: Ferramentas e prova de concorrência

**7. CLI de diagnóstico** - Criar a CLI com compra simples, compra concorrente, consulta de vagas e consulta de ingresso, o script de harness que a executa no container e a compilação dela na imagem.

**8. Prova de lotação sob concorrência** - Escrever o teste de integração de 10 rodadas com 30 compras simultâneas em eventos novos de lotação 5.

**9. Documentação** - Atualizar o README e o AGENTS.md com a CLI de diagnóstico, o comportamento do gateway simulado e a decisão de concorrência.
