import { useCallback, useEffect, useMemo, useState, type FormEvent, type MouseEvent } from "react";
import { ArrowUpRight, Check, LoaderCircle, MapPinned, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { supabase } from "@/lib/supabase";

type MapPoint = { x: number; y: number };
type MapLot = { id: string; importId: string; zoneId: string | null; geometry: MapPoint[] };
type MapZone = { id: string; microareaId: string | null };
type Microarea = { id: string; teamId: string | null; code: string; name: string; populationReference: number | null; active: boolean; color: string };
type Team = { id: string; name: string; status: "Ativa" | "Inativa"; unitId: string };
type Unit = { id: string; name: string; status: "Ativa" | "Inativa" };
type LoadState = "loading" | "ready" | "error";
type Props = {
  microareas: Microarea[];
  teams: Team[];
  units?: Unit[];
  onOpenTeam: (teamId: string) => void;
  mode?: "map" | "management";
  initialTeamFilter?: string | null;
  initialMicroareaId?: string | null;
  onAssignMicroarea?: (microareaId: string, expectedTeamId: string | null, nextTeamId: string) => Promise<void>;
  onSaveMicroarea?: (input: { id?: string; code: string; name: string; populationReference: number | null; active: boolean; teamId: string | null; color: string }) => Promise<void>;
  onAssignMapLots?: (zoneIds: string[], microareaId: string) => Promise<void>;
};
type RawRow = Record<string, unknown>;
type MicroareaDraft = { id?: string; code: string; name: string; populationReference: string; active: boolean; teamId: string; color: string };

const PAGE_SIZE = 1000;
const TEAM_COLORS = ["#267e77", "#2776a7", "#9062a8", "#b06c31", "#4c7d4b", "#b04d64", "#5e69aa", "#9b8129", "#367d91", "#80614c"];

function parseGeometryPoint(value: unknown): MapPoint | null {
  if (Array.isArray(value)) {
    const x = Number(value[0]);
    const y = Number(value[1]);
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
  }
  if (!value || typeof value !== "object") return null;
  const point = value as { x?: unknown; y?: unknown };
  const x = Number(point.x);
  const y = Number(point.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
}

export function parseHealthMapGeometry(value: unknown): MapPoint[] {
  if (!Array.isArray(value)) return [];
  const points = value.map(parseGeometryPoint);
  return points.length >= 3 && points.every((point): point is MapPoint => point !== null) ? points : [];
}

async function fetchPublishedLots(): Promise<MapLot[]> {
  const rows: RawRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase.from("census_territory_map_lots")
      .select("id,import_id,geometry,is_valid,zone_id")
      .eq("is_valid", true)
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(`Não foi possível carregar os lotes publicados: ${error.message}`);
    const page = (data || []) as RawRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) break;
  }
  return rows.flatMap((row) => {
    const id = typeof row.id === "string" ? row.id : "";
    const importId = typeof row.import_id === "string" ? row.import_id : "";
    const geometry = parseHealthMapGeometry(row.geometry);
    if (!id || !importId || geometry.length < 3) return [];
    return [{ id, importId, zoneId: typeof row.zone_id === "string" ? row.zone_id : null, geometry }];
  });
}

function getTeamColor(teamId: string, teams: Team[]) {
  const index = teams.findIndex((team) => team.id === teamId);
  return TEAM_COLORS[(index < 0 ? 0 : index) % TEAM_COLORS.length];
}

function getMapViewBox(lots: MapLot[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const lot of lots) {
    for (const point of lot.geometry) {
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }
  }
  if (!Number.isFinite(minX)) return "0 0 100 100";
  return `${minX} ${-maxY} ${Math.max(1, maxX - minX)} ${Math.max(1, maxY - minY)}`;
}

