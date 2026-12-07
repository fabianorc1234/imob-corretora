-- =====================================================================
-- 08 — APAGAR ANOTAÇÃO DO HISTÓRICO (07/12/2026)
-- Ela pode apagar as anotações que ESCREVEU (anotação, ligação, visita,
-- WhatsApp, proposta). As linhas que o sistema grava sozinho (tipo 'etapa':
-- mudança de etapa, "Desistiu do imóvel", "Compra cancelada"...) ficam
-- protegidas: o banco recusa apagar, mesmo que alguém tente fora da tela.
-- Ninguém altera anotação (só criar, ler e apagar).
-- Rodar UMA VEZ no SQL Editor do Supabase.
-- =====================================================================

drop policy if exists anotacoes_dono   on public.anotacoes;
drop policy if exists anotacoes_ler    on public.anotacoes;
drop policy if exists anotacoes_criar  on public.anotacoes;
drop policy if exists anotacoes_apagar on public.anotacoes;

create policy anotacoes_ler on public.anotacoes for select to authenticated
  using (dono = (select auth.uid()));

create policy anotacoes_criar on public.anotacoes for insert to authenticated
  with check (dono = (select auth.uid())
    and exists (select 1 from public.clientes c where c.id = cliente_id and c.dono = (select auth.uid())));

create policy anotacoes_apagar on public.anotacoes for delete to authenticated
  using (dono = (select auth.uid()) and tipo <> 'etapa');

-- Confere: deve mostrar 3 regras (ler, criar, apagar)
select policyname, cmd from pg_policies where tablename = 'anotacoes' order by policyname;
