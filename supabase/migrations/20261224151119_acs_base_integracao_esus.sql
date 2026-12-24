-- Fase 10B: complemento conversacional e fila de preparação, NÃO serializador LEDI.
BEGIN;
CREATE TABLE app_private.acs_esus_questions(
 subject_type text NOT NULL CHECK(subject_type IN('DOMICILIO','FAMILIA','PESSOA')),block text NOT NULL,revision integer NOT NULL,
 step integer NOT NULL,key text NOT NULL,prompt text NOT NULL,kind text NOT NULL CHECK(kind IN('TEXT','INTEGER','SELECT','DATE')),
 options jsonb,parent_key text,parent_value text,PRIMARY KEY(subject_type,block,revision,key),UNIQUE(subject_type,block,revision,step)
);
INSERT INTO app_private.acs_esus_questions VALUES
('DOMICILIO','MORADIA',1,1,'tipo_logradouro','É rua, avenida, estrada ou outro tipo?','TEXT',NULL,NULL,NULL),
('DOMICILIO','MORADIA',1,2,'referencia','Qual ponto de referência ajuda a encontrar o local?','TEXT',NULL,NULL,NULL),
('DOMICILIO','MORADIA',1,3,'telefone_residencia','Qual é o telefone da casa, se houver?','TEXT',NULL,NULL,NULL),
('DOMICILIO','MORADIA',1,4,'telefone_contato','Há outro telefone para contato?','TEXT',NULL,NULL,NULL),
('DOMICILIO','MORADIA',1,5,'tipo_domicilio','Como é esta moradia?','SELECT','["CASA", "APARTAMENTO", "COMODO", "COLETIVO", "IMPROVISADO", "OUTRO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('DOMICILIO','MORADIA',1,6,'comodos','Quantos cômodos tem a moradia?','INTEGER',NULL,NULL,NULL),
('DOMICILIO','MORADIA',1,7,'acesso','Como se chega à moradia?','SELECT','["PAVIMENTADO", "TERRA", "FLUVIAL", "OUTRO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('DOMICILIO','MORADIA',1,8,'producao_rural','A moradia fica em uma área de produção rural?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('DOMICILIO','MORADIA',1,9,'posse_terra','Como é a posse ou uso dessa terra?','TEXT',NULL,'producao_rural','SIM'),
('DOMICILIO','MORADIA',1,10,'animais','Há animais na moradia?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('DOMICILIO','MORADIA',1,11,'tipos_animais','Quais animais?','TEXT',NULL,'animais','SIM'),
('DOMICILIO','MORADIA',1,12,'quantidade_animais','Quantos animais ao todo?','INTEGER',NULL,'animais','SIM'),
('DOMICILIO','MORADIA',1,13,'instituicao','Este local é uma instituição de permanência?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('DOMICILIO','MORADIA',1,14,'nome_instituicao','Qual é o nome da instituição?','TEXT',NULL,'instituicao','SIM'),
('DOMICILIO','MORADIA',1,15,'profissional_instituicao','Há profissional de saúde vinculado à instituição?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]','instituicao','SIM'),
('DOMICILIO','MORADIA',1,16,'recusa_cadastro','Houve recusa formal de cadastro?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('FAMILIA','FAMILIA',1,1,'prontuario_familiar','Qual a referência do prontuário familiar, se já existe?','TEXT',NULL,NULL,NULL),
('FAMILIA','FAMILIA',1,2,'renda_familiar','Qual a faixa de renda mensal familiar informada?','SELECT','["SEM_RENDA", "ATE_MEIO_SALARIO", "MEIO_A_UM", "UM_A_DOIS", "DOIS_A_TRES", "TRES_A_CINCO", "MAIS_DE_CINCO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','IDENTIFICACAO',1,1,'raca_cor','Como a pessoa se declara quanto à raça ou cor?','SELECT','["BRANCA", "PRETA", "PARDA", "AMARELA", "INDIGENA", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','IDENTIFICACAO',1,2,'etnia','Qual etnia a pessoa informa?','TEXT',NULL,'raca_cor','INDIGENA'),
('PESSOA','IDENTIFICACAO',1,3,'nis','Qual o NIS, se souber?','TEXT',NULL,NULL,NULL),
('PESSOA','IDENTIFICACAO',1,4,'mae_desconhecida','A pessoa informa que desconhece o nome da mãe?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','IDENTIFICACAO',1,5,'pai_desconhecido','A pessoa informa que desconhece o nome do pai?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','IDENTIFICACAO',1,6,'nome_pai','Qual é o nome do pai?','TEXT',NULL,'pai_desconhecido','NAO'),
('PESSOA','IDENTIFICACAO',1,7,'nacionalidade','Qual é a condição de nacionalidade informada?','SELECT','["BRASILEIRA", "NATURALIZADA", "ESTRANGEIRA", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','IDENTIFICACAO',1,8,'nascimento_municipio_uf','Em qual município e estado nasceu?','TEXT',NULL,'nacionalidade','BRASILEIRA'),
('PESSOA','IDENTIFICACAO',1,9,'pais_nascimento','Em qual país nasceu?','TEXT',NULL,'nacionalidade','ESTRANGEIRA'),
('PESSOA','IDENTIFICACAO',1,10,'entrada_brasil','Quando chegou ao Brasil?','DATE',NULL,'nacionalidade','ESTRANGEIRA'),
('PESSOA','IDENTIFICACAO',1,11,'naturalizacao_data','Quando ocorreu a naturalização?','DATE',NULL,'nacionalidade','NATURALIZADA'),
('PESSOA','IDENTIFICACAO',1,12,'naturalizacao_portaria','Qual a referência da portaria?','TEXT',NULL,'nacionalidade','NATURALIZADA'),
('PESSOA','IDENTIFICACAO',1,13,'celular','Qual o celular de contato, se houver?','TEXT',NULL,NULL,NULL),
('PESSOA','IDENTIFICACAO',1,14,'email','Qual e-mail a pessoa deseja informar?','TEXT',NULL,NULL,NULL),
('PESSOA','SOCIAL',1,1,'ocupacao','Qual atividade ou trabalho a pessoa exerce?','TEXT',NULL,NULL,NULL),
('PESSOA','SOCIAL',1,2,'escolaridade','Qual o nível de ensino mais alto que frequentou?','TEXT',NULL,NULL,NULL),
('PESSOA','SOCIAL',1,3,'situacao_trabalho','Qual é a situação de trabalho hoje?','TEXT',NULL,NULL,NULL),
('PESSOA','SOCIAL',1,4,'crianca_cuidador','Se for criança até 9 anos, com quem costuma ficar?','TEXT',NULL,NULL,NULL),
('PESSOA','SOCIAL',1,5,'escola','Frequenta escola ou creche?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SOCIAL',1,6,'cuidador_tradicional','Procura cuidador tradicional?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SOCIAL',1,7,'grupo_comunitario','Participa de grupo da comunidade?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SOCIAL',1,8,'plano_saude','Tem plano de saúde particular?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SOCIAL',1,9,'comunidade_tradicional','Faz parte de povo ou comunidade tradicional?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SOCIAL',1,10,'qual_comunidade','Qual comunidade?','TEXT',NULL,'comunidade_tradicional','SIM'),
('PESSOA','SOCIAL',1,11,'informar_orientacao','Deseja informar a orientação sexual?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SOCIAL',1,12,'orientacao_sexual','Como deseja informar sua orientação?','TEXT',NULL,'informar_orientacao','SIM'),
('PESSOA','SOCIAL',1,13,'informar_genero','Deseja informar sua identidade de gênero?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SOCIAL',1,14,'identidade_genero','Como deseja informar seu gênero?','TEXT',NULL,'informar_genero','SIM'),
('PESSOA','SOCIAL',1,15,'deficiencia','A pessoa relata alguma deficiência?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SOCIAL',1,16,'qual_deficiencia','Qual deficiência foi relatada?','TEXT',NULL,'deficiencia','SIM'),
('PESSOA','SOCIAL',1,17,'alimento_acabou','Nos últimos três meses, faltou comida antes de conseguir dinheiro para comprar mais?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SOCIAL',1,18,'alimento_limitado','Nos últimos três meses, teve de comer apenas o que restava por falta de dinheiro?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,1,'gestacao','A pessoa relata estar gestante?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,2,'maternidade','Qual maternidade foi informada?','TEXT',NULL,'gestacao','SIM'),
('PESSOA','SAUDE_RELATADA',1,3,'tabaco','A pessoa relata fumar?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,4,'alcool','A pessoa relata uso de álcool?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,5,'outras_drogas','A pessoa relata uso de outras drogas?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,6,'pressao_alta','A pessoa relata ter pressão alta?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,7,'diabetes','A pessoa relata ter diabetes?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,8,'avc','Relata já ter sofrido derrame?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,9,'infarto','Relata já ter sofrido infarto?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,10,'coracao','Relata ter problema cardíaco?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,11,'qual_coracao','Qual problema cardíaco foi relatado?','TEXT',NULL,'coracao','SIM'),
('PESSOA','SAUDE_RELATADA',1,12,'rim','Relata problema renal atual ou anterior?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,13,'qual_rim','Qual problema renal foi relatado?','TEXT',NULL,'rim','SIM'),
('PESSOA','SAUDE_RELATADA',1,14,'pulmao','Relata doença respiratória?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,15,'qual_pulmao','Qual doença respiratória foi relatada?','TEXT',NULL,'pulmao','SIM'),
('PESSOA','SAUDE_RELATADA',1,16,'hanseniase','Relata estar com hanseníase?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,17,'tuberculose','Relata estar com tuberculose?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,18,'cancer','Relata ter ou ter tido câncer?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,19,'internacao','Relata internação no último ano?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,20,'causa_internacao','Qual foi o motivo relatado da internação?','TEXT',NULL,'internacao','SIM'),
('PESSOA','SAUDE_RELATADA',1,21,'saude_mental','Relata diagnóstico de saúde mental dado por profissional?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,22,'acamado','Relata estar acamado?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,23,'domiciliado','Relata precisar permanecer em casa?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,24,'plantas','Relata usar plantas medicinais?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,25,'qual_plantas','Quais plantas a pessoa relata utilizar?','TEXT',NULL,'plantas','SIM'),
('PESSOA','SAUDE_RELATADA',1,26,'praticas','Relata usar práticas integrativas?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,27,'outra_condicao','Relata outra condição de saúde?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,28,'qual_outra_condicao','Qual foi a outra condição relatada?','TEXT',NULL,'outra_condicao','SIM'),
('PESSOA','SAUDE_RELATADA',1,29,'peso_percepcao','Como a pessoa considera o próprio peso?','SELECT','["ABAIXO", "ADEQUADO", "ACIMA", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','SAUDE_RELATADA',1,30,'recusa_cadastro','Houve recusa formal do cadastro individual?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','VULNERABILIDADE',1,1,'situacao_rua','A pessoa relata estar em situação de rua?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]',NULL,NULL),
('PESSOA','VULNERABILIDADE',1,2,'tempo_rua','Há quanto tempo está nessa condição?','TEXT',NULL,'situacao_rua','SIM'),
('PESSOA','VULNERABILIDADE',1,3,'referencia_familiar','Quem é a referência familiar, se quiser informar?','TEXT',NULL,'situacao_rua','SIM'),
('PESSOA','VULNERABILIDADE',1,4,'refeicoes','Quantas refeições costuma fazer no dia?','TEXT',NULL,'situacao_rua','SIM'),
('PESSOA','VULNERABILIDADE',1,5,'origem_alimentacao','Onde costuma conseguir alimento?','TEXT',NULL,'situacao_rua','SIM'),
('PESSOA','VULNERABILIDADE',1,6,'instituicao_apoio','Que instituição oferece apoio, se houver?','TEXT',NULL,'situacao_rua','SIM'),
('PESSOA','VULNERABILIDADE',1,7,'higiene','Como consegue cuidar da higiene?','TEXT',NULL,'situacao_rua','SIM'),
('PESSOA','VULNERABILIDADE',1,8,'beneficio','Recebe benefício?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]','situacao_rua','SIM'),
('PESSOA','VULNERABILIDADE',1,9,'visita_familiar','Tem contato frequente com familiar?','SELECT','["SIM", "NAO", "NAO_SABE", "PREFERE_NAO_INFORMAR"]','situacao_rua','SIM');
CREATE TABLE app_private.acs_esus_complements(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,
 subject_type text NOT NULL,subject_id uuid NOT NULL,block text NOT NULL,revision integer NOT NULL,version integer NOT NULL DEFAULT 1,
 answers jsonb NOT NULL,actor_uid uuid NOT NULL REFERENCES auth.users,assignment_id uuid NOT NULL,updated_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(municipality_id,subject_type,subject_id,block)
);
CREATE TABLE app_private.acs_esus_complement_events(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),complement_id uuid NOT NULL REFERENCES app_private.acs_esus_complements,version integer NOT NULL,
 operation_id uuid NOT NULL,actor_uid uuid NOT NULL REFERENCES auth.users,assignment_id uuid NOT NULL,answers jsonb NOT NULL,
 reason text NOT NULL,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(complement_id,version),UNIQUE(actor_uid,operation_id)
);
CREATE TABLE app_private.acs_esus_preparation(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),municipality_id uuid NOT NULL REFERENCES public.municipalities,
 instrument text NOT NULL CHECK(instrument IN('MICI','MICDT','MIVDT')),source_type text NOT NULL,source_id uuid NOT NULL,source_version integer NOT NULL,
 local_contract_revision integer NOT NULL DEFAULT 1,header jsonb NOT NULL,header_review boolean NOT NULL DEFAULT true,
 local_status text NOT NULL CHECK(local_status IN('BLOQUEADO_LAYOUT','SOMENTE_LOCAL')),recorded_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(source_type,source_id,source_version)
);
DO $$DECLARE t text;BEGIN FOREACH t IN ARRAY ARRAY['acs_esus_questions','acs_esus_complements','acs_esus_complement_events','acs_esus_preparation'] LOOP
 EXECUTE format('ALTER TABLE app_private.%I ENABLE ROW LEVEL SECURITY',t);EXECUTE format('REVOKE ALL ON app_private.%I FROM PUBLIC,anon,authenticated,service_role',t);END LOOP;END$$;
CREATE FUNCTION app_private.acs_esus_context_header(p_m uuid,p_assignment uuid,p_date date)
RETURNS jsonb LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT coalesce((SELECT jsonb_build_object('assignment_id',a.id,'professional_id',p.id,'professional_cpf',p.cpf,'professional_cns',p.cns,'cbo',p.cbo,'cnes',e.cnes,'ine',t.ine,'microarea',ma.code,'municipality_ibge',mu.ibge_code,'uf',mu.state_code,'date',p_date)
 FROM public.health_professional_assignments a JOIN public.health_professionals p ON p.id=a.professional_id AND p.municipality_id=a.municipality_id
 JOIN public.health_teams t ON t.id=a.team_id AND t.municipality_id=a.municipality_id JOIN public.health_establishments e ON e.id=a.establishment_id AND e.municipality_id=a.municipality_id
 JOIN public.health_microareas ma ON ma.id=a.microarea_id AND ma.municipality_id=a.municipality_id JOIN public.municipalities mu ON mu.id=a.municipality_id
 WHERE a.id=p_assignment AND a.municipality_id=p_m AND p_date>=a.valid_from AND(a.valid_until IS NULL OR p_date<=a.valid_until)),'{}'::jsonb)
$$;
REVOKE ALL ON FUNCTION app_private.acs_esus_context_header(uuid,uuid,date) FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION app_private.health_acs_esus_read(p_subject_type text,p_subject uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb:=app_private.acs_contact_subject(p_subject_type,p_subject);m uuid:=(s->>'municipality_id')::uuid;
BEGIN
 IF p_subject_type NOT IN('DOMICILIO','FAMILIA','PESSOA') THEN RAISE EXCEPTION 'Cadastro indisponível.' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('questions',(SELECT jsonb_agg(to_jsonb(q) ORDER BY q.block,q.step) FROM app_private.acs_esus_questions q WHERE q.subject_type=p_subject_type AND q.revision=1),
 'blocks',(SELECT coalesce(jsonb_agg(jsonb_build_object('block',c.block,'version',c.version,'revision',c.revision,'answers',c.answers,'updated_at',c.updated_at)),'[]') FROM app_private.acs_esus_complements c WHERE c.municipality_id=m AND c.subject_type=p_subject_type AND c.subject_id=p_subject));
END$$;
CREATE FUNCTION app_private.health_acs_esus_save(p_operation uuid,p_subject_type text,p_subject uuid,p_block text,p_revision integer,p_expected integer,p_answers jsonb,p_reason text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE s jsonb:=app_private.acs_contact_subject(p_subject_type,p_subject);m uuid:=(s->>'municipality_id')::uuid;c app_private.acs_esus_complements;e app_private.acs_esus_complement_events;q app_private.acs_esus_questions;k text;v text;visible boolean;
BEGIN
 IF p_operation IS NULL OR p_subject_type NOT IN('DOMICILIO','FAMILIA','PESSOA') OR p_revision IS DISTINCT FROM 1 OR jsonb_typeof(p_answers) IS DISTINCT FROM 'object' OR octet_length(p_answers::text)>32768 OR length(coalesce(btrim(p_reason),'')) NOT BETWEEN 3 AND 500 OR NOT EXISTS(SELECT 1 FROM app_private.acs_esus_questions WHERE subject_type=p_subject_type AND block=p_block AND revision=p_revision) THEN RAISE EXCEPTION 'Complemento inválido.' USING ERRCODE='22023';END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(m::text||p_subject_type||p_subject::text||p_block,0));
 SELECT * INTO e FROM app_private.acs_esus_complement_events WHERE actor_uid=auth.uid() AND operation_id=p_operation;
 IF FOUND THEN SELECT * INTO c FROM app_private.acs_esus_complements WHERE id=e.complement_id AND municipality_id=m AND subject_type=p_subject_type AND subject_id=p_subject AND block=p_block;
 IF NOT FOUND OR c.revision<>p_revision OR e.answers IS DISTINCT FROM p_answers OR e.reason IS DISTINCT FROM btrim(p_reason) THEN RAISE EXCEPTION 'Operação já utilizada.' USING ERRCODE='40001';END IF;
 RETURN jsonb_build_object('id',c.id,'version',c.version);END IF;
 FOR k IN SELECT jsonb_object_keys(p_answers) LOOP
 SELECT * INTO q FROM app_private.acs_esus_questions WHERE subject_type=p_subject_type AND block=p_block AND revision=p_revision AND key=k;
 IF NOT FOUND THEN RAISE EXCEPTION 'Campo não previsto.' USING ERRCODE='22023';END IF;
 END LOOP;
 FOR q IN SELECT * FROM app_private.acs_esus_questions WHERE subject_type=p_subject_type AND block=p_block AND revision=p_revision ORDER BY step LOOP
 visible:=q.parent_key IS NULL OR coalesce(p_answers->>q.parent_key=q.parent_value,false);
 IF NOT visible THEN IF p_answers ? q.key THEN RAISE EXCEPTION 'Resposta fora da condição.' USING ERRCODE='22023';END IF;CONTINUE;END IF;
 IF NOT(p_answers ? q.key) THEN RAISE EXCEPTION 'Responda ou indique que não foi informado.' USING ERRCODE='22023';END IF;
 IF jsonb_typeof(p_answers->q.key)='null' THEN CONTINUE;END IF;
 IF jsonb_typeof(p_answers->q.key)<>'string' THEN RAISE EXCEPTION 'Resposta inválida.' USING ERRCODE='22023';END IF;
 v:=p_answers->>q.key;
 IF length(btrim(v)) NOT BETWEEN 1 AND 500 OR(q.kind='SELECT' AND NOT(q.options ? v)) OR(q.kind='INTEGER' AND v!~'^[0-9]{1,4}$') OR(q.kind='DATE' AND(v!~'^\d{4}-\d{2}-\d{2}$' OR v::date>app_private.health_catalog_today(m))) THEN RAISE EXCEPTION 'Resposta inválida.' USING ERRCODE='22023';END IF;
 END LOOP;
 SELECT * INTO c FROM app_private.acs_esus_complements WHERE municipality_id=m AND subject_type=p_subject_type AND subject_id=p_subject AND block=p_block FOR UPDATE;
 IF NOT FOUND THEN IF p_expected IS NOT NULL THEN RAISE EXCEPTION 'Complemento alterado.' USING ERRCODE='40001';END IF;
 INSERT INTO app_private.acs_esus_complements(municipality_id,subject_type,subject_id,block,revision,answers,actor_uid,assignment_id) VALUES(m,p_subject_type,p_subject,p_block,p_revision,p_answers,auth.uid(),(s->>'assignment_id')::uuid) RETURNING * INTO c;
 ELSE IF c.version IS DISTINCT FROM p_expected THEN RAISE EXCEPTION 'Complemento alterado.' USING ERRCODE='40001';END IF;
 UPDATE app_private.acs_esus_complements SET answers=p_answers,version=version+1,actor_uid=auth.uid(),assignment_id=(s->>'assignment_id')::uuid,updated_at=now() WHERE id=c.id RETURNING * INTO c;END IF;
 INSERT INTO app_private.acs_esus_complement_events(complement_id,version,operation_id,actor_uid,assignment_id,answers,reason) VALUES(c.id,c.version,p_operation,auth.uid(),c.assignment_id,p_answers,btrim(p_reason));
 INSERT INTO app_private.acs_esus_preparation(municipality_id,instrument,source_type,source_id,source_version,header,local_status)
 VALUES(m,CASE WHEN p_subject_type='PESSOA' THEN 'MICI' ELSE 'MICDT' END,'COMPLEMENTO',c.id,c.version,app_private.acs_esus_context_header(m,c.assignment_id,app_private.health_catalog_today(m)),'BLOQUEADO_LAYOUT');
 RETURN jsonb_build_object('id',c.id,'version',c.version);
END$$;
-- Cabeçalho dos novos eventos: congelado no momento de captura. Eventos anteriores
-- não serão retropreenchidos com lotação atual. Nunca declarar pronto para exportar.
CREATE FUNCTION app_private.acs_capture_esus_contact()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE h jsonb;
BEGIN
 IF TG_OP='INSERT' THEN h:=app_private.acs_esus_context_header(NEW.municipality_id,NEW.assignment_id,NEW.contact_date);
 ELSE SELECT header INTO h FROM app_private.acs_esus_preparation WHERE source_type='CONTATO' AND source_id=NEW.id AND source_version=1;END IF;
 INSERT INTO app_private.acs_esus_preparation(municipality_id,instrument,source_type,source_id,source_version,header,local_status)
 VALUES(NEW.municipality_id,'MIVDT','CONTATO',NEW.id,NEW.version,coalesce(h,'{}'),CASE WHEN NEW.mode='PRESENCIAL' THEN 'BLOQUEADO_LAYOUT' ELSE 'SOMENTE_LOCAL' END);
 RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_capture_esus_contact() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER acs_esus_contact_capture AFTER INSERT OR UPDATE OF version ON app_private.acs_field_contacts FOR EACH ROW EXECUTE FUNCTION app_private.acs_capture_esus_contact();
CREATE FUNCTION app_private.acs_capture_esus_registration()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE c record;h jsonb:='{}';
BEGIN
 IF NEW.entity_type NOT IN('PESSOA','DOMICILIO','FAMILIA','MEMBRO') THEN RETURN NEW;END IF;
 BEGIN SELECT * INTO c FROM app_private.health_acs_field_context();IF c.municipality_id=NEW.municipality_id THEN h:=app_private.acs_esus_context_header(NEW.municipality_id,c.assignment_id,app_private.health_catalog_today(NEW.municipality_id));END IF;
 EXCEPTION WHEN insufficient_privilege THEN h:='{}';END;
 INSERT INTO app_private.acs_esus_preparation(municipality_id,instrument,source_type,source_id,source_version,header,local_status)
 VALUES(NEW.municipality_id,CASE WHEN NEW.entity_type IN('PESSOA','MEMBRO') THEN 'MICI' ELSE 'MICDT' END,'CADASTRO_AUDIT',NEW.id,1,h,'BLOQUEADO_LAYOUT');
 RETURN NEW;
END$$;
REVOKE ALL ON FUNCTION app_private.acs_capture_esus_registration() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER acs_esus_registration_capture AFTER INSERT ON app_private.acs_registration_audit FOR EACH ROW EXECUTE FUNCTION app_private.acs_capture_esus_registration();
CREATE FUNCTION app_private.health_acs_esus_preparation_summary()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog AS $$
DECLARE m uuid:=public.health_current_municipality_id();
BEGIN
 IF m IS NULL OR NOT app_private.health_catalog_manager() THEN RAISE EXCEPTION 'Gestão não autorizada.' USING ERRCODE='42501';END IF;
 RETURN jsonb_build_object('contract_revision',1,'status','BLOQUEADO_LAYOUT','transmission_enabled',false,'items',(SELECT coalesce(jsonb_agg(to_jsonb(x)),'[]') FROM(SELECT instrument,local_status,count(*) AS records,count(*) FILTER(WHERE header='{}'::jsonb OR nullif(header->>'cbo','') IS NULL OR nullif(header->>'cnes','') IS NULL OR(nullif(header->>'professional_cpf','') IS NULL AND nullif(header->>'professional_cns','') IS NULL)) AS incomplete_header FROM app_private.acs_esus_preparation WHERE municipality_id=m GROUP BY instrument,local_status)x),
 'historical_contacts_without_snapshot',(SELECT count(*) FROM app_private.acs_field_contacts v WHERE v.municipality_id=m AND NOT EXISTS(SELECT 1 FROM app_private.acs_esus_preparation p WHERE p.source_type='CONTATO' AND p.source_id=v.id AND p.source_version=1)),
 'historical_registrations_without_snapshot',(SELECT count(*) FROM app_private.acs_registration_audit a WHERE a.municipality_id=m AND a.entity_type IN('PESSOA','DOMICILIO','FAMILIA','MEMBRO') AND NOT EXISTS(SELECT 1 FROM app_private.acs_esus_preparation p WHERE p.source_type='CADASTRO_AUDIT' AND p.source_id=a.id)));
END$$;
CREATE FUNCTION public.health_acs_esus_read(p_subject_type text,p_subject uuid) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_esus_read(p_subject_type,p_subject)$$;
REVOKE ALL ON FUNCTION public.health_acs_esus_read(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_esus_read(text,uuid) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_esus_read(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_esus_read(text,uuid) TO authenticated;
CREATE FUNCTION public.health_acs_esus_save(p_operation uuid,p_subject_type text,p_subject uuid,p_block text,p_revision integer,p_expected integer,p_answers jsonb,p_reason text) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_esus_save(p_operation,p_subject_type,p_subject,p_block,p_revision,p_expected,p_answers,p_reason)$$;
REVOKE ALL ON FUNCTION public.health_acs_esus_save(uuid,text,uuid,text,integer,integer,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_esus_save(uuid,text,uuid,text,integer,integer,jsonb,text) TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_esus_save(uuid,text,uuid,text,integer,integer,jsonb,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_esus_save(uuid,text,uuid,text,integer,integer,jsonb,text) TO authenticated;
CREATE FUNCTION public.health_acs_esus_preparation_summary() RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path=pg_catalog AS $$SELECT app_private.health_acs_esus_preparation_summary()$$;
REVOKE ALL ON FUNCTION public.health_acs_esus_preparation_summary() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.health_acs_esus_preparation_summary() TO authenticated;
REVOKE ALL ON FUNCTION app_private.health_acs_esus_preparation_summary() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION app_private.health_acs_esus_preparation_summary() TO authenticated;
COMMIT;
