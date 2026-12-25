# ACS pós-auditoria — A05 mapas e revisão independente do Grupo 1

Referência inicial: `9955090b435f79003ccb53a0794c067bef8f099d`. Desenvolvimento e testes em checkout local, sem alteração de GitHub Pages, Supabase ativo, dados reais ou DXF original. O A05 de divisão de código dos demais módulos é tratado na frente correspondente; este relatório mede somente a frente territorial.

## Diagnóstico e correções

- **RPC de território:** o cliente carregava 50 lotes por consulta de modo estritamente sequencial. Agora são 100 (limite pré-existente do contrato) e janelas de no máximo duas requisições simultâneas, mantendo a ordem da resposta, validação da área/versão, quantidade total e IDs únicos. Cancelamento chega ao builder Supabase quando disponível; resposta obsoleta não é usada. A preparação offline mantém a mesma assinatura de consulta, estrutura de retrato e cache; não grava indicadores nominais.
- **SQL:** antes, expressões laterais de progresso eram expandidas repetidamente, inclusive em filas de lotes anteriores à página. A migration incremental `20261225140834_acs_operacional_mapas_desempenho.sql` seleciona primeiro os IDs autorizados da página com CTE MATERIALIZED; calcula geometria, progresso e contexto apenas da página; cada progresso de edificação é materializado uma única vez. Índices direcionados a domicílios/famílias ativos e revisões/movimentos pendentes. Nenhuma tabela nova, alteração de dados, mudança de regras cadastrais, geometrias simplificadas ou migração histórica editada.
- **Consistência entre páginas:** token de revisão da associação territorial (hash de IDs, versões de vínculo e códigos de ordenação; no relatório também microárea). Se a associação mudar mantendo a mesma quantidade total, a coleta não publica retrato parcial. O token não concede autorização; cada RPC continua checando sessão, escopo, atribuição e versão. Esse mecanismo não é uma transação longa de todas as etapas cadastrais: os fatos vêm do servidor no momento de cada página, e o mapa deve ser atualizado após alteração operacional.
- **Mapa SVG:** vértices WGS84 e anéis são projetados uma vez por retrato do mapa, preservados na íntegra, com preenchimento par-ímpar para vazios. Pan/zoom não recriam caminhos nem recalculam todo o filtro. Componentes de traçado são memoizados; atualização de seleção muda visualmente apenas as entidades afetadas. Arraste agrupado por frame. Lista acessível paginada em 50 entradas (o mapa continua mostrando todos os polígonos autorizados); busca, seleção explícita da edificação e navegação por teclado mantidas. A busca nominal continua exigindo consulta cadastral, e indicadores exigem autorização correspondente. Relatório de cobertura aplica a mesma projeção e paginação. Gestão de microárea reutiliza projeções por página de até 100 lotes, e consultas canceladas/erros de carregamento não expõem seleção anterior.
- **Revogação:** mapa vinculado ao usuário que recebeu o retrato; alterações de usuário/ausência de grant removem imediatamente o mapa/cache local, a localização voluntária não é carregada para outro usuário. Revogação de grupo de indicadores descarta resposta atrasada. Gestor/ACS não recebem áreas adicionais, e não há fallback automático no mapa legado. A validade da autorização offline e protocolo de sincronização ficam na frente A06.

## Comparativo reproduzível

### Navegador Chromium local, fixture sintético

1.567 lotes e 3.134 edificações (4.701 traçados), 12 ms de latência artificial por RPC, três amostras na viewport 768×1024, mesma sessão de teste e filtros. Sem chamadas a banco remoto.

| Métrica | Base | Alterado | Variação |
|---|---:|---:|---:|
| Chamadas RPC de páginas do mapa | 32 | 16 | -50% |
| Chamadas RPC de indicadores | 16 | 16 | mantidas, concorrência limitada a 2 |
| Entradas simultâneas da lista | 1.567 | 50 | -96,8% |
| Polígonos SVG | 4.701 | 4.701 | sem perda |
| Mediana navegação até mapa e indicadores disponíveis | 1.471 ms | 946 ms | -35,7% |
| Mediana clique de deslocamento até duas frames | 83,3 ms | 33,4 ms | -59,9% |

A mediana de carga inclui tempo do servidor de desenvolvimento e latência simulada, não é tempo medido no Pages/Supabase municipal. A referência fria foi 2.857 ms antes e 2.580 ms após; não usar amostra isolada como SLA. Teste após correção em quatro dimensões: 768×1024, 820×1180, 1024×768, 1280×800, sem overflow horizontal. Capturas mostram dados exclusivamente sintéticos.

