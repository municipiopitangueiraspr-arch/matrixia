import {verifyAdminDestination} from "@/mia/space/domains/admin";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, History, Layers3, Map as MapIcon, Menu, Upload, X } from "lucide-react";
import type { User } from "@supabase/supabase-js";
import type { LucideIcon } from "lucide-react";
import { useDialog } from "@/contexts/DialogContext";
import { supabase } from "@/lib/supabase";
import { IntegratedLotsWorkspace } from "./IntegratedLotsWorkspace";
import { MapPreparationWorkspace } from "./MapPreparationWorkspace";
import { CartographyAdminWorkspace } from "./CartographyAdminWorkspace";
import { getLotGeometryBounds, normalizeDxfLayerName, type DxfMapEntity, type FocusedLotId, type MapLoadState, type MapLotPoint, type PublishedMapVersion } from "./mapLogic";
import { createLotSpatialReference, type LotSpatialReference } from "./territorySpatialContract";
import { summarizeQuadraPointAnnotations, validateTerritoryIssues, type TerritoryIssue } from "./territoryIssues";

type Point = { x: number; y: number };
type Lot = {
  id: string;
  mapLotId: string;
  spatialReference: LotSpatialReference;
  sourceHandle: string;
  layerName: string | null;
  label: string;
  block: string;
  street: string;
  neighborhood: string;
  searchText: string;
  status: "Conferido" | "Pendente";
  displayGeometry: Point[];
};
type ImportEntry = {
  id: string;
  file: string;
  features: number | null;
  lots: number | null;
  problematic: number | null;
  createdAt: string | null;
  publishedAt: string | null;
  status: string;
  current: boolean;
  countSemanticsAudited: boolean;
};
type Tab = "map" | "imports" | "pending" | "postgis-review";
const TERRITORY_PAGE_SIZE = 1000;
const navigation: [Tab, string, LucideIcon][] = [
  ["map", "Mapa", MapIcon],
  ["imports", "Importações e versões", Upload],
  ["pending", "Pendências cartográficas", AlertTriangle],
  ["postgis-review", "Gestão PostGIS", Layers3],
];
const importStatusLabels: Record<string, string> = {
  DRAFT: "Rascunho", PUBLISHED: "Publicado", ARCHIVED: "Arquivado", ERROR: "Erro",
};

