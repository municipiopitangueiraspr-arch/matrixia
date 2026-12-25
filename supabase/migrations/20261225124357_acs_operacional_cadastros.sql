-- Controlled deduplication: merge only unattached duplicate identity into
-- an existing canonical person. No operational/historical FK is reparented.
BEGIN;
CREATE FUNCTION app_private.acs_duplicate_has_history(p_id uuid)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE fk record;referenced boolean;
BEGIN
 -- Discover every actual FK referencing public.pessoas, except identity
 -- metadata and candidate evidence that the merge explicitly preserves.
 FOR fk IN SELECT n.nspname,c.relname,a.attname,f.conkey,f.confkey
 FROM pg_constraint f JOIN pg_class c ON c.oid=f.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 LEFT JOIN pg_attribute a ON a.attrelid=f.conrelid AND a.attnum=f.conkey[1]
 WHERE f.contype='f' AND f.confrelid='public.pessoas'::regclass
 AND NOT (n.nspname='public' AND c.relname IN('pessoa_identificadores','pessoa_duplicidade_candidatos'))
 LOOP
  IF cardinality(fk.conkey)<>1 OR cardinality(fk.confkey)<>1 THEN RETURN true;END IF;
  EXECUTE format('SELECT EXISTS(SELECT 1 FROM %I.%I WHERE %I=$1)',fk.nspname,fk.relname,fk.attname) INTO referenced USING p_id;
  IF referenced THEN RETURN true;END IF;
 END LOOP;
 RETURN EXISTS(SELECT 1 FROM app_private.acs_field_contacts WHERE pessoa_id=p_id OR (subject_type='PESSOA' AND subject_id=p_id))
 OR EXISTS(SELECT 1 FROM app_private.acs_field_tasks WHERE subject_type='PESSOA' AND subject_id=p_id)
 OR EXISTS(SELECT 1 FROM app_private.acs_esus_complements WHERE subject_type='PESSOA' AND subject_id=p_id)
 OR EXISTS(SELECT 1 FROM app_private.acs_contact_presence WHERE p_id=ANY(present_person_ids));
END$$;
REVOKE ALL ON FUNCTION app_private.acs_duplicate_has_history(uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.acs_duplicate_candidates(p_query text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid:=public.health_current_municipality_id(); q text:=lower(btrim(coalesce(p_query,''))); result jsonb;
BEGIN
 IF hm IS NULL OR NOT app_private.governance_health_clinical_manager() OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde autorizada necessária' USING ERRCODE='42501';END IF;
 IF length(q)<3 OR length(q)>160 THEN RAISE EXCEPTION 'Informe pelo menos três letras do nome' USING ERRCODE='22023';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.name,x.id,x.other_id),'[]') INTO result FROM (
 SELECT a.id,a.nome_completo name,a.data_nascimento birth,a.sexo_codigo sex,a.version,
 b.id other_id,b.nome_completo other_name,b.data_nascimento other_birth,b.sexo_codigo other_sex,b.version other_version,
 app_private.acs_duplicate_has_history(a.id) has_history,app_private.acs_duplicate_has_history(b.id) other_has_history,
 (SELECT array_agg(DISTINCT i.tipo ORDER BY i.tipo) FROM public.pessoa_identificadores i WHERE i.pessoa_id=a.id AND i.situacao='ativo') document_types,
 (SELECT array_agg(DISTINCT i.tipo ORDER BY i.tipo) FROM public.pessoa_identificadores i WHERE i.pessoa_id=b.id AND i.situacao='ativo') other_document_types
 FROM public.pessoas a JOIN public.pessoas b ON b.municipio_id=a.municipio_id AND b.id>a.id
 WHERE a.municipio_id=hm AND a.situacao_cadastral='ativa' AND b.situacao_cadastral='ativa'
 AND (strpos(lower(a.nome_completo),q)>0 OR strpos(lower(b.nome_completo),q)>0)
 AND ((lower(btrim(a.nome_completo))=lower(btrim(b.nome_completo)) AND a.data_nascimento=b.data_nascimento)
 OR EXISTS(SELECT 1 FROM public.pessoa_duplicidade_candidatos c WHERE (c.pessoa_id=a.id AND c.candidata_id=b.id) OR(c.pessoa_id=b.id AND c.candidata_id=a.id)))
 ORDER BY a.nome_completo,a.id,b.id LIMIT 50)x;
 RETURN result;
