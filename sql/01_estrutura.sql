-- =====================================================================
-- SISTEMA DA CORRETORA — estrutura do banco (Versão 1)
-- Rodar UMA VEZ no SQL Editor do Supabase (projeto rokndvjqkqmcnzfinjks).
-- Ajustes futuros serão feitos com scripts pequenos e separados.
--
-- Segurança: cada linha tem um "dono" (o usuário que criou). As regras
-- (RLS) só deixam cada usuário ver e mexer no que é dele. Assim, se um dia
-- tiver mais usuários, ninguém vê os clientes do outro.
-- =====================================================================

-- ---------- PERFIL (nome que assina as mensagens) ----------
create table if not exists public.perfil (
  id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  nome text not null default '',
  atualizado_em timestamptz not null default now()
);

-- ---------- CLIENTES ----------
create table if not exists public.clientes (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  nome text not null,
  telefone text not null default '',
  email text not null default '',
  cpf text not null default '',
  tipo text not null default 'comprador' check (tipo in ('comprador','vendedor')),
  etapa text not null default 'novo' check (etapa in ('novo','visitando','proposta','documentacao','fechado','perdido')),
  etapa_desde timestamptz not null default now(),
  origem text not null default '',
  procura_tipo text not null default '',
  procura_bairros text not null default '',
  procura_valor_max numeric,
  procura_quartos int,
  procura_vagas int,
  pagamento text not null default '',
  observacoes text not null default '',
  motivo_perda text not null default '',
  ultimo_contato timestamptz not null default now(),
  arquivado boolean not null default false,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists clientes_dono_idx on public.clientes(dono, arquivado);

-- ---------- HISTÓRICO / ANOTAÇÕES ----------
create table if not exists public.anotacoes (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  tipo text not null default 'nota' check (tipo in ('nota','ligacao','visita','whatsapp','proposta','etapa')),
  texto text not null default '',
  lembrete text,            -- 'docs' ou 'contato' quando veio de um lembrete do Meu dia
  criado_em timestamptz not null default now()
);
create index if not exists anotacoes_cliente_idx on public.anotacoes(cliente_id, criado_em desc);
create index if not exists anotacoes_lembrete_idx on public.anotacoes(dono, criado_em) where lembrete is not null;

-- ---------- DOCUMENTOS (checklist + arquivo) ----------
create table if not exists public.documentos (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cliente_id uuid not null references public.clientes(id) on delete cascade,
  grupo text not null default 'pessoa' check (grupo in ('pessoa','imovel')),
  nome text not null,
  status text not null default 'pendente' check (status in ('pendente','recebido')),
  validade date,
  validade_dias int,        -- quantos dias o documento costuma valer (ex.: matrícula 30)
  arquivo_path text,
  arquivo_nome text,
  arquivo_tamanho int not null default 0,
  arquivo_tipo text,
  ordem int not null default 0,
  criado_em timestamptz not null default now()
);
create index if not exists documentos_cliente_idx on public.documentos(cliente_id, ordem);

-- ---------- AGENDA ----------
create table if not exists public.compromissos (
  id uuid primary key default gen_random_uuid(),
  dono uuid not null default auth.uid() references auth.users(id) on delete cascade,
  cliente_id uuid references public.clientes(id) on delete set null,
  tipo text not null default 'visita' check (tipo in ('visita','reuniao','assinatura','captacao','outro')),
  titulo text not null default '',
  inicio timestamptz not null,
  endereco text not null default '',
  observacao text not null default '',
  concluido boolean not null default false,
  lembrete_enviado_em timestamptz,
  criado_em timestamptz not null default now()
);
create index if not exists compromissos_inicio_idx on public.compromissos(dono, inicio);

-- ---------- GATILHOS ----------
-- Mudou a etapa: guarda quando (o cartão vai para o topo da coluna)
create or replace function public.cli_antes_update() returns trigger
language plpgsql as $$
begin
  new.atualizado_em := now();
  if new.etapa is distinct from old.etapa then
    new.etapa_desde := now();
  end if;
  return new;
end $$;
drop trigger if exists trg_cli_antes_update on public.clientes;
create trigger trg_cli_antes_update before update on public.clientes
  for each row execute function public.cli_antes_update();

-- Nova anotação (ligação, WhatsApp...) conta como contato com o cliente
create or replace function public.anot_contato() returns trigger
language plpgsql security invoker as $$
begin
  if new.tipo in ('nota','ligacao','visita','whatsapp','proposta') then
    update public.clientes set ultimo_contato = new.criado_em
     where id = new.cliente_id and dono = new.dono;
  end if;
  return new;
end $$;
drop trigger if exists trg_anot_contato on public.anotacoes;
create trigger trg_anot_contato after insert on public.anotacoes
  for each row execute function public.anot_contato();

-- ---------- SEGURANÇA (RLS) ----------
alter table public.perfil       enable row level security;
alter table public.clientes     enable row level security;
alter table public.anotacoes    enable row level security;
alter table public.documentos   enable row level security;
alter table public.compromissos enable row level security;

drop policy if exists perfil_dono on public.perfil;
create policy perfil_dono on public.perfil for all to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists clientes_dono on public.clientes;
create policy clientes_dono on public.clientes for all to authenticated
  using (dono = (select auth.uid())) with check (dono = (select auth.uid()));

drop policy if exists anotacoes_dono on public.anotacoes;
create policy anotacoes_dono on public.anotacoes for all to authenticated
  using (dono = (select auth.uid()))
  with check (dono = (select auth.uid())
    and exists (select 1 from public.clientes c where c.id = cliente_id and c.dono = (select auth.uid())));

drop policy if exists documentos_dono on public.documentos;
create policy documentos_dono on public.documentos for all to authenticated
  using (dono = (select auth.uid()))
  with check (dono = (select auth.uid())
    and exists (select 1 from public.clientes c where c.id = cliente_id and c.dono = (select auth.uid())));

drop policy if exists compromissos_dono on public.compromissos;
create policy compromissos_dono on public.compromissos for all to authenticated
  using (dono = (select auth.uid()))
  with check (dono = (select auth.uid())
    and (cliente_id is null or exists (select 1 from public.clientes c where c.id = cliente_id and c.dono = (select auth.uid()))));

-- Usuário logado pode usar as tabelas (o RLS acima decide o que ele vê)
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.perfil, public.clientes, public.anotacoes, public.documentos, public.compromissos to authenticated;

-- Ninguém sem login acessa nada
revoke all on public.perfil, public.clientes, public.anotacoes, public.documentos, public.compromissos from anon;

-- ---------- ARQUIVOS (pasta privada) ----------
-- Limite de 10 MB por arquivo; só fotos e PDF.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documentos', 'documentos', false, 10485760,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- Cada usuário só mexe na própria pasta: documentos/<id do usuário>/...
drop policy if exists docs_ler on storage.objects;
drop policy if exists docs_enviar on storage.objects;
drop policy if exists docs_alterar on storage.objects;
drop policy if exists docs_apagar on storage.objects;
create policy docs_ler on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy docs_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy docs_alterar on storage.objects for update to authenticated
  using (bucket_id = 'documentos' and (storage.foldername(name))[1] = (select auth.uid())::text);
create policy docs_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'documentos' and (storage.foldername(name))[1] = (select auth.uid())::text);
