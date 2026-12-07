# Content Studio — padrão operacional v1

## Escopo e fonte de verdade
Evolução da Central de Marketing existente, aba Campanhas de produtos. Mantém `internal_module_state.marketing_campaigns_v1` como fonte única; não cria cadastro, tabela ou campanha paralela. A autorização de implementação de 07/12/2026 não autoriza publicação de conteúdo confidencial nem alteração comercial.

## Modelo
- `content_studio.version=1`: checklist reutilizável de 63 atividades, distribuídas em oito grupos (planejamento, imagens, audiovisual, Instagram, WhatsApp, site/catálogo, canais complementares, resultados).
- Cada tarefa registra ID estável, grupo, situação, responsável, prazo, instruções e IDs de peças relacionadas. Não aplicável é excluído do denominador de progresso.
- `originals[]`: referências aos registros reais, sem copiar ou remover os originais.
- `assets[]`: preserva contrato anterior; `planned_only` distingue entregáveis sem arquivo final; `source_asset_ids` indica as bases, nunca o resultado final.
- `storyboard`, `catalog`, `publication_plan`, `formats`: metadados de briefing dentro da campanha. Calendário existente permanece a fonte de programação; sugestões relativas não são agendamentos.
- Produto definitivo vinculado por UUID confirmado. Candidatos técnicos podem ser consultados na ficha, sem criar ou alterar cadastro até validar especificações.

## Operação
1. Abrir /interno/marketing/?aba=campaigns e selecionar campanha. Novas campanhas recebem o checklist; campanhas anteriores podem ativá-lo explicitamente sem perder peças.
2. Anexar mídia, instruções, legenda e canal; associar IDs das peças às tarefas. Salvar checklist.
3. Conferir identidade oficial, fidelidade física/textual, autorização do cliente e privacidade. Registrar validação e, somente com confirmação explícita, proprietário/gerência pode registrar a liberação operacional. A interface não libera automaticamente peças, não envia nem publica.
4. Validar cada arquivo final e, se houver preço, disponibilidade e condições comerciais. Aprovar peças individualmente; usar a aba Divulgação da ficha do produto quando o vínculo confirmado existir.
5. Planejar Feed/carrossel 1080×1350; Stories/Status/Reels/Shorts 1080×1920; catálogo 1200×1200. Adapte a composição; não force contextos ou canais inaplicáveis.
6. Programar manualmente nos canais autorizados e registrar publicação real e resultados. Nenhuma integração social ou cobrança nova.

## Segurança
Drive privado com permissões verificadas; links apenas na área interna existente, protegida por autenticação/RLS. O bloqueio de privacidade e aprovação da interface é operacional, não substitui autorização do serviço de origem nem políticas de segurança. Não guardar imagens confidenciais no repositório público, em buckets públicos ou em product_media público. Não usar o conteúdo reconstruído pela IA como fotografia documental. Revisão humana é obrigatória.
O salvamento existente agora compara updated_at para evitar sobrescrever alterações concorrentes quando a chave existe. Não altera RLS ou GRANT.

## Aceite e reversão
Conferir campanha existente, originais e arquivos, checklist com 63 IDs distintos, estados, links, bloqueio de aprovação, navegação por deep link, persistência e concorrência. Teste real com conta autenticada e celular necessário para homologação. Reverter PR de interface se necessário; dados adicionais permanecem compatíveis com as peças legadas. Não apagar registros anteriores nem arquivos.
