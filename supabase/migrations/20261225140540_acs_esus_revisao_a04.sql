-- Local reference alignment only; no LEDI codes or official transmission.
BEGIN;
ALTER TABLE app_private.acs_esus_questions ADD COLUMN required_for_reference boolean NOT NULL DEFAULT false;
ALTER TABLE app_private.acs_esus_complement_events ADD COLUMN catalog_revision integer NOT NULL DEFAULT 1, ADD COLUMN missing_required text[];
INSERT INTO app_private.acs_esus_questions(subject_type,block,revision,step,key,prompt,kind,options,parent_key,parent_value,required_for_reference)
 SELECT subject_type,block,2,step,key,prompt,kind,options,parent_key,parent_value,
 key IN ('tipo_logradouro','raca_cor','mae_desconhecida','pai_desconhecido','nome_pai','nacionalidade','nascimento_municipio_uf','pais_nascimento','entrada_brasil','naturalizacao_data','naturalizacao_portaria','escola','informar_orientacao','orientacao_sexual','informar_genero','identidade_genero','deficiencia','situacao_rua','etnia')
 FROM app_private.acs_esus_questions WHERE revision=1;
UPDATE app_private.acs_esus_questions SET kind='SELECT',options='["CASA", "APARTAMENTO", "COMODO", "OUTRO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb WHERE revision=2 AND subject_type='DOMICILIO' AND block='MORADIA' AND key='tipo_domicilio';
UPDATE app_private.acs_esus_questions SET kind='SELECT',options='["PROPRIETARIO", "PARCEIRO_MEEIRO", "ASSENTADO", "POSSEIRO", "ARRENDATARIO", "COMODATARIO", "BANCO_DA_TERRA", "NAO_SE_APLICA", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb WHERE revision=2 AND subject_type='DOMICILIO' AND block='MORADIA' AND key='posse_terra';
UPDATE app_private.acs_esus_questions SET kind='SELECT',options='["EMPREGADOR", "ASSALARIADO_COM_CARTEIRA", "ASSALARIADO_SEM_CARTEIRA", "AUTONOMO_COM_PREVIDENCIA", "AUTONOMO_SEM_PREVIDENCIA", "APOSENTADO_PENSIONISTA", "DESEMPREGADO", "NAO_TRABALHA", "SERVIDOR_PUBLICO_MILITAR", "OUTRO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb WHERE revision=2 AND subject_type='PESSOA' AND block='SOCIAL' AND key='situacao_trabalho';
UPDATE app_private.acs_esus_questions SET kind='SELECT',options='["HETEROSSEXUAL", "GAY", "LESBICA", "BISSEXUAL", "ASSEXUAL", "PANSEXUAL", "OUTRA", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb WHERE revision=2 AND subject_type='PESSOA' AND block='SOCIAL' AND key='orientacao_sexual';
UPDATE app_private.acs_esus_questions SET kind='SELECT',options='["HOMEM_CISGENERO", "MULHER_CISGENERO", "HOMEM_TRANSGENERO", "MULHER_TRANSGENERO", "TRAVESTI", "NAO_BINARIO", "OUTRA", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb WHERE revision=2 AND subject_type='PESSOA' AND block='SOCIAL' AND key='identidade_genero';
UPDATE app_private.acs_esus_questions SET kind='SELECT',options='["MENOS_DE_6_MESES", "6_A_12_MESES", "1_A_5_ANOS", "MAIS_DE_5_ANOS", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb WHERE revision=2 AND subject_type='PESSOA' AND block='VULNERABILIDADE' AND key='tempo_rua';
UPDATE app_private.acs_esus_questions SET kind='SELECT',options='["UMA", "DUAS_OU_TRES", "MAIS_DE_TRES", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb WHERE revision=2 AND subject_type='PESSOA' AND block='VULNERABILIDADE' AND key='refeicoes';
UPDATE app_private.acs_esus_questions SET kind='SELECT',options='["CRECHE","PRE_ESCOLA","CLASSE_ALFABETIZACAO","FUNDAMENTAL_1_A_4","FUNDAMENTAL_5_A_8","FUNDAMENTAL_COMPLETO","FUNDAMENTAL_ESPECIAL","FUNDAMENTAL_EJA_INICIAL","FUNDAMENTAL_EJA_FINAL","MEDIO","MEDIO_ESPECIAL","MEDIO_EJA","SUPERIOR_OU_POS","ALFABETIZACAO_ADULTOS","NENHUM","NAO_SABE","PREFERE_NAO_INFORMAR"]'::jsonb WHERE revision=2 AND subject_type='PESSOA' AND block='SOCIAL' AND key='escolaridade';
UPDATE app_private.acs_esus_questions SET kind='SELECT',options='["SEM_RENDA","UM_QUARTO","MEIO","UM","DOIS","TRES","QUATRO_OU_MAIS","NAO_SABE","PREFERE_NAO_INFORMAR"]'::jsonb,prompt='Qual categoria de renda familiar em salários mínimos a família informa?' WHERE revision=2 AND subject_type='FAMILIA' AND block='FAMILIA' AND key='renda_familiar';
INSERT INTO app_private.acs_esus_questions(subject_type,block,revision,step,key,prompt,kind,options,parent_key,parent_value,required_for_reference) VALUES
('DOMICILIO','MORADIA',2,17,'situacao_posse','Qual a situação de posse ou moradia informada?','SELECT','["PROPRIO", "FINANCIADO", "ALUGADO", "ARRENDADO", "CEDIDO", "OCUPACAO", "SITUACAO_RUA", "OUTRA", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,NULL,NULL,TRUE),
('DOMICILIO','MORADIA',2,18,'localizacao','A localização informada é urbana ou rural?','SELECT','["URBANA", "RURAL", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,NULL,NULL,TRUE),
('DOMICILIO','MORADIA',2,19,'paredes_detalhe','Qual material predomina na parede externa?','SELECT','["ALVENARIA_COM_REVESTIMENTO", "ALVENARIA_SEM_REVESTIMENTO", "TAIPA_COM_REVESTIMENTO", "TAIPA_SEM_REVESTIMENTO", "MADEIRA_APARELHADA", "PALHA", "MATERIAL_APROVEITADO", "OUTRO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,NULL,NULL,FALSE),
('DOMICILIO','MORADIA',2,20,'escoamento_detalhe','Qual é o destino do escoamento do sanitário?','SELECT','["REDE_COLETORA", "FOSSA_SEPTICA", "FOSSA_RUDIMENTAR", "RIO_LAGO_MAR", "CEU_ABERTO", "OUTRO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,NULL,NULL,FALSE),
('PESSOA','SOCIAL',2,19,'parentesco_detalhe','Se não for responsável familiar, qual é seu parentesco?','SELECT','["CONJUGE_COMPANHEIRO", "FILHO", "ENTEADO", "NETO_BISNETO", "PAI_MAE", "SOGRO", "IRMAO", "GENRO_NORA", "OUTRO_PARENTE", "NAO_PARENTE", "NAO_SE_APLICA", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,NULL,NULL,FALSE),
('PESSOA','VULNERABILIDADE',2,10,'possui_referencia_familiar','Possui referência de família?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'situacao_rua','SIM',FALSE),
('PESSOA','VULNERABILIDADE',2,11,'acompanhado_instituicao','Recebe acompanhamento de outra instituição?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'situacao_rua','SIM',FALSE),
('PESSOA','VULNERABILIDADE',2,12,'parentesco_visita','Qual o parentesco da pessoa que visita?','TEXT',NULL,'visita_familiar','SIM',FALSE),
('PESSOA','VULNERABILIDADE',2,13,'acesso_higiene','Tem acesso à higiene pessoal?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'situacao_rua','SIM',FALSE),
('DOMICILIO','MORADIA',2,21,'animal_gato','Há gatos?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'animais','SIM',FALSE),
('DOMICILIO','MORADIA',2,22,'animal_cachorro','Há cães?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'animais','SIM',FALSE),
('DOMICILIO','MORADIA',2,23,'animal_passaro','Há pássaros?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'animais','SIM',FALSE),
('DOMICILIO','MORADIA',2,24,'animal_outro','Há outros animais?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'animais','SIM',FALSE),
('PESSOA','SOCIAL',2,20,'def_auditiva','Relata deficiência auditiva?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'deficiencia','SIM',FALSE),
('PESSOA','SOCIAL',2,21,'def_intelectual','Relata deficiência intelectual ou cognitiva?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'deficiencia','SIM',FALSE),
('PESSOA','SOCIAL',2,22,'def_visual','Relata deficiência visual?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'deficiencia','SIM',FALSE),
('PESSOA','SOCIAL',2,23,'def_fisica','Relata deficiência física?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'deficiencia','SIM',FALSE),
('PESSOA','SOCIAL',2,24,'def_outra','Relata outra deficiência?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'deficiencia','SIM',FALSE),
('PESSOA','SAUDE_RELATADA',2,31,'cardiaca_insuficiencia','Relata insuficiência cardíaca?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'coracao','SIM',FALSE),
('PESSOA','SAUDE_RELATADA',2,32,'cardiaca_outra','Relata outra condição cardíaca?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'coracao','SIM',FALSE),
('PESSOA','SAUDE_RELATADA',2,33,'renal_insuficiencia','Relata insuficiência renal?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'rim','SIM',FALSE),
('PESSOA','SAUDE_RELATADA',2,34,'renal_outra','Relata outra condição renal?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'rim','SIM',FALSE),
('PESSOA','SAUDE_RELATADA',2,35,'resp_asma','Relata asma?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'pulmao','SIM',FALSE),
('PESSOA','SAUDE_RELATADA',2,36,'resp_dpoc','Relata DPOC ou enfisema?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'pulmao','SIM',FALSE),
('PESSOA','SAUDE_RELATADA',2,37,'resp_outra','Relata outra condição respiratória?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'pulmao','SIM',FALSE),
('PESSOA','VULNERABILIDADE',2,14,'higiene_banho','Tem acesso a banho?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'acesso_higiene','SIM',FALSE),
('PESSOA','VULNERABILIDADE',2,15,'higiene_sanitario','Tem acesso a sanitário?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'acesso_higiene','SIM',FALSE),
('PESSOA','VULNERABILIDADE',2,16,'higiene_bucal','Tem acesso à higiene bucal?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'acesso_higiene','SIM',FALSE),
('PESSOA','VULNERABILIDADE',2,17,'higiene_outra','Tem acesso a outra forma de higiene?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]'::jsonb,'acesso_higiene','SIM',FALSE);
INSERT INTO app_private.acs_esus_questions(subject_type,block,revision,step,key,prompt,kind,options,parent_key,parent_value,required_for_reference) VALUES
 ('PESSOA','VULNERABILIDADE',2,18,'alimento_restaurante_popular','Obtém alimentação em restaurante popular?','SELECT','["SIM","NAO","NAO_SABE","PREFERE_NAO_INFORMAR"]','situacao_rua','SIM',false),
 ('PESSOA','VULNERABILIDADE',2,19,'alimento_doacao_restaurante','Obtém alimentos doados por restaurante?','SELECT','["SIM","NAO","NAO_SABE","PREFERE_NAO_INFORMAR"]','situacao_rua','SIM',false),
 ('PESSOA','VULNERABILIDADE',2,20,'alimento_doacao_grupo','Obtém alimentos de grupo religioso?','SELECT','["SIM","NAO","NAO_SABE","PREFERE_NAO_INFORMAR"]','situacao_rua','SIM',false),
 ('PESSOA','VULNERABILIDADE',2,21,'alimento_doacao_popular','Obtém alimentação por doação de pessoas?','SELECT','["SIM","NAO","NAO_SABE","PREFERE_NAO_INFORMAR"]','situacao_rua','SIM',false),
 ('PESSOA','VULNERABILIDADE',2,22,'alimento_outra_origem','Obtém alimentação de outra fonte?','SELECT','["SIM","NAO","NAO_SABE","PREFERE_NAO_INFORMAR"]','situacao_rua','SIM',false);
CREATE OR REPLACE FUNCTION app_private.health_acs_esus_read(p_subject_type text,p_subject uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb:=app_private.acs_contact_subject(p_subject_type,p_subject);m uuid:=(s->>'municipality_id')::uuid;
BEGIN
 PERFORM app_private.governance_acs_require('acs.esus.complementar');
 IF p_subject_type NOT IN('DOMICILIO','FAMILIA','PESSOA') THEN RAISE EXCEPTION 'Cadastro indisponível.' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('questions',(SELECT jsonb_agg(to_jsonb(q) ORDER BY q.block,q.step) FROM app_private.acs_esus_questions q WHERE q.subject_type=p_subject_type AND q.revision=2),
 'blocks',(SELECT coalesce(jsonb_agg(jsonb_build_object('block',c.block,'version',c.version,'revision',c.revision,'answers',c.answers,'updated_at',c.updated_at)),'[]') FROM app_private.acs_esus_complements c WHERE c.municipality_id=m AND c.subject_type=p_subject_type AND c.subject_id=p_subject));
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_esus_save(p_operation uuid,p_subject_type text,p_subject uuid,p_block text,p_revision integer,p_expected integer,p_answers jsonb,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb:=app_private.acs_contact_subject(p_subject_type,p_subject);m uuid:=(s->>'municipality_id')::uuid;c app_private.acs_esus_complements;e app_private.acs_esus_complement_events;q app_private.acs_esus_questions;k text;v text;visible boolean;missing text[]:=ARRAY[]::text[];
BEGIN
 PERFORM app_private.governance_acs_require('acs.esus.complementar');
 IF p_operation IS NULL OR p_subject_type NOT IN('DOMICILIO','FAMILIA','PESSOA') OR jsonb_typeof(p_answers) IS DISTINCT FROM 'object' OR octet_length(p_answers::text)>32768 OR length(coalesce(btrim(p_reason),'')) NOT BETWEEN 3 AND 500 OR NOT EXISTS(SELECT 1 FROM app_private.acs_esus_questions WHERE subject_type=p_subject_type AND block=p_block AND revision=p_revision) THEN RAISE EXCEPTION 'Complemento inválido.' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(m::text||p_subject_type||p_subject::text||p_block,0));
 SELECT * INTO e FROM app_private.acs_esus_complement_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN SELECT * INTO c FROM app_private.acs_esus_complements WHERE id=e.complement_id AND municipality_id=m AND subject_type=p_subject_type AND subject_id=p_subject AND block=p_block;
 IF NOT FOUND OR e.catalog_revision<>p_revision OR e.answers IS DISTINCT FROM p_answers OR e.reason IS DISTINCT FROM btrim(p_reason) THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',c.id,'version',e.version);END IF;
 IF p_revision IS DISTINCT FROM 2 THEN RAISE EXCEPTION 'Catálogo atualizado. Revise o complemento na versão atual.' USING ERRCODE='40001';END IF;
 FOR k IN SELECT jsonb_object_keys(p_answers) LOOP
 SELECT * INTO q FROM app_private.acs_esus_questions WHERE subject_type=p_subject_type AND block=p_block AND revision=p_revision AND key=k;
 IF NOT FOUND THEN RAISE EXCEPTION 'Campo não previsto.' USING ERRCODE='22023';END IF;
 END LOOP;
 FOR q IN SELECT * FROM app_private.acs_esus_questions WHERE subject_type=p_subject_type AND block=p_block AND revision=p_revision ORDER BY step LOOP
 visible:=q.parent_key IS NULL OR coalesce(p_answers->>q.parent_key=q.parent_value,false);
 IF NOT visible THEN IF p_answers ? q.key THEN RAISE EXCEPTION 'Resposta fora da condição.' USING ERRCODE='22023';END IF;CONTINUE;END IF;
 IF NOT(p_answers ? q.key) THEN RAISE EXCEPTION 'Responda ou indique que não foi informado.' USING ERRCODE='22023';END IF;
 IF q.required_for_reference AND (jsonb_typeof(p_answers->q.key)='null' OR p_answers->>q.key IN ('NAO_SABE','PREFERE_NAO_INFORMAR','NAO_INFORMADO')) THEN missing:=array_append(missing,q.key);END IF;
 IF jsonb_typeof(p_answers->q.key)='null' THEN CONTINUE;END IF;
 IF jsonb_typeof(p_answers->q.key)<>'string' THEN RAISE EXCEPTION 'Resposta inválida.' USING ERRCODE='22023';END IF;
 v:=p_answers->>q.key;
 IF length(btrim(v)) NOT BETWEEN 1 AND 500 OR(q.kind='SELECT' AND NOT(q.options ? v)) OR(q.kind='INTEGER' AND v!~'^[0-9]{1,4}$') OR(q.kind='DATE' AND(v!~'^\d{4}-\d{2}-\d{2}$' OR v::date>app_private.health_catalog_today(m))) THEN RAISE EXCEPTION 'Resposta inválida.' USING ERRCODE='22023';END IF;
  IF q.key IN ('telefone_residencia','telefone_contato','celular') AND translate(v,' ()-+','') !~ '^[0-9]{10,13}$' THEN RAISE EXCEPTION 'Informe telefone válido ou não informado.' USING ERRCODE='22023';END IF;
  IF q.key='nis' AND v !~ '^[0-9]{11}$' THEN RAISE EXCEPTION 'Informe 11 dígitos do NIS ou não informado.' USING ERRCODE='22023';END IF;
  IF q.key='email' AND v !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN RAISE EXCEPTION 'Informe e-mail válido ou não informado.' USING ERRCODE='22023';END IF;
 END LOOP;
 SELECT * INTO c FROM app_private.acs_esus_complements WHERE municipality_id=m AND subject_type=p_subject_type AND subject_id=p_subject AND block=p_block FOR UPDATE;
 IF NOT FOUND THEN IF p_expected IS NOT NULL THEN RAISE EXCEPTION 'Complemento alterado.' USING ERRCODE='40001';END IF;
 INSERT INTO app_private.acs_esus_complements(municipality_id,subject_type,subject_id,block,revision,answers,actor_uid,assignment_id) VALUES(m,p_subject_type,p_subject,p_block,p_revision,p_answers,auth.uid(),(s->>'assignment_id')::uuid) RETURNING * INTO c;
 ELSE IF c.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Complemento alterado.' USING ERRCODE='40001';END IF;
 UPDATE app_private.acs_esus_complements SET revision=p_revision,answers=p_answers,version=version+1,actor_uid=auth.uid(),assignment_id=(s->>'assignment_id')::uuid,updated_at=now() WHERE id=c.id RETURNING * INTO c;END IF;
 INSERT INTO app_private.acs_esus_complement_events(complement_id,version,operation_id,actor_uid,assignment_id,answers,reason,catalog_revision,missing_required) VALUES(c.id,c.version,p_operation,auth.uid(),c.assignment_id,p_answers,btrim(p_reason),p_revision,missing);
 INSERT INTO app_private.acs_esus_preparation(municipality_id,instrument,source_type,source_id,source_version,header,local_status,local_contract_revision)
 VALUES(m,CASE WHEN p_subject_type='PESSOA' THEN 'MICI' ELSE 'MICDT' END,'COMPLEMENTO',c.id,c.version,app_private.acs_esus_context_header(m,c.assignment_id,app_private.health_catalog_today(m)),'BLOQUEADO_LAYOUT',2);
 RETURN jsonb_build_object('id',c.id,'version',c.version);
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_offline_esus_catalog()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE result jsonb;
BEGIN
 PERFORM app_private.governance_acs_require('acs.esus.complementar');
 PERFORM 1 FROM app_private.health_acs_field_context();
 SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.subject_type,q.block,q.step),'[]'::jsonb) INTO result
 FROM app_private.acs_esus_questions q WHERE q.revision=2;
 RETURN result;
END $$;
-- New locally named reasons distinguish ACS activities already in scope.
INSERT INTO app_private.acs_contact_reasons(code,label,subjects,revision) VALUES
 ('BUSCA_CONSULTA','Busca ativa — consulta',ARRAY['PESSOA'],2),
 ('BUSCA_EXAME','Busca ativa — exame',ARRAY['PESSOA'],2),
 ('BUSCA_VACINA','Busca ativa — vacinação',ARRAY['PESSOA'],2),
 ('BUSCA_BOLSA_FAMILIA','Busca ativa — condicionalidades do Bolsa Família',ARRAY['PESSOA'],2),
 ('EGRESSO_INTERNACAO','Acompanhamento após internação',ARRAY['PESSOA'],2),
 ('CONVITE_ACOES','Convite para ação coletiva em saúde',ARRAY['PESSOA','FAMILIA','DOMICILIO'],2);
CREATE FUNCTION app_private.acs_mark_contact_reason_revision() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
BEGIN
 SELECT greatest(1,coalesce(max(revision),1)) INTO NEW.reason_revision FROM app_private.acs_contact_reasons WHERE code=ANY(NEW.reason_codes);
 RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_mark_contact_reason_revision() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER acs_mark_contact_reason_revision BEFORE INSERT OR UPDATE OF reason_codes ON app_private.acs_field_contacts FOR EACH ROW EXECUTE FUNCTION app_private.acs_mark_contact_reason_revision();
-- Capture only contemporaneous reference attributes for new contact versions.
ALTER TABLE app_private.acs_esus_preparation ADD COLUMN local_reference jsonb;
CREATE OR REPLACE FUNCTION app_private.acs_capture_esus_contact()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE h jsonb;reference_data jsonb;local_type text;
BEGIN
 IF TG_OP='INSERT' THEN
  h:=app_private.acs_esus_context_header(NEW.municipality_id,NEW.assignment_id,NEW.contact_date);
  SELECT property_type_code INTO local_type FROM public.municipal_lots WHERE municipio_id=NEW.municipio_id AND id=NEW.lot_id;
 ELSE
  SELECT header,local_reference->>'property_type_local' INTO h,local_type FROM app_private.acs_esus_preparation WHERE source_type='CONTATO' AND source_id=NEW.id AND source_version=1;
 END IF;
 reference_data:=jsonb_build_object('contact_time',NEW.contact_time,'property_type_local',local_type,'subject_type',NEW.subject_type,'mode',NEW.mode,'outcome',NEW.outcome,'turn_mapping_status','NAO_HOMOLOGADO','property_mapping_status','NAO_HOMOLOGADO','reason_revision',NEW.reason_revision,'reason_codes_local',to_jsonb(NEW.reason_codes),'periodic_individual_overlap',('ROTINA'=ANY(NEW.reason_codes) AND NEW.reason_codes && ARRAY['CADASTRO','ACOMPANHAMENTO','BUSCA_ATIVA','BUSCA_CONSULTA','BUSCA_EXAME','BUSCA_VACINA','BUSCA_BOLSA_FAMILIA','EGRESSO_INTERNACAO']));
 INSERT INTO app_private.acs_esus_preparation(municipality_id,instrument,source_type,source_id,source_version,header,local_status,local_contract_revision,local_reference)
 VALUES(NEW.municipality_id,'MIVDT','CONTATO',NEW.id,NEW.version,coalesce(h,'{}'),CASE WHEN NEW.mode='PRESENCIAL' THEN 'BLOQUEADO_LAYOUT' ELSE 'SOMENTE_LOCAL' END,2,reference_data);
 RETURN NEW;
END$$;
CREATE OR REPLACE FUNCTION app_private.health_acs_esus_preparation_summary()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();
BEGIN
 IF m IS NULL OR NOT app_private.governance_health_clinical_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('contract_revision',2,'status','BLOQUEADO_LAYOUT','transmission_enabled',false,
 'items',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM(SELECT instrument,local_status,count(*) AS records,count(*) FILTER(WHERE header='{}'::jsonb OR nullif(header->>'cbo','') IS NULL OR nullif(header->>'cnes','') IS NULL OR nullif(header->>'ine','') IS NULL OR nullif(header->>'microarea','') IS NULL OR nullif(header->>'date','') IS NULL OR nullif(header->>'professional_cns','') IS NULL) AS incomplete_header FROM app_private.acs_esus_preparation WHERE municipality_id=m GROUP BY instrument,local_status)x),
 'historical_contacts_without_snapshot',(SELECT count(*) FROM app_private.acs_field_contacts v WHERE v.municipality_id=m AND NOT EXISTS(SELECT 1 FROM app_private.acs_esus_preparation p WHERE p.source_type='CONTATO' AND p.source_id=v.id AND p.source_version=1)),
 'historical_registrations_without_snapshot',(SELECT count(*) FROM app_private.acs_registration_audit a WHERE a.municipality_id=m AND a.entity_type IN('PESSOA','DOMICILIO','FAMILIA','MEMBRO') AND NOT EXISTS(SELECT 1 FROM app_private.acs_esus_preparation p WHERE p.source_type='CADASTRO_AUDIT' AND p.source_id=a.id)),
 'missing_reference',jsonb_build_object(
  'households_missing_postal_code',(SELECT count(*) FROM public.census_households h WHERE h.canonical_municipality_id=m AND h.active AND (h.postal_code IS NULL OR regexp_replace(h.postal_code,'[^0-9]','','g') !~ '^[0-9]{8}$')),
  'people_missing_document',(SELECT count(DISTINCT p.id) FROM public.pessoas p JOIN app_private.acs_current_people cp ON cp.id=p.id AND cp.municipality_id=m WHERE p.municipio_id=m AND NOT EXISTS(SELECT 1 FROM public.pessoa_identificadores pi WHERE pi.pessoa_id=p.id AND pi.tipo IN ('CPF','CNS') AND pi.situacao='ativo')),
  'people_sex_needs_mapping',(SELECT count(DISTINCT p.id) FROM public.pessoas p JOIN app_private.acs_current_people cp ON cp.id=p.id AND cp.municipality_id=m WHERE p.municipio_id=m AND p.sexo_codigo NOT IN('F','M')),
  'people_mother_unconfirmed',(SELECT count(DISTINCT p.id) FROM public.pessoas p JOIN app_private.acs_current_people cp ON cp.id=p.id AND cp.municipality_id=m WHERE p.municipio_id=m AND nullif(btrim(p.nome_mae),'') IS NULL AND NOT EXISTS(SELECT 1 FROM app_private.acs_esus_complements c WHERE c.municipality_id=m AND c.subject_type='PESSOA' AND c.subject_id=p.id AND c.block='IDENTIFICACAO' AND c.answers->>'mae_desconhecida'='SIM')),
  'presential_contacts_missing_time',(SELECT count(*) FROM app_private.acs_field_contacts v WHERE v.municipality_id=m AND v.mode='PRESENCIAL' AND v.contact_time IS NULL),
  'presential_contacts_without_reference',(SELECT count(*) FROM app_private.acs_field_contacts v WHERE v.municipality_id=m AND v.mode='PRESENCIAL' AND NOT EXISTS(SELECT 1 FROM app_private.acs_esus_preparation p WHERE p.municipality_id=m AND p.source_type='CONTATO' AND p.source_id=v.id AND p.source_version=v.version AND nullif(p.local_reference->>'property_type_local','') IS NOT NULL)),
  'legacy_complements',(SELECT count(*) FROM app_private.acs_esus_complements c WHERE c.municipality_id=m AND c.revision<2),
  'current_complements_with_missing_fields',(SELECT count(*) FROM app_private.acs_esus_complements c JOIN app_private.acs_esus_complement_events e ON e.complement_id=c.id AND e.version=c.version WHERE c.municipality_id=m AND cardinality(e.missing_required)>0)
 ));
END$$;
COMMIT;