function lotCenter(lot: MapLot): MapPoint {
  return lot.geometry.reduce((acc, point) => ({ x: acc.x + point.x / lot.geometry.length, y: acc.y + point.y / lot.geometry.length }), { x: 0, y: 0 });
}
function pointInPolygon(point: MapPoint, polygon: MapPoint[]) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i]; const b = polygon[j];
    if ((a.y > point.y) !== (b.y > point.y) && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

async function fetchZones(): Promise<RawRow[]> {
  const rows: RawRow[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const { data, error } = await supabase.from("census_zones")
      .select("id,microarea_id")
      .order("id", { ascending: true })
      .range(offset, offset + PAGE_SIZE - 1);
    if (error) throw new Error(`Não foi possível carregar a relação entre zonas e microáreas: ${error.message}`);
    const page = (data || []) as RawRow[];
    rows.push(...page);
    if (page.length < PAGE_SIZE) return rows;
  }
}

export function HealthTerritoryMap({ microareas, teams, units = [], onOpenTeam, mode = "map", initialTeamFilter = null, initialMicroareaId = null, onAssignMicroarea, onSaveMicroarea, onAssignMapLots }: Props) {
  const isManagement = mode === "management";
  const [lots, setLots] = useState<MapLot[]>([]);
  const [zones, setZones] = useState<MapZone[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [unitFilter, setUnitFilter] = useState("all");
  const [teamFilter, setTeamFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedMicroareaId, setSelectedMicroareaId] = useState<string | null>(null);
  const [targetTeamId, setTargetTeamId] = useState("");
  const [reviewOpen, setReviewOpen] = useState(false);
  const [savingAssignment, setSavingAssignment] = useState(false);
  const [assignmentError, setAssignmentError] = useState("");
  const [assignmentSuccess, setAssignmentSuccess] = useState("");
  const [microareaEditorOpen, setMicroareaEditorOpen] = useState(false);
  const [microareaDraft, setMicroareaDraft] = useState<MicroareaDraft>({ code: "", name: "", populationReference: "", active: true, teamId: "", color: "#2c7892" });
  const [microareaSaveState, setMicroareaSaveState] = useState<"idle" | "saving" | "error">("idle");
  const [microareaSaveError, setMicroareaSaveError] = useState("");
  const [microareaSaveSuccess, setMicroareaSaveSuccess] = useState("");
  const [selectionMode, setSelectionMode] = useState<"click" | "polygon">("click");
  const [selectionPoints, setSelectionPoints] = useState<MapPoint[]>([]);
  const [lotAssignmentState, setLotAssignmentState] = useState<"idle" | "saving">("idle");

  const loadMap = useCallback(async () => {
    setLoadState("loading");
    setLoadError("");
    try {
      const [publishedLots, zoneRows] = await Promise.all([fetchPublishedLots(), fetchZones()]);
      const nextZones = zoneRows.flatMap((row) => typeof row.id === "string"
        ? [{ id: row.id, microareaId: typeof row.microarea_id === "string" ? row.microarea_id : null }]
        : []);
      setLots(publishedLots);
      setZones(nextZones);
      setLoadState("ready");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Falha ao carregar as geometrias publicadas.");
      setLoadState("error");
    }
  }, []);

  useEffect(() => { void loadMap(); }, [loadMap]);
  useEffect(() => { setTeamFilter(initialTeamFilter || "all"); }, [initialTeamFilter, mode]);
  useEffect(() => {
    if (isManagement && initialMicroareaId && microareas.some((microarea) => microarea.id === initialMicroareaId)) {
      setSelectedMicroareaId(initialMicroareaId);
      setSearch(""); setUnitFilter("all"); setTeamFilter("all"); setStatusFilter("all");
    }
  }, [initialMicroareaId, isManagement, microareas]);

  const microareaById = useMemo(() => new Map(microareas.map((item) => [item.id, item])), [microareas]);
  const zoneById = useMemo(() => new Map(zones.map((item) => [item.id, item])), [zones]);
  const teamById = useMemo(() => new Map(teams.map((item) => [item.id, item])), [teams]);
  const unitById = useMemo(() => new Map(units.map((item) => [item.id, item])), [units]);
  const microareaIdForLot = useCallback((lot: MapLot) => {
    const zone = lot.zoneId ? zoneById.get(lot.zoneId) : undefined;
    return zone?.microareaId || null;
  }, [zoneById]);
  const normalizedSearch = search.trim().toLocaleLowerCase("pt-BR");
  const filterableTeams = unitFilter === "all" || unitFilter === "unassigned"
    ? teams
    : teams.filter((team) => team.unitId === unitFilter);
  const visibleMicroareas = useMemo(() => microareas.filter((microarea) => {
    const team = microarea.teamId ? teamById.get(microarea.teamId) : undefined;
    const unitId = team?.unitId || "";
    const text = `${microarea.code} ${microarea.name} ${team?.name || ""} ${unitId ? unitById.get(unitId)?.name || "" : ""}`.toLocaleLowerCase("pt-BR");
    return (teamFilter === "all" || microarea.teamId === teamFilter)
      && (statusFilter === "all" || microarea.active === (statusFilter === "active"))
      && (unitFilter === "all" || (unitFilter === "unassigned" ? !unitId : unitId === unitFilter))
      && (!normalizedSearch || text.includes(normalizedSearch));
  }), [microareas, normalizedSearch, statusFilter, teamById, teamFilter, unitById, unitFilter]);
  const visibleMicroareaIds = useMemo(() => new Set(visibleMicroareas.map((item) => item.id)), [visibleMicroareas]);
  const visibleLots = useMemo(() => lots.filter((lot) => {
    const microareaId = microareaIdForLot(lot);
    if (!microareaId) return teamFilter === "all" && statusFilter === "all" && unitFilter === "all" && !normalizedSearch;
    const microarea = microareaById.get(microareaId);
    return Boolean(microarea && visibleMicroareaIds.has(microarea.id));
  }), [lots, microareaById, microareaIdForLot, normalizedSearch, statusFilter, teamFilter, unitFilter, visibleMicroareaIds]);
  const lotCountByMicroarea = useMemo(() => {
    const counts = new Map<string, number>();
    lots.forEach((lot) => {
      const microareaId = microareaIdForLot(lot);
      if (microareaId) counts.set(microareaId, (counts.get(microareaId) || 0) + 1);
    });
    return counts;
  }, [lots, microareaIdForLot]);
  const selectedMicroarea = selectedMicroareaId ? microareaById.get(selectedMicroareaId) || null : null;
  const selectedTeam = selectedMicroarea?.teamId ? teamById.get(selectedMicroarea.teamId) || null : null;
  const selectedUnit = selectedTeam?.unitId ? unitById.get(selectedTeam.unitId) || null : null;
  const targetTeam = targetTeamId ? teamById.get(targetTeamId) || null : null;
  const mapViewBox = useMemo(() => getMapViewBox(lots), [lots]);

  useEffect(() => {
    if (selectedMicroareaId && !visibleMicroareaIds.has(selectedMicroareaId)) setSelectedMicroareaId(null);
  }, [selectedMicroareaId, visibleMicroareaIds]);
  useEffect(() => {
    setTargetTeamId("");
    setReviewOpen(false);
    setAssignmentError("");
    setAssignmentSuccess("");
  }, [selectedMicroareaId]);

  const clearFilters = () => {
    setSearch("");
    setUnitFilter("all");
    setTeamFilter("all");
    setStatusFilter("all");
    setSelectedMicroareaId(null);
  };
  const confirmAssignment = async () => {
    if (!selectedMicroarea || !targetTeam || !onAssignMicroarea || targetTeam.id === selectedMicroarea.teamId) return;
    setSavingAssignment(true);
    setAssignmentError("");
    try {
      await onAssignMicroarea(selectedMicroarea.id, selectedMicroarea.teamId, targetTeam.id);
      setReviewOpen(false);
      setTargetTeamId("");
      setAssignmentSuccess(selectedMicroarea.teamId ? "Transferência confirmada e registrada." : "Vínculo confirmado e registrado.");
    } catch (error) {
      setAssignmentError(error instanceof Error ? error.message : "Não foi possível gravar o vínculo. Verifique sua autorização e tente novamente.");
    } finally {
      setSavingAssignment(false);
    }
  };

  const openNewMicroarea = () => {
    setMicroareaDraft({ code: "", name: "", populationReference: "", active: true, teamId: "", color: "#2c7892" });
    setMicroareaSaveError("");
    setMicroareaSaveSuccess("");
    setMicroareaSaveState("idle");
    setMicroareaEditorOpen(true);
  };

  const openEditMicroarea = (microarea: Microarea) => {
    setMicroareaDraft({
      id: microarea.id,
      code: microarea.code,
      name: microarea.name,
      populationReference: microarea.populationReference == null ? "" : String(microarea.populationReference),
      active: microarea.active,
      teamId: microarea.teamId || "",
      color: microarea.color || "#2c7892",
    });
    setMicroareaSaveError("");
    setMicroareaSaveSuccess("");
    setMicroareaSaveState("idle");
    setMicroareaEditorOpen(true);
  };

  const saveMicroarea = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!onSaveMicroarea || !microareaDraft.code.trim() || !microareaDraft.name.trim()) return;
    const population = microareaDraft.populationReference.trim() === "" ? null : Number(microareaDraft.populationReference);
    if (population !== null && (!Number.isFinite(population) || population < 0)) {
      setMicroareaSaveError("Informe uma população de referência válida, igual ou maior que zero.");
      setMicroareaSaveState("error");
      return;
    }
    setMicroareaSaveState("saving");
    setMicroareaSaveError("");
    try {
      await onSaveMicroarea({ id: microareaDraft.id, code: microareaDraft.code.trim(), name: microareaDraft.name.trim(), populationReference: population, active: microareaDraft.active, teamId: microareaDraft.teamId || null, color: microareaDraft.color });
      setMicroareaEditorOpen(false);
      setMicroareaSaveState("idle");
      setMicroareaSaveSuccess(microareaDraft.id ? `Microárea ${microareaDraft.code.trim()} atualizada com sucesso.` : `Microárea ${microareaDraft.code.trim()} criada com sucesso.`);
    } catch (error) {
      setMicroareaSaveError(error instanceof Error ? error.message : "Não foi possível salvar a microárea.");
      setMicroareaSaveState("error");
    }
  };

  const assignLots = async (selectedLots: MapLot[]) => {
    if (!selectedMicroarea || !onAssignMapLots) return;
    if (!selectedLots.length) { setAssignmentError("A seleção não contém lotes publicados válidos."); return; }
    const lotsWithoutZone = selectedLots.filter((lot) => !lot.zoneId);
    if (lotsWithoutZone.length) {
      setAssignmentError(`${lotsWithoutZone.length} de ${selectedLots.length} lote(s) selecionado(s) estão sem zona cartográfica oficial na versão publicada. A Saúde só vincula microáreas pela cadeia lot.zone_id → census_zones.id → census_zones.microarea_id. Classifique os lotes em zonas no módulo Território compartilhado e publique a versão antes de tentar novamente. Nada foi gravado.`);
      return;
    }
    const zoneIds = [...new Set(selectedLots.map((lot) => lot.zoneId as string))];
    setLotAssignmentState("saving"); setAssignmentError(""); setAssignmentSuccess("");
    try {
      await onAssignMapLots(zoneIds, selectedMicroarea.id);
      setZones((current) => current.map((zone) => zoneIds.includes(zone.id) ? { ...zone, microareaId: selectedMicroarea.id } : zone));
      setAssignmentSuccess(`${selectedLots.length} lote(s), em ${zoneIds.length} zona(s), vinculado(s) à microárea ${selectedMicroarea.code}.`);
      setSelectionPoints([]);
    } catch (error) { setAssignmentError(error instanceof Error ? error.message : "Não foi possível vincular os lotes."); }
    finally { setLotAssignmentState("idle"); }
  };
  const mapPointFromEvent = (event: MouseEvent<SVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect(); const [x0, y0, width, height] = mapViewBox.split(" ").map(Number);
    return { x: x0 + ((event.clientX - rect.left) / rect.width) * width, y: -(y0 + ((event.clientY - rect.top) / rect.height) * height) };
  };
  const finishPolygon = () => {
    if (selectionPoints.length < 3) return;
    void assignLots(visibleLots.filter((lot) => pointInPolygon(lotCenter(lot), selectionPoints)));
  };

  return <section className={`territory-map-card territory-shared-map territory-functional-map${isManagement ? " territory-areas-workspace" : ""}`} aria-label={isManagement ? "Áreas de atuação" : "Mapa territorial compartilhado"}>
    <div className="territory-map-card-head territory-functional-map-head">
      <div><span>{isManagement ? "Vínculo oficial microárea–equipe" : "Base cartográfica compartilhada"}</span><strong>{isManagement ? "Áreas de atuação" : "Lotes publicados e microáreas da Saúde"}</strong></div>
      <span className="territory-map-source-count" aria-live="polite">{loadState === "loading" ? "Carregando…" : `${visibleLots.length.toLocaleString("pt-BR")} lote(s)`}</span>
    </div>
    <div className="territory-map-filters" aria-label="Filtros das áreas de atuação">
      {isManagement && <label className="territory-area-search">Buscar microárea
        <input type="search" aria-label="Buscar microárea" placeholder="Código, nome, equipe ou unidade" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>}
      {isManagement && <label>Unidade responsável
        <select aria-label="Filtrar por unidade" value={unitFilter} onChange={(event) => { setUnitFilter(event.target.value); setTeamFilter("all"); }}>
          <option value="all">Todas as unidades</option><option value="unassigned">Sem equipe ou unidade</option>
          {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name}</option>)}
        </select>
      </label>}
      <label>Equipe responsável
        <select aria-label="Filtrar por equipe" value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)}>
          <option value="all">Todas as equipes</option>
          {filterableTeams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>
      </label>
      <label>Situação da microárea
        <select aria-label="Filtrar situação das microáreas" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="all">Todas as situações</option><option value="active">Ativas</option><option value="inactive">Inativas</option>
        </select>
      </label>
      <button type="button" className="territory-map-reset" onClick={clearFilters}><RotateCcw size={13} aria-hidden="true" /> Limpar filtros</button>
    </div>
    {isManagement && <div className="territory-lot-assignment-toolbar" aria-label="Vínculo de lotes à microárea"><strong>{selectedMicroarea ? `Vincular lotes à ${selectedMicroarea.code}` : "Selecione uma microárea para vincular lotes"}</strong><button type="button" className={selectionMode === "click" ? "is-active" : ""} disabled={!selectedMicroarea || !onAssignMapLots} onClick={() => { setSelectionMode("click"); setSelectionPoints([]); }}>Clique nos lotes</button><button type="button" className={selectionMode === "polygon" ? "is-active" : ""} disabled={!selectedMicroarea || !onAssignMapLots} onClick={() => { setSelectionMode("polygon"); setSelectionPoints([]); }}>Desenhar seleção</button>{selectionMode === "polygon" && selectionPoints.length >= 3 && <button type="button" onClick={finishPolygon} disabled={lotAssignmentState === "saving"}>Fechar e vincular</button>}{selectionPoints.length > 0 && <button type="button" onClick={() => setSelectionPoints([])}>Cancelar</button>}</div>}
    <div className="territory-functional-map-grid">
      <div className="territory-map-canvas territory-functional-canvas">
        {loadState === "loading" ? <div className="territory-map-empty" role="status"><LoaderCircle size={21} className="spin" /><strong>Carregando geometria publicada</strong><span>A camada usa os lotes válidos da versão publicada e a relação oficial entre zonas e microáreas.</span></div>
          : loadState === "error" ? <div className="territory-map-empty territory-map-error" role="alert"><MapPinned size={23} /><strong>Não foi possível carregar a base territorial</strong><span>{loadError}</span><button type="button" onClick={() => void loadMap()}>Tentar novamente</button></div>
            : visibleLots.length === 0 ? <div className="territory-map-empty" role="status"><MapPinned size={23} /><strong>{lots.length ? "Nenhum lote corresponde aos filtros" : "Nenhum lote publicado disponível nesta sessão"}</strong><span>{lots.length ? "Ajuste os filtros para consultar outras geometrias." : "O mapa não cria geometrias. Lotes válidos da versão publicada aparecerão aqui quando estiverem acessíveis."}</span></div>
              : <svg className="territory-functional-map-svg" viewBox={mapViewBox} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Geometrias dos lotes publicados, coloridas pela microárea vinculada" onClick={(event) => {
                 if (isManagement && selectionMode === "polygon" && event.target === event.currentTarget) {
                   const point = mapPointFromEvent(event);
                   setSelectionPoints((current) => [...current, point]);
                 }
               }}>
                {visibleLots.map((lot) => {
                  const microareaId = microareaIdForLot(lot);
                  const microarea = microareaId ? microareaById.get(microareaId) : undefined;
                  const team = microarea?.teamId ? teamById.get(microarea.teamId) : undefined;
                  const selected = microarea?.id === selectedMicroareaId;
                  const fill = microarea?.color || (team ? getTeamColor(team.id, teams) : "#aebfca");
                  return <polygon key={`${lot.importId}:${lot.id}`} data-lot-id={lot.id} data-microarea-id={microarea?.id || ""} className={`territory-lot-shape${selected ? " is-selected" : ""}${selectedMicroareaId && !selected ? " is-dimmed" : ""}`} points={lot.geometry.map((point) => `${point.x},${-point.y}`).join(" ")} fill={fill} role="button" tabIndex={0} aria-pressed={selected} aria-label={`Lote ${lot.id}${microarea ? `, microárea ${microarea.code} ${microarea.name}` : ", sem microárea vinculada"}`} onClick={(event) => {
                     if (isManagement && selectionMode === "polygon" && selectedMicroarea) {
                       event.stopPropagation();
                       const point = mapPointFromEvent(event);
                       setSelectionPoints((current) => [...current, point]);
                     } else if (isManagement && selectionMode === "click" && selectedMicroarea) void assignLots([lot]);
                     else setSelectedMicroareaId(microarea?.id || null);
                   }} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (isManagement && selectionMode === "click" && selectedMicroarea) void assignLots([lot]); else setSelectedMicroareaId(microarea?.id || null); } }}>
                    <title>{`Lote ${lot.id}${microarea ? ` · Microárea ${microarea.code} · ${microarea.name}` : " · Sem vínculo a microárea"}${team ? ` · Equipe ${team.name}` : ""}`}</title>
                  </polygon>;
                })}
                {selectionPoints.length > 0 && <polyline className="territory-selection-polygon" points={selectionPoints.map((point) => `${point.x},${-point.y}`).join(" ")} />}
                {selectionPoints.map((point, index) => <circle key={`${point.x}-${point.y}-${index}`} className="territory-selection-point" cx={point.x} cy={-point.y} r="0.8" />)}
              </svg>}
        {loadState === "ready" && visibleLots.length > 0 && <div className="territory-map-legend" aria-label="Legenda"><span><i className="territory-map-legend-team" /> Cor por equipe responsável</span><span><i className="territory-map-legend-unassigned" /> Sem equipe vinculada</span>{selectedMicroarea && <span><i className="territory-map-legend-selected" /> Microárea selecionada</span>}</div>}
      </div>
      <aside className="territory-microarea-panel" aria-label="Lista e detalhes das microáreas">
        <div className="territory-microarea-panel-heading"><div><span>{isManagement ? "Cadastro oficial de Saúde" : "Cadastro de Saúde"}</span><strong>Microáreas</strong></div><div className="territory-microarea-panel-heading-actions"><b>{visibleMicroareas.length}</b>{isManagement && onSaveMicroarea && <button type="button" className="territory-open-team" aria-label="Nova microárea" onClick={openNewMicroarea}><Plus size={14} /> Nova microárea</button>}</div></div>
        {isManagement && microareaEditorOpen && <form className="territory-microarea-editor" onSubmit={saveMicroarea} aria-label={microareaDraft.id ? "Editar microárea" : "Nova microárea"}>
          <div className="territory-form-heading"><div><span className="territory-card-eyebrow">Cadastro operacional da Saúde</span><h3>{microareaDraft.id ? "Editar microárea" : "Nova microárea"}</h3></div><button type="button" className="territory-icon-button" aria-label="Cancelar edição da microárea" onClick={() => setMicroareaEditorOpen(false)}><X size={16} /></button></div>
          <div className="territory-form-fields">
            <label>Código<input required value={microareaDraft.code} onChange={(event) => setMicroareaDraft({ ...microareaDraft, code: event.target.value })} placeholder="Ex.: M-01" /></label>
            <label>Nome<input required value={microareaDraft.name} onChange={(event) => setMicroareaDraft({ ...microareaDraft, name: event.target.value })} placeholder="Ex.: Centro" /></label>
            <label>Cor da microárea<input type="color" aria-label="Cor da microárea" value={microareaDraft.color} onChange={(event) => setMicroareaDraft({ ...microareaDraft, color: event.target.value })} /></label>
            <label>Situação<select aria-label="Situação da microárea" value={microareaDraft.active ? "Ativa" : "Inativa"} onChange={(event) => setMicroareaDraft({ ...microareaDraft, active: event.target.value === "Ativa" })}><option>Ativa</option><option>Inativa</option></select></label>
          </div>
          {microareaSaveError && <p className="territory-inline-error" role="alert">Não foi possível salvar a microárea: {microareaSaveError}</p>}<div className="territory-form-actions"><span>A geometria continuará sendo lida do mapa publicado.</span><div><button type="button" className="territory-cancel" onClick={() => setMicroareaEditorOpen(false)}>Cancelar</button><button type="submit" className="territory-save" disabled={microareaSaveState === "saving"}>{microareaSaveState === "saving" ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />} {microareaDraft.id ? "Confirmar alteração" : "Confirmar microárea"}</button></div></div>
        </form>}
        {microareaSaveSuccess && <p className="territory-area-success" role="status">{microareaSaveSuccess}</p>}
        {visibleMicroareas.length === 0 ? <p className="territory-empty">{microareas.length ? "Nenhuma microárea corresponde aos filtros." : "Nenhuma microárea cadastrada para consulta."}</p>
          : <ul className="territory-microarea-list">{visibleMicroareas.map((microarea) => {
            const team = microarea.teamId ? teamById.get(microarea.teamId) : undefined;
            const unit = team?.unitId ? unitById.get(team.unitId) : undefined;
            const isSelected = selectedMicroareaId === microarea.id;
            return <li key={microarea.id}><button type="button" className={isSelected ? "is-selected" : ""} aria-pressed={isSelected} onClick={() => setSelectedMicroareaId(microarea.id)}>
              <i style={{ backgroundColor: microarea.color || "#aebfca" }} aria-hidden="true" />
              <span><strong>{microarea.code || "Sem código"} · {microarea.name || "Microárea sem nome"}</strong><small>{team?.name || "Sem equipe responsável"} · {unit?.name || "Sem unidade"} · {microarea.active ? "Ativa" : "Inativa"}</small></span>
              <small>{(lotCountByMicroarea.get(microarea.id) || 0).toLocaleString("pt-BR")} lote(s)</small>
            </button></li>;
          })}</ul>}
        {selectedMicroarea && <div className="territory-microarea-details" aria-live="polite">
          <span className="territory-card-eyebrow">Microárea selecionada</span>
          <h3>{selectedMicroarea.code || "Sem código"} · {selectedMicroarea.name || "Microárea sem nome"}</h3>
          <dl><div><dt>População de referência</dt><dd>{selectedMicroarea.populationReference == null ? "Não informada" : selectedMicroarea.populationReference.toLocaleString("pt-BR")}</dd></div><div><dt>Equipe responsável</dt><dd>{selectedTeam?.name || "Sem equipe vinculada"}</dd></div><div><dt>Unidade via equipe</dt><dd>{selectedUnit?.name || "Sem unidade vinculada"}</dd></div><div><dt>Situação</dt><dd>{selectedMicroarea.active ? "Ativa" : "Inativa"}</dd></div><div><dt>Lotes relacionados</dt><dd>{(lotCountByMicroarea.get(selectedMicroarea.id) || 0).toLocaleString("pt-BR")}</dd></div></dl>
          {isManagement && onSaveMicroarea && <button type="button" className="territory-open-team" onClick={() => openEditMicroarea(selectedMicroarea)}><Pencil size={14} /> Editar microárea</button>}
          {selectedTeam && <button type="button" className="territory-open-team" aria-label={`Abrir equipe responsável ${selectedTeam.name}`} onClick={() => onOpenTeam(selectedTeam.id)}>Abrir equipe responsável <ArrowUpRight size={14} aria-hidden="true" /></button>}
          {isManagement && <div className="territory-area-assignment">
            <h4>{selectedMicroarea.teamId ? "Vincular a outra equipe" : "Vincular a uma equipe"}</h4>
            <label>Equipe de destino
              <select aria-label="Equipe de destino" value={targetTeamId} onChange={(event) => { setTargetTeamId(event.target.value); setReviewOpen(false); setAssignmentError(""); setAssignmentSuccess(""); }}>
                <option value="">Selecione uma equipe ativa</option>
                {teams.filter((team) => team.status === "Ativa" && team.id !== selectedMicroarea.teamId).map((team) => <option key={team.id} value={team.id}>{team.name} · {unitById.get(team.unitId)?.name || "Sem unidade"}</option>)}
              </select>
            </label>
            <button type="button" className="territory-open-team" disabled={!targetTeam || !onAssignMicroarea || savingAssignment} onClick={() => { setAssignmentError(""); setAssignmentSuccess(""); setReviewOpen(true); }}>Revisar {selectedMicroarea.teamId ? "transferência" : "vínculo"}</button>
            {reviewOpen && targetTeam && <div className="territory-area-review" role="group" aria-label="Revisão do vínculo da microárea">
              <span className="territory-card-eyebrow">Revise antes de gravar</span>
              <p>A operação alterará somente a equipe oficial desta microárea. A geometria dos lotes e os vínculos de outras camadas não serão modificados; o histórico é registrado pela auditoria do cadastro de Saúde.</p>
              <dl><div><dt>Microárea</dt><dd>{selectedMicroarea.code} · {selectedMicroarea.name}</dd></div><div><dt>Equipe/unidade atual</dt><dd>{selectedTeam?.name || "Sem equipe"} · {selectedUnit?.name || "Sem unidade"}</dd></div><div><dt>Nova equipe</dt><dd>{targetTeam.name}</dd></div><div><dt>Nova unidade</dt><dd>{unitById.get(targetTeam.unitId)?.name || "Sem unidade"}</dd></div></dl>
              {assignmentError && <p className="territory-inline-error" role="alert">Não foi possível gravar: {assignmentError}</p>}
              <div className="territory-area-review-actions"><button type="button" className="territory-cancel" disabled={savingAssignment} onClick={() => setReviewOpen(false)}>Voltar para ajustar</button><button type="button" className="territory-save" disabled={savingAssignment} onClick={() => void confirmAssignment()}>{savingAssignment ? <LoaderCircle size={14} className="spin" /> : <Check size={14} />} {savingAssignment ? "Gravando…" : selectedMicroarea.teamId ? "Confirmar transferência" : "Confirmar vínculo"}</button></div>
            </div>}
            {assignmentError && !reviewOpen && <p className="territory-inline-error" role="alert">Não foi possível gravar: {assignmentError}</p>}
            {assignmentSuccess && <p className="territory-area-success" role="status">{assignmentSuccess}</p>}
          </div>}
        </div>}
      </aside>
    </div>
    <p className="territory-map-note"><strong>Fonte e vínculo</strong> Geometrias lidas da versão publicada de lotes. Cada lote é associado à microárea somente por <code>lot.zone_id → census_zones.id → census_zones.microarea_id → health_microareas.id</code>; não há polígono independente de microárea cadastrado nesta fonte.</p>
  </section>;
}
