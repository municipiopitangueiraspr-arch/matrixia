-- Fase 1: persistência server-side do contexto das jornadas operacionais.
-- A identidade, o usuário e o município são sempre resolvidos no servidor.

create table if not exists public.compras_jornadas (
  journey_id text primary key,
  municipio_id uuid not null,
  usuario_id integer not null,
  type text not null,
  origin text not null default 'mesa-de-trabalho',
  step text not null,
  ids jsonb not null default '{}'::jsonb,
  data jsonb not null default '{}'::jsonb,
  status text not null check (status in ('active','awaiting_confirmation','completed','cancelled','expired','blocked')),
  expires_at timestamptz not null,
  events jsonb not null default '[]'::jsonb,
  error jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint compras_jornadas_journey_id_length check (char_length(journey_id) between 1 and 128),
  constraint compras_jornadas_type_length check (char_length(type) between 1 and 80),
  constraint compras_jornadas_origin_length check (char_length(origin) between 1 and 120),
  constraint compras_jornadas_step_length check (char_length(step) between 1 and 120),
  constraint compras_jornadas_ids_object check (jsonb_typeof(ids) = 'object'),
  constraint compras_jornadas_data_object check (jsonb_typeof(data) = 'object'),
  constraint compras_jornadas_events_array check (jsonb_typeof(events) = 'array')
);

create index if not exists compras_jornadas_owner_status_idx
  on public.compras_jornadas (municipio_id, usuario_id, status, updated_at desc);

create index if not exists compras_jornadas_expiry_idx
  on public.compras_jornadas (expires_at)
  where status in ('active','awaiting_confirmation','blocked');

alter table public.compras_jornadas enable row level security;

-- A tabela não é uma API de DML. O acesso ocorre exclusivamente pelas RPCs abaixo.
drop policy if exists compras_jornadas_read_own on public.compras_jornadas;
create policy compras_jornadas_read_own
  on public.compras_jornadas
  for select to authenticated
  using (
    municipio_id = app_private.current_municipio_id()
    and usuario_id = app_private.current_user_id()
    and app_private.has_municipio_access(municipio_id)
  );

revoke all on table public.compras_jornadas from public, anon, authenticated;

create or replace function public.compras_salvar_jornada(
  p_journey_id text,
  p_type text,
  p_origin text,
  p_step text,
  p_ids jsonb,
  p_data jsonb,
  p_status text,
  p_expires_at timestamptz,
  p_events jsonb,
  p_error jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
declare
  v_municipio uuid := app_private.current_municipio_id();
  v_usuario integer := app_private.current_user_id();
  v_row public.compras_jornadas;
begin
  if auth.uid() is null or v_municipio is null or v_usuario is null then
    raise exception 'Sessão autenticada e contexto municipal são obrigatórios' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_journey_id, '')), '') is null
     or length(btrim(p_journey_id)) > 128 then
    raise exception 'Identificador de jornada inválido' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_type, '')), '') is null or length(btrim(p_type)) > 80 then
    raise exception 'Tipo de jornada inválido' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_origin, '')), '') is null or length(btrim(p_origin)) > 120 then
    raise exception 'Origem da jornada inválida' using errcode = '22023';
  end if;
  if nullif(btrim(coalesce(p_step, '')), '') is null or length(btrim(p_step)) > 120 then
    raise exception 'Etapa da jornada inválida' using errcode = '22023';
  end if;
  if p_status not in ('active','awaiting_confirmation','completed','cancelled','expired','blocked') then
    raise exception 'Estado da jornada inválido' using errcode = '22023';
  end if;
  if p_expires_at is null then
    raise exception 'Expiração da jornada é obrigatória' using errcode = '22023';
  end if;
  if p_ids is null or jsonb_typeof(p_ids) <> 'object'
     or p_data is null or jsonb_typeof(p_data) <> 'object'
     or p_events is null or jsonb_typeof(p_events) <> 'array' then
    raise exception 'Contexto serializável da jornada inválido' using errcode = '22023';
  end if;
  if octet_length(p_ids::text) > 32768 or octet_length(p_data::text) > 262144
     or octet_length(p_events::text) > 262144 or octet_length(coalesce(p_error, '{}'::jsonb)::text) > 32768 then
    raise exception 'Contexto da jornada excede o limite permitido' using errcode = '22023';
  end if;

  select * into v_row
    from public.compras_jornadas
   where journey_id = btrim(p_journey_id)
   for update;

  if found and (v_row.municipio_id <> v_municipio or v_row.usuario_id <> v_usuario) then
    raise exception 'Jornada não pertence à sessão autenticada' using errcode = '42501';
  end if;

  if found then
    update public.compras_jornadas
       set type = btrim(p_type),
           origin = btrim(p_origin),
           step = btrim(p_step),
           ids = p_ids,
           data = p_data,
           status = p_status,
           expires_at = p_expires_at,
           events = p_events,
           error = p_error,
           updated_at = now()
     where journey_id = v_row.journey_id
     returning * into v_row;
  else
    insert into public.compras_jornadas (
      journey_id, municipio_id, usuario_id, type, origin, step,
      ids, data, status, expires_at, events, error
    ) values (
      btrim(p_journey_id), v_municipio, v_usuario, btrim(p_type), btrim(p_origin), btrim(p_step),
      p_ids, p_data, p_status, p_expires_at, p_events, p_error
    ) returning * into v_row;
  end if;

  return to_jsonb(v_row);
