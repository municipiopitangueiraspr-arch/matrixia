-- State only, preserving existing identifiers, rows and policies.
alter table public.municipal_secretariats add column active boolean not null default true;
alter table public.municipal_departments add column active boolean not null default true;
alter table public.municipal_service_units add column active boolean not null default true;

-- Invoker triggers enforce data consistency rather than granting permissions.
-- A share lock orders a new relation against deactivation of the same parent.
create function pu_entry.org_ref_guard() returns trigger
language plpgsql set search_path='' as $$
declare
  r jsonb:=to_jsonb(new); previous jsonb; sec text; dep text; un uuid;
begin
  if tg_op='UPDATE' then previous:=to_jsonb(old); end if;
  case tg_table_name
    when 'municipal_departments' then
      if new.active then sec:=new.secretariat_code; end if;
      if tg_op='UPDATE' and old.active=new.active and old.secretariat_code=new.secretariat_code then return new; end if;
    when 'municipal_service_units' then
      if new.active then sec:=new.secretariat_code; dep:=new.department_code; end if;
      if tg_op='UPDATE' and old.active=new.active and old.secretariat_code=new.secretariat_code and old.department_code is not distinct from new.department_code then return new; end if;
    when 'placement' then sec:=r->>'sec'; un:=(r->>'unit_id')::uuid;
      if previous is not null and previous->>'sec' is not distinct from sec and previous->>'unit_id' is not distinct from r->>'unit_id' then return new; end if;
    when 'visibility' then sec:=r->>'sec';
      if previous is not null and previous->>'sec' is not distinct from sec then return new; end if;
    when 'mia_scope' then
      if previous is not null and previous->>'placement' is not distinct from r->>'placement' and previous->>'dept' is not distinct from r->>'dept' then return new; end if;
      dep:=nullif(r->>'dept','');
      if dep is not null then select p.sec into sec from pu_entry.placement p where p.id=(r->>'placement')::uuid; end if;
    when 'health_demand_fallbacks' then sec:=r->>'secretariat_code'; dep:=r->>'department_code';
    when 'health_demands' then sec:=r->>'secretariat_code'; dep:=r->>'routed_department_code';
    when 'health_services' then sec:=r->>'secretariat_code'; dep:=r->>'responsible_department_code';
    when 'municipal_administration_operations' then sec:=r->>'secretariat_code'; dep:=r->>'department_code';
    when 'health_units' then sec:=r->>'secretariat_code'; un:=(r->>'unit_id')::uuid;
    when 'inventory_warehouses' then un:=(r->>'unit_id')::uuid;
    when 'library_copies' then un:=(r->>'unit_id')::uuid;
    when 'procurement_minutes' then un:=(r->>'unit_id')::uuid;
    when 'procurement_orders' then un:=(r->>'requesting_unit_id')::uuid;
    else raise exception using errcode='23514',message='Referência estrutural não configurada.';
  end case;
  if previous is not null and tg_table_schema='public' and tg_table_name not in ('municipal_departments','municipal_service_units')
     and previous->>'secretariat_code' is not distinct from r->>'secretariat_code'
     and previous->>'department_code' is not distinct from r->>'department_code'
     and previous->>'routed_department_code' is not distinct from r->>'routed_department_code'
     and previous->>'responsible_department_code' is not distinct from r->>'responsible_department_code'
     and previous->>'unit_id' is not distinct from r->>'unit_id'
     and previous->>'requesting_unit_id' is not distinct from r->>'requesting_unit_id'
  then return new; end if;
  if sec is not null then
    perform 1 from public.municipal_secretariats s where s.code=sec and s.active for share;
    if not found then raise exception using errcode='23514', message='Secretaria inativa ou inexistente.'; end if;
  end if;
  if dep is not null then
    perform 1 from public.municipal_departments d where d.secretariat_code=sec and d.code=dep and d.active for share;
    if not found then raise exception using errcode='23514', message='Departamento inativo ou inexistente.'; end if;
  end if;
  if un is not null then
    perform 1 from public.municipal_service_units u where u.id=un and u.active for share;
    if not found then raise exception using errcode='23514', message='Unidade inativa ou inexistente.'; end if;
  end if;
  return new;
end $$;

