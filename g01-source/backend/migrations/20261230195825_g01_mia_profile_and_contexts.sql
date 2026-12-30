create table pu_entry.mia_profile (
 subject uuid primary key references pu_entry.account on delete cascade,
 preferred text check(length(preferred) between 1 and 80),
 phone text check(phone ~ '^[0-9+() .-]{8,24}$' and length(regexp_replace(phone,'[^0-9]','','g')) between 8 and 15),
 photo text check(length(photo)<=90000 and photo ~ '^data:image/jpeg;base64,/9j/[A-Za-z0-9+/]+=*\s*$'),
 job text check(length(job)<=100)
);
create table pu_entry.mia_scope (
 placement uuid references pu_entry.placement on delete cascade,
 dept text not null default '',
 journeys text[] not null default '{}',
 primary key(placement,dept)
);
alter table pu_entry.mia_profile enable row level security;
alter table pu_entry.mia_scope enable row level security;
revoke all on pu_entry.mia_profile,pu_entry.mia_scope from public,anon,authenticated;
create function public.mia_profile_g01(p_target uuid default null,p_edit jsonb default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor_id uuid:=auth.uid();
 who_id uuid:=coalesce(p_target,actor_id);
 link pu_entry.placement;
 dep text;
 tasks text[];
begin
 if not exists(select 1 from pu_entry.account a join pu_entry.placement p using(subject)
 where a.subject=actor_id and a.active and not a.provisional and (p_target is null or p.role='admin'))
 then raise insufficient_privilege; end if;
 if p_edit is not null then
  if jsonb_typeof(p_edit)<>'object' then raise invalid_parameter_value; end if;
  if p_target is null then
   if p_edit-array['preferred','phone','photo'] <> '{}'::jsonb or not p_edit ?& array['preferred','phone','photo'] then raise insufficient_privilege; end if;
   insert into pu_entry.mia_profile(subject,preferred,phone,photo)
    values(who_id,nullif(trim(p_edit->>'preferred'),''),nullif(trim(p_edit->>'phone'),''),nullif(p_edit->>'photo',''))
    on conflict(subject) do update set preferred=excluded.preferred, phone=excluded.phone, photo=excluded.photo;
  elsif p_edit ? 'job' then
   insert into pu_entry.mia_profile(subject,job) values(who_id,nullif(trim(p_edit->>'job'),''))
    on conflict(subject) do update set job=excluded.job;
  else
   select * into strict link from pu_entry.placement where id=(p_edit->>'placement')::uuid and subject=who_id for update;
   dep:=coalesce(p_edit->>'dept','');
   if dep<>'' and not exists(select 1 from public.municipal_departments d where d.code=dep and d.secretariat_code=link.sec) then raise invalid_parameter_value; end if;
   if p_edit->>'remove'='yes' then
    delete from pu_entry.mia_scope where placement=link.id and dept=dep;
   else
    tasks:=array(select distinct trim(value) from jsonb_array_elements_text(p_edit->'journeys') where trim(value)<>'');
    if cardinality(tasks)>40 or exists(select from unnest(tasks) t where length(t)>100) then raise invalid_parameter_value; end if;
    insert into pu_entry.mia_scope values(link.id,dep,tasks) on conflict(placement,dept) do update set journeys=excluded.journeys;
   end if;
  end if;
  insert into pu_entry.event(actor,action,info) values(actor_id,case when p_target is null then 'mia.profile' else 'mia.assignment' end,
  jsonb_build_object('subject',who_id,'fields',array(select jsonb_object_keys(p_edit)),'placement',link.id,'dept',dep,'removed',p_edit->>'remove'));
 end if;
 return (select jsonb_build_object('name',a.name,'job',f.job,'preferred',case when p_target is null then f.preferred end,
 'phone',case when p_target is null then f.phone end,'photo',case when p_target is null then f.photo end,
 'contexts',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'role',p.role,'sec',p.sec,'section',s.display_name,
 'dept',coalesce(m.dept,''),'department',d.display_name,'unit',case when m.dept is null or m.dept='' or m.dept=u.department_code then u.display_name end,
 'journeys',coalesce(m.journeys,'{}'),'configured',m.placement is not null) order by p.role,s.display_name,d.display_name)
 from pu_entry.placement p left join public.municipal_secretariats s on s.code=p.sec
 left join public.municipal_service_units u on u.id=p.unit_id
 left join lateral (select * from pu_entry.mia_scope x where x.placement=p.id union all select null::uuid,''::text,'{}'::text[] where u.id is not null and not exists(select from pu_entry.mia_scope y where y.placement=p.id and y.dept in ('',u.department_code))) m on true
 left join public.municipal_departments d on d.secretariat_code=p.sec and d.code=coalesce(nullif(m.dept,''),u.department_code)
 where p.subject=a.subject),'[]'::jsonb))
 from pu_entry.account a left join pu_entry.mia_profile f using(subject) where a.subject=who_id);
end $$;
revoke all on function public.mia_profile_g01(uuid,jsonb) from public,anon;
grant execute on function public.mia_profile_g01(uuid,jsonb) to authenticated;
