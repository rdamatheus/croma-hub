# Piloto MCP de arquivos — Croma Hub

Estado: experimental, PR #140. Não publicar nem vincular a dados de clientes antes de homologação. Croma Hub e Supabase permanecem fonte única; não criar espelho em outro armazenamento.

## Política de acesso observada no banco (01/12/2026)
- `app_private.is_staff()` requer perfil ativo associado a `auth.uid()`, com papel owner, manager ou equipe; `is_manager()` limita a owner/manager ativos.
- As políticas SELECT de `lab_whatsapp_anexos`, `lab_whatsapp_atendimentos` e dos objetos WhatsApp no bucket privado `croma-arquivos` já permitem leitura autenticada a staff. Não é necessário abrir bucket nem ampliar RLS para este piloto.
- O adaptador deve usar exclusivamente o JWT do operador autenticado. A identidade, papel, atividade do perfil, audiência, validade e escopo do token precisam ser verificados no servidor; nunca confiar em parâmetros do modelo ou user_metadata. O núcleo isolado recebe identidade previamente verificada, portanto não constitui autenticação implementada.
- O núcleo é mais restritivo do que a política atual: equipe só lê anexos do atendimento que criou; owner/manager podem ler registros oficiais. Não mudar a regra de acesso da galeria existente. Não fornecer service_role, URL pública ou segredo ao cliente.

## Teste local
`node --test experiments/croma-mcp-files/bridge.test.mjs`.
Sete testes unitários validam bytes, vínculo, autorização simulada, integridade e ida/volta em memória. Não provam leitura/gravação real nem compatibilidade móvel.

## Gates de homologação (ordem obrigatória)
1. Disponibilizar ambiente de MCP remoto suportado pelo ChatGPT, com OAuth consentido e revogável; confirmar que consegue listar/invocar ferramentas neste plano e no celular. Não criar plugin vazio.
2. Testar resposta de imagem MCP sintética e verificar se bytes originais ficam acessíveis à ferramenta de criação; não apenas uma prévia visual. Para PDFs e outros arquivos, validar mecanismo de recursos ou transporte de arquivo suportado separadamente.
3. Teste isolado de autenticação/RLS com perfil de teste ativo, outro operador, perfil inativo, usuário externo, token ausente/expirado e vínculo inválido. Não baixar dado de cliente durante esse teste.
4. Ler e gravar fixture em área de teste autorizada no Storage, sem sobrescrever. Conferir tamanho e SHA-256 antes/depois; registrar auditoria e verificar revogação.
5. Só então homologar arquivo autorizado de atendimento real; implementar gravação versionada, vínculo a pedido/cliente e auditoria. Não enviar originais para IA paga sem autorização específica.

## Bloqueio
Plugin Creator instalado, mas backend de hospedagem/conexão Sites MCP não disponível nesta sessão. O conector Supabase atual oferece metadados/SQL, não transferência privada de arquivos. O núcleo não tem endpoint publicado e não se deve declarar integração pronta. Continuar no mesmo PR, sem estruturas paralelas.
