# Impressões personalizadas — 12/12/2026

Decisão: separar a jornada de impressão especial da impressão de documentos, apostilas e cópias. Autorização expressa do proprietário nesta data: implementar direto, sem link de teste separado.

- Nova página /servicos/impressoes-personalizadas/; links no catálogo de serviços e na página existente de impressões e cópias.
- Configurador responsivo: material, gramatura, formato, dimensões, cor, faces, acabamento, quantidade, arte e observações. Rótulos comerciais para consulta, não uma matriz técnica homologada. Não informa disponibilidade nem preço automático.
- Reutiliza cabeçalho compartilhado e atendimento WhatsApp já presente na home. Não envia arquivos, não cria pedidos, não altera carrinho, banco, preços, Bling, SKUs, taxonomia ou página de documentos além do link.
- A cotação exige validação de material, compatibilidade, valor e prazo. Próxima fase: matriz mestre e precificação comercial, integração com fluxo oficial, sem checkout paralelo.
- Portaria revisada (blob 0ce688fe282f164c3c9cc7abb055e63f02c528bf), arquitetura, projeto vivo, evolução, taxonomia, central de aprovações e documentação de impressão/sincronização consultadas. Projeto existente Catálogo multicanal; diário pendente devido à ausência de autor autenticado. Não criar registros em nome de terceiros.
- Reversão: reverter o PR. Validação da publicação e comportamento real deve ser registrada após deploy; não declarar checkout homologado.

## Correção responsiva — 12/12/2026

Autorização: usuário reportou cartões desalinhados e solicitou correção dos erros semelhantes. Causa identificada: estilo compartilhado `input,select{width:100%}` também se aplicava aos radios; o layout flex reservava toda a largura ao radio, deixando o texto fora do cartão. Corrigido com grid de duas colunas internas, largura explícita do radio, quebra de texto e uma coluna de cartões/campos até 600 px. Revisados largura do formulário, resumo, seletor de arquivos, cabeçalho, menu e área de toque. Carrinho flutuante duplicado oculto apenas nesta página quando o acesso pelo cabeçalho existe; funcionamento do carrinho preservado. Cache do CSS versionado. Não foram alterados dados, preços, JS do orçamento, página de documentos ou CSS compartilhado.

Validação local: Chromium, fixture isolada que reproduz as regras e a estrutura afetadas, 11 larguras (320, 360, 375, 390, 414, 430, 600, 768, 820, 1024 e 1440 px). Sem estouro horizontal, texto dentro dos cartões, campos dentro do viewport, radio selecionável e botão flutuante oculto. Não equivale a teste do site completo publicado nem Safari real; ambiente local sem DNS externo. Confirmar deploy e testar no iPhone. Diário interno segue pendente por falta de autor autenticado. Reversão por revert do PR.
