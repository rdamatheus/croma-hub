# Domínio principal do Croma Hub — 29/11/2026

## Decisão aprovada
- **Único domínio do site:** `https://croma.app.br`.
- `www.croma.app.br` deverá direcionar para a raiz, quando o GitHub Pages reconhecer domínio e DNS.
- **Sem redirecionamento de `cromapel.com.br` para `croma.app.br`**, por decisão explícita.
- Croma Hub permanece em `rdamatheus/croma-hub`, hospedado pelo **GitHub Pages**, com banco de dados **Supabase**.
- A configuração DNS de `croma.app.br` permanece no **Registro.br**. Não contratar Netlify. Não modificar e-mails de `cromapel.com.br`.

## Implementado
- `main/CNAME` alterado de `www.cromapel.com.br` para `croma.app.br` (commit `16a468eceb0742782b796a5d8ff2f831c99d323a`).
- PR #106 (plano antigo de redirecionamento e arquivos Netlify) **fechada sem merge**, pois foi substituída pela decisão de domínio único.
- Nenhuma alteração em registros DNS, e-mails, banco de dados ou serviços pagos nesta etapa.

## Registros DNS confirmados em captura de 29/11/2026
No Registro.br, zona de `croma.app.br`: A raiz apontada a `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`; CNAME `www` apontado a `rdamatheus.github.io`. A captura **não é prova** de propagação atual.

## Validação pendente
1. No GitHub: `Settings → Pages → Custom domain`, conferir `croma.app.br` e salvar caso conste o domínio antigo. Conforme documentação, alterar o arquivo `CNAME` **não garante automaticamente** que a configuração Pages seja atualizada.
2. Rodar `Check again` (DNS check), aguardar emissão do certificado; ativar `Enforce HTTPS` quando habilitado.
3. Confirmar em cliente real `https://croma.app.br/` e `https://www.croma.app.br/` (200/301 esperado), sem 404 e com HTTPS válido.
4. Validar home, `/interno/`, login/logout, redirecionamentos do Supabase Auth, integração Bling, catálogo, carrinho e checkout. Se existirem URLs absolutas/callbacks do domínio anterior, planejar correção específica e pedir autorização.
5. Verificar encaminhamento dos e-mails de `cromapel.com.br` separadamente; **não interferir** nos MX/SPF/DKIM/Cloudflare.
6. Se a verificação falhar, diagnosticar Pages, DNS e certificados sem alterar o site/código além do escopo aprovado; considerar rollback do CNAME somente após avaliação do impacto.

## Observação
A alteração do `CNAME` está comprovada no repositório, mas **não equivale à confirmação de publicação do novo domínio**. Não declarar migração concluída sem testes end-to-end.

## Registro operacional do próprio projeto no banco
- Diagnóstico de leitura: em `public.managed_projects`, apenas o projeto com `slug='croma-hub'` mantém os campos `site_url='https://www.cromapel.com.br/'` e `admin_url='https://www.cromapel.com.br/interno/'`.
- A migration `20261130003000_croma_hub_canonical_domain.sql` corrige somente os dois campos para `https://croma.app.br/` e `https://croma.app.br/interno/`. Preserva projetos Liberty, LUFF, Personal OS, usuários, histórico, cadastros e e-mails.
- Executar após validação da PR e verificar as URLs com nova leitura de `managed_projects`; antes disso, status é **preparada**.
- **Reversão restrita:** restaurar os dois campos para as URLs anteriores, se o sistema voltar temporariamente ao domínio antigo. Não fazer reversão automática de histórico.

## Revisão de funções e integrações — etapa 2 (29/11/2026)

