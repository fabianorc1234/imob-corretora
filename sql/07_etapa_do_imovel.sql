-- =====================================================================
-- 07 — ETAPA DO IMÓVEL (05/12/2026)
-- O funil de venda passa a ser do IMÓVEL (Disponível → Proposta →
-- Documentação → Vendido / Suspenso). O proprietário fica cadastrado,
-- mas não tem etapa. Os compradores continuam com a etapa deles.
-- Documentos podem ser do imóvel (matrícula, certidões...) ou do comprador.
-- Rodar UMA VEZ no SQL Editor do Supabase.
-- =====================================================================

-- ---------- IMÓVEIS: novas etapas ----------
alter table public.imoveis drop constraint if exists imoveis_status_check;
update public.imoveis set status = 'proposta' where status = 'negociacao';
alter table public.imoveis add constraint imoveis_status_check
  check (status in ('disponivel','proposta','documentacao','vendido','suspenso'));

-- Quem está comprando (cliente dela). Vazio = "outro corretor" ou ainda ninguém.
alter table public.imoveis
  add column if not exists comprador_id uuid references public.clientes(id) on delete set null,
  add column if not exists etapa_desde timestamptz not null default now();

-- Data da etapa muda sozinha quando a etapa muda
create or replace function public.imo_antes_update() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := now();
  if new.status is distinct from old.status then new.etapa_desde := now(); end if;
  return new;
end $$;

-- Regra de segurança: proprietário e comprador precisam ser clientes DELA
drop policy if exists imoveis_dono on public.imoveis;
create policy imoveis_dono on public.imoveis for all to authenticated
  using (dono = (select auth.uid()))
  with check (dono = (select auth.uid())
    and (proprietario_id is null or exists (select 1 from public.clientes c where c.id = proprietario_id and c.dono = (select auth.uid())))
    and (comprador_id   is null or exists (select 1 from public.clientes c where c.id = comprador_id   and c.dono = (select auth.uid()))));

-- ---------- DOCUMENTOS: do comprador OU do imóvel ----------
alter table public.documentos alter column cliente_id drop not null;
alter table public.documentos
  add column if not exists imovel_id uuid references public.imoveis(id) on delete cascade;
alter table public.documentos drop constraint if exists documentos_cliente_ou_imovel;
alter table public.documentos add constraint documentos_cliente_ou_imovel
  check (cliente_id is not null or imovel_id is not null);
create index if not exists documentos_imovel_idx on public.documentos(imovel_id, ordem);

drop policy if exists documentos_dono on public.documentos;
create policy documentos_dono on public.documentos for all to authenticated
  using (dono = (select auth.uid()))
  with check (dono = (select auth.uid())
    and (cliente_id is null or exists (select 1 from public.clientes c where c.id = cliente_id and c.dono = (select auth.uid())))
    and (imovel_id  is null or exists (select 1 from public.imoveis  i where i.id = imovel_id  and i.dono = (select auth.uid()))));

-- ---------- LIMPEZA DOS TESTES ----------
-- Tudo era teste: tira a lista "Venda (proprietário)" que ficava na ficha do vendedor.
-- (No modelo novo, os documentos de venda ficam no imóvel.)
delete from public.documentos d
 using public.clientes c
 where d.cliente_id = c.id and c.tipo = 'vendedor' and d.arquivo_path is null;

-- Confere: deve mostrar as etapas dos imóveis
select status, count(*) from public.imoveis group by status;
