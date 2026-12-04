-- =====================================================================
-- VERSÃO 2 — Imóveis (foto de capa + link do anúncio) e Comissões
-- Rodar UMA VEZ no SQL Editor do Supabase.
-- =====================================================================

-- ---------- IMÓVEIS (captações) ----------
create table if not exists public.imoveis (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  titulo text not null,
  tipo text not null default '',
  bairro text not null default '',
  endereco text not null default '',
  valor numeric,
  quartos int,
  vagas int,
  area numeric,
  codigo text not null default '',          -- código do imóvel no sistema da imobiliária
  link_anuncio text not null default '',
  status text not null default 'disponivel' check (status in ('disponivel','negociacao','vendido','suspenso')),
  proprietario_id uuid references public.clientes(id) on delete set null,
  foto_path text,
  observacoes text not null default '',
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists imoveis_dono_idx on public.imoveis(dono, status);

-- Clientes interessados em cada imóvel
create table if not exists public.imovel_interessados (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  imovel_id uuid not null references public.imoveis(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  criado_em timestamptz not null default now(),
  unique (imovel_id, cliente_id)
);

-- ---------- COMISSÕES ----------
create table if not exists public.comissoes (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cliente_id uuid references public.clientes(id) on delete set null,
  imovel_id uuid references public.imoveis(id) on delete set null,
  descricao text not null default '',
  valor_venda numeric,
  percentual numeric,
  valor_comissao numeric not null default 0,  -- a parte dela
  status text not null default 'previsto' check (status in ('previsto','a_receber','recebido')),
  data_prevista date,
  data_recebida date,
  observacao text not null default '',
  criado_em timestamptz not null default now()
);
create index if not exists comissoes_dono_idx on public.comissoes(dono, status);

-- Data de atualização automática dos imóveis
create or replace function public.imo_antes_update() returns trigger
language plpgsql as $$
begin new.atualizado_em := now(); return new; end $$;
drop trigger if exists trg_imo_antes_update on public.imoveis;
create trigger trg_imo_antes_update before update on public.imoveis
  for each row execute function public.imo_antes_update();

-- ---------- SEGURANÇA ----------
alter table public.imoveis enable row level security;
alter table public.imovel_interessados enable row level security;
alter table public.comissoes enable row level security;

drop policy if exists imoveis_dono on public.imoveis;
create policy imoveis_dono on public.imoveis for all to authenticated
  using (dono = (select auth.uid()))
  with check (dono = (select auth.uid())
    and (proprietario_id is null or exists (select 1 from public.clientes c where c.id = proprietario_id and c.dono = (select auth.uid()))));

drop policy if exists interessados_dono on public.imovel_interessados;
create policy interessados_dono on public.imovel_interessados for all to authenticated
  using (dono = (select auth.uid()))
  with check (dono = (select auth.uid())
    and exists (select 1 from public.imoveis i where i.id = imovel_id and i.dono = (select auth.uid()))
    and exists (select 1 from public.clientes c where c.id = cliente_id and c.dono = (select auth.uid())));

drop policy if exists comissoes_dono on public.comissoes;
create policy comissoes_dono on public.comissoes for all to authenticated
  using (dono = (select auth.uid()))
  with check (dono = (select auth.uid())
    and (cliente_id is null or exists (select 1 from public.clientes c where c.id = cliente_id and c.dono = (select auth.uid())))
    and (imovel_id is null or exists (select 1 from public.imoveis i where i.id = imovel_id and i.dono = (select auth.uid()))));

grant select, insert, update, delete on public.imoveis, public.imovel_interessados, public.comissoes to authenticated;
revoke all on public.imoveis, public.imovel_interessados, public.comissoes from anon;

-- ---------- FOTO DE CAPA ----------
-- Pasta própria e PÚBLICA para a foto de capa: são as mesmas fotos do anúncio
-- (já públicas no site da imobiliária). Assim o navegador guarda a foto e não
-- baixa de novo toda vez (economiza egress). Os DOCUMENTOS continuam na pasta privada.
-- Limite 2 MB por foto (o sistema já reduz para ~100 KB antes de enviar).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos-imoveis', 'fotos-imoveis', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Só a dona envia/apaga fotos na própria pasta (ver é público, pelo endereço da foto)
drop policy if exists fotos_ler on storage.objects;
create policy fotos_ler on storage.objects for select to authenticated
  using (bucket_id = 'fotos-imoveis' and (storage.foldername(name))[1] = (select auth.uid())::text);
drop policy if exists fotos_enviar on storage.objects;
drop policy if exists fotos_alterar on storage.objects;
drop policy if exists fotos_apagar on storage.objects;
create policy fotos_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'fotos-imoveis' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy fotos_alterar on storage.objects for update to authenticated
  using (bucket_id = 'fotos-imoveis' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy fotos_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'fotos-imoveis' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ---------- TEMPO REAL ----------
alter publication supabase_realtime add table public.imoveis, public.imovel_interessados, public.comissoes;
