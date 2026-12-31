# Convites do Croma App

Operação e equipe → Colaboradores. Só o proprietário ativo emite, substitui ou cancela links e desativa participantes. A substituição invalida o link anterior sem estender a validade. Sem e-mail prévio, quem possuir o link pode usá-lo primeiro. Compartilhar individualmente.

O formulário usa Supabase Auth por link de e-mail e o retorno /conta/. Reabrir o convite no navegador da confirmação se o WhatsApp usar outra janela. A sessão exige OTP recente de e-mail. Contas com telefone de autenticação vinculado ficam bloqueadas para evitar aceitar verificação via SMS. WhatsApp informado no formulário é separado. O aceite exige senha definida e preserva perfis internos existentes. O vínculo comercial permanece separado.

Aplicar supabase/staff_links.sql uma vez. Restrições adicionais via RLS em restock_checks, team_meetings, team_proposals e knowledge_entries. Departamento apenas organizacional. Outros acessos herdados. Teste transacional em tests/staff-links.sql com rollback. Para suspender, revogar EXECUTE das funções de convite, preservar histórico e políticas e reverter a interface.