begin;

-- Cadastro mestre municipal, separado das geometrias preservadas por versão do DXF.
-- Os códigos abaixo são internos para uso operacional; não representam códigos de exportação oficiais.
create table public.municipal_lot_types (
  code text primary key,
  label text not null,
  display_order smallint not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint municipal_lot_types_code_format check (code ~ '^[A-Z][A-Z0-9_]*$'),
  constraint municipal_lot_types_label_not_blank check (btrim(label) <> '')
);

insert into public.municipal_lot_types (code, label, display_order) values
  ('DOMICILIO', 'Domicílio', 10),
  ('COMERCIO', 'Comércio', 20),
  ('TERRENO_BALDIO', 'Terreno baldio', 30),
  ('PONTO_ESTRATEGICO', 'Ponto estratégico', 40),
  ('ESCOLA', 'Escola', 50),
  ('CRECHE', 'Creche', 60),
  ('ABRIGO', 'Abrigo', 70),
  ('INSTITUICAO_LONGA_PERMANENCIA', 'Instituição de longa permanência', 80),
  ('UNIDADE_PRISIONAL', 'Unidade prisional', 90),
  ('DELEGACIA', 'Delegacia', 100),
  ('ESTABELECIMENTO_RELIGIOSO', 'Estabelecimento religioso', 110),
  ('PREDIO_PUBLICO', 'Prédio público', 120),
  ('OUTRO', 'Outro', 130)
on conflict (code) do update
set label = excluded.label,
    display_order = excluded.display_order,
    is_active = true;

create table public.municipal_lots (
  id uuid primary key default gen_random_uuid(),
  registry_code text,
  map_lot_id uuid references public.census_map_lots(id) on delete restrict,
  property_type_code text references public.municipal_lot_types(code) on delete restrict,
  registration_status text not null default 'PENDENTE',
  cadastral_label text,
  block_reference text,
  street_name text,
  address_number text,
  neighborhood_name text,
  version integer not null default 1,
  created_by uuid references auth.users(id) on delete set null,
  updated_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint municipal_lots_registration_status_check
    check (registration_status in ('PENDENTE', 'CONFIRMADO', 'INATIVO')),
  constraint municipal_lots_confirmed_has_type
    check (registration_status <> 'CONFIRMADO' or property_type_code is not null),
  constraint municipal_lots_registry_code_not_blank
    check (registry_code is null or btrim(registry_code) <> ''),
  constraint municipal_lots_version_positive check (version > 0)
);

create unique index municipal_lots_map_lot_id_uidx
  on public.municipal_lots (map_lot_id)
  where map_lot_id is not null;
create unique index municipal_lots_registry_code_uidx
  on public.municipal_lots (lower(btrim(registry_code)))
  where registry_code is not null;
create index municipal_lots_property_type_code_idx
  on public.municipal_lots (property_type_code);
create index municipal_lots_registration_status_idx
  on public.municipal_lots (registration_status);

create table public.municipal_lot_history (
  id uuid primary key default gen_random_uuid(),
  municipal_lot_id uuid not null references public.municipal_lots(id) on delete restrict,
  action text not null check (action in ('CREATED', 'UPDATED')),
  changed_by uuid references auth.users(id) on delete set null,
  changed_at timestamptz not null default now(),
  old_record jsonb,
  new_record jsonb not null
);
create index municipal_lot_history_lot_changed_at_idx
  on public.municipal_lot_history (municipal_lot_id, changed_at desc);

alter table public.census_households
  add column municipal_lot_id uuid references public.municipal_lots(id) on delete restrict;
create index census_households_municipal_lot_id_idx
  on public.census_households (municipal_lot_id)
  where municipal_lot_id is not null;

comment on table public.municipal_lots is
  'Identidade cadastral municipal estável, compartilhável entre módulos; independente da geometria de cada versão DXF.';
comment on column public.municipal_lots.map_lot_id is
  'Vínculo opcional com uma geometria válida da versão publicada; a geometria de origem não é copiada nem alterada.';
comment on column public.municipal_lots.property_type_code is
  'Classificação operacional interna baseada nos documentos de apoio; códigos/layout de exportação permanecem para etapa futura.';
