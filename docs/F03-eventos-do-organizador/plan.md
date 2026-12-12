# Implementation Plan: Eventos do organizador

**Prerequisites:**
- F01 e F02 integradas em `develop`: sessão, guard de `/organizer`, padrão de formulário com flash e checagem de origem
- Branch de trabalho `feat/F03-eventos-do-organizador` criada a partir de `develop`
- Nenhuma dependência nova de pacote

### Stage 1: Domínio de eventos

**1. Modelo de evento** - Adicionar ao schema o enum de status e o modelo de eventos ligado ao organizador, com os checks e índices da spec, e gerar a migration.

**2. Identificador, fuso e validação** - Implementar a geração do identificador com prefixo, a conversão da data e hora local no fuso da aplicação e o schema de validação do formulário com as mensagens da spec.

**3. Repositório escopado pelo dono** - Implementar listagem, busca, criação, edição e publicação sempre filtradas pelo organizador, com a edição em transação que trava o evento e consulta o ponto de extensão de vagas ocupadas, além do predicado "à venda".

### Stage 2: Rotas de formulário

**4. Criação** - Implementar a rota de criação com checagem de origem, papel e validação, gravando o evento em rascunho e levando à página de gestão.

**5. Edição e publicação** - Implementar as rotas de edição e de publicação, que tratam evento alheio ou inexistente como não encontrado e rejeitam transições inválidas sem alterar nada.

### Stage 3: Telas da área de organizador

**6. Lista de eventos** - Substituir a casca de `/organizer` pela lista dos eventos do organizador logado, com o botão "Novo evento" e o link para a gestão.

**7. Formulário de novo evento** - Criar a página de novo evento com erros ao lado de cada campo e valores preservados, estendendo o proxy para entregar o flash às páginas de evento.

**8. Página de gestão** - Criar a página de gestão com os dados, o indicador "à venda", o formulário de edição, o botão "Publicar" para rascunhos, as seções reservadas de check-in, cancelamento e painel e a página "Evento não encontrado".

**9. Documentação** - Atualizar o README com o fluxo do organizador (criar, publicar, editar) e os endereços da área.
