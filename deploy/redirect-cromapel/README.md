# Redirecionamento HTTPS do domínio antigo (proposta de implantação)

## Objetivo
Atender `https://cromapel.com.br` e `https://www.cromapel.com.br` respondendo **301** para `https://croma.app.br` e preservando caminho e query. **Não hospedar o Croma Hub aqui**: o site oficial continua no GitHub Pages, com banco Supabase.

## Preparação existente (não publicada)
- `_redirects`: regras de redirecionamento compatíveis com Netlify, com `301!` e `:splat`.
- `index.html`: página informativa de fallback se a regra não entrar em vigor; não substitui redirecionamento HTTP.
- Publicar como site estático isolado, escolhendo **este diretório como publish directory** (`deploy/redirect-cromapel`) e sem build command.

## Antes de qualquer mudança de DNS (obrigatório)
1. **Confirmar serviço de redirecionamento e plano**. Netlify é uma alternativa que aceita DNS externo no Registro.br, HTTPS gerenciado e `_redirects`; a conta e a hospedagem ainda **não** foram criadas/configuradas. Avaliar limites do plano gratuito: quando excedidos, o redirecionamento pode ser suspenso; não prometer disponibilidade ilimitada.
2. Preparar o site de redirecionamento no provedor escolhido e testar a regra com um hostname temporário e resposta `301 Location: https://croma.app.br/...`.
3. Cadastrar ambos os domínios antigos no provedor de redirecionamento e confirmar emissão do certificado HTTPS; só mudar DNS após confirmar que é possível validar o SSL. Pode haver breve janela de propagação; planejar reversão.
4. **E-mail: bloqueio crítico separado.** O usuário mantém os servidores DNS no Registro.br e usa Cloudflare Email Routing para enviar e-mails ao Gmail. A documentação oficial exige Cloudflare DNS para esse serviço. Antes de qualquer nova virada, diagnosticar envio/recebimento de e-mails, MX/SPF/DKIM/DMARC e definir se será necessário um provedor de encaminhamento compatível com DNS externo. Não apagar registros de e-mail nem supor que adicionar apenas MX restaura o Cloudflare Email Routing.
5. Revisar URLs absolutas, callbacks OAuth, URLs de autenticação no Supabase e caminhos de áreas internas. Preservar sessão, parâmetros e jornadas existentes.

## Sequência segura
1. Validar `croma.app.br` (DNS do Registro.br: 4 registros A GitHub Pages, `www` CNAME) e preparar domínio personalizado no GitHub Pages; o `CNAME` da PR #106 ainda não está na produção.
2. Garantir redirecionador antigo publicado em endereço temporário e seu SSL em condições de ser ativado antes do DNS switch.
3. Programar a virada coordenada, com teste e rollback, **sem fazer merge antecipado**.
4. Ativar `croma.app.br` no GitHub Pages e verificar HTTPS e redirects `www` -> apex.
5. Aplicar no Registro.br somente os registros fornecidos pelo provedor de redirecionamento para `cromapel.com.br` e `www.cromapel.com.br`, sem mexer nos registros de e-mail. Não reutilizar os IPs GitHub Pages para o redirecionador.
6. Validar resposta 301 (HTTP e HTTPS), caminho, query, cadeado TLS; testar homepage, páginas internas, login, carrinho, pagamentos, callbacks e e-mails. Reverter DNS/domínio se alguma etapa crítica falhar.

## Limitações desta preparação
- Não houve publicação de site Netlify, associação de domínios, emissão de certificados ou alteração do DNS do Registro.br.
- `_redirects` foi preparado conforme documentação do Netlify, mas **não testado em ambiente Netlify real**.
- A PR de migração permanece em rascunho. Alterações dentro desta pasta **não devem ser mescladas isoladamente para fazer o redirecionamento funcionar**; é preciso configurar o provedor.

Documentação: https://docs.netlify.com/manage/routing/redirects/overview/ e https://docs.netlify.com/manage/domains/configure-domains/configure-external-dns/