comment on column public.census_households.municipal_lot_id is
  'Referência opcional à identidade municipal estável do lote; sem backfill automático de vínculos legados.';

-- Cadastro mestre compartilhado: leitura para atribuições municipais ativas e administradores globais; escrita restrita à administração municipal até haver papel de gestor cadastral explicitamente aprovado.
create or replace function public.municipal_lot_registry_can_read()
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'app_private', 'auth'
as $function$
  select auth.uid() is not null
     and (
       coalesce(app_private.current_user_is_admin(), false)
       or coalesce(public.municipal_governance_is_admin(), false)
       or exists (
         select 1
           from public.municipal_user_assignments a
           join public.usuarios u on u.id = a.user_id
           join public.municipal_roles r on r.id = a.role_id
           join public.municipal_org_units o on o.id = a.org_unit_id
          where u.uuid = auth.uid()
            and u.ativo is true
            and a.active is true
            and r.is_active is true
            and o.is_active is true
            and current_date between a.valid_from and coalesce(a.valid_until, current_date)
       )
     );
$function$;

create or replace function public.municipal_lot_registry_can_manage()
returns boolean
language sql
stable
security definer
set search_path to 'pg_catalog', 'app_private', 'auth'
as $function$
  select auth.uid() is not null
     and (
       coalesce(app_private.current_user_is_admin(), false)
       or coalesce(public.municipal_governance_is_admin(), false)
     );
$function$;

revoke all on function public.municipal_lot_registry_can_read() from public, anon;
revoke all on function public.municipal_lot_registry_can_manage() from public, anon;
grant execute on function public.municipal_lot_registry_can_read() to authenticated, service_role;
grant execute on function public.municipal_lot_registry_can_manage() to authenticated, service_role;

alter table public.municipal_lot_types enable row level security;
alter table public.municipal_lots enable row level security;
alter table public.municipal_lot_history enable row level security;

create policy municipal_lot_types_read_municipal_users
  on public.municipal_lot_types
  for select to authenticated
  using (public.municipal_lot_registry_can_read());
create policy municipal_lots_read_municipal_users
  on public.municipal_lots
  for select to authenticated
  using (public.municipal_lot_registry_can_read());
create policy municipal_lot_history_read_managers
  on public.municipal_lot_history
  for select to authenticated
  using (public.municipal_lot_registry_can_manage());

revoke all on table public.municipal_lot_types from public, anon, authenticated;
revoke all on table public.municipal_lots from public, anon, authenticated;
revoke all on table public.municipal_lot_history from public, anon, authenticated;
grant select on table public.municipal_lot_types to authenticated;
grant select on table public.municipal_lots to authenticated;
grant select on table public.municipal_lot_history to authenticated;

create or replace function app_private.audit_municipal_lot_registry()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'app_private', 'auth'
as $function$
begin
  if tg_op = 'INSERT' then
    insert into public.municipal_lot_history (
      municipal_lot_id, action, changed_by, old_record, new_record
    ) values (
      new.id, 'CREATED', auth.uid(), null, to_jsonb(new)
    );
    return new;
  end if;

  insert into public.municipal_lot_history (
    municipal_lot_id, action, changed_by, old_record, new_record
  ) values (
    new.id, 'UPDATED', auth.uid(), to_jsonb(old), to_jsonb(new)
  );
  return new;
end;
$function$;

revoke all on function app_private.audit_municipal_lot_registry() from public, anon, authenticated;
create trigger municipal_lots_audit_history
  after insert or update on public.municipal_lots
  for each row execute function app_private.audit_municipal_lot_registry();

create or replace function app_private.guard_municipal_lot_registry_write()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'app_private', 'auth'
as $function$
begin
  if auth.role() is distinct from 'service_role'
     and (auth.uid() is null or not coalesce(public.municipal_lot_registry_can_manage(), false)) then
    raise exception 'Seu perfil não pode gravar diretamente o cadastro municipal de lotes.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    raise exception 'O cadastro municipal de lotes não pode ser removido; altere sua situação para inativo.' using errcode = '23514';
  end if;
  return new;
end;
$function$;