END$$;
CREATE FUNCTION public.health_acs_duplicate_candidates(p_query text) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.acs_duplicate_candidates(p_query)$$;
REVOKE ALL ON FUNCTION app_private.acs_duplicate_candidates(text),public.health_acs_duplicate_candidates(text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.acs_duplicate_candidates(text),public.health_acs_duplicate_candidates(text) TO authenticated;

CREATE TABLE app_private.acs_identity_merge_receipts(
 operation_id uuid NOT NULL,actor_uid uuid NOT NULL REFERENCES auth.users,municipality_id uuid NOT NULL REFERENCES public.municipalities,
 kept_id uuid NOT NULL,duplicate_id uuid NOT NULL,request jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(actor_uid,operation_id)
);
ALTER TABLE app_private.acs_identity_merge_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_identity_merge_receipts FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.acs_merge_unlinked_identity(p_operation uuid,p_kept uuid,p_duplicate uuid,p_kept_version int,p_duplicate_version int,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid:=public.health_current_municipality_id();a public.pessoas;b public.pessoas;old app_private.acs_identity_merge_receipts;req jsonb;snapshot jsonb;
BEGIN
 IF hm IS NULL OR NOT app_private.governance_health_clinical_manager() OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde autorizada necessária' USING ERRCODE='42501';END IF;
 IF p_operation IS NULL OR p_kept IS NULL OR p_duplicate IS NULL OR p_kept=p_duplicate OR p_kept_version IS NULL OR p_duplicate_version IS NULL OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 10 AND 1000 THEN RAISE EXCEPTION 'Informe identidades diferentes e justificativa de conferência' USING ERRCODE='22023';END IF;
 req:=jsonb_build_object('kept',p_kept,'duplicate',p_duplicate,'kept_version',p_kept_version,'duplicate_version',p_duplicate_version,'reason',btrim(p_reason));
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||p_operation::text,0));
 SELECT * INTO old FROM app_private.acs_identity_merge_receipts WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN IF old.request IS DISTINCT FROM req OR old.municipality_id<>hm THEN RAISE EXCEPTION 'Operação já utilizada' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',old.kept_id,'status','FUNDIDA'); END IF;
 PERFORM 1 FROM public.pessoas WHERE id IN(p_kept,p_duplicate) AND municipio_id=hm ORDER BY id FOR UPDATE;
 SELECT * INTO a FROM public.pessoas WHERE id=p_kept AND municipio_id=hm;
 SELECT * INTO b FROM public.pessoas WHERE id=p_duplicate AND municipio_id=hm;
 IF a.id IS NULL OR b.id IS NULL THEN RAISE EXCEPTION 'Identidades fora do município autorizado' USING ERRCODE='42501';END IF;
 IF a.version<>p_kept_version OR b.version<>p_duplicate_version OR a.situacao_cadastral<>'ativa' OR b.situacao_cadastral<>'ativa' THEN RAISE EXCEPTION 'Registros alterados; atualize a comparação' USING ERRCODE='40001';END IF;
 IF lower(btrim(a.nome_completo))<>lower(btrim(b.nome_completo)) OR a.data_nascimento<>b.data_nascimento OR a.sexo_codigo<>b.sexo_codigo THEN RAISE EXCEPTION 'Dados de identidade divergentes; corrija e confirme documentos antes de fundir' USING ERRCODE='23514';END IF;
 IF app_private.acs_duplicate_has_history(b.id) THEN RAISE EXCEPTION 'Duplicata possui histórico ou vínculos próprios; não é seguro fundir automaticamente' USING ERRCODE='23514';END IF;
 -- An identifier conflict means two potentially distinct people, not a merge.
 IF EXISTS(SELECT 1 FROM public.pessoa_identificadores x JOIN public.pessoa_identificadores y ON y.tipo=x.tipo AND y.situacao='ativo' AND y.pessoa_id=a.id WHERE x.pessoa_id=b.id AND x.situacao='ativo' AND x.valor_hash<>y.valor_hash)
 THEN RAISE EXCEPTION 'Documentos ativos conflitantes; revise antes de fundir' USING ERRCODE='23514';END IF;
 snapshot:=jsonb_build_object('mantida',to_jsonb(a),'duplicada',to_jsonb(b),'identificadores_duplicada',(SELECT coalesce(jsonb_agg(i),'[]') FROM public.pessoa_identificadores i WHERE i.pessoa_id=b.id));
 -- Transfer active identifiers without replacing existing fields or records;
 -- inactive identifiers remain historical on the duplicate.
 UPDATE public.pessoa_identificadores i SET pessoa_id=a.id,version=i.version+1,updated_at=now()
 WHERE i.pessoa_id=b.id AND i.situacao='ativo' AND NOT EXISTS(SELECT 1 FROM public.pessoa_identificadores j WHERE j.pessoa_id=a.id AND j.tipo=i.tipo AND j.valor_hash=i.valor_hash AND j.situacao='ativo');
 -- Exact active duplicates should normally be impossible due global unique
 -- hashes. If one survives, fail rather than leave a route to duplicate.
 IF EXISTS(SELECT 1 FROM public.pessoa_identificadores i WHERE i.pessoa_id=b.id AND i.situacao='ativo') THEN RAISE EXCEPTION 'Identificadores duplicados exigem reconciliação' USING ERRCODE='23514';END IF;
 UPDATE public.pessoas SET situacao_cadastral='duplicada',version=version+1,updated_at=now() WHERE id=b.id;
 UPDATE public.pessoas SET version=version+1,updated_at=now() WHERE id=a.id;
 INSERT INTO public.historico_deduplicacao_pessoa(pessoa_mantida_id,pessoa_fundida_id,motivo,evidencias,valores_anteriores,executada_por)
 VALUES(a.id,b.id,btrim(p_reason),jsonb_build_object('metodo','acs_merge_unlinked_identity','operation_id',p_operation),snapshot,auth.uid());
 UPDATE public.pessoa_duplicidade_candidatos SET status='fundida',analisada_por=auth.uid(),analisada_em=now() WHERE (pessoa_id=a.id AND candidata_id=b.id) OR(pessoa_id=b.id AND candidata_id=a.id);
 INSERT INTO app_private.acs_identity_merge_receipts(operation_id,actor_uid,municipality_id,kept_id,duplicate_id,request) VALUES(p_operation,auth.uid(),hm,a.id,b.id,req);
 INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,new_data)
 VALUES(hm,auth.uid(),'PESSOA',a.id,'FUSAO_CONTROLADA',jsonb_build_object('duplicada',b.id,'operation_id',p_operation));
 RETURN jsonb_build_object('id',a.id,'status','FUNDIDA');
