-- Consolidate compatible historical duplicates without rewriting evidence.
-- A source must have no active family membership, unresolved work or
-- references outside the explicitly understood ACS legacy history.
BEGIN;
CREATE TABLE app_private.acs_identity_history_aliases(
 source_id uuid PRIMARY KEY REFERENCES public.pessoas(id),
 canonical_id uuid NOT NULL REFERENCES public.pessoas(id),
 municipality_id uuid NOT NULL REFERENCES public.municipalities(id),
 actor_uid uuid NOT NULL REFERENCES auth.users(id),operation_id uuid NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK(source_id<>canonical_id),UNIQUE(actor_uid,operation_id)
);
CREATE INDEX acs_history_alias_canonical ON app_private.acs_identity_history_aliases(municipality_id,canonical_id);
ALTER TABLE app_private.acs_identity_history_aliases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON app_private.acs_identity_history_aliases FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.acs_identity_merge_blockers(p_kept uuid,p_source uuid,p_municipality uuid)
RETURNS text[] LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE blockers text[]:=ARRAY[]::text[];fk record;referenced boolean;a public.pessoas;b public.pessoas;
BEGIN
 SELECT * INTO a FROM public.pessoas WHERE id=p_kept AND municipio_id=p_municipality;
 SELECT * INTO b FROM public.pessoas WHERE id=p_source AND municipio_id=p_municipality;
 IF a.id IS NULL OR b.id IS NULL OR a.id=b.id OR a.situacao_cadastral<>'ativa' OR b.situacao_cadastral<>'ativa' THEN
  RETURN ARRAY['IDENTIDADE_INDISPONIVEL'];END IF;
 IF lower(btrim(a.nome_completo)) IS DISTINCT FROM lower(btrim(b.nome_completo)) OR a.data_nascimento IS DISTINCT FROM b.data_nascimento OR a.sexo_codigo IS DISTINCT FROM b.sexo_codigo
 THEN blockers:=array_append(blockers,'DADOS_DIVERGENTES');END IF;
 IF EXISTS(SELECT 1 FROM public.pessoa_identificadores x JOIN public.pessoa_identificadores y ON y.tipo=x.tipo AND y.situacao='ativo' AND y.pessoa_id=a.id
 WHERE x.pessoa_id=b.id AND x.situacao='ativo' AND x.valor_hash<>y.valor_hash) THEN blockers:=array_append(blockers,'DOCUMENTOS_CONFLITANTES');END IF;
 IF EXISTS(SELECT 1 FROM public.census_family_members m WHERE m.pessoa_id=b.id AND m.valid_until IS NULL)
 THEN blockers:=array_append(blockers,'VINCULO_FAMILIAR_ATIVO');END IF;
 IF EXISTS(SELECT 1 FROM public.census_family_members m WHERE m.pessoa_id=b.id AND m.canonical_municipality_id IS DISTINCT FROM p_municipality)
 THEN blockers:=array_append(blockers,'HISTORICO_FORA_ESCOPO');END IF;
 -- All other FK references are deliberately rejected, even if they look
 -- historical: other modules have no agreed alias policy.
 FOR fk IN SELECT n.nspname,c.relname,att.attname,f.conkey,f.confkey
 FROM pg_constraint f JOIN pg_class c ON c.oid=f.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 LEFT JOIN pg_attribute att ON att.attrelid=f.conrelid AND att.attnum=f.conkey[1]
 WHERE f.contype='f' AND f.confrelid='public.pessoas'::regclass
 AND NOT(n.nspname='public' AND c.relname IN('pessoa_identificadores','pessoa_duplicidade_candidatos','census_family_members'))
 LOOP
  IF cardinality(fk.conkey)<>1 OR cardinality(fk.confkey)<>1 THEN blockers:=array_append(blockers,'REFERENCIA_SEM_POLITICA');EXIT;END IF;
  EXECUTE format('SELECT EXISTS(SELECT 1 FROM %I.%I WHERE %I=$1)',fk.nspname,fk.relname,fk.attname) INTO referenced USING b.id;
  IF referenced THEN blockers:=array_append(blockers,'REFERENCIA_SEM_POLITICA');EXIT;END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM app_private.acs_field_tasks t WHERE t.subject_type='PESSOA' AND t.subject_id=b.id AND t.status='ABERTA')
 THEN blockers:=array_append(blockers,'TAREFA_ABERTA');END IF;
 IF EXISTS(SELECT 1 FROM app_private.acs_esus_complements e WHERE e.subject_type='PESSOA' AND e.subject_id=b.id)
 THEN blockers:=array_append(blockers,'COMPLEMENTO_PENDENTE_REVISAO');END IF;
 IF EXISTS(SELECT 1 FROM app_private.acs_member_movements e JOIN public.census_family_members m ON m.id=e.member_id WHERE m.pessoa_id=b.id AND e.status='PENDENTE')
 OR EXISTS(SELECT 1 FROM app_private.acs_field_drafts d JOIN public.census_family_members m ON m.id=d.member_id WHERE m.pessoa_id=b.id AND d.status='RASCUNHO' AND d.expires_at>now())
 THEN blockers:=array_append(blockers,'REVISAO_OU_RASCUNHO_PENDENTE');END IF;
 IF EXISTS(SELECT 1 FROM app_private.acs_field_contacts e WHERE (e.pessoa_id=b.id OR (e.subject_type='PESSOA' AND e.subject_id=b.id)) AND e.municipality_id IS DISTINCT FROM p_municipality)
 OR EXISTS(SELECT 1 FROM app_private.acs_field_tasks t WHERE t.subject_type='PESSOA' AND t.subject_id=b.id AND t.municipality_id IS DISTINCT FROM p_municipality)
 OR EXISTS(SELECT 1 FROM app_private.acs_contact_presence cp JOIN app_private.acs_field_contacts e ON e.id=cp.contact_id WHERE b.id=ANY(cp.present_person_ids) AND e.municipality_id IS DISTINCT FROM p_municipality)
 THEN blockers:=array_append(blockers,'HISTORICO_FORA_ESCOPO');END IF;
 IF app_private.acs_duplicate_has_history(b.id) AND NOT EXISTS(SELECT 1 FROM public.census_family_members m WHERE m.pessoa_id=a.id AND m.canonical_municipality_id=p_municipality AND m.valid_until IS NULL)
 THEN blockers:=array_append(blockers,'CANONICA_SEM_VINCULO_ATUAL');END IF;
 RETURN ARRAY(SELECT DISTINCT x FROM unnest(blockers) x ORDER BY x);