### Diagnóstico
- Na produção Supabase `xtlubocepsbqanrjabog`, 20 de 34 Edge Functions ainda faziam referência a `cromapel.com.br` e não autorizavam `croma.app.br` nas regras de origem CORS.
- Onze dessas funções já tinham código no GitHub, igual ao código implantado. Nove funções ativas não estavam versionadas no repositório, embora seus fontes fossem recuperáveis pelo conector Supabase.
- O retorno OAuth do Bling é `BLING_REDIRECT_URI`, com fallback `https://xtlubocepsbqanrjabog.supabase.co/functions/v1/bling-erp`; esse callback **não deve ser substituído pelo domínio público**.
- `CROMA_SITE_URL` é uma configuração externa opcional do Bling: se existir no Supabase, pode ter precedência sobre o fallback e exige conferência separada.

### Código preparado na branch de migração CORS
- Incluídas as origens `https://croma.app.br` e `https://www.croma.app.br` nas allowlists de onze funções já versionadas e seis das nove funções recuperadas.
- Três funções com cabeçalho CORS estático passam a responder pela origem canônica `https://croma.app.br`.
- No `bling-erp`, alterado só o fallback de URL do painel de `www.cromapel.com.br/interno/bling/` para `croma.app.br/interno/bling/`, sem mexer no callback OAuth.
- A integração legada com `cromapel.com.br` permanece **temporariamente** nas allowlists dinâmicas para reduzir risco de regressão; planejar exclusão apenas depois de homologar fluxos reais. Endereços de e-mail `@cromapel.com.br` não são afetados.
- Os nove códigos recuperados foram colocados nos diretórios oficiais `supabase/functions/<nome>/index.ts`, sem criar novos serviços, alterando somente os cabeçalhos/origens documentados.

### Implantação e bloqueios
- Não implantar em lote sem testes: confirmar GitHub Actions, revisar diff e manter valores atuais de `verify_jwt` por função.
- Deployer Supabase substitui a função publicada imediatamente; seguir por lotes e comparar `index.ts` implantado com o revisado após cada lote.
- Não alterar secrets, auth.users, DNS, e-mails, pagamentos ou dados comerciais nesta etapa.
- Testar preflight com origem canônica, chamadas autenticadas, Bling (OAuth, pedidos, catálogo), NFS-e, Mercado Pago (sem gerar cobrança real) e restauração do acesso interno.
- Funções sem código no GitHub foram documentadas pela sua versão de produção, não se pressupõe que possam ter sido executadas com sucesso após inserção no repositório.

### Rollback
- Antes de implantar, salvar o código e `verify_jwt` de cada função ativa; se houver falha, reimplantar a versão imediatamente anterior pelo conector.
- Reverter a PR de código se houver regressões; não desfazer os dados permanentes nem reabrir domínios antigos automaticamente.

### Situação
Código em revisão; cada deploy precisa de validação em produção. Autenticação de e-mail ainda depende da conferência de `Site URL` e `Redirect URLs` no Supabase Auth.

## Correção complementar — Exportador WhatsApp Web
- Varredura dos arquivos ativos JS, HTML, CSS e workflows encontrou referências operacionais antigas em `js/croma-whatsapp-exportador.js` (duas ocorrências).
- O exportador abria `https://www.cromapel.com.br/interno/whatsapp-lab/` e enviava `postMessage` para o domínio antigo. A nova origem única deve ser `https://croma.app.br`.
- O receptor `js/whatsapp-lab.js` conserva validação estrita do remetente `https://web.whatsapp.com`. Nenhum histórico, anexo ou função do WhatsApp foi alterado.
- Atualizados os marcadores de versão nos recursos do painel para evitar cache de código antigo; código/botão `Copiar código` e favorito tipo bookmarklet já salvo pelo usuário **precisam ser copiados novamente** após publicação.
- Validação: sintaxe do exportador, testes de origem e transferência, publicação do GitHub Pages e teste manual com conversa fictícia, sem dados reais e sem duplicação de clientes.

## Status de execução verificado — final de 29/11/2026

