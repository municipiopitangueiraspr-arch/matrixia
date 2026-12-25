import fs from "node:fs/promises";
import assert from "node:assert/strict";
// Invoked at the end of the integrated ACS fixture after governance activation.
export async function verifyAcsOffline({db,one,actor,CA,AA,a,id,found,fail,pass}){
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225124056_acs_operacional_offline_lease.sql",import.meta.url),"utf8"));
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225124555_acs_operacional_offline_questions.sql",import.meta.url),"utf8"));
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225125420_acs_offline_receipts.sql",import.meta.url),"utf8"));
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225131505_acs_offline_esus_catalog.sql",import.meta.url),"utf8"));
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261225132330_acs_offline_scope_revision.sql",import.meta.url),"utf8"));
 await actor(db,CA);const lease=(await one("SELECT public.health_acs_offline_lease() x")).x;
 assert.equal(lease.userId,CA);assert.equal(lease.context.microarea_id,a);assert.equal(lease.expiresAt-lease.issuedAt,43200000);pass("offline lease scoped to authenticated ACS, 12 hours");
 assert.match(lease.scopeRevision,/^[a-f0-9]{64}$/);assert.equal((await one("SELECT public.health_acs_offline_lease() x")).x.scopeRevision,lease.scopeRevision);const runtime=(await one("SELECT public.health_acs_offline_runtime() x")).x;assert.equal(runtime.context.microarea_id,a);assert.equal(runtime.scopeRevision,undefined);assert.equal(runtime.expiresAt,undefined);pass("opaque stable fingerprint and lightweight runtime cannot issue a local lease");
 assert.deepEqual((await one("SELECT public.health_acs_offline_questions() x")).x,[]);pass("offline questions require exact cadastro grant");
 await actor(db,AA);await fail(()=>one("SELECT public.health_acs_offline_lease()"),"42501","admin cannot obtain ACS offline lease");
 await actor(db,null,"anon");await fail(()=>one("SELECT public.health_acs_offline_questions()"),"42501","anon cannot read offline catalogue");
 await actor(db,null,"owner");await db.exec(`INSERT INTO public.municipal_assignment_tasks VALUES ('${id(9001)}','acs.cadastro.domicilio',true,current_date,NULL),('${id(9001)}','acs.cadastro.atualizar_domicilio',true,current_date,NULL)`);
 await actor(db,CA);await fail(()=>one("SELECT count(*) FROM app_private.acs_offline_commit_receipts"),"42501","offline receipt direct read denied");
 await actor(db,CA);const questions=(await one("SELECT public.health_acs_offline_questions() x")).x;assert.ok(questions.length>0&&questions.every(q=>q.flow==="DOMICILIO"&&q.revision===2));pass("offline catalogue only authorized flow and current revision");
 await fail(()=>one("SELECT public.health_acs_offline_start_update($1,$2,$3,999) x",[id(9988),found[0].id,lease.context.map_version_id]),"40001","stale offline snapshot rejected before any update");
 await actor(db,null,"owner");const base=(await one("SELECT municipal_lot_id lot,municipal_building_id building FROM public.census_households WHERE id=$1",[found[0].id]));
 await db.exec(`INSERT INTO public.municipal_assignment_tasks VALUES ('${id(9001)}','acs.cadastro.familia_pessoa',true,current_date,NULL) ON CONFLICT(assignment_id,task_id) DO UPDATE SET active=true`);
 await actor(db,CA);let k=9900;
 const call=async(sql,args)=>(await one(sql,args)).x;
 const answer=async(d,values)=>{for(const q of d.questions)d=await call("SELECT public.health_acs_answer_draft($1,$2,$3,$4,$5::jsonb) x",[d.id,d.version,id(k++),q.key,JSON.stringify(values[q.key]??null)]);return d};
 const h0=await call("SELECT public.health_acs_start_draft($1,$2,$3,$4) x",[id(k++),base.lot,base.building,lease.context.map_version_id]);
 const hd=await answer(h0,{unidade:"Casa offline fixture",logradouro:"Rua sintética",numero:"99",bairro:"Bairro A",tipo:"URBANA",moradia:"PROPRIO",construcao:"ALVENARIA",agua:"REDE_PUBLICA",tratamento:"FILTRADA",esgoto:"FOSSA_SEPTICA",sanitario:"SIM",energia:"REDE_PUBLICA",residuos:"COLETA_PUBLICA",moradores:2});
 const hop=id(k++),home=await call("SELECT public.health_acs_offline_commit_household($1,$2,$3) x",[hd.id,hd.version,hop]);assert.equal(home.status,"EFETIVADO");
 assert.deepEqual(await call("SELECT public.health_acs_offline_commit_household($1,$2,$3) x",[hd.id,hd.version,hop]),home);pass("offline household ACK id and version stable under retry");
 const afterHome=(await one("SELECT public.health_acs_offline_lease() x")).x;assert.notEqual(afterHome.scopeRevision,lease.scopeRevision);assert.equal(afterHome.context.map_version_id,lease.context.map_version_id);pass("new household changes population fingerprint without changing map");
 const f0=await call("SELECT public.health_acs_offline_open_family($1,$2,null,'FAMILIA',$3,$4,null) x",[id(k++),home.id,lease.context.map_version_id,home.version]);
 const fd=await answer(f0,{referencia:"Família offline fixture",integrantes:2,desde:"2020-01-01"});
 const fop=id(k++),family=await call("SELECT public.health_acs_offline_commit_family_person($1,$2,$3) x",[fd.id,fd.version,fop]);assert.equal(family.status,"EFETIVADO");
 assert.deepEqual(await call("SELECT public.health_acs_offline_commit_family_person($1,$2,$3) x",[fd.id,fd.version,fop]),family);pass("offline family on newly created home ACK remains original on retry");
 const p0=await call("SELECT public.health_acs_offline_open_family($1,$2,$3,'PESSOA',$4,$5,$6) x",[id(k++),home.id,family.id,lease.context.map_version_id,home.version,family.version]);
 const pd=await answer(p0,{nome:"Pessoa offline fixture",nascimento:"2000-01-01",sexo:"M",parentesco:"RESPONSIBLE"});
 const person=await call("SELECT public.health_acs_offline_commit_family_person($1,$2,$3) x",[pd.id,pd.version,id(k++)]);assert.equal(person.status,"REVISAO_PENDENTE");pass("offline person on new family preserves institutional identity review, no fake identity");

 await actor(db,AA);await fail(()=>one("SELECT public.health_acs_offline_esus_catalog()"),"42501","admin cannot prepare nominal complement catalogue without ACS grant");
 await actor(db,CA);const esus=(await one("SELECT public.health_acs_offline_esus_catalog() x")).x;assert.ok(esus.length>0&&esus.every(q=>q.revision===1));pass("offline complement catalogue exact task and revision");
 const p1=await call("SELECT public.health_acs_offline_open_family($1,$2,$3,'PESSOA',$4,$5,$6) x",[id(k++),home.id,family.id,lease.context.map_version_id,home.version,family.version]);
 const pd1=await answer(p1,{nome:"Pessoa com documento sintético offline",nascimento:"2000-01-01",sexo:"M",cpf:"11144477735",parentesco:"RESPONSIBLE"});
 const po=id(k++),confirmed=await call("SELECT public.health_acs_offline_commit_family_person($1,$2,$3) x",[pd1.id,pd1.version,po]);
 assert.equal(confirmed.status,"EFETIVADO");assert.ok(confirmed.person_id&&confirmed.person_id!==confirmed.id);
 assert.deepEqual(await call("SELECT public.health_acs_offline_commit_family_person($1,$2,$3) x",[pd1.id,pd1.version,po]),confirmed);pass("offline confirmed person ACK includes real canonical person distinct from member and stable replay");
 const answers=Object.fromEntries(esus.filter(q=>q.subject_type==="PESSOA"&&q.block==="IDENTIFICACAO"&&!q.parent_key).map(q=>[q.key,null]));
 const complement=await call("SELECT public.health_acs_esus_save($1,'PESSOA',$2,'IDENTIFICACAO',1,null,$3::jsonb,'Informação relatada fixture') x",[id(k++),confirmed.person_id,JSON.stringify(answers)]);
 assert.ok(complement.id&&complement.version===1);pass("offline prepared complement original RPC accepts confirmed canonical person and revision");

 // Transfer synthetic membership in a rollback-only institutional fixture.
 // Use internal domain transition helpers with owner privileges only here;
 // the browser never obtains these grants or any destination identifier.
 const beforeTransfer=(await one("SELECT public.health_acs_offline_lease() x")).x;
 await actor(db,null,"owner");const destination=(await one("SELECT id FROM app_private.acs_current_families WHERE municipality_id=$1 AND microarea_id<>$2 ORDER BY id LIMIT 1",[beforeTransfer.context.municipality_id,a]));
 const area=(await one("SELECT id FROM public.health_microareas WHERE municipality_id=$1 AND id<>$2 AND active ORDER BY id LIMIT 1",[beforeTransfer.context.municipality_id,a]));
 const link=(await one("SELECT version FROM public.health_microarea_lot_links WHERE municipio_id=$1 AND municipal_lot_id=$2",[beforeTransfer.context.municipio_id,base.lot]));
 assert.ok(destination?.id&&area?.id&&link?.version);
 await db.exec("BEGIN");
 await actor(db,CA);await db.exec("RESET ROLE");
 await one("SELECT app_private.acs_close_member(m) FROM public.census_family_members m WHERE m.id=$1",[confirmed.id]);
 await one("SELECT app_private.acs_insert_member($1,$2,$3,'MEMBER')",[destination.id,confirmed.person_id,beforeTransfer.context.municipality_id]);
 await actor(db,CA);const moved=(await one("SELECT public.health_acs_offline_lease() x")).x;
 assert.equal(moved.context.map_version_id,beforeTransfer.context.map_version_id);assert.equal(moved.context.assignment_id,beforeTransfer.context.assignment_id);assert.notEqual(moved.scopeRevision,beforeTransfer.scopeRevision);pass("member transfer to another area invalidates source fingerprint with map and assignment unchanged");
 await actor(db,null,"owner");await db.exec("ROLLBACK");
 await actor(db,CA);assert.equal((await one("SELECT public.health_acs_offline_lease() x")).x.scopeRevision,beforeTransfer.scopeRevision);pass("rollback restores exact scope fingerprint");
 await actor(db,null,"owner");await db.exec("BEGIN");
 await actor(db,AA);await one("SELECT public.health_review_lot_area($1,$2,$3,$4,'Fixture transferência')",[id(k++),base.lot,area.id,link.version]);
 await actor(db,CA);const relotted=(await one("SELECT public.health_acs_offline_lease() x")).x;
 assert.equal(relotted.context.map_version_id,beforeTransfer.context.map_version_id);assert.notEqual(relotted.scopeRevision,beforeTransfer.scopeRevision);pass("lot reassignment independently invalidates source fingerprint");
 await actor(db,null,"owner");await db.exec("ROLLBACK");
 await actor(db,null,"anon");await fail(()=>one("SELECT public.health_acs_offline_lease()"),"42501","anon cannot obtain scope fingerprint");
 await actor(db,CA);

}
