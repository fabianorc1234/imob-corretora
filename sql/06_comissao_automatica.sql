-- Comissão automática (05/12/2026)
-- Regra da imobiliária (pode mudar em "Sua conta"):
--   comissão total 6% da venda; imobiliária fica com 55% dela;
--   corretora: 15% se captou, 30% se vendeu, 45% se captou e vendeu.

-- Percentuais guardados no perfil dela
alter table public.perfil
  add column if not exists com_total  numeric not null default 6,
  add column if not exists com_captou numeric not null default 15,
  add column if not exists com_vendeu numeric not null default 30,
  add column if not exists com_ambos  numeric not null default 45;

-- Papel dela em cada negócio
alter table public.comissoes
  add column if not exists papel text check (papel in ('captou','vendeu','ambos'));
