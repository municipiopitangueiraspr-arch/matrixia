# Fase 1.5 | Classificação do uso territorial e elegibilidade potencial ACS

**Escopo:** reutilizar o catálogo municipal de tipos, preservar a identidade territorial e separar classificação do lote, uso/ocupação da edificação e cadastro real de domicílio/família/pessoa. Não inferir finalidade, moradia, ocupação nem conclusões de etapas pela geometria. Não criar domicílios ou calcular produção oficial nesta fase.

Dependência: Fases 1.1–1.4 homologadas e aplicadas. Base local `c395d4962086116df272c8532332fec28026c09c`. O estado remoto ainda precisa de backup recuperável, baseline e homologação completa. Consulta somente leitura em 23/12/2026 confirmou os 13 códigos existentes de `public.municipal_lot_types`, todos ativos e correspondentes à migration legada. Não criar catálogo paralelo.

## Contratos

- `public.municipal_lot_types`: conservar os 13 códigos existentes e suas descrições. Adicionar somente `USO_MISTO` (display order 140) de maneira aditiva. Se código/ordem conflitarem em estado remoto alterado, revisar antes de promover, sem sobrescrever. `DOMICILIO` é o código legado de uso residencial potencial do lote, não prova de pessoa/família/domícilio cadastrado. Tipo nulo = não identificado; `OUTRO` = exige revisão; nenhum caso é automaticamente concluído. O RPC e histórico existentes de lote continuam responsáveis por seu tipo e estado de registro; não alterar seus contratos.
- `territorio_previa.regras_uso_acs`: mapeamento privado de tipos internos em RESIDENCIAL_POTENCIAL, NAO_RESIDENCIAL, USO_MISTO ou REVISAR. Uso comercial, terreno baldio e pontos/estabelecimentos públicos identificados excluem o componente residencial **se classificação confirmada e sem divergência**. Abrigo, ILPI, unidade prisional e OUTRO precisam revisão individual, nunca excluir ou incluir automaticamente. TERRENO_BALDIO incompatível com classificação de edificação. Não atribuir códigos oficiais e-SUS por aproximação.
- `public.municipal_building_use_classifications`: projeção por tenant e edifício, independente de tipo de lote, status da identidade ou contorno. Tipo nulo representa revisão/indeterminação, com ocupação NAO_VERIFICADA. Ocupação explícita: NAO_VERIFICADA, OCUPADA ou DESOCUPADA. Uma classificação não modifica lotes, vínculo, domicílios ou famílias. Edifício pode ter uso misto, sem presumir que cada unidade seja residencial. Identidade de edificação inativa não recebe novas classificações.
- `territorio_previa.edificacao_uso_revisoes`: histórico privado append-only com operação UUID por tenant, versão do uso, versão esperada da identidade, tipo/ocupação explícitos, justificativa, autor DB e horário. FK da projeção à versão de evento, triggers protegem projeção contra edição direta e persistem evento/projeção atomicamente. Operação idempotente: mesmo UUID/payload retorna resultado original, inclusive depois de revisões mais novas; payload diferente recusado.
- `territorio_previa.revisar_uso_edificacao`: rotina administrativa privada, proprietário do DB em sessão sem JWT e sem SET ROLE; exige tenant/UUID, versão esperada de classificação (0 na primeira), versão da identidade e justificativa. Rejeitar outro município, tipo inválido/inativo/incompatível, ausência de decisão, versão obsoleta e edificação inativa. Permitir revisão explícita de volta a indeterminado, com ocupação não verificada. Nenhum cliente escreve diretamente; RLS da projeção apenas leitura por gestor do tenant. ACS permanece sem acesso nessa fase até jornada/política de microárea.
- `territorio_previa.avaliar_uso_acs_lote` e `avaliar_uso_acs_edificacao`: qualificações privadas para futuro fluxo de indicadores/reconhecimento; não são relatórios oficiais, contagens de população ou invariantes de conclusão. Lote inativo → INATIVO; pendente/sem tipo/inativo no catálogo → REVISAR. Terreno baldio com construção vinculada ou discrepância em uso residencial/misto/não residencial → REVISAR_CONFLITO. Uso misto confirmado não é automaticamente excluído. Edifício residencial com ocupação não verificada → REVISAR_OCUPACAO, desocupado → SEM_OCUPACAO, ocupado sem vínculo → REVISAR_VINCULO, lote não residencial/pendente/conflitante → REVISAR_LOTE. Ocupado residencial com lote residencial ou misto validado → RESIDENCIAL_POTENCIAL; não declara cadastro concluído. Edificação mista → REVISAR_USO_MISTO. Não residencial identificado é distinto de um residencial desocupado.
- Os contadores por microárea, cores por etapa e exclusão do denominador real deverão consumir domicílios/famílias e regras de etapa em fases futuras. Não usar estas qualificações como autorização ou numerador de produção.

## Testes locais

```bash
cd scripts/territorio-fase1
npm ci --ignore-scripts
npm run test:classificacao
```

**46 verificações sintéticas passaram** em PGlite/PostGIS em memória, fixtures de dois municípios, usuários fictícios e migrations anteriores. Cobrem pré-requisitos, preservação do catálogo, tipos coletivos/mistos, conflito com terreno baldio, uso comercial, ocupação não verificada/desocupada, residencial potencial, falta de vínculo, bloqueio de acesso intermunicipal, histórico/replay/versão, inexistência de domicílios gerados, papéis incompletos e privado. Não existe variante DXF: geometria não é evidência de uso ou ocupação.

`supabase/tests/territorio_classificacao_fase1_5.test.sql`: 18 verificações pgTAP de catálogo fornecidas para execução em ambiente PostgreSQL/PostGIS compatível com schema completo; **não executadas aqui**. Completar teste comportamental com helpers Auth/RLS reais, regras e concorrência, e revisar estados de elegibilidade no cenário integral antes da publicação. Regressão: 57 arquivos/443 Vitest, tsc e build estático com ambiente sintético; não houve mudança de front-end ou operações remotas.

## Gate

Aplicar a migration `20261224010900_territorio_classificacao_uso_acs.sql` somente depois das Fases 1.1 a 1.4, backup recuperável e baseline/histórico reconciliado, ao confirmar que o catálogo existente e schema real permanecem compatíveis. Não criar tipos em tabelas paralelas, não publicar geometrias, não importar produção oficial, não cadastrar moradores. Se houver conflito no catálogo ou modelo concorrente, interromper antes da publicação; preservar dados e backups. Não executar replay remoto de migrations ou excluir histórico para corrigir.

Próxima fase: **1.6**, versionamento cartográfico seguro e separação entre importação, revisão e publicação, mantendo identidades e relações estáveis.
