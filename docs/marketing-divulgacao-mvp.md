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
Os estados são os atualmente registrados no Marketing. A arte PNG aprovada da S100 foi vinculada ao registro existente em 01/12/2026, sem alterar os seis materiais anteriores. Google Docs vinculados
não são arquivos finais de imagem ou vídeo. Compartilhar mídias armazenadas
no Drive depende das permissões e do download prévio no próprio Drive.
Uma eventual migração para tabelas normalizadas pertence a outra fase.

## Validação e aceite
- [x] Sintaxe JS e identificadores DOM conferidos na branch
- [x] Consultas somente leitura conferidas em revisão estática
- [x] Cadastro da S100, seis peças e seus estados consultados no Supabase (sem mutação)
- [x] Rotas de Nova campanha / Editar campanha verificadas em teste simulado
- [ ] Download de foto e cópia da legenda
- [ ] Controle de acesso owner/manager
- [ ] Nenhuma mudança no indicador de edição não salva do produto
- [ ] Layout em desktop e celular
- [ ] Regressão: salvar produto, Bling e outras abas

## Implantação
Não disponibilizar até haver validação suficiente. Preservar integralmente os
registros anteriores em marketing_campaigns_v1 e as tabelas do cadastro de produto.

## Evidências iniciais de validação
- Sintaxe dos dois módulos JavaScript analisada sem erros.
- Teste simulado com produto S100, campanha vinculada, arte pronta e roteiro pendente: 2 peças e 1 foto renderizadas corretamente; aprovação e acesso ao Marketing respeitados.
- Compartilhamento simulado de arquivo privado do Drive não incluiu o link privado na mensagem enviada.
- Teste autenticado em navegador real, regressão de salvamento e implantação ainda não comprovados.

## Atualização do piloto S100
O arquivo aprovado **S100 - Arte piloto aprovada - sem preco.png** (Google Drive, acesso privado) foi vinculado ao registro existente `marketing_campaigns_v1`, na campanha S100, como peça `pronto`, identificador `s100-arte-piloto-aprovada-sem-preco-20261018`. Verificação pós-gravação: 7 materiais, sendo 6 originais e 1 novo, sem duplicatas; demais dados do produto e Bling não modificados. A peça é acessível pelo link Drive; não é transferida automaticamente para redes sociais. Em eventual reversão, remover apenas a peça de ID acima; não apagar a campanha.
