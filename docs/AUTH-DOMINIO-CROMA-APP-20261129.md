# Migração de domínio — etapa 1: Auth e recuperação de senha (29/11/2026)

## Autorização e escopo
O responsável aprovou a correção global por etapas, começando pelo fluxo de recuperação de senha. Este PR **não altera** banco de dados, e-mails `@cromapel.com.br`, integrações financeiras nem configurações administrativas do Supabase Auth.

## Diagnóstico confirmado
- O domínio público principal é `https://croma.app.br` (GitHub Pages).
- A tela `/conta/` usa `resetPasswordForEmail(...,{redirectTo})`; a tela `/cadastro/` usa `emailRedirectTo`.
- Antes da mudança, ambos montavam o destino com `location.origin`. Isso funcionava apenas quando a página estivesse necessariamente aberta pelo endereço correto.
- O Supabase Auth configura **Site URL** e **Redirect URLs** separadamente do código e do Postgres público; essa configuração não foi acessível para leitura/alteração pelo conector disponível.
- As configurações operacionais de `managed_projects` ainda contêm URLs antigas; ficam reservadas para a etapa de banco, sem editar histórico.

## Alterações preparadas na branch
- Criar apenas uma definição compartilhada do domínio canônico e dos destinos Auth em `js/croma-supabase.js`.
- Usar essa definição em recuperação de senha e confirmação de cadastro, sem reescrever login, contas, permissões, Bling ou carrinho.
- Testes Node `tests/auth-domain.test.cjs` verificam as duas URLs, a preservação de `next` e a ausência de URL antiga nas telas.

## Bloqueio para homologar
No painel do projeto `xtlubocepsbqanrjabog`, ir a **Authentication → URL Configuration**:
1. Site URL: `https://croma.app.br`.
2. Additional Redirect URLs (manter somente as realmente necessárias):
   - `https://croma.app.br/conta/**` para confirmação e recuperação; também pode cadastrar a URL exata `https://croma.app.br/conta/` conforme política de curinga disponível.
3. Não alterar os e-mails de login dos usuários. Não mudar domínios de remetentes de e-mail sem necessidade.
4. Em **Authentication → Email Templates**, conferir que os links de recuperação/convite/confirmação preservam `{{ .ConfirmationURL }}` (ou fluxo oficial equivalente) e não contêm `cromapel.com.br` fixo.

**Atenção:** `SITE_URL` errado pode manter o retorno ao domínio antigo mesmo que o frontend envie `redirectTo` correto; é obrigatório homologar esse painel antes de fechar a etapa.

## Testes para liberar produção
- Na sessão real `https://croma.app.br/conta/`, solicitar recuperação de uma conta de teste autorizada, inspecionar o link recebido sem compartilhar token e confirmar que abre `https://croma.app.br/conta/?redefinir=1...`.
- Redefinir a senha da conta de teste, entrar e sair; preservar a conta existente e vínculo comercial.
- Testar cadastro/confirmar e-mail, acesso a `/interno/` com papéis mantidos e retorno à jornada do carrinho.
- Executar `node --test tests/auth-domain.test.cjs` e, depois, testes de regressão existentes.
- Sem confirmação dessa etapa, **não atualizar as funções de Bling, NFS-e ou pagamento**.

## Reversão
Se houver regressão após publicação, reverter exclusivamente as modificações dos arquivos `js/croma-supabase.js`, `conta/index.html` e `cadastro/index.html`, sem apagar usuários ou registros; restabelecer no Supabase Auth as configurações anteriores caso tenham sido alteradas.

Fontes: `docs/ARQUITETURA.md`, `docs/padrao-projeto-vivo.md`, `docs/EVOLUCAO_CROMA_HUB.md`, `AGENTS.md`, https://supabase.com/docs/guides/auth/redirect-urls


## Incidente de redefinição de senha — 29/11/2026 (correção adicional)

**Evidências da produção (sem tokens, endereços privados ou identificadores de usuário):**
- O Supabase recebeu solicitações de recuperação com resposta HTTP 200 e registrou envio de e-mails.
- Solicitações repetidas dentro de aproximadamente um minuto também receberam HTTP 429 (over_email_send_rate_limit).
- Uma tentativa de verificar o link retornou HTTP 403, One-time token not found / Email link is invalid or has expired.
- A implementação anterior exibia o formulário ao encontrar o parâmetro redefinir=1 mesmo sem evento PASSWORD_RECOVERY nem sessão válida; assim, o usuário podia preencher uma senha e receber erro somente ao salvar.
- A causa exata da inutilização do token no e-mail (link antigo, já usado, pré-verificação por leitor de e-mail ou outro fator) não foi determinada pelos logs.

**Decisão autorizada:** solicitação explícita do responsável para corrigir a recuperação de senha no Croma Hub, preservando arquitetura e integrações existentes.

**Ajuste proposto e implementado em branch isolada:**
- Formulário de senha disponível somente após evento PASSWORD_RECOVERY e confirmação do usuário autenticado por getUser().
- Retorno inválido ou expirado apresenta orientação para solicitar novo e-mail; nunca mostra formulário habilitado apenas por URL.
- Bloqueio de pedidos de e-mail simultâneos e intervalo de 60 segundos após solicitação confirmada ou resposta de limite.
- Confirmação da identidade antes de updateUser; prevenção de envio duplo do formulário.
- Testes de regressão cobrem sessão não confirmada, sessão válida, identidade inválida e pedido duplicado.

**Escopo sem alterações:** Supabase Auth URL Configuration, modelos de e-mail, usuários, papéis, banco de dados, cadastro comercial, Bling, pedidos, NFS-e e pagamentos.

**Riscos e homologação pendente:** a proteção no frontend não pode impedir que um sistema de segurança de e-mail consuma antecipadamente um link de uso único; em caso de recorrência, avaliar modelo de e-mail com etapa intermediária antes da verificação do token, sob aprovação específica. Testes automáticos não substituem um teste real de e-mail, link, senha nova e login no domínio publicado. Se houver regressão, reverter o PR específico e manter as configurações de Auth preservadas.