END$$;
CREATE FUNCTION public.health_acs_merge_unlinked_identity(p_operation uuid,p_kept uuid,p_duplicate uuid,p_kept_version int,p_duplicate_version int,p_reason text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.acs_merge_unlinked_identity(p_operation,p_kept,p_duplicate,p_kept_version,p_duplicate_version,p_reason)$$;
REVOKE ALL ON FUNCTION app_private.acs_merge_unlinked_identity(uuid,uuid,uuid,int,int,text),public.health_acs_merge_unlinked_identity(uuid,uuid,uuid,int,int,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.acs_merge_unlinked_identity(uuid,uuid,uuid,int,int,text),public.health_acs_merge_unlinked_identity(uuid,uuid,uuid,int,int,text) TO authenticated;

-- A responsabilidade pode mudar sem simular saída de morador.
CREATE TABLE app_private.acs_family_responsibility_events(
 actor_uid uuid NOT NULL REFERENCES auth.users,operation_id uuid NOT NULL,
 municipality_id uuid NOT NULL REFERENCES public.municipalities,family_id uuid NOT NULL REFERENCES public.census_families(id),
 request jsonb NOT NULL,previous_members jsonb NOT NULL,new_members jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(actor_uid,operation_id)
);
ALTER TABLE app_private.acs_family_responsibility_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_family_responsibility_events FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.acs_change_family_responsibility(p_operation uuid,p_family uuid,p_expected int,p_relationships jsonb,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE f public.census_families;m public.census_family_members;old app_private.acs_family_responsibility_events;req jsonb;before_data jsonb;after_data jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.cadastro.familia_pessoa');
 IF p_operation IS NULL OR p_expected IS NULL OR jsonb_typeof(p_relationships) IS DISTINCT FROM 'object' OR length(btrim(coalesce(p_reason,''))) NOT BETWEEN 3 AND 1000
 THEN RAISE EXCEPTION 'Informe responsável, vínculos e justificativa' USING ERRCODE='22023'; END IF;
 f:=app_private.health_acs_family_context(p_family,true);
 req:=jsonb_build_object('family',p_family,'expected',p_expected,'relationships',p_relationships,'reason',btrim(p_reason));
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||p_operation::text,0));
 SELECT * INTO old FROM app_private.acs_family_responsibility_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN
 IF old.request IS DISTINCT FROM req OR old.municipality_id<>f.canonical_municipality_id THEN RAISE EXCEPTION 'Operação reutilizada' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',f.id,'status','EFETIVADO');END IF;
 IF f.version<>p_expected THEN RAISE EXCEPTION 'Família alterada; reabra a revisão' USING ERRCODE='40001';END IF;
 PERFORM 1 FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL ORDER BY id FOR UPDATE;
 IF (SELECT count(*) FROM jsonb_object_keys(p_relationships))<>(SELECT count(*) FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL)
 OR EXISTS(SELECT 1 FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL AND NOT(p_relationships?id::text))
 THEN RAISE EXCEPTION 'Composição alterada; confira todos os integrantes' USING ERRCODE='40001';END IF;
 IF (SELECT count(*) FROM jsonb_each_text(p_relationships) WHERE value='RESPONSIBLE')<>1
 OR EXISTS(SELECT 1 FROM jsonb_each_text(p_relationships) x WHERE x.value NOT IN('RESPONSIBLE','SPOUSE','CHILD','PARENT','MEMBER','OTHER') OR x.value IS NULL)
 THEN RAISE EXCEPTION 'Escolha um responsável e informe os demais parentescos' USING ERRCODE='23514';END IF;
 IF EXISTS(SELECT 1 FROM app_private.acs_member_movements WHERE source_family_id=f.id AND status='PENDENTE') OR EXISTS(SELECT 1 FROM app_private.acs_identity_reviews WHERE family_id=f.id AND status='PENDENTE')
 THEN RAISE EXCEPTION 'Há revisões pendentes desta família; conclua-as antes da mudança' USING ERRCODE='23514';END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]') INTO before_data FROM public.census_family_members x WHERE family_id=f.id AND valid_until IS NULL;
 -- End only changed relationships, then recreate after all closures, so
 -- there is never a second active responsible or duplicate active person.
 FOR m IN SELECT * FROM public.census_family_members WHERE family_id=f.id AND valid_until IS NULL AND relationship_code IS DISTINCT FROM(p_relationships->>id::text)
 LOOP PERFORM app_private.acs_close_member(m); END LOOP;
 FOR m IN SELECT * FROM public.census_family_members WHERE family_id=f.id AND p_relationships?id::text AND relationship_code IS DISTINCT FROM(p_relationships->>id::text)
 LOOP PERFORM app_private.acs_insert_member(f.id,m.pessoa_id,f.canonical_municipality_id,p_relationships->>m.id::text); END LOOP;
 UPDATE public.census_families SET version=version+1,updated_at=now() WHERE id=f.id;
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.id),'[]') INTO after_data FROM public.census_family_members x WHERE family_id=f.id AND valid_until IS NULL;
 INSERT INTO app_private.acs_family_responsibility_events(actor_uid,operation_id,municipality_id,family_id,request,previous_members,new_members) VALUES(auth.uid(),p_operation,f.canonical_municipality_id,f.id,req,before_data,after_data);
 INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,old_data,new_data)
 VALUES(f.canonical_municipality_id,auth.uid(),'FAMILIA',f.id,'RESPONSABILIDADE',jsonb_build_object('integrantes',before_data),jsonb_build_object('integrantes',after_data,'motivo',btrim(p_reason),'operation_id',p_operation));
 RETURN jsonb_build_object('id',f.id,'status','EFETIVADO');
END$$;
CREATE FUNCTION public.health_acs_change_family_responsibility(p_operation uuid,p_family uuid,p_expected int,p_relationships jsonb,p_reason text)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.acs_change_family_responsibility(p_operation,p_family,p_expected,p_relationships,p_reason)$$;
REVOKE ALL ON FUNCTION app_private.acs_change_family_responsibility(uuid,uuid,int,jsonb,text),public.health_acs_change_family_responsibility(uuid,uuid,int,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.acs_change_family_responsibility(uuid,uuid,int,jsonb,text),public.health_acs_change_family_responsibility(uuid,uuid,int,jsonb,text) TO authenticated;
COMMIT;
