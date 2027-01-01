alter table public.tasks add column if not exists whatsapp_signal_key text;
create unique index if not exists tasks_whatsapp_signal_key_uq on public.tasks(whatsapp_signal_key) where whatsapp_signal_key is not null;
comment on column public.tasks.whatsapp_signal_key is 'Origem do sinal de triagem por mensagem e categoria. Sem conteúdo da conversa.';