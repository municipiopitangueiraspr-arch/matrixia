// Synthetic local schema extensions only. Historical delete_assignment body is
// loaded from the actual source, not replaced with a success mock.
import {readFile} from "node:fs/promises";
const dir=new URL("../../supabase/migrations/",import.meta.url);
export async function setupTransferFixture(db){
 const latest=await readFile(new URL("20261225122254_governanca_disponibilidade_modulos.sql",dir),"utf8");
 const functionStart=latest.indexOf("CREATE OR REPLACE FUNCTION public.municipal_governance_delete_assignment(");
 if(functionStart<0)throw new Error("Historical transfer dependency not found");
 const rest=latest.slice(functionStart),tag=rest.match(/\bAS\s+(\$[\w]*\$)/i)?.[1];
 if(!tag)throw new Error("Historical transfer dependency not parseable");
 const a=rest.indexOf(tag),b=rest.indexOf(tag,a+tag.length);
 await db.exec(rest.slice(0,b+tag.length)+";");
 // Only the audit-table shape used by actual historical reader; content is fictitious.
 await db.exec(`CREATE TABLE IF NOT EXISTS public.auditoria_eventos(
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,operacao text,ocorrido_em timestamptz,
  municipio_id uuid,ator_uuid uuid,entidade text,origem text,metadados jsonb,
  registro_anterior jsonb,registro_novo jsonb);
 ALTER TABLE public.municipal_secretariats ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true;
 INSERT INTO public.municipal_secretariats(id) VALUES('ssvs'),('outra') ON CONFLICT DO NOTHING;
 CREATE UNIQUE INDEX IF NOT EXISTS g03_fixture_unique_scope ON public.municipal_assignment_scopes(assignment_id,scope_type,scope_key);
 INSERT INTO public.municipal_user_assignments(id,user_id,org_unit_id,role_id,active,valid_from,valid_until) VALUES
 ('20000000-0000-4000-8000-000000000001',2,'outra','OPERATOR',true,current_date-3,NULL),
 ('20000000-0000-4000-8000-000000000002',2,'root','OPERATOR',true,current_date-10,NULL),
 ('20000000-0000-4000-8000-000000000003',8,'outra','OPERATOR',true,current_date-10,NULL)
 ON CONFLICT DO NOTHING;
 INSERT INTO public.municipal_assignment_modules(assignment_id,module_id) VALUES
 ('20000000-0000-4000-8000-000000000001','compras'),('20000000-0000-4000-8000-000000000002','compras'),('20000000-0000-4000-8000-000000000003','compras')
 ON CONFLICT DO NOTHING;
 INSERT INTO public.municipal_assignment_tasks(assignment_id,task_id,active,valid_from,valid_until) VALUES
 ('20000000-0000-4000-8000-000000000001','compras.consultar',true,current_date-3,NULL),
 ('20000000-0000-4000-8000-000000000002','compras.consultar',true,current_date-10,NULL) ON CONFLICT DO NOTHING;
 INSERT INTO public.municipal_assignment_scopes(assignment_id,scope_type,scope_key) VALUES
 ('20000000-0000-4000-8000-000000000001','ORG_UNIT','outra'),('20000000-0000-4000-8000-000000000002','MODULE','compras') ON CONFLICT DO NOTHING;
 `);
 await db.exec(await readFile(new URL("20261226222005_g03_transfer_access_audit.sql",dir),"utf8"));
}
