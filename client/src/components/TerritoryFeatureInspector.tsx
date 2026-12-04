import { useMemo, useState } from "react";
import {
  describeTerritoryFeatureGeometry,
  type TerritoryDxfMapFeature,
  type TerritoryMapFeatureLoadState,
  type TerritoryMapFeatureSelection,
  type TerritoryMapFocusRequest,
  type TerritoryMapLayer,
  type TerritoryMapVersion,
} from "./territoryMapFeatures";

export type TerritoryLotInspectionRecord = Readonly<{
  id: string;
  mapLotId: string | null;
  label: string;
  block: string;
  street: string;
  neighborhood: string;
  status: "Conferido" | "Pendente";
  sourceHandle?: string | null;
  layerName?: string | null;
  hasGeometry: boolean;
}>;

export type TerritoryFeatureInspectorProps = Readonly<{
  version: TerritoryMapVersion | null;
  layers: readonly TerritoryMapLayer[];
  features: readonly TerritoryDxfMapFeature[];
  featureLoad: TerritoryMapFeatureLoadState;
  selection: TerritoryMapFeatureSelection;
  selectedLayerId: string;
  selectedFeatureId: string;
  lot: TerritoryLotInspectionRecord | null;
  onSelectLayer: (layerId: string) => void;
  onSelectFeature: (featureId: string) => void;
  onLocateFeature: (request: TerritoryMapFocusRequest) => void;
}>;

function optionLabel(feature: TerritoryDxfMapFeature) {
  const handle = feature.handle ? ` · ${feature.handle}` : "";
  return `${feature.entityType} · entidade ${feature.entityIndex}${handle}`;
}