end;
$$;

create or replace function public.compras_obter_jornada_ativa()
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
declare
  v_municipio uuid := app_private.current_municipio_id();
  v_usuario integer := app_private.current_user_id();
  v_row public.compras_jornadas;
begin
  if auth.uid() is null or v_municipio is null or v_usuario is null then
    raise exception 'Sessão autenticada e contexto municipal são obrigatórios' using errcode = '42501';
  end if;

  update public.compras_jornadas
     set status = 'expired', updated_at = now()
   where municipio_id = v_municipio
     and usuario_id = v_usuario
     and status in ('active','awaiting_confirmation','blocked')
     and expires_at <= now();

  select * into v_row
    from public.compras_jornadas
   where municipio_id = v_municipio
     and usuario_id = v_usuario
     and status in ('active','awaiting_confirmation','blocked')
     and expires_at > now()
   order by updated_at desc
   limit 1;

  return case when v_row.journey_id is null then null else to_jsonb(v_row) end;
end;
$$;

create or replace function public.compras_obter_jornada(p_journey_id text)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
declare
  v_row public.compras_jornadas;
begin
  if auth.uid() is null then
    raise exception 'Sessão autenticada é obrigatória' using errcode = '42501';
  end if;

  select * into v_row
    from public.compras_jornadas
   where journey_id = btrim(p_journey_id)
     and municipio_id = app_private.current_municipio_id()
     and usuario_id = app_private.current_user_id();

  if not found then return null; end if;
  if v_row.status in ('active','awaiting_confirmation','blocked') and v_row.expires_at <= now() then
    update public.compras_jornadas set status = 'expired', updated_at = now()
     where journey_id = v_row.journey_id returning * into v_row;
  end if;
  return to_jsonb(v_row);
end;
$$;

create or replace function public.compras_cancelar_jornada(
  p_journey_id text,
  p_status text default 'cancelled'
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, app_private
as $$
declare
  v_row public.compras_jornadas;
begin
  if auth.uid() is null then
    raise exception 'Sessão autenticada é obrigatória' using errcode = '42501';
  end if;
  if p_status not in ('cancelled','expired','completed') then
    raise exception 'Estado final inválido para a jornada' using errcode = '22023';
  end if;

  update public.compras_jornadas
     set status = p_status, updated_at = now()
   where journey_id = btrim(p_journey_id)
     and municipio_id = app_private.current_municipio_id()
     and usuario_id = app_private.current_user_id()
   returning * into v_row;

  if not found then
    raise exception 'Jornada não encontrada nesta sessão' using errcode = 'P0002';
  end if;
  return to_jsonb(v_row);
end;
$$;

revoke all on function public.compras_salvar_jornada(text,text,text,text,jsonb,jsonb,text,timestamptz,jsonb,jsonb) from public, anon;
revoke all on function public.compras_obter_jornada_ativa() from public, anon;
revoke all on function public.compras_obter_jornada(text) from public, anon;
revoke all on function public.compras_cancelar_jornada(text,text) from public, anon;
grant execute on function public.compras_salvar_jornada(text,text,text,text,jsonb,jsonb,text,timestamptz,jsonb,jsonb) to authenticated;
grant execute on function public.compras_obter_jornada_ativa() to authenticated;
grant execute on function public.compras_obter_jornada(text) to authenticated;
grant execute on function public.compras_cancelar_jornada(text,text) to authenticated;
