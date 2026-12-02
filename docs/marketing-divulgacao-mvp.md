# Divulgação na ficha do produto — MVP 1

## Objetivo e decisão
Adicionar a aba **Divulgação** em /interno/produtos/?produto=UUID&modo=ficha.
A fonte das campanhas continua sendo a biblioteca existente de /interno/marketing/,
sem criar um cadastro mestre paralelo nem alterar a integração com o Bling.

## Implementação
- interno/produtos/index.html: aba, espaço de consulta, atalhos de navegação.
- css/interno-divulgacao.css: visual responsivo, isolado dos outros formulários.
- js/interno-produtos-divulgacao.js: leitura de campanhas da chave
  marketing_campaigns_v1 em internal_module_state e das fotos em product_media
  para o UUID do produto aberto.
- js/interno-marketing-campaigns.js: abre campanha pelo parâmetro campanha ou
  preenche Nova campanha pelo UUID do produto.

## Regras
1. Vincular campanhas pelo UUID products.id, nunca aproximar por nome.
2. Distinguir fotografias do produto e peças publicitárias da campanha.
3. Só status pronto/publicado habilita cópia/compartilhamento de peças.
4. Mostrar briefing ou roteiro como referência, não como mídia final.
5. Não copiar ou sobrescrever campanhas nem produtos.
6. Não compartilhar URLs privadas de Drive como mídia pública.
7. Para arquivos diretos, tentar compartilhamento nativo de arquivo em dispositivos compatíveis.
8. O formulário e o Bling não sofrem alterações.
9. Permissões iguais às da ficha de produtos: owner e manager.

## Escopo inicial
Visualização de campanhas, peças, legendas, referências e fotos; links para
arquivos; cópia de legendas; download de fotos; compartilhamento quando
compatível; atalhos de edição e nova campanha no Marketing existente.

## Limitações
Não há novos esquemas de aprovação, calendário, métricas nem publicação automática.
Os estados são os atualmente registrados no Marketing. Google Docs vinculados
não são arquivos finais de imagem ou vídeo. Compartilhar mídias armazenadas
no Drive depende das permissões e do download prévio no próprio Drive.
Uma eventual migração para tabelas normalizadas pertence a outra fase.

## Validação e aceite
- [ ] Sintaxe JS e DOM da aba
- [ ] Consultas somente leitura nos cadastros existentes
- [ ] Campanha S100 e estados conferidos com os dados reais
- [ ] Links para Nova campanha / Editar campanha
- [ ] Download de foto e cópia da legenda
- [ ] Controle de acesso owner/manager
- [ ] Nenhuma mudança no indicador de edição não salva do produto
- [ ] Layout em desktop e celular
- [ ] Regressão: salvar produto, Bling e outras abas

## Implantação
Não disponibilizar até haver validação suficiente. Preservar integralmente os
registros anteriores em marketing_campaigns_v1 e as tabelas do cadastro de produto.