export function TerritoryFeatureInspector({
  version,
  layers,
  features,
  featureLoad,
  selection,
  selectedLayerId,
  selectedFeatureId,
  lot,
  onSelectLayer,
  onSelectFeature,
  onLocateFeature,
}: TerritoryFeatureInspectorProps) {
  const loadState = featureLoad.state;
  const [featureSearch, setFeatureSearch] = useState("");
  const layer = layers.find((candidate) => candidate.id === selectedLayerId) || null;
  const featuresInLayer = useMemo(
    () => features.filter((feature) => feature.versionId === version?.id && feature.layerId === selectedLayerId),
    [features, selectedLayerId, version?.id],
  );
  const filteredFeatures = useMemo(() => {
    const query = featureSearch.trim().toLocaleLowerCase("pt-BR");
    const matching = query
      ? featuresInLayer.filter((feature) => [feature.entityType, String(feature.entityIndex), feature.handle || "", feature.textContent || ""]
        .join(" ").toLocaleLowerCase("pt-BR").includes(query))
      : featuresInLayer;
    return matching.slice(0, 250);
  }, [featureSearch, featuresInLayer]);
  const currentFeatureId = selection?.kind === "dxf" ? selection.featureId : selection?.kind === "lot" ? "" : selectedFeatureId;
  const selectedFeature = features.find((feature) => feature.id === currentFeatureId) || null;
  const hasMoreResults = filteredFeatures.length < featuresInLayer.length
    && (!featureSearch.trim() || featuresInLayer.filter((feature) => [feature.entityType, String(feature.entityIndex), feature.handle || "", feature.textContent || ""]
      .join(" ").toLocaleLowerCase("pt-BR").includes(featureSearch.trim().toLocaleLowerCase("pt-BR"))).length > filteredFeatures.length);

  return (
    <aside className="integrated-lots-dossier territory-feature-inspector" aria-live="polite" aria-label="Inspetor cartográfico">
      <section className="territory-feature-picker" aria-label="Selecionar camada e feição para inspeção">
        <div className="integrated-lots-dossier-heading">
          <div>
            <span className="integrated-lots-eyebrow">Inspetor cartográfico</span>
            <h3>Camadas e feições</h3>
          </div>
        </div>
        {!version ? (
          <p className="territory-inspector-state" role="status">Nenhuma versão publicada está disponível. Rascunhos não são usados como alternativa.</p>
        ) : loadState.status === "idle" || loadState.status === "loading" ? (
          <p className="territory-inspector-state" role="status" aria-busy="true">
            Carregando as entidades da versão publicada…
            {featureLoad.loadedEntities > 0 && <> {featureLoad.loadedEntities.toLocaleString("pt-BR")} entidades recebidas em {featureLoad.loadedPages.toLocaleString("pt-BR")} página(s).</>}
          </p>
        ) : loadState.status === "error" ? (
          <p className="territory-inspector-state is-error" role="alert">Não foi possível carregar as entidades da versão publicada: {loadState.error}</p>
        ) : !features.length ? (
          <p className="territory-inspector-state" role="status">Nenhuma entidade DXF foi retornada para esta versão publicada.</p>
        ) : (
          <>
            <label className="territory-inspector-field">
              <span>Camada de origem</span>
              <select aria-label="Selecionar camada para inspeção" value={selectedLayerId} onChange={(event) => onSelectLayer(event.target.value)}>
                {layers.map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {candidate.label} · {candidate.entityCount.toLocaleString("pt-BR")} entidades
                  </option>
                ))}
              </select>
            </label>
            {layer && <p className={`territory-layer-availability is-${layer.availability}`} role="status">
              {layer.availability === "ready"
                ? `${layer.renderableFeatureCount.toLocaleString("pt-BR")} feições com geometria representável nesta camada.`
                : "A camada existe na origem, mas não há geometria suportada para desenhar. As entidades seguem inspecionáveis."}
            </p>}
            {layer && featuresInLayer.length > 0 && <>
              <label className="territory-inspector-field">
                <span>Localizar feição na lista</span>
                <input
                  type="search"
                  aria-label="Filtrar feições da camada"
                  placeholder="Tipo, índice, handle ou texto DXF"
                  value={featureSearch}
                  onChange={(event) => setFeatureSearch(event.target.value)}
                />
              </label>
              <label className="territory-inspector-field">
                <span>Feição</span>
                <select
                  aria-label="Selecionar feição para inspeção"
                  value={selectedFeature && selectedFeature.layerId === selectedLayerId ? currentFeatureId : ""}
                  onChange={(event) => onSelectFeature(event.target.value)}
                >
                  <option value="">Selecione uma feição</option>
                  {filteredFeatures.map((feature) => <option key={feature.id} value={feature.id}>{optionLabel(feature)}</option>)}
                </select>
              </label>
              <p className="territory-inspector-count" role="status">
                {featuresInLayer.length.toLocaleString("pt-BR")} entidades na camada · {filteredFeatures.length.toLocaleString("pt-BR")} opção(ões) listada(s)
                {hasMoreResults ? " · refine a busca para exibir outras" : ""}
              </p>
            </>}
          </>
        )}
      </section>

      {selectedFeature ? (
        <section className="territory-feature-source" aria-label="Detalhes da entidade DXF selecionada">
          <div className="integrated-lots-dossier-heading">
            <div>
              <span className="integrated-lots-eyebrow">Origem observada</span>
              <h3>{selectedFeature.entityType} · entidade {selectedFeature.entityIndex}</h3>
            </div>
          </div>
          <dl className="integrated-lots-dossier-grid">
            <div><dt>Versão publicada</dt><dd>{version ? `${version.fileName || "Versão publicada"} · ${version.id}` : "Indisponível"}</dd></div>
            <div><dt>Camada DXF</dt><dd>{selectedFeature.layerName || "Camada sem nome"}</dd></div>
            <div><dt>Handle DXF</dt><dd>{selectedFeature.handle || "Não informado na origem"}</dd></div>
            <div><dt>Índice da entidade</dt><dd>{selectedFeature.entityIndex}</dd></div>
            <div><dt>Geometria recebida</dt><dd>{describeTerritoryFeatureGeometry(selectedFeature)}</dd></div>
            <div><dt>Referência de origem</dt><dd>{selectedFeature.source.importId} · entidade {selectedFeature.source.entityIndex}</dd></div>
            {selectedFeature.textContent && <div className="territory-source-text"><dt>Texto DXF recebido</dt><dd>{selectedFeature.textContent}</dd></div>}
          </dl>
          {!selectedFeature.location && !selectedFeature.geometry && <p className="integrated-lots-geometry-note" role="status">A origem não forneceu geometria nem ponto de inserção para localizar esta entidade.</p>}
          <button
            type="button"
            className="territory-inspector-locate"
            disabled={!selectedFeature.location && !selectedFeature.geometry}
            onClick={() => onLocateFeature({
              versionId: selectedFeature.versionId,
              featureId: selectedFeature.id,
              layerId: selectedFeature.layerId,
              location: selectedFeature.location,
            })}
          >
            Localizar no mapa
          </button>
        </section>
      ) : lot ? (
        <section className="territory-lot-source" aria-label="Origem do lote em foco">
          <div className="integrated-lots-dossier-heading">
            <div>
              <span className="integrated-lots-eyebrow">Inspeção da feição</span>
              <h3>{lot.label || "Lote sem identificação"}</h3>
            </div>
            <span className={`integrated-lot-status${lot.status === "Pendente" ? " is-pending" : ""}`} aria-label={`Verificação geométrica: ${lot.status}`}>
              {lot.status}
            </span>
          </div>
          <dl className="integrated-lots-dossier-grid">
            <div><dt>Identificador da geometria</dt><dd>{lot.mapLotId || lot.id}</dd></div>
            <div><dt>Origem DXF / handle</dt><dd>{lot.sourceHandle || "Não informado"}</dd></div>
            <div><dt>Camada DXF</dt><dd>{lot.layerName || "Não informada"}</dd></div>
            <div><dt>Versão publicada</dt><dd>{version ? `${version.fileName || "Versão publicada"} · ${version.id}` : "Indisponível"}</dd></div>
            <div><dt>Verificação geométrica</dt><dd>{lot.status}</dd></div>
            <div><dt>Quadra (origem DXF)</dt><dd>{lot.block || "Não informada na origem DXF"}</dd></div>
            <div><dt>Logradouro (origem DXF)</dt><dd>{lot.street || "Não informado na origem DXF"}</dd></div>
            <div><dt>Bairro (origem DXF)</dt><dd>{lot.neighborhood || "Não informado na origem DXF"}</dd></div>
          </dl>
          {!lot.hasGeometry && <p className="integrated-lots-geometry-note" role="status">Geometria indisponível para inspeção cartográfica.</p>}
        </section>
      ) : (
        <div className="integrated-lots-dossier-empty">
          <strong>Selecione uma feição</strong>
          <span>Escolha um lote ou uma entidade DXF para inspecionar a origem e, quando houver coordenada recebida, localizá-la no mapa.</span>
        </div>
      )}
    </aside>
  );
}
