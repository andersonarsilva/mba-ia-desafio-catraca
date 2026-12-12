# Implementation Plan: Contas e acesso

**Prerequisites:**
- F01 integrada em `develop`: aplicação, banco, seed com as três contas e gates funcionando
- Branch de trabalho `feat/F02-contas-e-acesso` criada a partir de `develop`
- Nenhuma dependência nova de pacote

### Stage 1: Sessão e identidade no servidor

**1. Modelo de sessão** - Adicionar o modelo de sessões ao schema e gerar a migration correspondente, com o vínculo ao usuário e os índices descritos na spec.

**2. Utilitários de autenticação** - Implementar a normalização de e-mail compartilhada com a seed, o hash e a verificação de senha, os schemas de validação com as mensagens em português, o saneamento do parâmetro `next` e a checagem de origem.

**3. Ciclo de vida da sessão** - Implementar a criação, a leitura (com descarte de sessões expiradas) e a remoção de sessões, além da montagem dos cookies de sessão e de flash.

**4. Módulo de identidade** - Expor o usuário logado e os guards por usuário e por papel, com os redirecionamentos definidos na spec, para uso pelas páginas desta feature e das seguintes.

### Stage 2: Rotas de autenticação

**5. Cadastro** - Implementar a rota de cadastro de participante, que valida, trata e-mail duplicado (inclusive em corrida), cria a conta e a sessão e redireciona para a vitrine.

**6. Login e logout** - Implementar a rota de login com resposta genérica para credenciais inválidas e destino por papel, e a rota de logout que encerra a sessão no servidor e remove o cookie.

### Stage 3: Telas e áreas protegidas

**7. Páginas de cadastro e login** - Criar as páginas de formulário que exibem os erros abaixo de cada campo, preservam os valores digitados e redirecionam o usuário já logado.

**8. Cabeçalho** - Adicionar ao layout raiz o cabeçalho que muda conforme o visitante, o participante ou o organizador, com o botão de sair.

**9. Cascas protegidas** - Criar o layout protegido da área de organizador com a página "Meus eventos" e a página protegida "Meus ingressos", ambas com estado vazio, prontas para receber o conteúdo das features seguintes.

**10. Documentação** - Atualizar o README com o fluxo de contas (cadastro, login, papéis e endereços protegidos).
