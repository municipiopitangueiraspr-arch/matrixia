# Contrato de integração — visualizador cartográfico do Território

## Objetivo e fronteiras

O visualizador apresenta e inspeciona feições cartográficas recebidas de uma versão publicada. Ele não é dono de consultas ou persistência: `IntegratedTerritoryModule` mantém as consultas Supabase, o vínculo explícito com a versão publicada e a paginação em blocos de 1.000 registros. `TerritoryMapRenderer` e `TerritoryFeatureInspector` são componentes de apresentação e recebem dados tipados por props.

Este contrato é somente de leitura. Não inclui CRUD de lote, pessoas, famílias, domicílios, endereços ou uso do solo; não associa textos a lotes por proximidade; não expande blocos DXF; não cria geometrias ou vínculos que a fonte não confirmou; não expõe campos de domínio pessoal. A consulta apresentada ao usuário nunca substitui uma versão publicada ausente por um rascunho.

## Tipos públicos

Os tipos vivem em `client/src/components/territoryMapFeatures.ts` e `client/src/components/mapLogic.ts`:

- `TerritoryMapVersion`: identificador, nome de arquivo e datas/situação da versão publicada.
- `TerritoryDxfMapFeature`: identidade composta pela versão e pelo `entity_index`, camada, tipo, `handle`, texto recebido, referência de origem versionada, geometria reconhecida ou `null`, e localização recebida ou `null`.
- `TerritoryMapLayer`: identidade normalizada da camada, nome de origem, cor de apresentação, contagem de entidades, contagem de feições desenháveis, visibilidade e disponibilidade (`ready` / `no-renderable-features`).
- `TerritoryMapFeatureSelection`: união discriminada para seleção de lote ou entidade DXF; uma seleção DXF inclui versão, índice da entidade e camada.
- `TerritoryMapFeatureLoadState`: estado tipado da carga de feições, versão, páginas concluídas e entidades recebidas.
- `TerritoryMapFocusRequest`: intenção explícita de localizar uma feição, com `versionId`, `featureId`, `layerId` e localização quando disponível.

`MapLoadState<T>` discrimina `idle`, `loading`, `ready` e `error`; carregamentos paginados podem carregar `progress.pagesLoaded` e `progress.entitiesLoaded`. Um consumidor deve tratar cada estado antes de exibir contagens ou opções.

## Geometrias: observação, não inferência

`createTerritoryDxfMapFeatures` classifica apenas o conteúdo persistido:

- `LWPOLYLINE`/`POLYLINE` é área quando `metadata.closed === true` e a geometria recebida forma uma área não degenerada; sem isso, só pode ser linha se houver extensão linear recebida.
- `LINE`, `ARC`, `SPLINE` e polilinhas abertas são linha somente quando há coordenadas recebidas com extensão distinta. O parser atual pode não fornecer geometria para alguns desses tipos; nesses casos a feição permanece inspecionável sem desenho.
- `POINT` usa o ponto de inserção recebido ou uma coordenada efetivamente recebida.
- `INSERT` usa exclusivamente o ponto de inserção persistido. Pares geométricos auxiliares não são expandidos como contorno de bloco.
- `TEXT`, `MTEXT`, `ATTRIB` e `ATTDEF` são texto quando conteúdo e ponto de inserção estão disponíveis; sem conteúdo, continuam localizáveis pelo ponto recebido.
- Tipos sem geometria suportada continuam listados quando a entidade existe; o inspetor explica que a geometria não está disponível. Geometrias com vértices inválidos não são “corrigidas” pela remoção de pontos.

A posição exibida atualmente é transformada pelo controlador para o espaço de desenho do SVG. Não é apresentada como coordenada geográfica, CRS, área oficial ou medida de origem.

## Componentes e estado

### `TerritoryMapRenderer`

Recebe `versionId`, `features`, `layers`, `selection`, `zoom`, `isFocusContext` e `onSelectFeature`. Renderiza somente feições da versão e camadas visíveis. Áreas, linhas, pontos/inserções e âncoras de texto usam elementos SVG focáveis por teclado; setas percorrem as feições visíveis, e Enter/Espaço selecionam. Marcadores pontuais usam traços de tamanho visual controlado, nunca um círculo gigante de realce.

A escolha de feição no mapa dispara a seleção e uma solicitação de localização. A versão e a camada fazem parte da identidade para que um índice igual em outra importação não seja confundido.

### `TerritoryFeatureInspector`

Recebe versão, catálogo de camadas, feições, `featureLoad`, seleção, lote em foco e handlers tipados de seleção/localização. Permite escolher camada, filtrar feições por tipo/índice/handle/texto e selecionar uma feição. A lista de opções mostra no máximo 250 resultados por vez para não criar milhares de opções DOM; a busca pode refinar a lista. A ação “Localizar no mapa” fica indisponível sem geometria nem coordenada recebida e, quando viável, torna visível a camada selecionada e enquadra a feição.

O painel diferencia ausência de versão, carga, erro da versão, versão sem entidades e camada existente sem geometria desenhável. A origem expõe somente identificadores e campos cartográficos DXF retornados.

## Exemplo de composição

```tsx
<TerritoryMapRenderer
  versionId={publishedVersion?.id ?? null}
  features={versionFeatures}
  layers={layers}
  selection={selection}
  zoom={view.zoom}
  isFocusContext={Boolean(selectedLot)}
  onSelectFeature={(feature) => focusFeature({
    versionId: feature.versionId,
    featureId: feature.id,
    layerId: feature.layerId,
    location: feature.location,
  })}
/>

<TerritoryFeatureInspector
  version={publishedVersion}
  features={versionFeatures}
  layers={layers}
  featureLoad={featureLoad}
  selection={selection}
  selectedLayerId={selectedLayerId}
  selectedFeatureId={selectedFeatureId}
  lot={selectedLot}
  onSelectLayer={setSelectedLayerId}
  onSelectFeature={setSelectedFeatureId}
  onLocateFeature={focusFeature}
/>
```

O consumidor implementa `focusFeature` como ação de apresentação (ativar a camada e ajustar o viewport), não como mutation. Antes de aplicá-la, deve confirmar que a versão e a camada ainda correspondem à feição resolvida no catálogo carregado.

## Regras de versão e camadas

1. A entidade DXF é lida com `import_id` da versão publicada e consulta paginada ordenada por `entity_index`.
2. `handle` não é identidade global; a referência inclui `importId` e `entityIndex`.
3. Camadas adicionais iniciam desligadas. A camada de lotes permanece sob sua representação já validada.
4. A lista de camadas inclui entidades não desenháveis para inspeção técnica e sinaliza a indisponibilidade de geometria; contagem de entidades não é contagem de feições renderizadas.
5. Estado de erro ou ausência da versão publicada não autoriza fallback para draft.
6. Páginas recebidas são comunicadas enquanto a consulta progride; o viewer libera a interação normal ao concluir a carga paginada ou apresenta erro explícito.

## Testes associados

- `client/src/components/territoryMapFeatures.test.tsx`: classificação, identidade por versão, tratamento de geometria inválida, camadas e estados de carga.
- `client/src/components/IntegratedLotsWorkspace.test.tsx`: seleção, inspeção, foco, camadas iniciais ocultas, teclado, formas renderizadas e ausência de geometrias inventadas.
- `client/src/components/IntegratedTerritoryModule.test.tsx`: consultas sem CRUD, origem selecionada, fallback de rascunho, estados e paginação com mais de 1.000 entidades.
- `client/src/lib/mapLogic.test.ts`: enquadramento de polígonos, linhas e pontos.
