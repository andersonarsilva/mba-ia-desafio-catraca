# Implementation Plan: Painel do evento

**Prerequisites:**
- F01 a F08 integradas em `develop`: página de gestão com a seção reservada do painel, ingressos com preço gravado na compra e marcação de check-in, regra de vagas disponíveis da F04, API de parceiros e cancelamento de evento
- Branch de trabalho `feat/F09-painel-do-evento` criada a partir de `develop` depois do merge da F08
- Nenhuma dependência nova de pacote e nenhuma migration

### Stage 1: Cálculo do painel

**1. Regra de vagas compartilhada** - Expor a regra de vagas disponíveis da F04 para reuso, sem mudar o comportamento da vitrine, da API de parceiros e da CLI, conforme a spec.

**2. Serviço do painel** - Implementar a leitura do painel de um evento do organizador logado em uma única consulta agregada sobre o evento e seus ingressos, devolvendo confirmados, pendentes, check-ins, vagas disponíveis, receita e estornados, e nada para evento de outro organizador.

**3. Métricas e formatação** - Definir a lista fixa das seis métricas com seus rótulos do brief e chaves estáveis e a conversão do resultado do serviço em valores exibíveis, com a receita em reais.

### Stage 2: Página de gestão e documentação

**4. Seção Painel** - Substituir o placeholder da seção reservada do painel na página de gestão pela lista das seis métricas, exibida em qualquer status do evento e recalculada a cada carregamento.

**5. Documentação** - Atualizar o README com o significado de cada número do painel e com a forma de lê-lo pela linha de comando.
