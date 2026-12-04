-- Tempo real (04/12/2026): o que muda no computador aparece no celular e vice-versa.
-- Liga o aviso de mudanças do Supabase para estas tabelas.
-- O aviso respeita as regras de segurança: cada usuário só recebe o que é dele.
alter publication supabase_realtime add table public.clientes, public.documentos, public.anotacoes, public.compromissos;
