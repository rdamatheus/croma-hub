# Trabalhe na Croma — entrega de candidatura online (02/12/2026)

## Estado de origem e escopo
PR #127 incorporado em 30/11/2026 (merge 8a3a2482); base main fb485b6c17a7deeb42aef74d1a759e8fb67373a8. A consulta agregada de produção encontrou três fichas na vaga Vendedora / Atendente de Loja, dois PDFs e duas entrevistas. Nenhum registro foi associado, editado ou excluído. Não foram copiados dados reais. Bubble e seleção completa fora do escopo.

## Proposta implementada na branch
- /trabalhe-na-croma/ lista apenas vagas explicitamente publicadas, com condições. /minha-conta/curriculo/ usa o Auth e fluxo de retorno existentes. Cadastro reduzido para candidatura evita CPF/endereço; cadastro comercial existente continua disponível e não se altera para clientes atuais.
- A presença de um currículo vinculado a auth.uid identifica a condição de candidato, não um cargo interno; nenhuma alteração em profiles, permissões ou vinculação comercial.
- Tabelas aditivas de cargos, configuração pública da vaga, currículo e candidatura. Chave da vaga é a chave existente de recruitment_openings. Não há segunda tabela de fichas internas: uma candidatura do site gera uma ficha em recruitment_candidates e um snapshot na tabela web, na mesma transação. PDFs e entrevistas existentes permanecem em suas tabelas privadas.
- Questões ordenadas e obrigatoriedade configuráveis pelo proprietário; Atendimento como cargo de referência, com perguntas sugeridas. Nenhuma vaga publicada ou condição comercial presumida. Publicação exige condições e perguntas.
- Snapshot imutável para o candidato, com versão de currículo, versão/perguntas da vaga, respostas, data, vínculo com conta e vaga. Uma inscrição por conta e vaga existente; nova rodada deverá usar uma nova vaga (decisão de modelagem a validar). RPC verifica sessão, vaga aberta e versões, valida campos, bloqueia corrida de envio e retorna protocolo original em repetição. Interface confirma por leitura posterior.
- Foto facultativa, convertida em JPEG pequeno, armazenada no JSON privado sob RLS, inclusive no snapshot. Não é colocada em bucket público. Política de retenção, exclusão e exercício de direitos precisa ser definida antes da publicação.
- O módulo interno usa a seleção de vaga e a entrevista guiada existentes. Origem Site e snapshot aparecem na ficha. O filtro inicial passa de pré-selecionadas para todas as etapas para mostrar novas candidaturas pendentes. Decisão humana.
- Estilo responsivo, rótulos explícitos, campos agrupados, toque mínimo de 44px, foco visível, mensagens de estado, texto de privacidade; falta auditoria manual com leitor de tela.

## Referências oficiais consultadas
- W3C WAI: https://www.w3.org/WAI/tutorials/forms/labels/ ; https://www.w3.org/WAI/tutorials/forms/multi-page/ ; https://www.w3.org/TR/WCAG22/ (rótulos, instruções, foco, tamanho de alvo, mensagens de estado).
- Supabase: https://supabase.com/docs/guides/database/postgres/row-level-security ; https://supabase.com/docs/guides/storage/security/access-control ; https://supabase.com/docs/guides/auth/redirect-urls ; https://supabase.com/changelog.md (RLS, propriedade por auth.uid, arquivos privados, retorno de autenticação). Função privilegiada apenas no schema privado, search_path fixo, checagem explícita de auth.uid e wrapper invoker com execute restrito. Confirmar schema não exposto em homologação.
- LGPD: https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm ; ANPD https://www.gov.br/anpd/pt-br/assuntos/noticias/anpd-publica-guia-de-seguranca-para-agentes-de-tratamento-de-pequeno-porte (finalidade, necessidade, segurança, direitos do titular). Não coletar documentos, atributos sensíveis, data de nascimento ou endereço completo no currículo.

## Validação e bloqueios
Produção: leitura de schema, políticas vigentes, trigger de novo cliente, contagens agregadas; branch e mudanças conferidas pelo GitHub. Login e cadastro já suportam next com validação de origem, incluindo confirmação de e-mail. Não foi executada migração em produção.
Sem branch Supabase de homologação existente; criação pode gerar custo. Runtime local sem CLI Supabase/PostgreSQL e sem acesso ao repositório por git. A migração foi criada no padrão temporal do repositório via API, sem geração pelo CLI. A validação de comportamento em banco descartável e a prévia autenticada não foram concluídas. Não afirmar conformidade integral de acessibilidade ou LGPD antes de homologar.