### Implementações e verificações concluídas
1. **Banco:** PR #130 integrada (commit `2e6994607bf1fc3ee989060f2fb1e46eacbbb2f7`), migration Supabase `20261130001850_croma_hub_canonical_domain_20261129` retornou sucesso; consulta posterior confirmou `managed_projects.croma-hub.site_url=https://croma.app.br/` e `admin_url=https://croma.app.br/interno/`. Histórico mantido.
2. **Integrações versionadas:** PR #129 integrada (commit `6da4b955ddba7e639180131a26bd250572fe82bf`); testes CORS, testes Pix e portaria passaram. Das 20 funções com referência de origem antiga, **17 foram implantadas no Supabase**, com comparação exata do código e `verify_jwt` preservado, status `ACTIVE` confirmado após cada deploy.
3. **Auth frontend:** PR #128 integrada (commit `69ce9d773c9cda5a86fe78c8a45651b85db0d2c5`), testes Auth e portaria passaram e GitHub Pages publicou com sucesso. O código envia callbacks ao novo domínio, mas o fluxo real ainda não foi homologado.
4. **WhatsApp:** PR #131 integrada (commit `df6998e6b29bcf990a247528f0ea6761a41164c5`); testes de sintaxe e origem, portaria e publicação do GitHub Pages passaram. Favorito/exportador previamente copiado precisa ser renovado e testado manualmente.
5. **Outros ativos:** varredura por domínios nos 245 arquivos JS/HTML/CSS/JSON/workflows pesquisados (fora das funções Edge) identificou referências operacionais antigas apenas no exportador WhatsApp, corrigido. Contagens em campos de URL/imagem de catálogo, banners, portfólio e metadados de produtos consultados no Supabase não localizaram referências `cromapel.com.br`.

### Pendências e limites — não chamar migração integral de concluída
- **Supabase Auth — bloqueio crítico:** conferir `Authentication → URL Configuration`, ajustar `Site URL=https://croma.app.br` e autorizar `https://croma.app.br/conta/**`; conferir Email Templates e realizar recuperação de senha real de uma conta própria/autorizada. O conector Supabase atual não permite ler ou atualizar essas configurações. É necessária participação do responsável no painel.
- **3 funções não implantadas:** `mercado-pago-card`, `croma-media-import`, `bling-order-repair`. O código foi integrado no GitHub, mas o acionamento de implantação via ferramenta foi bloqueado por controle de segurança. **O serviço em produção permanece na versão anterior.** Não contornar o bloqueio; requer implantação autorizada por meio disponível e conferência posterior.
- **Ambiente externo Bling:** variável `CROMA_SITE_URL` do Supabase (caso configurada) pode sobrepor fallback atualizado da função e precisa ser conferida sem expor segredos. `BLING_REDIRECT_URI` segue o callback da Edge Function Supabase, não deve ser trocada para a home.
- **Homologação:** testes de execução completos de login, recuperação, cadastro, Bling, pagamentos, emissão NFS-e, WhatsApp e carrinho dependem de sessão autorizada, credenciais e dados de teste; não simular pagamentos nem gerar pedidos reais. Verificou-se código, CI, deploy e leitura de versões, **não ponta a ponta**.
- **E-mail corporativo:** endereços `@cromapel.com.br`, MX/SPF/DKIM/Cloudflare e DNS do domínio antigo não foram modificados nesta migração. O encaminhamento e as falhas anteriores requerem verificação separada.
- **Diário interno do Projeto Vivo:** tentativa de registrar diretamente em `public.project_journal` foi rejeitada, pois `created_by` é obrigatório e não havia sessão de autoria autenticada disponível. Não atribuir ações falsamente a um usuário. Este registro versionado é a evidência transitória até poder acrescentar o evento via painel autenticado.

### Próximo passo prioritário
Conferir o painel Supabase Auth com o responsável, ajustar Site URL/Redirect URLs, testar recuperação de senha. Depois homologar as três funções pendentes e integração Bling, e registrar validação no diário interno autenticado.