function geometryPoint(value: unknown): Point | null {
  if (Array.isArray(value)) {
    const x = Number(value[0]);
    const y = Number(value[1]);
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  }
  if (!value || typeof value !== "object") return null;
  const candidate = value as { x?: unknown; y?: unknown };
  const x = Number(candidate.x);
  const y = Number(candidate.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}
function geometryPoints(value: unknown): Point[] {
  if (!Array.isArray(value)) return [];
  const points = value.map(geometryPoint);
  return points.every((point): point is Point => Boolean(point)) ? points : [];
}
async function fetchPublishedLots(importId: string) {
  const rows: Array<Record<string, unknown>> = [];
  for (let offset = 0; ; offset += TERRITORY_PAGE_SIZE) {
    const { data, error } = await supabase.from("census_territory_map_lots")
      .select("id,source_handle,label,geometry,is_valid,cadastral_label,street_name,neighborhood_name,block_reference")
      .eq("import_id", importId).order("source_handle", { ascending: true }).order("id", { ascending: true })
      .range(offset, offset + TERRITORY_PAGE_SIZE - 1);
    if (error) throw new Error(`Não foi possível carregar os lotes publicados: ${error.message}`);
    const page = (data || []) as Array<Record<string, unknown>>;
    rows.push(...page);
    if (page.length < TERRITORY_PAGE_SIZE) return rows;
  }
}
async function fetchPublishedDxfEntities(
  importId: string,
  onPageLoaded?: (pagesLoaded: number, entitiesLoaded: number) => void,
): Promise<DxfMapEntity[]> {
  const entities: DxfMapEntity[] = [];
  let pagesLoaded = 0;
  for (let offset = 0; ; offset += TERRITORY_PAGE_SIZE) {
    const { data, error } = await supabase.from("census_map_dxf_entities")
      .select("entity_index,entity_type,layer_name,handle,text_content,metadata,geometry,insertion_point")
      .eq("import_id", importId).order("entity_index", { ascending: true })
      .range(offset, offset + TERRITORY_PAGE_SIZE - 1);
    if (error) throw new Error(`Não foi possível carregar as camadas da versão publicada: ${error.message}`);
    const page = (data || []) as Array<Record<string, unknown>>;
    entities.push(...page.map(row => {
      const geometry = geometryPoints(row.geometry).map(({ x, y }) => [x, y] as const);
      const insertion = geometryPoint(row.insertion_point);
      const rawMetadata = row.metadata && typeof row.metadata === "object" && !Array.isArray(row.metadata)
        ? row.metadata as Record<string, unknown>
        : null;
      return {
        entity_index: Number(row.entity_index),
        entity_type: String(row.entity_type || "UNKNOWN"),
        layer_name: typeof row.layer_name === "string" ? row.layer_name : null,
        handle: typeof row.handle === "string" ? row.handle : null,
        text_content: typeof row.text_content === "string" ? row.text_content : null,
        metadata: rawMetadata
          ? { closed: typeof rawMetadata.closed === "boolean" ? rawMetadata.closed : undefined }
          : null,
        geometry: geometry.length ? geometry : null,
        insertion_point: insertion ? [insertion.x, insertion.y] as const : null,
      };
    }).filter(entity => Number.isSafeInteger(entity.entity_index) && entity.entity_index >= 0));
    pagesLoaded += 1;
    onPageLoaded?.(pagesLoaded, entities.length);
    if (page.length < TERRITORY_PAGE_SIZE) return entities;
  }
}
async function captureAsync<T>(request: PromiseLike<T>): Promise<{ data: T | null; error: string | null }> {
  try { return { data: await request, error: null }; }
  catch (error) { return { data: null, error: error instanceof Error ? error.message : String(error) }; }
}
function getPublishedMapBounds(lotRows: Array<Record<string, unknown>>, entities: DxfMapEntity[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const include = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x); minY = Math.min(minY, y);
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
  };
  for (const row of lotRows) {
    const geometry = geometryPoints(row.geometry);
    if (!getLotGeometryBounds(geometry.map(({ x, y }) => [x, y] as const))) continue;
    geometry.forEach(({ x, y }) => include(x, y));
  }
  if (Number.isFinite(minX)) return { minX, minY, maxX, maxY };
  for (const entity of entities) {
    if (normalizeDxfLayerName(entity.layer_name) === "lotes urbanos") continue;
    for (const [x, y] of entity.geometry || []) include(x, y);
    if (entity.insertion_point) include(...entity.insertion_point);
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : undefined;
}
function toDisplayPoint(point: Point, bounds: ReturnType<typeof getPublishedMapBounds>): Point {
  if (!bounds) return { x: 50, y: 50 };
  return {
    x: 7 + ((point.x - bounds.minX) / Math.max(bounds.maxX - bounds.minX, 1)) * 86,
    y: 9 + (1 - (point.y - bounds.minY) / Math.max(bounds.maxY - bounds.minY, 1)) * 78,
  };
}
function declaredCount(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}
function formatCount(value: number | null) { return value === null ? "—" : value.toLocaleString("pt-BR"); }
function formatDate(value: string | null) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("pt-BR");
}

