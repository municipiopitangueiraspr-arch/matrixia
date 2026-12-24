# Fase 1.4 | Relação revisada lote–edificação

**Escopo:** um lote pode ter várias edificações; uma edificação tem no máximo um lote operacional de referência por vez, escolhido mediante revisão expressa, com histórico de vinculação, transferência e desvinculação. Não significa titularidade ou limite legal do imóvel; uma construção que cruza lotes precisa de revisão e pode ficar sem referência até esclarecimento. Não inferir domicílio, família, uso residencial ou inscrever automaticamente.

Dependência: Fases 1.1, 1.2 e 1.3 homologadas e aplicadas. Base local `666bee9cbdc2919c227122c8fccb9999624cc1fb`. Não presumir SHA remoto idêntico; checar branch e contratos. A homologação isolada da Fase 1.1 no GitHub Actions confirmou PostgreSQL 17.6/PostGIS 3.3.7 e 17 pgTAP, mas ainda não equivale à homologação do schema municipal completo, e backup recuperável/baseline permanecem pendentes. Não aplicar esta migration enquanto a cadeia anterior estiver bloqueada.

## Contrato

- `public.municipal_building_lot_links`: projeção canônica do vínculo atual, tenant e UUID permanente de edificação como PK, lote UUID opcional, versão e timestamps. FK composta para a edificação, para o lote no mesmo município e para a revisão de origem. Ausência de linha = nenhuma revisão; linha com lote nulo = desvinculação expressa. A projeção não pode ser apagada nem alterada sem evento correspondente. Como uma edificação tem apenas uma linha de referência, não pode haver dois vínculos operacionais simultâneos. Índice por lote para listar N construções.
- `territorio_previa.edificacao_lote_revisoes`: decisões explícitas VINCULAR, TRANSFERIR, DESVINCULAR. Operação UUID idempotente por município, versão sequencial única por edificação, lote anterior/novo, justificativa, versões esperadas das identidades, operador DB e horário. Histórico append-only, sem update/delete. Trigger projeta cada evento na mesma transação ou reverte a revisão.
- `territorio_previa.revisar_vinculo_lote_edificacao`: rotina administrativa de proprietário DB, sem JWT/SET ROLE. Exige tenant, operação, edificação, ação, versões esperadas e justificativa. Em primeira vinculação, versão esperada do vínculo = 0. Nova vinculação após desvinculação usa a versão vigente, não 0; transferência exige lote anterior diferente do destino; desvinculação exige lote anterior, destino e versão de lote de destino nulos. Locks de edificação e lote de destino, FKs compostas e checks evitam stale write ou vínculo intermunicipal. Replay exato retorna o resultado da própria operação (mesmo que revisões posteriores existam), sem alterar relação atual; reuso com parâmetros distintos é recusado. A inativação de edificação ou lote com vínculo operacional é recusada até revisão de desvinculação/transferência. Nenhum domínio cadastral é sobrescrito.
- RLS da projeção: gestores autorizados e tenant vigente somente para leitura. Clientes anon/authenticated/service_role não escrevem. Histórico/funções privadas não têm grants para clientes. ACS ainda não tem leitura nesta etapa, até haver microárea/jornadas e políticas próprias.
- `territorio_previa.sugerir_lotes_edificacao`: leitura administrativa privada, apenas origens da mesma versão de um arquivo no mesmo município. Retorna candidatos com COBRE (identificador `COBRE`), `INTERSECTA`, `TOCA` e fração de área bruta de interseção (adimensional, não medição oficial). Uma interseção de contorno SRID 0 não prova relação cadastral; pode haver zero, um ou múltiplos candidatos. Não grava nem cria vínculo. A origem continua SRID 0, não aplicar projeção, correção topológica ou reparo automático. A decisão pode ser feita mesmo sem sobreposição quando houver justificativa de campo/administrativa; não presumir que o maior candidato é o correto.

## Diagnóstico do DXF original em banco isolado

SHA-256 verificado: `7eb2f4ea33f141976ead8c906a378a9ff28b46c04afb2c6cd171b288ffca4dd1`. A contagem usa polígonos geometricamente válidos de lote e edificação em SRID 0. Dos 2.735 contornos de edificação válidos (38 inválidos previamente preservados), o agregado encontrou:

| Critério geométrico bruto | Zero | Um | Múltiplos |
| --- | ---: | ---: | ---: |
| Interseção, incluindo contato de borda | 1 | 1.742 | 992 |
| Sobreposição com área positiva (exclui mero toque) | 1 | 1.747 | 987 |
| Cobertura integral | 1.101 | 1.634 | 0 |

Essas contagens não são cadastros, nem validação de ocupação/datum. As **987** edificações com mais de uma sobreposição positiva demonstram por que não associar por maior interseção ou primeiro resultado automaticamente. O diagnóstico opcional local não materializou novas identidades nem vínculos para o DXF. A geometria original e o mapa publicado foram mantidos. Não incluir DXF ou manifesto no repositório.

## Reprodução e resultados

```bash
cd scripts/territorio-fase1
npm ci --ignore-scripts
npm run test:vinculos
# Opcional com DXF original autorizado, manifesto privado do extrator:
npm run test:vinculos -- /caminho/privado/manifesto-fase1.json
```

- **51 verificações sintéticas** no PGlite (sem manifesto). **54** com manifesto privado original, três adicionais condicionais: contagens por interseção, distinção contato/área/cobertura, e prova de que o manifesto não criou IDs/vínculos reais. Testes incluem dois tenants, consultas geométricas sem escrita, decisões explícitas, concorrência otimista/versões, replay inclusive de operação antiga, prevenção de operação ambígua, vários edifícios por lote, transferência/desvinculação, bloqueio inativação com relação, integridade/revisão imutável, escopo gestor e bloqueio de papéis clientes.
- `supabase/tests/territorio_vinculos_fase1_4.test.sql` contém 20 verificações pgTAP de catálogo, **não executadas** no PostgreSQL/PostGIS real. Execute após Fases 1.1–1.4 em esquema completo isolado com helpers/RLS reais, mais cenários comportamentais.
- Regressão do repositório: 57 arquivos de testes e 443 Vitest aprovados, `pnpm check` e `pnpm build:static` aprovados em configuração sintética sem acesso remoto. Aviso de chunks grandes mantido. Nenhuma criação real de lote, edificação ou vínculo, nenhuma migration remota, nenhum deploy realizado.

## Gate e recuperação

Confirmar backup recuperável, baseline e histórico, cadeia anterior e schema real. Não aplicar a migration `20261224010800_territorio_vinculos_lote_edificacao.sql` até homologar as fases dependentes. Verificar que outro agente não criou modelo paralelo de associação, owners de tabela e função, grants/RLS, proteção à inativação e idempotência. Testar concorrência de duas sessões em homologação real. Não publicar geometrias nem registros até fluxo de revisão aprovado; não executar a carga opcional no banco. Se erro, interromper e verificar rollback transacional. Quando houver dados, não apagar relação/revisões/identidades para reverter; correção aditiva.

**Próxima fase 1.5:** classificação de uso territorial com revisão explícita, elegibilidade das etapas ACS e estados de classificação sem inferir residência por contorno cartográfico.
