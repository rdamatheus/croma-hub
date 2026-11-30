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
