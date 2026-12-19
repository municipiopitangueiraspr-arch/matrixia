import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowUpRight, LoaderCircle, MapPinned, RotateCcw } from "lucide-react";
import { supabase } from "@/lib/supabase";

type MapPoint = { x: number; y: number };
type MapLot = { id: string; importId: string; zoneId: string | null; geometry: MapPoint[] };
type MapZone = { id: string; microareaId: string | null };
type Microarea = { id: string; teamId: string; code: string; name: string; populationReference: number | null; active: boolean };
type Team = { id: string; name: string; status: "Ativa" | "Inativa" };
type LoadState = "loading" | "ready" | "error";
type Props = { microareas: Microarea[]; teams: Team[]; onOpenTeam: (teamId: string) => void };
type RawRow = Record<string, unknown>;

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

export function HealthTerritoryMap({ microareas, teams, onOpenTeam }: Props) {
  const [lots, setLots] = useState<MapLot[]>([]);
  const [zones, setZones] = useState<MapZone[]>([]);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [loadError, setLoadError] = useState("");
  const [teamFilter, setTeamFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedMicroareaId, setSelectedMicroareaId] = useState<string | null>(null);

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

  const microareaById = useMemo(() => new Map(microareas.map((item) => [item.id, item])), [microareas]);
  const zoneById = useMemo(() => new Map(zones.map((item) => [item.id, item])), [zones]);
  const teamById = useMemo(() => new Map(teams.map((item) => [item.id, item])), [teams]);
  const microareaIdForLot = useCallback((lot: MapLot) => {
    const zone = lot.zoneId ? zoneById.get(lot.zoneId) : undefined;
    return zone?.microareaId || null;
  }, [zoneById]);
  const visibleMicroareas = useMemo(() => microareas.filter((microarea) =>
    (teamFilter === "all" || microarea.teamId === teamFilter)
    && (statusFilter === "all" || microarea.active === (statusFilter === "active"))), [microareas, statusFilter, teamFilter]);
  const visibleMicroareaIds = useMemo(() => new Set(visibleMicroareas.map((item) => item.id)), [visibleMicroareas]);
  const visibleLots = useMemo(() => lots.filter((lot) => {
    const microareaId = microareaIdForLot(lot);
    if (!microareaId) return teamFilter === "all" && statusFilter === "all";
    const microarea = microareaById.get(microareaId);
    if (!microarea || !visibleMicroareaIds.has(microarea.id)) return false;
    return true;
  }), [lots, microareaById, microareaIdForLot, statusFilter, teamFilter, visibleMicroareaIds]);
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
  const mapViewBox = useMemo(() => getMapViewBox(lots), [lots]);

  return <section className="territory-map-card territory-shared-map territory-functional-map" aria-label="Mapa territorial compartilhado">
    <div className="territory-map-card-head territory-functional-map-head">
      <div><span>Base cartográfica compartilhada</span><strong>Lotes publicados e microáreas da Saúde</strong></div>
      <span className="territory-map-source-count" aria-live="polite">{loadState === "loading" ? "Carregando…" : `${visibleLots.length.toLocaleString("pt-BR")} lote(s)`}</span>
    </div>
    <div className="territory-map-filters" aria-label="Filtros do mapa">
      <label>Equipe responsável
        <select aria-label="Filtrar por equipe" value={teamFilter} onChange={(event) => setTeamFilter(event.target.value)}>
          <option value="all">Todas as equipes</option>
          {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>
      </label>
      <label>Situação da microárea
        <select aria-label="Filtrar situação das microáreas" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
          <option value="all">Todas as situações</option><option value="active">Ativas</option><option value="inactive">Inativas</option>
        </select>
      </label>
      <button type="button" className="territory-map-reset" onClick={() => { setTeamFilter("all"); setStatusFilter("all"); setSelectedMicroareaId(null); }}><RotateCcw size={13} aria-hidden="true" /> Limpar filtros</button>
    </div>
    <div className="territory-functional-map-grid">
      <div className="territory-map-canvas territory-functional-canvas">
        {loadState === "loading" ? <div className="territory-map-empty" role="status"><LoaderCircle size={21} className="spin" /><strong>Carregando geometria publicada</strong><span>A camada usa os lotes válidos da versão publicada e a relação oficial entre zonas e microáreas.</span></div>
          : loadState === "error" ? <div className="territory-map-empty territory-map-error" role="alert"><MapPinned size={23} /><strong>Não foi possível carregar a base territorial</strong><span>{loadError}</span><button type="button" onClick={() => void loadMap()}>Tentar novamente</button></div>
            : visibleLots.length === 0 ? <div className="territory-map-empty" role="status"><MapPinned size={23} /><strong>{lots.length ? "Nenhum lote corresponde aos filtros" : "Nenhum lote publicado disponível nesta sessão"}</strong><span>{lots.length ? "Ajuste os filtros de equipe ou situação para consultar outras geometrias." : "O mapa não cria geometrias. Lotes válidos da versão publicada aparecerão aqui quando estiverem acessíveis."}</span></div>
              : <svg className="territory-functional-map-svg" viewBox={mapViewBox} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Geometrias dos lotes publicados, coloridas pela equipe responsável da microárea vinculada">
                {visibleLots.map((lot) => {
                  const microareaId = microareaIdForLot(lot);
                  const microarea = microareaId ? microareaById.get(microareaId) : undefined;
                  const team = microarea?.teamId ? teamById.get(microarea.teamId) : undefined;
                  const selected = microarea?.id === selectedMicroareaId;
                  const fill = team ? getTeamColor(team.id, teams) : "#aebfca";
                  return <polygon key={`${lot.importId}:${lot.id}`} data-lot-id={lot.id} data-microarea-id={microarea?.id || ""} className={`territory-lot-shape${selected ? " is-selected" : ""}${selectedMicroareaId && !selected ? " is-dimmed" : ""}`} points={lot.geometry.map((point) => `${point.x},${-point.y}`).join(" ")} fill={fill} role="button" tabIndex={0} aria-pressed={selected} aria-label={`Lote ${lot.id}${microarea ? `, microárea ${microarea.code} ${microarea.name}` : ", sem microárea vinculada"}`} onClick={() => setSelectedMicroareaId(microarea?.id || null)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelectedMicroareaId(microarea?.id || null); } }}>
                    <title>{`Lote ${lot.id}${microarea ? ` · Microárea ${microarea.code} · ${microarea.name}` : " · Sem vínculo a microárea"}${team ? ` · Equipe ${team.name}` : ""}`}</title>
                  </polygon>;
                })}
              </svg>}
        {loadState === "ready" && visibleLots.length > 0 && <div className="territory-map-legend" aria-label="Legenda"><span><i className="territory-map-legend-team" /> Cor por equipe responsável</span><span><i className="territory-map-legend-unassigned" /> Sem equipe vinculada</span>{selectedMicroarea && <span><i className="territory-map-legend-selected" /> Microárea selecionada</span>}</div>}
      </div>
      <aside className="territory-microarea-panel" aria-label="Microáreas">
        <div className="territory-microarea-panel-heading"><div><span>Cadastro de Saúde</span><strong>Microáreas</strong></div><b>{visibleMicroareas.length}</b></div>
        {visibleMicroareas.length === 0 ? <p className="territory-empty">{microareas.length ? "Nenhuma microárea corresponde aos filtros." : "Nenhuma microárea cadastrada para consulta."}</p>
          : <ul className="territory-microarea-list">{visibleMicroareas.map((microarea) => {
            const team = microarea.teamId ? teamById.get(microarea.teamId) : undefined;
            const isSelected = selectedMicroareaId === microarea.id;
            return <li key={microarea.id}><button type="button" className={isSelected ? "is-selected" : ""} aria-pressed={isSelected} onClick={() => setSelectedMicroareaId(microarea.id)}>
              <i style={{ backgroundColor: team ? getTeamColor(team.id, teams) : "#aebfca" }} aria-hidden="true" />
              <span><strong>{microarea.code || "Sem código"} · {microarea.name || "Microárea sem nome"}</strong><small>{team?.name || "Sem equipe responsável"} · {microarea.active ? "Ativa" : "Inativa"}</small></span>
              <small>{(lotCountByMicroarea.get(microarea.id) || 0).toLocaleString("pt-BR")} lote(s)</small>
            </button></li>;
          })}</ul>}
        {selectedMicroarea && <div className="territory-microarea-details" aria-live="polite">
          <span className="territory-card-eyebrow">Microárea selecionada</span>
          <h3>{selectedMicroarea.code || "Sem código"} · {selectedMicroarea.name || "Microárea sem nome"}</h3>
          <dl><div><dt>População de referência</dt><dd>{selectedMicroarea.populationReference == null ? "Não informada" : selectedMicroarea.populationReference.toLocaleString("pt-BR")}</dd></div><div><dt>Equipe responsável</dt><dd>{selectedTeam?.name || "Sem equipe vinculada"}</dd></div><div><dt>Situação</dt><dd>{selectedMicroarea.active ? "Ativa" : "Inativa"}</dd></div><div><dt>Lotes relacionados</dt><dd>{(lotCountByMicroarea.get(selectedMicroarea.id) || 0).toLocaleString("pt-BR")}</dd></div></dl>
          {selectedTeam && <button type="button" className="territory-open-team" aria-label={`Abrir equipe responsável ${selectedTeam.name}`} onClick={() => onOpenTeam(selectedTeam.id)}>Abrir equipe responsável <ArrowUpRight size={14} aria-hidden="true" /></button>}
        </div>}
      </aside>
    </div>
    <p className="territory-map-note"><strong>Fonte e vínculo</strong> Geometrias lidas da versão publicada de lotes. Cada lote é associado à microárea somente por <code>zone_id → census_zones.microarea_id</code>; não há polígono independente de microárea cadastrado nesta fonte.</p>
  </section>;
}