END$$;
REVOKE ALL ON FUNCTION app_private.acs_identity_merge_blockers(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION app_private.health_acs_merge_diagnosis(p_kept uuid,p_duplicate uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid:=public.health_current_municipality_id();b text[];
BEGIN
 IF hm IS NULL OR NOT app_private.governance_health_clinical_manager() OR NOT app_private.health_catalog_scope(hm) THEN RAISE EXCEPTION 'Gestão de Saúde autorizada necessária' USING ERRCODE='42501';END IF;
 IF NOT EXISTS(SELECT 1 FROM public.pessoas WHERE id=p_kept AND municipio_id=hm) OR NOT EXISTS(SELECT 1 FROM public.pessoas WHERE id=p_duplicate AND municipio_id=hm)
 THEN RAISE EXCEPTION 'Identidades fora do município autorizado' USING ERRCODE='42501';END IF;
 b:=app_private.acs_identity_merge_blockers(p_kept,p_duplicate,hm);
 RETURN jsonb_build_object('eligible',cardinality(b)=0,'blockers',to_jsonb(b),'historical',app_private.acs_duplicate_has_history(p_duplicate));
END$$;
CREATE FUNCTION public.health_acs_merge_diagnosis(p_kept uuid,p_duplicate uuid)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_merge_diagnosis(p_kept,p_duplicate)$$;
REVOKE ALL ON FUNCTION app_private.health_acs_merge_diagnosis(uuid,uuid),public.health_acs_merge_diagnosis(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_merge_diagnosis(uuid,uuid),public.health_acs_merge_diagnosis(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION app_private.acs_merge_unlinked_identity(p_operation uuid,p_kept uuid,p_duplicate uuid,p_kept_version int,p_duplicate_version int,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE hm uuid:=public.health_current_municipality_id();a public.pessoas;b public.pessoas;old app_private.acs_identity_merge_receipts;req jsonb;snapshot jsonb;blockers text[];historical boolean;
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
 historical:=app_private.acs_duplicate_has_history(b.id);
 blockers:=app_private.acs_identity_merge_blockers(a.id,b.id,hm);
 IF cardinality(blockers)>0 THEN RAISE EXCEPTION 'Consolidação bloqueada: revise o diagnóstico institucional' USING ERRCODE='23514',DETAIL=array_to_string(blockers,',');END IF;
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
 VALUES(a.id,b.id,btrim(p_reason),jsonb_build_object('metodo',CASE WHEN historical THEN 'acs_merge_historical_identity' ELSE 'acs_merge_unlinked_identity' END,'operation_id',p_operation),snapshot,auth.uid());
 IF historical THEN
 INSERT INTO app_private.acs_identity_history_aliases(source_id,canonical_id,municipality_id,actor_uid,operation_id) VALUES(b.id,a.id,hm,auth.uid(),p_operation);
 END IF;
 UPDATE public.pessoa_duplicidade_candidatos SET status='fundida',analisada_por=auth.uid(),analisada_em=now() WHERE (pessoa_id=a.id AND candidata_id=b.id) OR(pessoa_id=b.id AND candidata_id=a.id);
 INSERT INTO app_private.acs_identity_merge_receipts(operation_id,actor_uid,municipality_id,kept_id,duplicate_id,request) VALUES(p_operation,auth.uid(),hm,a.id,b.id,req);
 INSERT INTO app_private.acs_registration_audit(municipality_id,actor_uid,entity_type,entity_id,action,new_data)
 VALUES(hm,auth.uid(),'PESSOA',a.id,'FUSAO_CONTROLADA',jsonb_build_object('duplicada',b.id,'operation_id',p_operation));
 RETURN jsonb_build_object('id',a.id,'status','FUNDIDA');
END$$;

CREATE OR REPLACE FUNCTION app_private.health_acs_contact_history(p_kind text,p_subject uuid,p_offset integer DEFAULT 0)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb;r jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.visita.consultar','acs.visita.corrigir'); IF p_offset IS NULL OR p_offset<0 THEN RAISE EXCEPTION 'Página inválida.' USING ERRCODE='22023';END IF;  s:=app_private.acs_contact_subject(p_kind,p_subject);
 SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.contact_date DESC,x.created_at DESC,x.id),'[]') INTO r FROM(
 SELECT e.id,e.contact_date,e.contact_time,e.mode,e.outcome,e.reason_codes,e.report_source,e.report,e.guidance,e.notes,e.version,e.export_status,e.created_at,(SELECT cardinality(cp.present_person_ids) FROM app_private.acs_contact_presence cp WHERE cp.contact_id=e.id) AS present_count,(e.actor_uid=auth.uid() AND e.subject_id=p_subject) AS can_correct,(e.subject_id<>p_subject) AS historical_alias
 FROM app_private.acs_field_contacts e WHERE e.municipality_id=(s->>'municipality_id')::uuid AND e.subject_type=p_kind AND (e.subject_id=p_subject OR (p_kind='PESSOA' AND EXISTS(
 SELECT 1 FROM app_private.acs_identity_history_aliases a WHERE a.source_id=e.subject_id AND a.canonical_id=p_subject AND a.municipality_id=e.municipality_id
 ))) ORDER BY e.contact_date DESC,e.created_at DESC,e.id LIMIT 101 OFFSET p_offset)x;RETURN r;
END$$;
COMMIT;
