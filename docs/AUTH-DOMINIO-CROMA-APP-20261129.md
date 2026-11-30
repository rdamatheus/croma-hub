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
