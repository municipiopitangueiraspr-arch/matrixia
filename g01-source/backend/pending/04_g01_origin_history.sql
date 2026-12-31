-- Candidata local: registro institucional, não concessão de permissões.
-- Não se deduz a origem dos vínculos históricos; apenas se registra a existência
-- corrente do vínculo, sem fabricar data de início. A unicidade ativa é preservada.
create table pu_entry.placement_history(
 id uuid primary key,
 subject uuid not null references pu_entry.account(subject),
 role text not null,
 sec text,
 unit_id uuid,
 recorded_at timestamptz not null default now(),
 opened_at timestamptz,
 closed_at timestamptz,
 closed_by uuid references pu_entry.account(subject),
 close_reason text,
 closed_departments text[],
 unique(id,subject),
 check((closed_at is null and closed_by is null and close_reason is null and closed_departments is null)
    or (closed_at is not null and closed_by is not null and close_reason is not null and closed_departments is not null)),
 check(opened_at is null or closed_at is null or closed_at>=opened_at)
);
alter table pu_entry.placement_history enable row level security;
revoke all on pu_entry.placement_history from public,anon,authenticated;
insert into pu_entry.placement_history(id,subject,role,sec,unit_id)
 select id,subject,role,sec,unit_id from pu_entry.placement;
create table pu_entry.account_origin(
 id uuid primary key default gen_random_uuid(),
 subject uuid not null references pu_entry.account(subject),
 placement_id uuid not null,
 valid_from timestamptz not null default now(),
 valid_until timestamptz,
 created_by uuid not null references pu_entry.account(subject),
 reason text not null check(length(trim(reason)) between 2 and 200),
 closed_by uuid references pu_entry.account(subject),
 close_reason text,
 foreign key(placement_id,subject) references pu_entry.placement_history(id,subject),
 check((valid_until is null and closed_by is null and close_reason is null)
    or (valid_until is not null and closed_by is not null and close_reason is not null)),
 check(valid_until is null or valid_until>=valid_from)
);
create unique index account_origin_one_current on pu_entry.account_origin(subject) where valid_until is null;
alter table pu_entry.account_origin enable row level security;
revoke all on pu_entry.account_origin from public,anon,authenticated;

-- Impede referência de origem a papel global, a vínculo encerrado ou de outra conta.
-- A operação administrativa existente é responsável pela competência e auditoria;
-- estas restrições são uma defesa adicional de consistência, não uma nova API.
create function pu_entry.origin_consistency() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
  if new.valid_until is not null or not exists(
   select 1 from pu_entry.placement p join pu_entry.placement_history h on h.id=p.id and h.subject=p.subject
   where p.id=new.placement_id and p.subject=new.subject and p.sec is not null and h.closed_at is null
  ) then raise check_violation using message='A origem deve apontar para vínculo funcional vigente da mesma conta.'; end if;
 elsif tg_op='UPDATE' then
  if old.valid_until is not null or new.id is distinct from old.id or new.subject is distinct from old.subject
   or new.placement_id is distinct from old.placement_id or new.valid_from is distinct from old.valid_from
   or new.created_by is distinct from old.created_by or new.reason is distinct from old.reason or new.valid_until is null then
    raise check_violation using message='A origem histórica não pode ser reescrita.';
  end if;
 else raise check_violation using message='O histórico de origem não pode ser excluído.';
 end if;
 return new;
end $$;
create trigger account_origin_consistency before insert or update or delete on pu_entry.account_origin
 for each row execute function pu_entry.origin_consistency();
create function pu_entry.placement_history_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='INSERT' then
  insert into pu_entry.placement_history(id,subject,role,sec,unit_id,opened_at)
   values(new.id,new.subject,new.role,new.sec,new.unit_id,now());
  return new;
 elsif tg_op='UPDATE' then
  if row(new.id,new.subject,new.role,new.sec,new.unit_id) is distinct from row(old.id,old.subject,old.role,old.sec,old.unit_id)
  then raise check_violation using message='Transfira o vínculo preservando seu identificador histórico.'; end if;
  return new;
 else
  if exists(select 1 from pu_entry.account_origin o where o.placement_id=old.id and o.valid_until is null)
   or not exists(select 1 from pu_entry.placement_history h where h.id=old.id and h.subject=old.subject and h.closed_at is not null)
  then raise check_violation using message='Encerre a origem e registre o histórico antes de retirar o vínculo.'; end if;
  return old;
 end if;
end $$;
create trigger placement_record_insert after insert on pu_entry.placement for each row execute function pu_entry.placement_history_guard();
create trigger placement_record_change before update or delete on pu_entry.placement for each row execute function pu_entry.placement_history_guard();
create function pu_entry.placement_history_immutable() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then raise check_violation using message='O histórico de vínculo não pode ser excluído.'; end if;
 if old.closed_at is not null or new.closed_at is null
  or row(new.id,new.subject,new.role,new.sec,new.unit_id,new.recorded_at,new.opened_at)
     is distinct from row(old.id,old.subject,old.role,old.sec,old.unit_id,old.recorded_at,old.opened_at)
 then raise check_violation using message='O registro histórico de vínculo não pode ser reescrito.'; end if;
 return new;
end $$;
create trigger placement_history_immutable before update or delete on pu_entry.placement_history
 for each row execute function pu_entry.placement_history_immutable();
-- Geração da situação da conta para a futura revisão de autorizações.
-- Não é uma concessão, não representa histórico anterior a esta migration.
alter table pu_entry.account add column activation_revision bigint not null default 0 check(activation_revision>=0);
