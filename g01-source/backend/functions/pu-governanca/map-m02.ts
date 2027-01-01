import type { DB } from "./service.ts";
import {parseDxf} from "./dxf.ts";
import {delta,geometryKey,summarize,type Item} from "./map-delta.ts";
type Input=Record<string,unknown>;
type Args={q:DB;id:string;op:string;b:Input;file?:Uint8Array;ctx:{admin:boolean;functional_ready?:boolean};audit:(q:DB,id:string,op:string,data:Input)=>Promise<void>;PublicError:new(s:string)=>Error};
type Layer={id:string;label:string;total:number;features:Item[];scopes?:string[]};
const HEALTH="saude_vigilancia_sanitaria";
const uid=(s:unknown)=>typeof s==="string"&&/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(s);
const operational=(label:string)=>label==="Lotes_Urbanos"||label==="Edificacoes";
const polygon=(f:Item)=>f.kind==="LWPOLYLINE"&&f.closed&&f.valid===true;
const hex=async(b:Uint8Array)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new Uint8Array(b)))).map(x=>x.toString(16).padStart(2,"0")).join("");
export const MAP_OPS=new Set(["layers","geometry","import","share","unshare","map_status","map_publish","map_notices","map_review","map_review_options","map_resolve","map_health","map_microarea","map_assign","map_assign_batch"]);
export async function mapM02({q,id,op,b,file,ctx,audit,PublicError}:Args){
  function must(x:unknown,msg="Mapa indisponível neste contexto."):asserts x{if(!x)throw new PublicError(msg);}
  const one=async(s:string,a:unknown[]=[])=> (await q(s,a))[0];
  const healthWrite=["map_microarea","map_assign","map_assign_batch"].includes(op);
  const write=["import","map_publish","share","unshare","map_resolve"].includes(op)||healthWrite;
  if(write&&!healthWrite)must(ctx.admin);
  const state=await one("select current_id,revision::text from pu_entry.map_state where singleton for "+(write?"update":"share"));
  must(state);
  // Existing institutional links only; no user-controlled role or scope.
  const scopes=ctx.admin?[]:ctx.functional_ready?(await q(`select distinct p.sec from pu_entry.placement p
    join public.municipal_secretariats s on s.code=p.sec and s.active
    join pu_entry.placement_history h on h.id=p.id and h.subject=p.subject and h.closed_at is null
    where p.subject=$1 and exists(select 1 from pu_entry.account_origin o join pu_entry.placement origin on origin.id=o.placement_id and origin.subject=o.subject
      join public.municipal_secretariats os on os.code=origin.sec and os.active
      join pu_entry.placement_history oh on oh.id=origin.id and oh.subject=o.subject and oh.closed_at is null
      where o.subject=p.subject and o.valid_until is null and (origin.unit_id is null or exists(
        select 1 from public.municipal_service_units ou join public.municipal_departments od on od.secretariat_code=ou.secretariat_code and od.code=ou.department_code
        where ou.id=origin.unit_id and ou.secretariat_code=origin.sec and ou.active and od.active)))
    and (p.unit_id is null or exists(
      select 1 from public.municipal_service_units u join public.municipal_departments d on d.secretariat_code=u.secretariat_code and d.code=u.department_code
      where u.id=p.unit_id and u.secretariat_code=p.sec and u.active and d.active))`,[id])).map(x=>x.sec):[];
  const active=state.current_id;
  const getLayers=async(version:unknown):Promise<Layer[]>=>version?await q("select id,label,total,features from pu_entry.layer where version_id=$1 order by label",[version]) as Layer[]:[];
  async function summaries(version:unknown){
    return version?await q(`select l.id,l.label,l.total,l.version_id,v.version_label version,
      array(select x.sec from pu_entry.visibility x join public.municipal_secretariats s on s.code=x.sec and s.active where x.layer_id=l.id and ($2 or x.sec in(select jsonb_array_elements_text($3::text::jsonb))) order by x.sec) scopes
      from pu_entry.layer l join public.territory_map_versions v on v.id=l.version_id
      where l.version_id=$1 and ($2 or exists(select 1 from pu_entry.visibility x where x.layer_id=l.id and x.sec in(select jsonb_array_elements_text($3::text::jsonb)))) order by l.label`,[version,ctx.admin,JSON.stringify(scopes)]):[];
  }
  const versionAllowed=async(v:unknown)=>uid(v)&&!!await one("select 1 from pu_entry.map_inventory where version_id=$1",[v]);
  if(op==="layers")return summaries(active);
  if(op==="geometry"){
    must(uid(b.layer));
    const version=ctx.admin&&b.version_id?b.version_id:active;
    must(version&&await versionAllowed(version));
    const list=await summaries(version);must(list.some(l=>l.id===b.layer));
    const result=await one("select features from pu_entry.layer where id=$1 and version_id=$2",[b.layer,version]);
    return {version_id:version,features:result.features.map(({fingerprint,...f}:Item)=>f)};
  }
  if(op==="map_notices"){
    if(ctx.admin)return [];
    return q(`select n.version_id,n.label,n.summary,n.created_at from pu_entry.map_notice n
      where n.version_id=$1 and n.sec in(select jsonb_array_elements_text($2::text::jsonb))
      and exists(select 1 from pu_entry.placement p join pu_entry.placement_history h on h.id=p.id and h.closed_at is null where p.subject=$3 and p.sec=n.sec and p.role='secretario')
      and (exists(select 1 from pu_entry.layer l join pu_entry.visibility v on v.layer_id=l.id and v.sec=n.sec where l.version_id=n.version_id and l.label=n.label) or not exists(select 1 from pu_entry.layer l where l.version_id=n.version_id and l.label=n.label))
      order by n.created_at desc,n.label`,[active,JSON.stringify(scopes),id]);
  }
  if(op==="map_health"||healthWrite){
    const health=active&&scopes.includes(HEALTH)&&await one(`select 1 from pu_entry.placement p join pu_entry.placement_history h on h.id=p.id and h.subject=p.subject and h.closed_at is null
      where p.subject=$1 and p.sec=$2 and p.role='secretario' and p.unit_id is null`,[id,HEALTH])
      &&await one(`select 1 from pu_entry.layer l join pu_entry.visibility v on v.layer_id=l.id where l.version_id=$1 and l.label='Lotes_Urbanos' and v.sec=$2`,[active,HEALTH]);
    if(op==="map_health"&&!health)return null;
    must(health,"Apenas a Secretaria de Saúde com a camada de lotes compartilhada pode organizar as microáreas.");
    if(op==="map_microarea"){
      must(typeof b.name==="string"&&b.name.trim().length>=2&&b.name.length<=100,"Informe o nome da microárea.");
      must(!await one("select 1 from public.territory_microareas where lower(display_name)=lower($1)",[b.name.trim()]),"Já existe uma microárea com esse nome.");
      const row=await one("insert into public.territory_microareas(code,display_name) values('MA-'||gen_random_uuid()::text,$1) returning id",[b.name.trim()]);
      await audit(q,id,"map.microarea",{microarea:row.id});return {ok:true};
    }
    if(op==="map_assign_batch"){
      must(b.confirmed===true&&b.revision===state.revision&&Array.isArray(b.assignments)&&b.assignments.length>0&&b.assignments.length<=2000,"Confira a proposta e a versão atual do mapa.");
      const rows=b.assignments as Input[], seen=new Set<string>();
      for(const row of rows){must(row&&uid(row.lot)&&uid(row.microarea)&&!seen.has(String(row.lot)),"Há lotes ou microáreas inválidos ou repetidos na proposta.");seen.add(String(row.lot));}
      const payload=JSON.stringify(rows.map(r=>({lot:r.lot,microarea:r.microarea})));
      const proof=await one(`select count(*)::int total,count(*) filter(where s.lot_id is null or a.id is null or (m.microarea_id is not null and m.microarea_id<>t.microarea))::int conflicts
        from jsonb_to_recordset($1::text::jsonb) t(lot uuid,microarea uuid)
        left join public.territory_lot_sources s on s.lot_id=t.lot and s.map_version_id=$2
        left join public.territory_microareas a on a.id=t.microarea
        left join public.territory_lot_microareas m on m.lot_id=t.lot and m.valid_until is null`,[payload,active]);
      must(proof?.total===rows.length&&proof.conflicts===0,"A proposta contém lote indisponível ou já atribuído a outra microárea. Atualize e confira.");
      const inserted=await one(`with changed as (insert into public.territory_lot_microareas(lot_id,microarea_id,valid_from)
        select t.lot,t.microarea,now() from jsonb_to_recordset($1::text::jsonb) t(lot uuid,microarea uuid)
        where not exists(select 1 from public.territory_lot_microareas m where m.lot_id=t.lot and m.valid_until is null)
        returning lot_id) select count(*)::int n from changed`,[payload]);
      if(inserted.n)await audit(q,id,"map.assign_batch",{version_id:active,confirmed:rows.length,inserted:inserted.n,assignments:rows.map(r=>({lot:r.lot,microarea:r.microarea}))});
      return {ok:true,assigned:rows.length,inserted:inserted.n};
    }
    if(op==="map_assign"){
      must(uid(b.lot)&&uid(b.microarea)&&b.revision===state.revision,"O mapa mudou. Atualize a lista.");
      must(await one("select 1 from public.territory_lot_sources where lot_id=$1 and map_version_id=$2",[b.lot,active]),"Lote indisponível na versão atual.");
      must(await one("select 1 from public.territory_microareas where id=$1",[b.microarea]),"Microárea não encontrada.");
      const assigned=await one("select microarea_id from public.territory_lot_microareas where lot_id=$1 and valid_until is null for update",[b.lot]);
      if(assigned){must(assigned.microarea_id===b.microarea,"O lote já pertence a uma microárea. Revise o vínculo existente.");return {ok:true,alreadyConfirmed:true};}
      await q("insert into public.territory_lot_microareas(lot_id,microarea_id,valid_from) values($1,$2,now())",[b.lot,b.microarea]);
      await audit(q,id,"map.assign",{lot:b.lot,microarea:b.microarea,version_id:active});return {ok:true};
    }
    // Same authorized scope as the original pending list. No person/household data.
    const lot_statuses=await q(`select s.lot_id,l.registry_code,s.source_reference,
      m.microarea_id,ma.display_name microarea_name
      from public.territory_lot_sources s join public.territory_lots l on l.id=s.lot_id
      left join public.territory_lot_microareas m on m.lot_id=s.lot_id and m.valid_until is null
      left join public.territory_microareas ma on ma.id=m.microarea_id
      where s.map_version_id=$1 order by s.source_reference`,[active]);
    return {version_id:active,revision:state.revision,microareas:await q("select id,display_name from public.territory_microareas order by display_name"),
      lots:lot_statuses.filter(x=>x.microarea_id==null).map(({lot_id,registry_code,source_reference})=>({lot_id,registry_code,source_reference})),lot_statuses};
  }
  must(ctx.admin);
  const comparison=async(target:unknown)=>{
    const old=await getLayers(active),next=await getLayers(target);
    const a=new Map(old.map(x=>[x.label,x])),z=new Map(next.map(x=>[x.label,x]));
    const before=active?(await one("select omissions from pu_entry.map_inventory where version_id=$1",[active]))?.omissions?.archival??{}:{};
    const after=(await one("select omissions from pu_entry.map_inventory where version_id=$1",[target]))?.omissions?.archival??{};
    return [...new Set([...a.keys(),...z.keys()])].sort().map(label=>{
      const oldLayer=a.get(label),newLayer=z.get(label);
      const d=delta(oldLayer?.features??[],newLayer?.features??[]);
      const valid=(newLayer?.features??[]).filter(polygon).length;
      const invalid=(newLayer?.features??[]).filter(f=>f.closed&&f.valid===false).length;
      const oldUnresolved=operational(label)?d.absent.filter(polygon).length+d.changed.filter(x=>polygon(x.old)).length+d.ambiguous.filter(x=>x.old.length).length:0;
      return {label,diff:d,summary:{...summarize(d),valid,invalid,oldUnresolved,archivalChanged:before[label]!==after[label],exists:!!newLayer},oldLayer,newLayer};
    });
  };
  if(op==="map_status"){
    const versions=await q(`select v.id,v.version_label label,v.source_label,v.source_sha256 digest,v.registered_at,i.inventory,i.omissions,p.published_at
      from pu_entry.map_inventory i join public.territory_map_versions v on v.id=i.version_id left join pu_entry.map_publication p on p.version_id=v.id order by v.registered_at desc,v.id`);
    const selected=b.version_id??active??versions[0]?.id;
    must(!selected||await versionAllowed(selected));
    const plan=selected&&selected!==active?await comparison(selected):[];
    const catalogue=selected?await q(`select 'Lotes_Urbanos' label,s.source_reference,l.registry_code
      from public.territory_lot_sources s join public.territory_lots l on l.id=s.lot_id where s.map_version_id=$1
      union all select 'Edificacoes',s.source_reference,b.registry_code
      from public.territory_building_sources s join public.territory_buildings b on b.id=s.building_id where s.map_version_id=$1 order by label,source_reference`,[selected]):[];
    return {current:active,revision:state.revision,selected,versions,layers:await summaries(selected),comparison:plan.map(x=>({label:x.label,...x.summary})),catalogue};
  }
  if(op==="import"){
    must(file&&typeof b.version==="string"&&b.version.trim().length>=2&&b.version.length<=120&&typeof b.filename==="string"&&b.filename.length<=200&&/\.dxf$/i.test(b.filename),"Confira o arquivo e o nome da versão.");
    const digest=await hex(file);
    const found=await one("select d.version_id from pu_entry.drawing d join pu_entry.map_inventory i on i.version_id=d.version_id where d.digest=$1",[digest]);
    if(found)return {version_id:found.version_id,existing:true};
    must(!await one("select 1 from public.territory_map_versions where lower(version_label)=lower($1)",[b.version.trim()]),"Já existe uma versão com esse nome.");
    // Keep the original byte-for-byte; append bounded chunks inside the same
    // transaction to avoid serializing the entire bytea in the Edge driver.
    const v=await one("insert into public.territory_map_versions(version_label,source_label,source_sha256) values($1,$2,$3) returning id",[b.version.trim(),b.filename,digest]);
    const chunk=256*1024;
    await q("insert into pu_entry.drawing(version_id,digest,original) values($1,$2,$3)",[v.id,digest,file.subarray(0,chunk)]);
    for(let offset=chunk;offset<file.length;offset+=chunk)
      await q("update pu_entry.drawing set original=original||$2::bytea where version_id=$1",[v.id,file.subarray(offset,offset+chunk)]);
    const verified=await one("select octet_length(original) size,encode(sha256(original),'hex') actual from pu_entry.drawing where version_id=$1",[v.id]);
    must(verified?.size===file.length&&verified.actual===digest,"Não foi possível preservar integralmente o DXF original.");
    let parsed;try{parsed=parseDxf(file);}catch{throw new PublicError("Não foi possível interpretar o DXF. Confira o arquivo.");}
    for(const [label,features] of parsed.layers){
      const result=features.map((f,i)=>({...f,source:label+":"+i,fingerprint:geometryKey(f)} as Item));
      // Preserve exact topology, but bound the transient WKT/JSON payload.
      const closed=result.filter(f=>f.closed);
      for(let offset=0;offset<closed.length;offset+=128){
        const group=closed.slice(offset,offset+128);
        const rings=group.map(f=>{const xy=f.xy.slice();if(xy[0]!==xy.at(-2)||xy[1]!==xy.at(-1))xy.push(xy[0],xy[1]);const p=[];for(let i=0;i<xy.length;i+=2)p.push(xy[i]+" "+xy[i+1]);return {source:f.source,wkt:p.length>=4?"POLYGON(("+p.join(",")+"))":null};});
        const valid=await q(`select source,case when wkt is null then false else extensions.st_isvalid(extensions.st_geomfromtext(wkt),0) end valid
          from jsonb_to_recordset($1::text::jsonb) as t(source text,wkt text)`,[JSON.stringify(rings)]);
        const status=new Map(valid.map(x=>[x.source,x.valid]));
        for(const f of group)f.valid=status.get(f.source)===true;
      }
      await q("insert into pu_entry.layer(version_id,label,features,total) values($1,$2,$3::text::jsonb,$4)",[v.id,label,JSON.stringify(result),result.length]);
      parsed.layers.delete(label);
    }
    const archival:Record<string,string>={};
    for(const [label,records] of parsed.archival)archival[label]=await hex(new TextEncoder().encode(JSON.stringify(records.sort())));
    await q("insert into pu_entry.map_inventory(version_id,inventory,omissions,created_by) values($1,$2::text::jsonb,$3::text::jsonb,$4)",[v.id,JSON.stringify(parsed.inventory),JSON.stringify({counts:parsed.omissions,archival}),id]);
    await audit(q,id,"map.stage",{version_id:v.id,digest,points:parsed.points});
    return {version_id:v.id,existing:false,points:parsed.points};
  }
  if(op==="map_review"){
    if(!active)return [];
    return q("select label,source_reference,reason,old_reference,old_version from pu_entry.map_review where version_id=$1 and resolved_at is null order by label,source_reference",[active]);
  }
  if(op==="map_review_options"){
    must(active&&typeof b.source==="string"&&typeof b.label==="string"&&operational(b.label));
    const review=await one("select * from pu_entry.map_review where version_id=$1 and label=$2 and source_reference=$3 and resolved_at is null",[active,b.label,b.source]);
    must(review);
    const prev=(await one("select previous_id from pu_entry.map_publication where version_id=$1",[active]))?.previous_id;
    const lot=b.label==="Lotes_Urbanos",source=lot?"territory_lot_sources":"territory_building_sources",key=lot?"lot_id":"building_id";
    const current=(await getLayers(active)).find(x=>x.label===b.label)?.features.find(f=>f.source===b.source);
    must(current&&polygon(current));
    const candidates=await q(`select distinct on(s.${key}) s.source_reference,s.map_version_id,v.version_label,l.id layer_id,s.${key} stable
      from public.${source} s join pu_entry.map_publication p on p.version_id=s.map_version_id
      join public.territory_map_versions v on v.id=s.map_version_id
      join pu_entry.layer l on l.version_id=s.map_version_id and l.label=$2
      where s.map_version_id<>$1 and not exists(select 1 from public.${source} x where x.map_version_id=$1 and x.${key}=s.${key})
      and (s.map_version_id=$3 or exists(select 1 from jsonb_array_elements(l.features) f where f->>'source'=s.source_reference and f->>'fingerprint'=$4))
      order by s.${key},p.published_at desc`,[active,b.label,prev,current.fingerprint]);
    const {fingerprint,...feature}=current;
    return {feature,candidates:candidates.map(({stable,...c})=>c)};
  }
  if(op==="map_resolve"){
    must(active&&b.revision===state.revision&&typeof b.source==="string"&&typeof b.label==="string"&&operational(b.label)&&b.confirmed===true,"Atualize a revisão e confirme a correspondência.");
    const row=await one("select * from pu_entry.map_review where version_id=$1 and label=$2 and source_reference=$3 and resolved_at is null for update",[active,b.label,b.source]);
    must(row,"O contorno não está pendente.");
    const l=(await getLayers(active)).find(x=>x.label===b.label);
    const f=l?.features.find(x=>x.source===b.source);
    must(f&&polygon(f)&&l?.features.filter(x=>x.fingerprint===f.fingerprint).length===1,"Contorno inválido ou duplicado. Revise no DXF.");
    const lot=b.label==="Lotes_Urbanos",registry=lot?"territory_lots":"territory_buildings",source=lot?"territory_lot_sources":"territory_building_sources",key=lot?"lot_id":"building_id";
    let stable;
    if(b.mode==="existing"){
      must(typeof b.old_reference==="string"&&uid(b.old_version),"Escolha um contorno cadastrado para revisão.");
      const prev=await one("select previous_id from pu_entry.map_publication where version_id=$1",[active]);
      const old=(await getLayers(b.old_version)).find(x=>x.label===b.label)?.features.find(x=>x.source===b.old_reference);
      must(old&&(b.old_version===prev.previous_id||old.fingerprint===f.fingerprint),"A referência selecionada não pertence às alternativas da revisão.");
      stable=(await one("select "+key+" stable from public."+source+" s join pu_entry.map_publication p on p.version_id=s.map_version_id where s.map_version_id=$1 and s.source_reference=$2",[b.old_version,b.old_reference]))?.stable;
      must(stable,"Referência anterior sem vínculo cadastral.");
      must(!await one("select 1 from public."+source+" where map_version_id=$1 and "+key+"=$2",[active,stable]),"A identidade anterior já está vinculada.");
    }else{
      must(b.mode==="new"&&b.confirmed===true,"Confirme que se trata de um novo cadastro.");
      stable=(await one("insert into public."+registry+"(registry_code) values($1||gen_random_uuid()::text) returning id",[lot?"LOT-":"EDI-"])).id;
    }
    await q("insert into public."+source+"("+key+",map_version_id,source_reference) values($1,$2,$3)",[stable,active,b.source]);
    await q("update pu_entry.map_review set resolved_at=now(),resolved_by=$4,resolution=$5 where version_id=$1 and label=$2 and source_reference=$3",[active,b.label,b.source,id,b.mode]);
    await q("update pu_entry.map_state set revision=revision+1 where singleton");
    await audit(q,id,"map.review",{version_id:active,label:b.label,source:b.source,resolution:b.mode});
    return {ok:true};
  }
  if(op==="map_publish"){
    must(await versionAllowed(b.version_id)&&b.confirmed===true&&typeof b.reason==="string"&&b.reason.trim().length>=3&&b.reason.length<=240,"Confirme a revisão e informe o motivo.");
    if(active===b.version_id)return {ok:true,alreadyConfirmed:true};
    must(b.revision===state.revision,"O mapa foi alterado. Atualize a revisão.");
    must(!await one("select 1 from pu_entry.map_publication where version_id=$1",[b.version_id]),"Esta versão já é histórica. Importe uma nova versão para publicar.");
    const plan=await comparison(b.version_id);
    must(!active||!await one("select 1 from pu_entry.map_review where version_id=$1 and resolved_at is null limit 1",[active]),"Conclua a conferência dos contornos da versão atual antes de publicar outra.");
    // Verify the immutable payload before activation; never publish if original and metadata disagree.
    const target=await one("select encode(sha256(d.original),'hex') actual,d.digest,v.source_sha256 from pu_entry.drawing d join public.territory_map_versions v on v.id=d.version_id where d.version_id=$1",[b.version_id]);
    must(target?.actual&&target.digest===target.source_sha256&&target.actual===target.digest,"Arquivo original não confirmado. Revise a importação.");
    const record=plan.map(x=>({label:x.label,...x.summary}));
    await q("insert into pu_entry.map_publication(version_id,previous_id,published_by,summary,reason) values($1,$2,$3,$4::text::jsonb,$5)",[b.version_id,active,id,JSON.stringify(record),b.reason.trim()]);
    // Source mapping for unambiguous identical contours only. Historical identities untouched.
    for(const x of plan.filter(x=>operational(x.label))){
      const lot=x.label==="Lotes_Urbanos";
      const registry=lot?"territory_lots":"territory_buildings",source=lot?"territory_lot_sources":"territory_building_sources",key=lot?"lot_id":"building_id";
      const oldLinks=active?await q("select "+key+" stable,source_reference from public."+source+" where map_version_id=$1",[active]):[];
      const ids=new Map(oldLinks.map(r=>[r.source_reference,r.stable]));
      const same=x.diff.same.filter(f=>polygon(f.old)&&polygon(f.next)&&ids.has(f.old.source)).map(f=>({stable:ids.get(f.old.source),source:f.next.source}));
      if(same.length)await q("insert into public."+source+"("+key+",map_version_id,source_reference) select stable,$1,source from jsonb_to_recordset($2::text::jsonb) as t(stable uuid,source text)",[b.version_id,JSON.stringify(same)]);
      // When a prior contour disappears or changes, additions are review candidates, not new identities.
      const additions=x.diff.added.filter(polygon);
      const historic=active&&additions.length?await q(`select distinct on(t.source) t.source,s.source_reference old,s.map_version_id old_version
        from jsonb_to_recordset($1::text::jsonb) t(source text,fingerprint text)
        join pu_entry.layer l on l.label=$2 and l.version_id<>$3
        join pu_entry.map_publication pub on pub.version_id=l.version_id
        cross join lateral jsonb_array_elements(l.features) f
        join public.${source} s on s.map_version_id=l.version_id and s.source_reference=f->>'source'
        where f->>'fingerprint'=t.fingerprint order by t.source,pub.published_at desc`,[JSON.stringify(additions.map(f=>({source:f.source,fingerprint:f.fingerprint}))),x.label,b.version_id]):[];
      const oldCandidates=new Map(historic.map(r=>[r.source,r]));
      const fresh=x.summary.oldUnresolved===0?additions.filter(f=>!oldCandidates.has(f.source)):[];

      const review=[...x.diff.changed.filter(f=>polygon(f.next)).map(f=>({source:f.next.source,reason:"Possível alteração; confirmar identidade",old:f.old.source,old_version:active})),
        ...x.diff.added.filter(f=>polygon(f)&&!fresh.includes(f)).map(f=>({source:f.source,reason:oldCandidates.has(f.source)?"Contorno presente em versão anterior; conferir cadastro":"Novo ou deslocado; conferir no desenho",old:oldCandidates.get(f.source)?.old??null,old_version:oldCandidates.get(f.source)?.old_version??null})),
        ...x.diff.same.filter(f=>polygon(f.next)&&!ids.has(f.old.source)).map(f=>({source:f.next.source,reason:"Contorno anterior pendente de identificação",old:null,old_version:null}))];
      if(review.length)await q("insert into pu_entry.map_review(version_id,label,source_reference,reason,old_reference,old_version) select $1,$2,source,reason,old,old_version from jsonb_to_recordset($3::text::jsonb) as t(source text,reason text,old text,old_version uuid)",[b.version_id,x.label,JSON.stringify(review)]);
      if(fresh.length){
        const rows=await q("select gen_random_uuid() stable,source from jsonb_to_recordset($1::text::jsonb) as t(source text)",[JSON.stringify(fresh.map(f=>({source:f.source})))]);
        await q("insert into public."+registry+"(id,registry_code) select stable,$1||stable::text from jsonb_to_recordset($2::text::jsonb) as t(stable uuid,source text)",[lot?"LOT-":"EDI-",JSON.stringify(rows)]);
        await q("insert into public."+source+"("+key+",map_version_id,source_reference) select stable,$1,source from jsonb_to_recordset($2::text::jsonb) as t(stable uuid,source text)",[b.version_id,JSON.stringify(rows)]);
      }
    }

    // Preserve approved visibility for the same layer only after the administrator explicitly reviews publication.
    for(const x of plan.filter(x=>x.oldLayer)){
      const share=await q("select v.sec from pu_entry.visibility v join public.municipal_secretariats s on s.code=v.sec and s.active where v.layer_id=$1",[x.oldLayer!.id]);
      for(const r of share){
        if(x.newLayer)await q("insert into pu_entry.visibility(layer_id,sec) values($1,$2) on conflict do nothing",[x.newLayer.id,r.sec]);
        if(x.summary.archivalChanged||x.summary.added+x.summary.absent+x.summary.changed+x.summary.ambiguous>0)
          await q("insert into pu_entry.map_notice(version_id,sec,label,summary) values($1,$2,$3,$4::text::jsonb)",[b.version_id,r.sec,x.label,JSON.stringify(x.summary)]);
      }
    }
    await q("update pu_entry.map_state set current_id=$1,revision=revision+1 where singleton",[b.version_id]);
    await audit(q,id,"map.publish",{version_id:b.version_id,previous:active,summary:record,reason:b.reason});
    return {ok:true,summary:record};
  }
  must(active&&uid(b.layer)&&typeof b.sec==="string","Escolha uma camada publicada e uma secretaria.");
  must(await one("select 1 from pu_entry.layer where id=$1 and version_id=$2 and total>0",[b.layer,active]));
  if(op==="share"){
    must(await one("select 1 from public.municipal_secretariats where code=$1 and active for share",[b.sec]));
    const inserted=await q("insert into pu_entry.visibility(layer_id,sec) values($1,$2) on conflict do nothing returning sec",[b.layer,b.sec]);
    if(inserted.length){
      const layer=await one("select label,total from pu_entry.layer where id=$1",[b.layer]);
      await q("insert into pu_entry.map_notice(version_id,sec,label,summary) values($1,$2,$3,$4::text::jsonb) on conflict do nothing",[active,b.sec,layer.label,JSON.stringify({initial:true,total:layer.total})]);
    }
  }else if(op==="unshare")await q("delete from pu_entry.visibility where layer_id=$1 and sec=$2",[b.layer,b.sec]);
  else throw new PublicError("Operação desconhecida.");
  await q("update pu_entry.map_state set revision=revision+1 where singleton");
  await audit(q,id,"map."+op,{layer:b.layer,sec:b.sec,version_id:active});
  return {ok:true};
}
