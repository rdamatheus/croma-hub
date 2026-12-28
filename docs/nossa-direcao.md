# Nossa Direção

Acesso em **Interno → Operação e equipe → Nossa Direção**, também pesquisável por missão, visão ou valores. A página continua em `/interno/nossa-direcao/`. Os textos operacionais são mantidos pelo painel. O manual v0.2 é uma referência histórica.

## Edição da identidade

- O proprietário ativo pode criar pautas e preencher os espaços de missão, visão e valores. A chave de cada pilar e de cada letra é única. Para revisar um texto, abra **Editar** ou **Revisar rascunho**.
- O título e o complemento são independentes. Há campos para fundamento, condutas, limites, relacionamentos, capacidades, exemplo, pendência e motivo da revisão. O texto enviado à equipe deve conter apenas informações internas compartilháveis, inclusive o motivo. Assuntos pessoais continuam na Gestão privada.
- **Salvar rascunho** preserva a versão que a equipe vê. **Salvar para a equipe** cria a versão vigente e retira a pendência da nova versão. Uma questão em aberto permanece no rascunho histórico. Gravar nova pendência exige salvar rascunho primeiro.
- A exclusão é reversível. **Arquivar** retira o item da equipe e dos rascunhos ativos. **Restaurar** e **Usar como nova versão** permitem revisar e salvar uma cópia. **Descartar rascunho** mantém o texto vigente. O histórico é imutável.
- Gerência e equipe ativas consultam somente versões vigentes. Visitantes e clientes não têm acesso. Não há publicação na vitrine. O módulo usa a autenticação interna compartilhada.

## Dados e continuidade

A migração `direction_revisions` cria uma série de versões por chave com autor e data no banco. O índice `direction_current` aponta para a revisão vigente. As duas tabelas têm RLS. Um gatilho com os privilégios do chamador valida a sequência e mantém o índice na mesma transação. Nenhuma sessão do painel recebe permissão de apagar ou reescrever o histórico. As restrições por chave e versão impedem uma gravação concorrente silenciosa. Em caso de conflito, copie a mudança e atualize a lista antes de tentar novamente.

A carga inicial é operacional e fica no banco. O horário da revisão importada marca a migração. O motivo e o diário do projeto identificam decisões anteriores. Não semear textos internos no código. O módulo Evolução acompanha a implementação, sem replicar o cadastro.

## Reuniões e propostas

Reuniões da equipe conservam agenda e decisões. Gestão mantém os registros `management_*` do proprietário e da gerência. Somente autor e proprietário leem uma contribuição. Somente o proprietário avalia, define prioridade e responde. Aprovar não cria tarefa. A execução continua no Centro operacional.

## Validação e reversão

Verifique proprietário, equipe, gerente, perfil inativo e visitante. Teste com tema descartável a edição de duas palavras sem mudar o complemento, salvar rascunho, conferir a visão da equipe, publicar, arquivar, recuperar e simular duas edições simultâneas. Teste o formulário de propostas e a agenda separadamente. Em ambiente de teste, execute `tests/nossa-direcao.sql` em sessão administrativa com um proprietário ativo. O ensaio reverte a transação.

Em falha de interface, reverter o commit preservando as tabelas, registros e permissões. Até a correção, a interface antiga mostrará textos estáticos anteriores. Recuperar um texto incorreto pelo histórico, sem reverter a interface.
