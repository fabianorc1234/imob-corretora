-- =====================================================================
-- 09 — AJUSTE DAS FUNÇÕES AUTOMÁTICAS (07/12/2026)
-- Resolve os avisos "Function Search Path Mutable" do Security Advisor.
-- Fixa onde cada função procura as tabelas (boa prática de segurança).
-- Não muda nada no funcionamento do sistema.
-- Rodar UMA VEZ no SQL Editor do Supabase.
-- =====================================================================
alter function public.cli_antes_update() set search_path = '';
alter function public.imo_antes_update() set search_path = '';
alter function public.anot_contato()     set search_path = '';

-- Confere: as 3 devem mostrar search_path=""
select proname, proconfig from pg_proc
 where proname in ('cli_antes_update','imo_antes_update','anot_contato');
