// Synthetic phase 3 integration fixture: exact health migrations plus minimal
// stable lot contract; no cartography or production connections.
import {PGlite} from "@electric-sql/pglite";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import {initHealth,applyHealthPhase2,actor,TA,TB,HA,HB,AA,AB,CA,CB,OUT,MULTI,id} from "./fixtures-saude.mjs";
let passed=0;const pass=n=>{passed++;console.log("PASS",n);};
const db=new PGlite();
const one=async(q,p=[]) => (await db.query(q,p)).rows[0];
async function rejects(fn,code,n){await assert.rejects(fn,e=>{assert.equal(e.code,code,e.message);return true;});pass(n);}
const unit=(m,u)=>one("INSERT INTO public.health_establishments(id,municipality_id,name,establishment_type) VALUES($1,$2,'UBS','UBS') RETURNING id",[u,m]);
const team=(m,t,u)=>one("INSERT INTO public.health_teams(id,municipality_id,establishment_id,name,team_type) VALUES($1,$2,$3,'Equipe','ESF') RETURNING id",[t,m,u]);
const prof=(m,p,u)=>one("INSERT INTO public.health_professionals(id,municipality_id,user_id,full_name,professional_category) VALUES($1,$2,$3,'ACS','ACS') RETURNING id",[p,m,u]);
const area=(m,a,t,code)=>one("INSERT INTO public.health_microareas(id,municipality_id,team_id,code,name) VALUES($1,$2,$3,$4,'Área') RETURNING id",[a,m,t,code]);
const link=(o,l,a,v,j="Revisão sintética")=>one("SELECT public.health_review_lot_area($1,$2,$3,$4,$5) AS x",[o,l,a,v,j]);
const assign=(p,a,from="2026-01-01",until=null)=>one("SELECT public.health_acs_assign_area($1,$2,$3,$4) AS id",[p,a,from,until]);
const LA1=id(301),LA2=id(302),LB=id(303),a1=id(201),a2=id(202),b1=id(203),ua=id(101),ub=id(102),ta=id(103),tb=id(104),pa=id(105),pb=id(106);
try{
 await initHealth(db);await applyHealthPhase2(db);
 await db.exec(`CREATE TABLE public.municipal_lots(id uuid PRIMARY KEY,municipio_id uuid NOT NULL REFERENCES public.municipios,registry_code text,registration_status text,UNIQUE(municipio_id,id));
 INSERT INTO public.municipal_lots VALUES ('${LA1}','${TA}','A1','ATIVO'),('${LA2}','${TA}','A2','ATIVO'),('${LB}','${TB}','B1','ATIVO');
 CREATE FUNCTION territorio_previa.bloquear_reescrita_origem() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RAISE EXCEPTION 'imutável' USING ERRCODE='23514'; END$$;`);
 await db.exec(await fs.readFile(new URL("../../supabase/migrations/20261224135916_20261224020046_saude_microareas_lotes_acs.sql",import.meta.url),"utf8"));pass("migration compatible with scoped institutional schema");
 await actor(db,AA); await unit(HA,ua);await team(HA,ta,ua);await prof(HA,pa,3);await area(HA,a1,ta,"01");await area(HA,a2,ta,"02");
 await rejects(()=>area(HA,id(204),ta," 01 "),"23505","microarea code unique normalized per tenant");
 await actor(db,AB);await unit(HB,ub);await team(HB,tb,ub);await prof(HB,pb,4);await area(HB,b1,tb,"01");pass("other municipality may reuse code");
 await link(id(401),LB,b1,0);await assign(pb,b1);pass("other tenant independently manages lot and ACS");
 await actor(db,AA);
 const list=(await one("SELECT public.health_acs_admin_lots(0,100,null,null) AS x")).x;assert.equal(list.total,2);pass("manager list restricted to stable lots in canonical tenant");
 await rejects(()=>link(id(402),LB,a1,0),"42501","cross tenant lot refused");
 await rejects(()=>link(id(403),LA1,b1,0),"23514","cross tenant area refused");
 let r=(await link(id(404),LA1,a1,0)).x;assert.equal(r.version,1);pass("explicit lot assignment creates revision");
 assert.equal((await link(id(404),LA1,a1,0)).x.replay,true);pass("exact replay idempotent");
 await rejects(()=>link(id(404),LA1,a2,0),"23505","operation reused for different decision refused");
 await rejects(()=>link(id(405),LA1,a2,0),"40001","stale revision refused");
 await link(id(406),LA2,a2,0);pass("second lot in another area");
 await rejects(()=>db.query("UPDATE public.health_microareas SET active=false WHERE id=$1",[a1]),"23514","occupied area cannot silently deactivate");
 await rejects(()=>db.query("INSERT INTO public.health_professional_assignments(municipality_id,professional_id,establishment_id,team_id,role_id,valid_from) VALUES($1,$2,$3,$4,'ACS','2026-01-01')",[HA,pa,ua,ta]),"23514","explicit microarea required for new active ACS");
 const aa=(await assign(pa,a1)).id;pass("ACS assignment derives team and unit from microarea");
 await rejects(()=>assign(pa,a2),"23505","overlap across ACS microareas rejected");
 await actor(db,CA);
 assert.deepEqual((await db.query("SELECT id FROM public.health_microareas")).rows,[{id:a1}]);
 assert.deepEqual((await db.query("SELECT municipal_lot_id FROM public.health_microarea_lot_links")).rows,[{municipal_lot_id:LA1}]);pass("ACS only reads assigned area and stable lots");
 await rejects(()=>link(id(407),LA2,a1,1),"42501","ACS cannot manage lot membership");
 await rejects(()=>db.query("SELECT public.health_acs_admin_lots()"),"42501","ACS cannot enumerate manager inventory");
 await actor(db,CB);assert.deepEqual((await db.query("SELECT municipal_lot_id FROM public.health_microarea_lot_links")).rows,[{municipal_lot_id:LB}]);pass("other ACS isolation");
 await actor(db,AA);await link(id(408),LA1,a2,1);
 await actor(db,CA);assert.equal((await db.query("SELECT * FROM public.health_microarea_lot_links")).rows.length,0);pass("lot transfer revokes former area visibility");
 await actor(db,AA);await link(id(409),LA1,null,2);pass("unlink preserves versioned row");
 await actor(db,null,"owner");assert.equal((await one("SELECT count(*)::int n FROM territorio_previa.microarea_lote_revisoes WHERE municipal_lot_id=$1",[LA1])).n,3);pass("previous decisions retained");
 await rejects(()=>db.query("DELETE FROM public.health_microarea_lot_links WHERE municipal_lot_id=$1",[LA1]),"23514","projection not directly erased");
 await actor(db,AA);await db.query("UPDATE public.health_professional_assignments SET active=false,valid_until=CURRENT_DATE WHERE id=$1",[aa]);
 await actor(db,CA);assert.equal((await db.query("SELECT * FROM public.health_microareas")).rows.length,0);pass("closing assignment revokes access");
 await actor(db,OUT);assert.equal((await db.query("SELECT * FROM public.health_microarea_lot_links")).rows.length,0);pass("unassigned user cannot list links");
 await actor(db,AA);await assign(pa,a2,"2027-12-20");await actor(db,CA);assert.equal((await db.query("SELECT * FROM public.health_microareas")).rows.length,0);pass("future assignment does not grant present visibility");
}finally{await db.close();}
console.log("PASS_TOTAL",passed);