revoke all on function app_private.guard_municipal_lot_registry_write() from public, anon, authenticated;
create trigger municipal_lots_require_manager
  before insert or update or delete on public.municipal_lots
  for each row execute function app_private.guard_municipal_lot_registry_write();

create or replace function app_private.census_households_link_municipal_lot()
returns trigger
language plpgsql
security definer
set search_path to 'pg_catalog', 'app_private', 'auth'
as $function$
declare
  v_map_lot_id uuid;
  v_registration_status text;
begin
  if tg_op = 'INSERT' then
    if new.municipal_lot_id is not null
       and auth.role() is distinct from 'service_role'
       and (auth.uid() is null or not coalesce(public.municipal_lot_registry_can_manage(), false)) then
      raise exception 'Seu perfil não pode alterar o vínculo municipal do domicílio.' using errcode = '42501';
    end if;
  elsif new.municipal_lot_id is distinct from old.municipal_lot_id
     or (old.municipal_lot_id is not null and new.lot_id is distinct from old.lot_id) then
    if auth.role() is distinct from 'service_role'
       and (auth.uid() is null or not coalesce(public.municipal_lot_registry_can_manage(), false)) then
      raise exception 'Seu perfil não pode alterar o vínculo municipal do domicílio.' using errcode = '42501';
    end if;
  end if;

  if new.municipal_lot_id is null then
    return new;
  end if;

  select lot.map_lot_id, lot.registration_status
    into v_map_lot_id, v_registration_status
    from public.municipal_lots lot
   where lot.id = new.municipal_lot_id
   for share of lot;

  if not found then
    raise exception 'O lote municipal selecionado não existe.' using errcode = '23503';
  end if;
  if v_map_lot_id is null or new.lot_id is distinct from v_map_lot_id then
    raise exception 'O vínculo do domicílio deve corresponder à geometria atualmente associada ao lote municipal.' using errcode = '23514';
  end if;
  if v_registration_status = 'INATIVO'
     and (tg_op = 'INSERT' or new.municipal_lot_id is distinct from old.municipal_lot_id) then
    raise exception 'Não é possível vincular um novo domicílio a um lote municipal inativo.' using errcode = '23514';
  end if;

  return new;
end;
$function$;

revoke all on function app_private.census_households_link_municipal_lot() from public, anon, authenticated;
create trigger census_households_link_municipal_lot
  before insert or update of lot_id, municipal_lot_id
  on public.census_households
  for each row execute function app_private.census_households_link_municipal_lot();