-- Refuse a deactivation that would orphan any active child, assignment or
-- known operational relation. No cascading deletion or implicit revocation.
create function pu_entry.org_status_guard() returns trigger
language plpgsql set search_path='' as $$
begin
 if not old.active or new.active then return new; end if;
 case tg_table_name
 when 'municipal_secretariats' then
   if exists(select 1 from public.municipal_departments d where d.secretariat_code=old.code and d.active)
      or exists(select 1 from public.municipal_service_units u where u.secretariat_code=old.code and u.active)
      or exists(select 1 from pu_entry.placement p where p.sec=old.code)
      or exists(select 1 from pu_entry.visibility v where v.sec=old.code)
      or exists(select 1 from public.municipal_administration_operations a where a.secretariat_code=old.code)
      or exists(select 1 from public.health_demand_fallbacks f where f.secretariat_code=old.code)
      or exists(select 1 from public.health_demands h where h.secretariat_code=old.code)
      or exists(select 1 from public.health_services h where h.secretariat_code=old.code)
      or exists(select 1 from public.health_units h where h.secretariat_code=old.code)
   then raise exception using errcode='23514',message='Secretaria com estruturas, vínculos ou registros dependentes.'; end if;
 when 'municipal_departments' then
   if exists(select 1 from public.municipal_service_units u where u.secretariat_code=old.secretariat_code and u.department_code=old.code and u.active)
      or exists(select 1 from pu_entry.mia_scope m join pu_entry.placement p on p.id=m.placement where p.sec=old.secretariat_code and m.dept=old.code)
      or exists(select 1 from public.health_demand_fallbacks f where f.secretariat_code=old.secretariat_code and f.department_code=old.code)
      or exists(select 1 from public.health_demands h where h.secretariat_code=old.secretariat_code and h.routed_department_code=old.code)
      or exists(select 1 from public.health_services h where h.secretariat_code=old.secretariat_code and h.responsible_department_code=old.code)
      or exists(select 1 from public.municipal_administration_operations a where a.secretariat_code=old.secretariat_code and a.department_code=old.code)
   then raise exception using errcode='23514',message='Departamento com unidades, vínculos ou registros dependentes.'; end if;
 when 'municipal_service_units' then
   if exists(select 1 from pu_entry.placement p where p.unit_id=old.id)
      or exists(select 1 from public.health_units h where h.unit_id=old.id)
      or exists(select 1 from public.inventory_warehouses w where w.unit_id=old.id)
      or exists(select 1 from public.library_copies c where c.unit_id=old.id)
      or exists(select 1 from public.procurement_minutes m where m.unit_id=old.id)
      or exists(select 1 from public.procurement_orders o where o.requesting_unit_id=old.id)
   then raise exception using errcode='23514',message='Unidade com vínculos ou registros dependentes.'; end if;
 else raise exception using errcode='23514',message='Tipo de estrutura inválido.';
 end case;
 return new;
end $$;

revoke all on function pu_entry.org_ref_guard() from public,anon,authenticated;
revoke all on function pu_entry.org_status_guard() from public,anon,authenticated;

create trigger g01_structure_status_guard before update of active on public.municipal_secretariats for each row execute function pu_entry.org_status_guard();
create trigger g01_structure_status_guard before update of active on public.municipal_departments for each row execute function pu_entry.org_status_guard();
create trigger g01_structure_status_guard before update of active on public.municipal_service_units for each row execute function pu_entry.org_status_guard();
create trigger g01_structure_ref_guard before insert or update of secretariat_code,active on public.municipal_departments for each row execute function pu_entry.org_ref_guard();
create trigger g01_structure_ref_guard before insert or update of secretariat_code,department_code,active on public.municipal_service_units for each row execute function pu_entry.org_ref_guard();
create trigger g01_structure_ref_guard before insert or update of sec,unit_id on pu_entry.placement for each row execute function pu_entry.org_ref_guard();
create trigger g01_structure_ref_guard before insert or update of sec on pu_entry.visibility for each row execute function pu_entry.org_ref_guard();
create trigger g01_structure_ref_guard before insert or update of placement,dept on pu_entry.mia_scope for each row execute function pu_entry.org_ref_guard();
create trigger g01_structure_ref_guard before insert or update of secretariat_code,department_code on public.health_demand_fallbacks for each row execute function pu_entry.org_ref_guard();
create trigger g01_structure_ref_guard before insert or update of secretariat_code,routed_department_code on public.health_demands for each row execute function pu_entry.org_ref_guard();
create trigger g01_structure_ref_guard before insert or update of secretariat_code,responsible_department_code on public.health_services for each row execute function pu_entry.org_ref_guard();
create trigger g01_structure_ref_guard before insert or update of secretariat_code,department_code on public.municipal_administration_operations for each row execute function pu_entry.org_ref_guard();
create trigger g01_structure_ref_guard before insert or update of secretariat_code,unit_id on public.health_units for each row execute function pu_entry.org_ref_guard();
create trigger g01_structure_ref_guard before insert or update of unit_id on public.inventory_warehouses for each row execute function pu_entry.org_ref_guard();
create trigger g01_structure_ref_guard before insert or update of unit_id on public.library_copies for each row execute function pu_entry.org_ref_guard();
create trigger g01_structure_ref_guard before insert or update of unit_id on public.procurement_minutes for each row execute function pu_entry.org_ref_guard();
create trigger g01_structure_ref_guard before insert or update of requesting_unit_id on public.procurement_orders for each row execute function pu_entry.org_ref_guard();