Reproduzir na raiz com Chromium real disponível:
`CHROMIUM_PATH=/caminho/chromium ACS_BENCH_SAMPLES=3 ACS_BENCH_LATENCY_MS=12 ACS_TERRITORY_SCREENSHOTS=/pasta/sintetica node scripts/territorio-fase1/benchmark-acs-territorio.mjs`. Para comparar a base, copie somente o runner à revisão inicial citada, sem as alterações funcionais, e execute nas mesmas condições.

### SQL PGlite/PostGIS, fixture sintético

Mesmas funções SQL antiga/nova, 1.567 lotes e 3.134 edificações, página de 100 em offset 700; helper interno de progresso instrumentado, emitindo NOTICE por chamada para contar trabalho. Quatro amostras por versão, mediana das três quentes.

| Métrica | Base | Alterado |
|---|---:|---:|
| Chamadas ao cálculo de progresso de edificação por página | 12.800 | 200 |
| Mediana quente (inclui custo de instrumentation/NOTICE) | 1.387 ms | 28 ms |
| Payload resultante | referência | igualdade estrutural JSON, salvo token scope_revision |

A redução de chamadas de 98,4% é evidência de trabalho evitado na fixture; os tempos incluem custo artificial do NOTICE, não representam carga municipal real. PGlite não substitui PostgreSQL 17.6/PostGIS 3.3.7. Reproduzir na raiz com dependências instaladas em scripts/territorio-fase1: `node scripts/territorio-fase1/benchmark-acs-territorio-sql.mjs`.

## Revisão independente e rastreabilidade — Grupo 1

| Verificação | Resultado local |
|---|---|
| Origem DXF e fases de cartografia | Extrator mantém hash; geometrias e referências auxiliares permanecem brutas, SRID 0; hipótese 31982 não confirmada. Nenhuma inferência de endereço/limite/ocupação, nenhuma alteração de origem. |
| Identidade permanente de lotes/edificações | A consulta permanece sobre municipal_lots, municipal_buildings, municipal_building_lot_links e versão publicada; nenhum cadastro paralelo. Seleção de uma edificação explícita, não presume associação. |
| Microáreas e atribuição | Contexto derivado da sessão/lotação. Revisão administrativa de vínculos com justificativa/versionamento; teste de mudança com mesma cardinalidade detecta revisão obsoleta. |
| Mapa, busca e status | Busca por código, endereço existente e tipo; nominal somente com grant de consulta, filtros por fatos reais do servidor; cores das etapas permanecem derivadas das regras de inventário/cadastro, não do clique. Paginação da lista sem retirar polígonos do mapa. |
| Limites, referências viárias | Prévia administrativa privada e revisão auditada, sem promover rótulos isolados a ruas/endereço ou perímetro legal. |
| Governança, RLS e auditoria | RPCs preservam guards, SECURITY DEFINER em app_private, wrappers públicos invoker e grants explícitos; não há acesso novo a tabelas privadas. Resultado anterior/novo idêntico na cadeia integrada e nega área/município errado, anônimo; frontend descarta resposta cancelada e cache ao revogar. |
| Cadastro único e integrações | Progressos consultam registros canônicos de domicílio, família e pessoa com status ativo, inventário confirmado e pendências; sem gerar cópias ou integração oficial. |
| Operação de campo e tablet | Chromium percorreu importação/preview/fusão de referência, registro, revisão, publicação simulada, delimitação, busca, seleção multi-edificação, cores somente após retorno servidor e filtros; quatro viewports. |

## Evidência local

- Cadeia ACS integrada de segurança com as funções reais e fixture: **308 verificações**, 7 novas (paridade exata mapa/relatório, token estável/alterado, escopo e anônimo negados).
- 17 Vitest nos componentes/helper territorial, incluindo concorrência máxima, cancelamento, revisão divergente, IDs repetidos, 120 lotes com lista de 50, revogação sem cache, anéis e ausência de geometria.
- Chromium sintético: 12 verificações do fluxo territorial; benchmark de 3 amostras e quatro viewports sem overflow.
- Python extrator: 4 verificações. Cadeia territorial sintética: 298 verificações; com manifesto privado atualizado: 313 verificações (inclui os cenários condicionais). O SHA-256 do DXF original permaneceu 7eb2f4ea33f141976ead8c906a378a9ff28b46c04afb2c6cd171b288ffca4dd1 antes/depois, 6.148.364 bytes. Inventário: 1.567 lotes, 2.773 contornos de edificações, 227 referências auxiliares. Nenhuma transformação ou vínculo real foi publicado.
- O manifesto privado e o DXF não entram no ZIP. A validação técnica de CRS, publicação/análise municipal, autenticação real e desempenho sob rede/dados/carga municipal continuam para homologação. Não houve acesso de escrita ao projeto ativo.