create or replace function public.municipal_lot_registry_save(
  p_lot_id uuid default null,
  p_map_lot_id uuid default null,
  p_registry_code text default null,
  p_cadastral_label text default null,
  p_block_reference text default null,
  p_street_name text default null,
  p_address_number text default null,
  p_neighborhood_name text default null,
  p_property_type_code text default null,
  p_registration_status text default 'PENDENTE',
  p_expected_version integer default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'pg_catalog', 'app_private', 'auth'
as $function$
declare
  v_lot public.municipal_lots%rowtype;
  v_old_map_lot_id uuid;
  v_target_map_lot_id uuid;
begin
  if auth.uid() is null or not coalesce(public.municipal_lot_registry_can_manage(), false) then
    raise exception 'Seu perfil não pode cadastrar ou alterar o cadastro municipal de lotes.' using errcode = '42501';
  end if;

  if p_registration_status is null
     or p_registration_status not in ('PENDENTE', 'CONFIRMADO', 'INATIVO') then
    raise exception 'A situação cadastral informada não é válida.' using errcode = '23514';
  end if;
  if p_registration_status = 'CONFIRMADO' and p_property_type_code is null then
    raise exception 'Classifique o tipo de uso do lote antes de confirmar o cadastro.' using errcode = '23514';
  end if;
  if p_property_type_code is not null and not exists (
    select 1 from public.municipal_lot_types t
     where t.code = p_property_type_code and t.is_active is true
  ) then
    raise exception 'O tipo de uso selecionado não está ativo no catálogo municipal.' using errcode = '23514';
  end if;

  if p_map_lot_id is not null then
    select map_lot.id
      into v_target_map_lot_id
      from public.census_map_lots map_lot
      join public.census_map_imports map_import on map_import.id = map_lot.import_id
     where map_lot.id = p_map_lot_id
       and map_lot.is_valid is true
       and map_import.is_current is true
       and map_import.status = 'PUBLISHED'
       and map_import.division_saved_at is not null
     for share of map_lot, map_import;
    if not found and p_lot_id is not null then
      select lot.map_lot_id
        into v_target_map_lot_id
        from public.municipal_lots lot
       where lot.id = p_lot_id
         and lot.map_lot_id = p_map_lot_id;
    end if;
    if v_target_map_lot_id is null then
      raise exception 'Escolha uma geometria válida da versão publicada atual; só é permitido preservar, sem alterar, um vínculo histórico deste mesmo cadastro.' using errcode = '23514';
    end if;
    if exists (
      select 1 from public.municipal_lots other_lot
       where other_lot.map_lot_id = p_map_lot_id
         and other_lot.id is distinct from p_lot_id
    ) then
      raise exception 'Esta geometria já está vinculada a outro lote cadastrado.' using errcode = '23505';
    end if;
  end if;

  if p_lot_id is null then
    if p_expected_version is not null then
      raise exception 'A versão esperada deve ficar vazia ao cadastrar um lote novo.' using errcode = '23514';
    end if;
    insert into public.municipal_lots (
      registry_code, map_lot_id, property_type_code, registration_status,
      cadastral_label, block_reference, street_name, address_number, neighborhood_name,
      created_by, updated_by
    ) values (
      nullif(btrim(p_registry_code), ''), p_map_lot_id, p_property_type_code, p_registration_status,
      nullif(btrim(p_cadastral_label), ''), nullif(btrim(p_block_reference), ''),
      nullif(btrim(p_street_name), ''), nullif(btrim(p_address_number), ''),
      nullif(btrim(p_neighborhood_name), ''), auth.uid(), auth.uid()
    ) returning * into v_lot;
  else
    select * into v_lot
      from public.municipal_lots
     where id = p_lot_id
     for update;
    if not found then
      raise exception 'O lote cadastrado não foi encontrado.' using errcode = 'P0002';
    end if;
    if p_expected_version is null or p_expected_version is distinct from v_lot.version then
      raise exception 'Este lote foi alterado por outra pessoa. Recarregue os dados antes de salvar.' using errcode = '40001';
    end if;

    v_old_map_lot_id := v_lot.map_lot_id;
    if v_old_map_lot_id is distinct from p_map_lot_id
       and exists (
         select 1 from public.census_households household
          where household.municipal_lot_id = p_lot_id
       ) then
      raise exception 'Este cadastro possui domicílios explicitamente vinculados. Atualize esses vínculos no fluxo autorizado de domicílios antes de trocar ou remover a geometria.' using errcode = '23514';
    end if;

    update public.municipal_lots
       set registry_code = nullif(btrim(p_registry_code), ''),
           map_lot_id = p_map_lot_id,
           property_type_code = p_property_type_code,
           registration_status = p_registration_status,
           cadastral_label = nullif(btrim(p_cadastral_label), ''),
           block_reference = nullif(btrim(p_block_reference), ''),
           street_name = nullif(btrim(p_street_name), ''),
           address_number = nullif(btrim(p_address_number), ''),
           neighborhood_name = nullif(btrim(p_neighborhood_name), ''),
           version = version + 1,
           updated_by = auth.uid(),
           updated_at = clock_timestamp()
     where id = p_lot_id
     returning * into v_lot;

  end if;

  return to_jsonb(v_lot);
end;
$function$;

revoke all on function public.municipal_lot_registry_save(
  uuid, uuid, text, text, text, text, text, text, text, text, integer
) from public, anon, authenticated;
grant execute on function public.municipal_lot_registry_save(
  uuid, uuid, text, text, text, text, text, text, text, text, integer
) to authenticated;

-- Não há backfill de lot_id legado: no ambiente consultado, todos os 265 domicílios
-- ativos apontam para geometrias de versões anteriores, sem correspondência direta
-- com os 1.567 lotes publicados atuais. A associação futura ocorre por identidade
-- estável e confirmação explícita, sem reconciliação presumida.

commit;
