# Ajustes da jornada do cliente — 2026-10-01

## Objetivo e decisão
Facilitar o caminho da campanha até orçamento/compra, preservando catálogo, preços e autenticação existentes.

- A campanha publicada leva à seleção dos quatro IDs já aprovados, na página Comunicação & Marketing. O catálogo público continua decidindo quais itens podem aparecer; a página não consulta tabelas privadas de aprovação.
- O orçamento recolhe quantidade, acabamento, prazo desejado e situação da arte antes de abrir WhatsApp. Não envia mensagem automaticamente.
- O banner usa a arte responsiva existente; qualquer título auxiliar usa o título comercial, nunca o nome interno. Cache dos módulos alterados atualizado.
- O carrinho permite conferência, quantidade e remoção antes do login. Login continua obrigatório para registrar pedido. Valores exibidos são estimados; validações de preço e estoque no servidor permanecem.
- Sem tarifa de entrega calculada, o site solicita cotação no atendimento e mantém o carrinho. Não registra entrega como pedido com frete zero nem inicia pagamento online de uma entrega nova. Retirada mantém checkout existente.
- Detalhe de produto respeita o modo comercial público e explica disponibilidade, prazo e frete sem prometer estoque.
- Busca preserva a pesquisa mais recente, permite tentar novamente e tolera falha nas imagens. A causa da falha intermitente anterior não foi comprovada.
- Home exclui agendas/calendários de anos anteriores dos destaques automáticos. Nenhum produto ou preço foi alterado no banco.

## Validação
Sintaxe JS, git diff --check e testes Node: carrinho anônimo, alteração/remoção, entrega sem RPC/pagamento, retirada com endpoint existente e respostas atrasadas da busca. Testes usam dados simulados e não criam pedidos reais.

## Limites
Não foi feita transação real. O download do navegador local falhou. O fluxo de frete é cotação manual, não cálculo integrado. A proteção de entrega desta alteração é na interface: o endpoint existente permanece inalterado e clientes antigos podem continuar enviando frete zero. Endurecimento do endpoint e cálculo logístico exigem tratar compatibilidade com clientes e pedidos existentes em etapa própria.

## Manutenção
A seleção desta campanha fica em js/campaign-selection.js e reutiliza os IDs da proposta aprovada. Campanhas novas precisam de seleção própria aprovada. Preferências comerciais permanentes não foram inferidas desta correção.

## Lote 1 — endurecimento da campanha

Implementado após aprovação explícita do lote:

- `site_banners.target_url` da campanha "Sua empresa precisa aparecer" passa a apontar diretamente para `/comunicacao-marketing/#campanha-empresa`;
- removida a exceção por UUID do banner no frontend: o destino publicado volta a ser a única fonte de verdade;
- a Home filtra explicitamente `active = true` e revalida `starts_at`/`ends_at` no cliente, inclusive para sessões internas que possam ler mais registros pelo RLS;
- a consulta pública do banner deixa de carregar o campo interno `name`;
- os quatro produtos da campanha foram movidos para uma configuração pública separada (`js/campaigns-public-data.js`), mantendo somente referências aos IDs reais do catálogo;
- o renderizador (`js/campaign-selection.js`) passou a ser reutilizável e continua consultando catálogo, mídia e ação comercial reais;
- regra preservada: sem preço válido ou sem ação pública de compra/configuração, o CTA permanece em orçamento;
- títulos comerciais não expõem o nome técnico do cadastro no card da campanha;
- orçamento da campanha coleta quantidade, material, medidas/acabamento, prazo desejado e situação da arte antes de abrir o WhatsApp;
- nenhum preço, estoque, produto, RLS, integração financeira ou dado do histórico de aprovação foi alterado.

### Validação específica do Lote 1

Foram adicionados testes para confirmar que o banner exige estado ativo/vigência, não contém exceção por UUID e não consulta o nome interno; a configuração mantém os quatro IDs aprovados; e o formulário coleta material e preserva a decisão comercial baseada em preço válido + ação pública.

A publicação só deve ser considerada validada após conferir o workflow do GitHub Pages e o conteúdo efetivamente servido pelo domínio público.


## Lote 2 — busca, catálogo e detalhe de produto

Implementado após aprovação explícita em 12/12/2026, preservando preços, estoque, Bling, checkout, RLS existente e a regra atual de `published_on_site`.

### Busca e performance

- A camada rápida existente `public_catalog_products_fast` foi mantida como arquitetura principal; não foi criada uma segunda estrutura paralela.
- A migração `20261212043347_improve_public_catalog_search_lote2.sql` adiciona `croma_normalize_public_search` para pesquisa sem diferença entre acentos e caixa, mantendo `security invoker` e `search_path = ''`.
- Foram criados índices trigram normalizados para nome, SKU e descrição curta, reutilizando a extensão `pg_trgm` já habilitada.
- A busca passa a priorizar nome exato, SKU exato e início do nome antes de correspondências mais amplas.
- O enriquecimento de busca por categoria, família, mídia e ação comercial possui fallback independente; uma falha auxiliar não descarta os produtos já encontrados.
- Resultados de serviço passam a abrir o perfil em `/servicos/?servico=...`; resultados de produto permanecem em `/produtos/?produto=...`, evitando encaminhar serviços ao catálogo errado.
- O fallback legado de áreas comerciais divide listas de categorias em blocos menores para não repetir a consulta que anteriormente atingiu `statement timeout`.
- A regra de visibilidade continua igual: produtos permanecem públicos conforme a regra existente e serviços continuam exigindo publicação.

### Detalhe do produto

- A página usa nome comercial quando existente e limpa HTML das descrições para apresentação pública.
- Categoria, código do produto e modalidade de atendimento são apresentados como informações de apoio.
- Compra direta exibe o preço direto somente quando a ação comercial é `buy` e existe preço válido.
- Itens `configure` podem exibir “A partir de” com `commercial_min_price`; o preço final continua dependente da configuração.
- Itens `quote` não transformam preço interno em preço público e mostram “Orçamento personalizado”, com CTA de solicitação de orçamento.
- Prazo, disponibilidade e entrega continuam sem promessas automáticas não suportadas pelos dados existentes.
- O carrinho não foi reestruturado neste lote; a sincronização concorrente entre dispositivos permanece fora do escopo.

### Validação do Lote 2

- Antes da migração, o cartão aprovado `b7cb09f8-1949-4d91-a3bc-dcf584580c0e` era encontrado por “cartão de visita”, mas não por “cartao de visita”.
- Após a migração, as duas consultas retornam o mesmo conjunto de cinco resultados e o cartão aprovado aparece em ambas, em primeiro lugar.
- A execução foi testada sob o papel `anon`, confirmando o contrato público da RPC.
- Advisors de segurança não apontaram novo problema relacionado à função do lote. O advisor de performance marcou os índices recém-criados como ainda não utilizados, comportamento esperado imediatamente após a criação.
- Os testes automatizados cobrem normalização da busca, tolerância a falhas auxiliares e distinção de compra/configuração/orçamento no detalhe.
