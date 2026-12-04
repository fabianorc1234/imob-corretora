-- Corrige "permission denied for table clientes" (04/12/2026)
-- Projetos novos do Supabase não liberam as tabelas automaticamente para o
-- usuário logado. Isto libera o acesso; quem decide O QUE cada um vê
-- continua sendo a regra de segurança (RLS) criada no 01_estrutura.sql.
grant usage on schema public to authenticated;
grant select, insert, update, delete on
  public.perfil, public.clientes, public.anotacoes, public.documentos, public.compromissos
  to authenticated;