## Matriz de aceitação (pendente de homologação real)
1. Anônimo: listar só vaga publicada e condições, vaga fechada sem inscrição.
2. Conta existente e conta nova: retornar ao currículo da vaga após login/confirmar e-mail; nenhuma permissão staff adicional.
3. Salvar rascunho incompleto, sair, voltar, recuperar dados; primeiro emprego sem experiência, foto facultativa, reutilização dos dados de cliente.
4. Perguntas obrigatórias e ordenadas; mudança de versão rejeita envio desatualizado.
5. Enviar, simular dupla chamada simultânea e falha após commit: apenas uma ficha; retorno do protocolo; fechamento concorrente impede novo envio.
6. Proprietário recebe a ficha na vaga, origem Site, snapshot e entrevista guiada. Editar currículo depois não altera snapshot. Fechamento preserva inscritos.
7. Dois usuários sintéticos: negar leitura/alteração cruzada de currículo, candidatura, PDF, avaliações, notas; anon não envia; não proprietário não configura/publica.
8. Confirmar que as fichas/PDFs/entrevistas reais continuam inalterados por contagens e auditoria do proprietário. Sem dados reais em logs.
9. Verificar 320px e 390px, teclado, zoom, leitor de tela, iOS/Android, conexão lenta.
10. Confirmar aviso de privacidade completo, canal de direitos, base legal e prazo de retenção com controlador antes da abertura. Cadastro reduzido usa mesma identidade Auth; a complementação de cadastro comercial posterior para contas novas sem perfil é uma pendência de integração a homologar.

## Implantação/reversão
Publicar apenas após homologação: aplicar migração aditiva verificada, checar grants/RLS/advisors, depois publicar frontend na main; confirmar páginas, autenticação e owner; proprietário configura e marca explicitamente a publicação. Não publicar vaga real automaticamente.
Se necessário, fechar as vagas (published=false), reverter frontend pelo GitHub e revogar execute da RPC e grants públicos/cliente das tabelas novas. Manter dados e snapshots privados para avaliação do controlador, não apagar tabelas nem registros reais. Se falhar antes da implantação, fechar PR sem merge. Reversão de banco via migração separada, não destrutiva.

## Continuidade — 11/12/2026
- PR #143: checagens Recruitment web checks (run 46896822846, PostgreSQL descartável e sintaxe JavaScript) e Regressoes de retorno Auth (run 46896822731) concluídas com sucesso no commit 8e5ba133. Portaria central também passou (run 47009018562). São resultados anteriores, não certificam o novo HEAD.
- Branch sincronizada com a main 93b92ff059afa82796ec77d53474f4357077482c, sem sobreposição entre os 10 commits da main e as alterações anteriores do recrutamento. GitHub confirmou mergeável e zero commits atrás após sincronização. Nenhuma mudança na main.
- Consulta somente leitura no Supabase confirmou quatro tabelas legadas e 3 fichas, 2 PDFs, 2 entrevistas; ainda não há tabelas web nem branch de homologação. Contagens iguais à leitura inicial; não é auditoria de conteúdo individual. Nenhuma migração aplicada em produção.
- Entrevista existente exige pré-seleção humana. Ficha Site pendente passa a exibir "Pré-selecionar para entrevista" com confirmação e atualização condicional da etapa. A ficha é reaberta após salvar. Preparação da entrevista mostra currículo e respostas do site; PDF legado continua disponível. Nenhuma etapa real foi alterada.
- Novo job mobile-local-auth no workflow existente Recruitment web checks e scripts tests/recruitment-local-auth* executam UI Chromium móvel (390px) contra stack local descartável do Supabase (Auth e PostgREST reais, fixture mínima e as cinco migrações de recrutamento existentes/novas). Credenciais e registros sintéticos apenas; acesso HTTP externo do navegador bloqueado; URL e chave Supabase substituídas apenas na resposta do servidor de testes. CLI v2 fixada conforme documentação oficial https://supabase.com/docs/guides/local-development/cli/getting-started e https://supabase.com/docs/reference/cli/supabase-status ; nenhuma infraestrutura hospedada criada. Testa conta existente, novo cadastro sem confirmação de e-mail no ambiente local, rascunho, envio, reenvio, vaga fechada, acesso cruzado, ficha no proprietário e entrevista após pré-seleção, preservação de PDF/entrevista fictícios. Não comprova entrega de e-mail, configuração de produção nem todos os casos do roteiro. Execução do novo job ainda a confirmar; a configuração inicialmente separada foi consolidada para evitar workflows duplicados. Não expor logs ou artefatos com dados reais.
- Prévia pública autenticada e publicação continuam pendentes. Não apontar uma prévia a produção nem publicar vaga real sem decisão do Proprietário. Permanecem os requisitos de retenção/privacidade, acessibilidade manual e complementação de cadastro comercial.
