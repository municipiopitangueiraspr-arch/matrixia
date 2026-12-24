# Fase 1.3 | Identidade permanente das edificações

**Escopo:** estabelecer o UUID estável de uma construção, independente de um contorno de uma versão DXF, do lote e de domicílios/famílias. Sem importar dados reais ou publicar geometrias. A associação explícita lote–edificação será implementada na Fase 1.4; a classificação e os fluxos de campo são etapas distintas.

Dependência: Fase 1.2 homologada e aplicada. Base local `ae0fbe55c9d0b7a48189d0653c29e4e273151d3c`; não presumir SHA remoto idêntico. A consulta de metadados somente leitura de 23/12/2026 não encontrou catálogo de edificação existente no schema público, e o contrato espacial atual prevê identidade estável apenas de lote. Revalidar o schema antes da promoção; não criar modelo paralelo se outro agente já tiver implantado identidade de edificação equivalente.

## Contrato

- `public.municipal_buildings`: UUID id estável, município canônico (`public.municipios.id`), versão de registro, timestamps e estado administrativo (`PENDENTE`, `CONFIRMADA`, `INATIVA`). Estado de identidade não certifica geometria, uso, habitabilidade ou datum. A migration começa sem construções. Nova identidade deve iniciar PENDENTE na versão 1.
- Identidades são imutáveis em id, tenant e data de criação, não podem ser deletadas pela operação normal. Alteração de estado por manutenção administrativa exige avanço sequencial da versão, guarda de gravação (somente proprietário de tabela em sessão administrativa sem JWT nesta fase), e histórico antes/depois privado. O fluxo operacional autorizado de confirmação/inativação será definido em etapa subsequente. Nenhum cliente pode gravar uma edificação diretamente.
- `territorio_previa.edificacao_origens`: vínculo privado de edificação com contorno estrutural e geometricamente válido da camada `Edificacoes`, mesmo município + arquivo SHA-256 + versão do parser + índice de entidade. FKs compostas impedem vínculo cruzado e a unicidade impede duas identidades no mesmo contorno ou dois contornos associados à mesma identidade/versão.
- `territorio_previa.registrar_edificacao_revisada`: função administrativa privada, exige decisão explícita NOVA_EDIFICACAO ou MESMA_EDIFICACAO, justificativa e, para nova origem de uma identidade existente, UUID/versão esperada. Locks de importação e contorno, FKs e unicidade protegem a decisão. Replay retorna o UUID anterior, sem reatribuição. Não aceitar lote, edificação inválida, outro município, versão obsoleta ou novo vínculo para edificação inativa.
- Histórico e proveniência privados, sem grants para os papéis de cliente (inclusive service_role). RLS de leitura da identidade pública somente para gestores autorizados do município; equipes de campo não coletam dados de edificações até haver política por microárea/jornada. Não expor o schema de staging ao PostgREST.
- A guarda de origem da Fase 1.2 foi estendida para preservar também contornos e metadados referenciados por edificações, sem remover a proteção dos lotes. O SRID original continua 0. Não aplicar transformação ou reparo automático.

O modelo não assume que uma construção corresponda a uma residência, um domicílio ou uma família. Tampouco presume associação por interseção ou proximidade a um lote. A Fase 1.4 criará associação revisada própria e a Fase 1.5 tratará classificação. Não há alteração de front-end.

## Reprodução de testes

Requisitos e ambiente isolado iguais aos da Fase 1.2. Os fixtures comuns de sessão e tabelas legadas foram extraídos de test-lotes.mjs para fixtures-territorio.mjs, preservando os cenários; os helpers reais do banco ainda requerem homologação.

```bash
cd scripts/territorio-fase1
npm ci --ignore-scripts
npm run test:lotes
npm run test:edificacoes
# Opcional: arquivo privado da Fase 1.1, sem publicar manifesto
npm run test:edificacoes -- /caminho/privado/manifesto-fase1.json
```

Resultados locais de 23/12/2026:
- **40 verificações sintéticas** com o script de edificações (sem manifesto); **43** com o manifesto original (3 adicionais). Cobrem pré-requisito, execução sem povoamento, identidade, histórico, revisão explícita, idempotência, isolamento de tenant, bloqueio do contorno de lote ou inválido, imutabilidade, ausência de escrita de clientes e leitura restrita a gestores.
- Os três cenários condicionais com o manifesto privado confirmaram 2.735 UUIDs distintos para candidatos válidos, replay integral com mesmos UUIDs, e manutenção dos 38 contornos inválidos sem criar identidades, origens permanecendo SRID 0/PENDENTE, sem criação de lote ou relação. O município e banco eram fictícios e em memória; não corresponde a validação de campo, homologação PostGIS real nem gravação no projeto municipal.
- Suite anterior de lotes reexecutada após extração de fixture compartilhada.
- `supabase/tests/territorio_edificacoes_fase1_3.test.sql`: 18 verificações pgTAP de catálogo fornecidas, **não executadas** no PostgreSQL/PostGIS municipal. Reproduzir em homologação na versão real e incluir testes comportamentais com usuários/tenants sintéticos e helpers reais.
- Regressão do repositório: 57 arquivos de teste/443 Vitest; tsc; build estático com configuração sintética sem chamadas de produção. Aviso de chunks grandes, sem falha. Nenhuma migration ou publicação remota executada por este agente.

## Pré-condições e recuperação

Confirmar Fases 1.1 e 1.2, versões PostgreSQL/PostGIS, ausência de outro catálogo incompatível, owner e permissões reais. Aplicar somente a migration `20261224010700_territorio_edificacoes_permanentes.sql` após revisão e testes. Não executar a carga privada de manifesto em produção, não criar UUIDs em massa sem decisão humana autorizada e não publicar geometrias. Preservar mapa, lote, pessoas e registros existentes. Testar regressão dos lotes e seus guardas. Se preflight ou teste falhar, abortar promoção e diagnosticar; rollback transacional quando cabível. Se houver referências futuras, não remover identidades/histórico ou extensão como rollback automático. A publicação de código/main e migration deve seguir os gates da tarefa autorizada pelo proprietário.

Próxima etapa: Fase 1.4, vínculo permanente lote–edificação com histórico, revisão humana de exceções e preservação das identidades, sem inferir ocupação residencial.