export function IntegratedTerritoryModule({ user, onBack, onLogout,initialScreen }: { user: User; onBack: () => void; onLogout: () => void;initialScreen?:string }) {
  const [entryState,setEntryState]=useState<"checking"|"ready"|"denied">(initialScreen!==undefined?"checking":"ready");
  const { confirm } = useDialog();
  const [tab, setTab] = useState<Tab>("map");
  useEffect(()=>{
    if(initialScreen===undefined){setEntryState("ready");return;}
    let live=true;setEntryState("checking");
    void verifyAdminDestination(user.id,{kind:"territory",screen:initialScreen}).then(ok=>{if(!live)return;if(ok){setTab(initialScreen as Tab);setEntryState("ready");}else setEntryState("denied")}).catch(()=>{if(live)setEntryState("denied")});
    return()=>{live=false};
  },[user.id,initialScreen]);
  const [lots, setLots] = useState<Lot[]>([]);
  const [lotsLoadError, setLotsLoadError] = useState<string | null>(null);
  const [imports, setImports] = useState<ImportEntry[]>([]);
  const [importsError, setImportsError] = useState<string | null>(null);
  const [publishedMap, setPublishedMap] = useState<PublishedMapVersion | null>(null);
  const [dxfEntityState, setDxfEntityState] = useState<MapLoadState<DxfMapEntity[]>>({ status: "loading", data: null, error: null });
  const [focusedLotId, setFocusedLotId] = useState<FocusedLotId>(null);
  const [focusEntityIndex, setFocusEntityIndex] = useState<number | null>(null);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const navToggleRef = useRef<HTMLButtonElement | null>(null);
  const navCloseRef = useRef<HTMLButtonElement | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);
  const loadSequence = useRef(0);
  const displayName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "Usuário";
  const filteredLots = useMemo(() => lots.filter(lot => lot.searchText.includes(search.trim().toLowerCase())), [lots, search]);
  // Não confundir falta de endereço, tipo de uso ou vínculo setorial com falha cartográfica.
  const pendingLots = useMemo(() => lots.filter(lot => lot.status === "Pendente"), [lots]);
  const publishedEntities = dxfEntityState.status === "ready" ? dxfEntityState.data : [];
  const pendingIssues = useMemo(() => publishedMap
    ? validateTerritoryIssues(publishedMap.id, pendingLots, publishedEntities)
    : [], [pendingLots, publishedEntities, publishedMap]);
  const quadraAnnotations = useMemo(() => summarizeQuadraPointAnnotations(publishedEntities), [publishedEntities]);
  const hasQuadraPointLayer = publishedEntities.some(entity => normalizeDxfLayerName(entity.layer_name) === "quadras point");
  const focusIssue = (issue: TerritoryIssue) => {
    setSearch("");
    setFocusedLotId(issue.source.lotId);
    setFocusEntityIndex(issue.source.lotId ? null : issue.source.entityIndex);
    setTab("map");
  };
  const layerCount = useMemo(() => dxfEntityState.status === "ready"
    ? new Set(dxfEntityState.data.map(entity => normalizeDxfLayerName(entity.layer_name) || "sem nome")).size
    : null, [dxfEntityState]);
  const closeNavigationDrawer = () => { setNavDrawerOpen(false); navToggleRef.current?.focus(); };
  const handleSidebarKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (!navDrawerOpen) return;
    if (event.key === "Escape") { event.preventDefault(); closeNavigationDrawer(); return; }
    if (event.key !== "Tab") return;
    const focusable = [...(sidebarRef.current?.querySelectorAll<HTMLElement>("button:not([disabled])") || [])];
    if (!focusable.length) return;
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
    else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
  };
  useEffect(() => {
    if (!navDrawerOpen) return;
    const overflow = document.body.style.overflow, padding = document.body.style.paddingRight;
    const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
    if (scrollbarWidth > 0) document.body.style.paddingRight = `${scrollbarWidth}px`;
    document.body.style.overflow = "hidden"; navCloseRef.current?.focus();
    return () => { document.body.style.overflow = overflow; document.body.style.paddingRight = padding; };
  }, [navDrawerOpen]);
  useEffect(() => {
    const closeOutsideCompactDesktop = () => {
      if (window.innerWidth > 900 && window.innerWidth < 1200) return;
      if (!navDrawerOpen) return;
      if (sidebarRef.current?.contains(document.activeElement)) sidebarRef.current.querySelector<HTMLButtonElement>(".integrated-nav-group button.active")?.focus();
      setNavDrawerOpen(false);
    };
    window.addEventListener("resize", closeOutsideCompactDesktop);
    return () => window.removeEventListener("resize", closeOutsideCompactDesktop);
  }, [navDrawerOpen]);

  const loadData = useCallback(async () => {
    const sequence = ++loadSequence.current;
    const isCurrentLoad = () => sequence === loadSequence.current;
    setLoading(true); setLotsLoadError(null); setImportsError(null);
    setPublishedMap(null); setLots([]); setFocusedLotId(null);
    setDxfEntityState({ status: "loading", data: null, error: null });
    const initialLoad = await captureAsync(Promise.all([
      supabase.from("census_map_imports")
        .select("id,file_name,status,total_features,valid_features,problematic_features,raw_metadata,created_at,is_current,published_at")
        .order("created_at", { ascending: false }).limit(50),
      supabase.from("census_territory_map_imports")
        .select("id,file_name,status,published_at,division_saved_at,is_current")
        .order("published_at", { ascending: false }).limit(1),
    ]));
    if (!isCurrentLoad()) return;
    const failPublishedLoad = (message: string) => {
      setLotsLoadError(message); setDxfEntityState({ status: "error", data: null, error: message }); setLoading(false);
    };
    if (initialLoad.error || !initialLoad.data) {
      setImports([]); setImportsError(initialLoad.error || "Histórico de importações indisponível.");
      failPublishedLoad(initialLoad.error || "Não foi possível consultar o mapa territorial publicado."); return;
    }
    const [importsResult, publishedResult] = initialLoad.data;
    if (importsResult.error) { setImports([]); setImportsError(importsResult.error.message); }
    else setImports((importsResult.data || []).map(row => {
      const metadata = row.raw_metadata && typeof row.raw_metadata === "object" ? row.raw_metadata as { count_semantics_version?: unknown; counts?: { invalid_lot_geometries?: unknown } } : null;
      const countSemanticsAudited = metadata?.count_semantics_version === "territory-import-counts-v1";
      return {
        id: row.id, file: row.file_name, status: row.status, current: row.is_current,
        features: declaredCount(row.total_features), lots: declaredCount(row.valid_features),
        problematic: countSemanticsAudited ? declaredCount(metadata?.counts?.invalid_lot_geometries) : null,
        countSemanticsAudited,
        createdAt: row.created_at, publishedAt: row.published_at,
      };
    }));
    if (publishedResult.error) { failPublishedLoad(publishedResult.error.message); return; }
    const publishedRow = ((publishedResult.data || [])[0] || null) as Record<string, unknown> | null;
    if (!publishedRow) { setDxfEntityState({ status: "ready", data: [], error: null }); setLoading(false); return; }
    const importId = String(publishedRow.id || "");
    if (!importId) { failPublishedLoad("A versão publicada não retornou um identificador válido."); return; }
    setPublishedMap({
      id: importId, fileName: typeof publishedRow.file_name === "string" ? publishedRow.file_name : null, status: "PUBLISHED",
      publishedAt: typeof publishedRow.published_at === "string" ? publishedRow.published_at : null,
      divisionSavedAt: typeof publishedRow.division_saved_at === "string" ? publishedRow.division_saved_at : null,
    });
    let dxfProgress = { pagesLoaded: 0, entitiesLoaded: 0 };
    const [lotRowsResult, dxfRowsResult] = await Promise.all([
      captureAsync(fetchPublishedLots(importId)), captureAsync(fetchPublishedDxfEntities(importId, (pagesLoaded, entitiesLoaded) => {
        dxfProgress = { pagesLoaded, entitiesLoaded };
        if (isCurrentLoad()) setDxfEntityState({ status: "loading", data: null, error: null, progress: dxfProgress });
      })),
    ]);
    if (!isCurrentLoad()) return;
    const lotRows = lotRowsResult.data || [], rawDxfEntities = dxfRowsResult.data || [];
    const bounds = getPublishedMapBounds(lotRows, rawDxfEntities);
    if (lotRowsResult.error) setLotsLoadError(lotRowsResult.error);
    else setLots(lotRows.map(row => {
      const geometry = geometryPoints(row.geometry);
      const id = String(row.id), sourceHandle = String(row.source_handle || "");
      const layerName: string | null = null;
      const label = String(row.cadastral_label || row.label || "Lote sem identificação");
      const block = String(row.block_reference || ""), street = String(row.street_name || ""), neighborhood = String(row.neighborhood_name || "");
      return {
        id, mapLotId: id, sourceHandle, layerName, label, block, street, neighborhood,
        spatialReference: createLotSpatialReference({ importId, geometryId: id, sourceHandle, layerName }),
        searchText: `${id} ${sourceHandle} ${layerName || ""} ${label} ${block} ${street} ${neighborhood}`.toLowerCase(),
        status: row.is_valid === true && getLotGeometryBounds(geometry.map(({ x, y }) => [x, y] as const)) ? "Conferido" as const : "Pendente" as const,
        displayGeometry: geometry.map(point => toDisplayPoint(point, bounds)),
      };
    }));
    if (dxfRowsResult.error) setDxfEntityState({ status: "error", data: null, error: dxfRowsResult.error, progress: dxfProgress });
    else setDxfEntityState({ status: "ready", error: null, progress: dxfProgress, data: rawDxfEntities.map(entity => ({
      ...entity,
      geometry: entity.geometry?.map(([x, y]) => { const point = toDisplayPoint({ x, y }, bounds); return [point.x, point.y] as MapLotPoint; }) || null,
      insertion_point: entity.insertion_point ? (() => { const point = toDisplayPoint({ x: entity.insertion_point[0], y: entity.insertion_point[1] }, bounds); return [point.x, point.y] as MapLotPoint; })() : null,
    })) });
    setLoading(false);
  }, []);
  useEffect(() => { if(entryState!=="ready")return;void loadData(); return () => { loadSequence.current += 1; }; }, [loadData,entryState]);
  const currentImportStatus = loading ? "—" : lotsLoadError && !publishedMap ? "Indisponível" : publishedMap ? "Publicado" : "Não publicado";

  if(entryState!=="ready")return <main className="dashboard-shell"><p role={entryState==="checking"?"status":"alert"}>{entryState==="checking"?"Confirmando acesso territorial…":"A atividade territorial não está disponível com as permissões atuais."}</p><button type="button" onClick={onBack}>Voltar ao Espaço MIA</button></main>;
  return (
    <div className="dashboard-shell integrated-shell">
      <header className="app-header" inert={navDrawerOpen ? true : undefined}>
        <button className="header-back-button" type="button" onClick={onBack}><span className="integrated-back-arrow">←</span> Voltar ao dashboard</button>
        <div className="integrated-header-context" aria-label="Módulo atual"><strong>Território</strong></div>
        <div className="user-menu"><div className="user-copy"><strong>{displayName}</strong><span>{user.email}</span></div><div className="user-avatar user-avatar--initials">{(displayName[0] || "U").toUpperCase()}</div><button className="user-menu-button" type="button" aria-label="Sair" onClick={onLogout}><ChevronDown size={17} /></button></div>
      </header>
      <main className="integrated-main"><div className="integrated-layout">
        <aside ref={sidebarRef} className={`integrated-sidebar ${navDrawerOpen ? "is-drawer-open" : ""}`} aria-label="Navegação do Território" role={navDrawerOpen ? "dialog" : undefined} aria-modal={navDrawerOpen ? true : undefined} onKeyDown={handleSidebarKeyDown}>
          <div className="integrated-sidebar-controls">
            <button ref={navToggleRef} className="integrated-sidebar-toggle" type="button" aria-label={navDrawerOpen ? "Recolher navegação" : "Abrir navegação"} aria-expanded={navDrawerOpen} aria-controls="integrated-sidebar-nav" onClick={() => navDrawerOpen ? closeNavigationDrawer() : setNavDrawerOpen(true)}><Menu size={18} aria-hidden="true" /></button>
            <span className="integrated-sidebar-title">Navegação</span><button ref={navCloseRef} className="integrated-sidebar-close" type="button" aria-label="Fechar navegação" onClick={closeNavigationDrawer}><X size={18} aria-hidden="true" /></button>
          </div>
          <nav id="integrated-sidebar-nav" aria-label="Áreas do Território"><div className="integrated-nav-group">
            {navigation.map(([key, label, Icon]) => <button key={key} className={tab === key ? "active" : ""} type="button" title={label} aria-label={label} aria-current={tab === key ? "page" : undefined} onClick={() => { setTab(key); if (navDrawerOpen) closeNavigationDrawer(); }}><Icon size={16} aria-hidden="true" /><span><strong>{label}</strong></span>{key === "pending" && pendingIssues.length > 0 && <b aria-label={`${pendingIssues.length} pendências cartográficas`}>{pendingIssues.length}</b>}</button>)}
          </div></nav>
        </aside>
        <div className={`integrated-nav-scrim ${navDrawerOpen ? "is-visible" : ""}`} aria-hidden="true" onClick={closeNavigationDrawer} />
        <div className="integrated-workspace" inert={navDrawerOpen ? true : undefined}>
          <section className="integrated-metrics" aria-label="Indicadores da versão cartográfica carregada">
            <div><strong>{loading || lotsLoadError ? "—" : formatCount(lots.length)}</strong><span>Lotes carregados</span><small>Geometrias acessíveis da versão publicada</small></div>
            <div><strong>{loading || !publishedMap ? "—" : formatCount(layerCount)}</strong><span>Camadas DXF</span><small>Camadas presentes nas entidades carregadas</small></div>
            <div><strong>{loading || lotsLoadError ? "—" : formatCount(pendingLots.length)}</strong><span>Alertas geométricos</span><small>Somente nos lotes carregados nesta sessão</small></div>
            <div className="integrated-metric-status"><strong>{currentImportStatus}</strong><span>Versão atual</span><small>{publishedMap?.fileName || "Nenhum mapa publicado"}</small></div>
          </section>
          <section className="integrated-content">
            {tab === "postgis-review" && <CartographyAdminWorkspace />}
            {tab === "imports" && <div className="integrated-imports-workspace">
              <h2>Importações e versões</h2>
              <MapPreparationWorkspace onPublished={loadData} />
              <section className="integrated-import-history" aria-label="Histórico de importações e versões">
                <h3>Histórico de importações e versões</h3><p>Últimas 50 importações acessíveis. Geometrias inválidas são exibidas somente quando há metadados com semântica auditável; versões legadas não são reinterpretadas a partir de problematic_features.</p>
                {importsError ? <div className="integrated-lots-load-error" role="alert"><strong>Histórico indisponível</strong><span>{importsError}</span><button type="button" disabled={loading} onClick={() => void loadData()}>Recarregar histórico</button></div>
                  : loading ? <div className="integrated-empty" role="status">Carregando histórico…</div>
                  : !imports.length ? <div className="integrated-empty" role="status">Nenhuma importação acessível.</div>
                  : <div className="integrated-table-wrap"><table className="integrated-table"><caption className="sr-only">Importações, rascunhos e versões arquivadas</caption><thead><tr><th>Arquivo / versão</th><th>Situação</th><th>Importação / publicação</th><th>Entidades DXF</th><th>Lotes registrados</th><th>Geometrias de lote inválidas (auditadas)</th></tr></thead><tbody>{imports.map(entry => <tr key={entry.id}><td><strong>{entry.file}</strong><small>{entry.id}</small></td><td><span className="integrated-status">{importStatusLabels[entry.status] || entry.status}{publishedMap?.id === entry.id ? " · Versão atual" : ""}</span></td><td><small>Importação: {formatDate(entry.createdAt)}</small><small>Publicação: {formatDate(entry.publishedAt)}</small></td><td>{formatCount(entry.features)}</td><td>{formatCount(entry.lots)}</td><td>{entry.countSemanticsAudited ? formatCount(entry.problematic) : "Indisponível (versão legada)"}</td></tr>)}</tbody></table></div>}
              </section>
            </div>}
            {tab === "pending" && <section className="integrated-pending-list" aria-label="Pendências cartográficas">
              <h2>Pendências cartográficas</h2>
              {loading ? <div className="integrated-empty" role="status">Verificando geometrias carregadas…</div>
                : <>
                  {lotsLoadError && <div className="integrated-lots-load-error" role="alert"><strong>Consulta das geometrias indisponível</strong><span>{lotsLoadError}</span><button type="button" onClick={() => void loadData()}>Recarregar dados</button></div>}
                  {dxfEntityState.status === "error" && <div className="integrated-lots-load-error" role="alert"><strong>Consulta das camadas indisponível</strong><span>{dxfEntityState.error}</span><button type="button" onClick={() => void loadData()}>Recarregar camadas</button></div>}
                  <div className="integrated-pending-guidance" role="note"><strong>Versão publicada protegida</strong><p>As regras são recalculadas sobre a versão publicada e não alteram seus dados. O Supabase ainda não oferece uma RPC de revisão de pendências; por isso, o estado “Aberta” é derivado, não gravado. Corrija o DXF de origem e reimporte como rascunho; a publicação segue pelo fluxo explícito existente.</p></div>
                  {pendingIssues.map(issue => <article className={`integrated-pending-row integrated-issue-card integrated-issue-card--${issue.severity}`} key={issue.id} data-issue-rule={issue.ruleId}>
                    <AlertTriangle size={18} aria-hidden="true" />
                    <div className="integrated-issue-content">
                      <div className="integrated-issue-heading"><strong>{issue.title}</strong><span className={`integrated-issue-severity integrated-issue-severity--${issue.severity}`}>{issue.severity === "error" ? "Erro" : "Atenção"} · {issue.status}</span></div>
                      <p>{issue.message}</p>
                      <small className="integrated-issue-source">Origem: {issue.source.layerName || "camada não informada"} · {issue.source.entityType || "feição"}{issue.source.entityIndex !== null ? ` · entidade ${issue.source.entityIndex}` : ""}{issue.source.handle ? ` · handle ${issue.source.handle}` : ""} · versão {publishedMap?.fileName || publishedMap?.id || "não publicada"}</small>
                      <details className="integrated-issue-details"><summary>Detalhes técnicos</summary><ul>{issue.technicalDetails.map(detail => <li key={detail}>{detail}</li>)}</ul></details>
                      <p className="integrated-issue-action"><strong>Ação proposta:</strong> {issue.proposedAction}</p>
                    </div>
                    <button type="button" onClick={() => focusIssue(issue)}><Layers3 size={14} aria-hidden="true" /> Inspecionar origem no mapa</button>
                  </article>)}
                  {hasQuadraPointLayer && <aside className="integrated-pending-info" role="status"><CheckCircle2 size={18} aria-hidden="true" /><div><strong>Quadras_Point · anotações informativas</strong><p>{formatCount(quadraAnnotations.annotationCount)} entidades textuais · {formatCount(quadraAnnotations.distinctValueCount)} valores distintos. Esses pontos/textos não são polígonos de quadra e não recebem correção automática.</p></div></aside>}
                  {!lotsLoadError && dxfEntityState.status !== "error" && !pendingIssues.length && <div className="integrated-empty" role="status"><CheckCircle2 size={24} aria-hidden="true" />{publishedMap ? "Nenhuma pendência cartográfica detectada pelas regras disponíveis nesta versão." : "Nenhuma versão publicada disponível para conferência."}</div>}
                </>}
            </section>}
            <IntegratedLotsWorkspace lots={lots} filteredLots={filteredLots} focusedLotId={focusedLotId} onFocusLot={setFocusedLotId} search={search} onSearchChange={setSearch} publishedMap={publishedMap} dxfEntityState={dxfEntityState} isLoading={loading} loadError={lotsLoadError} onReload={() => void loadData()} isVisible={tab === "map"} focusEntityIndex={focusEntityIndex} onFocusEntityHandled={() => setFocusEntityIndex(null)} />
          </section>
        </div>
      </div>
      <footer className="integrated-footer" inert={navDrawerOpen ? true : undefined}><span>Base cartográfica · Prefeitura</span><span>{publishedMap ? `Versão publicada: ${publishedMap.fileName || publishedMap.id}` : "Nenhum mapa publicado"}</span><button type="button" disabled={loading} onClick={async () => { if (await confirm("Deseja recarregar a versão cartográfica do Supabase? Nenhum registro será alterado.", { title: "Recarregar território", kind: "info", confirmLabel: "Recarregar" })) await loadData(); }}><History size={13} /> Recarregar dados</button></footer>
      </main>
    </div>
  );
}
