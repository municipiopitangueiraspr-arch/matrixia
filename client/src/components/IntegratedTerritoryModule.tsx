import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Building2,
  CheckCircle2,
  ChevronDown,
  Download,
  FileClock,
  GitBranch,
  History,
  Layers3,
  Map,
  MapPinned,
  Menu,
  Plus,
  Search,
  Upload,
  UserRound,
  UsersRound,
  X,
  XCircle,
} from "lucide-react";
import type { User } from "@supabase/supabase-js";
import type { LucideIcon } from "lucide-react";
import { useDialog } from "@/contexts/DialogContext";
import { supabase } from "@/lib/supabase";
import { IntegratedLotsWorkspace } from "./IntegratedLotsWorkspace";
import { MapPreparationWorkspace } from "./MapPreparationWorkspace";
import {
  getMapWheelZoomFactor,
  getLotGeometryBounds,
  normalizeDxfLayerName,
  type DxfMapEntity,
  type FocusedLotId,
  type MapLoadState,
  type MapLotPoint,
  type PublishedMapVersion,
} from "./mapLogic";

type RegistryStatus = "PENDENTE" | "CONFIRMADO" | "INATIVO";
type RegistryRecord = {
  id: string;
  map_lot_id: string | null;
  registry_code: string | null;
  property_type_code: string | null;
  registration_status: RegistryStatus;
  cadastral_label: string | null;
  block_reference: string | null;
  street_name: string | null;
  address_number: string | null;
  neighborhood_name: string | null;
  version: number;
};
type RegistryType = { code: string; label: string; display_order: number };
type LotRegistryView = {
  id: string;
  mapLotId: string | null;
  registryCode: string;
  propertyTypeCode: string | null;
  registrationStatus: RegistryStatus;
  cadastralLabel: string;
  blockReference: string;
  streetName: string;
  addressNumber: string;
  neighborhoodName: string;
  version: number;
};
type Lot = {
  id: string;
  mapLotId: string | null;
  registry: LotRegistryView | null;
  propertyTypeLabel: string;
  sourceHandle: string;
  sourceCadastralLabel?: string;
  sourceBlockReference?: string;
  sourceStreetName?: string;
  sourceNeighborhoodName?: string;
  label: string;
  block: string;
  number: string;
  street: string;
  neighborhood: string;
  searchText: string;
  status: "Conferido" | "Pendente" | "Inativo";
  geometry: Point[];
  displayGeometry: Point[];
  x: number;
  y: number;
  household?: Household;
};
type Point = { x: number; y: number };
type Household = {
  label: string;
  addressLine: string;
  addressNumber: string;
  addressComplement: string;
  neighborhood: string;
  locality: string;
  postalCode: string;
  propertyType: string;
  occupancyStatus: string;
  residentNames: string[];
  searchTokens: string[];
};
type ImportEntry = {
  id: string;
  file: string;
  lots: number;
  features: number;
  problematic: number;
  date: string;
  status: string;
  current: boolean;
};
type Zone = {
  id: string;
  name: string;
  color: string;
  microareaId: string | null;
};
type Tab =
  | "map"
  | "import"
  | "lots"
  | "blocks"
  | "streets"
  | "neighborhoods"
  | "addresses"
  | "families"
  | "people"
  | "pending"
  | "history"
  | "versions";
const TERRITORY_PAGE_SIZE = 1000;

const tabGroups: { title: string; items: [Tab, string, LucideIcon][] }[] = [
  {
    title: "Preparação",
    items: [
      ["map", "Mapa territorial", Map],
      ["import", "Importar e preparar DXF", Upload],
      ["pending", "Pendências de conferência", AlertTriangle],
    ],
  },
  {
    title: "Base cadastral",
    items: [
      ["lots", "Lotes", Layers3],
      ["blocks", "Quadras", Building2],
      ["streets", "Ruas e logradouros", GitBranch],
      ["neighborhoods", "Bairros", MapPinned],
      ["addresses", "Endereços", Map],
    ],
  },
  {
    title: "Cadastros posteriores",
    items: [
      ["families", "Famílias", UsersRound],
      ["people", "Pessoas", UserRound],
    ],
  },
  {
    title: "Controle",
    items: [
      ["history", "Histórico de importações", FileClock],
      ["versions", "Versões do mapa", GitBranch],
    ],
  },
] as const;

function csvDownload(rows: string[][], filename: string) {
  const content = rows
    .map(row => row.map(cell => `"${cell.replaceAll('"', '""')}"`).join(","))
    .join("\n");
  const url = URL.createObjectURL(
    new Blob(["\ufeff" + content], { type: "text/csv;charset=utf-8" })
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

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
  return value
    .map(geometryPoint)
    .filter((point): point is Point => Boolean(point));
}

async function fetchPublishedLots(importId: string) {
  const rows: Array<Record<string, unknown>> = [];
  for (let offset = 0; ; offset += TERRITORY_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("census_territory_map_lots")
      .select(
        "id,source_handle,label,geometry,is_valid,cadastral_label,street_name,neighborhood_name,block_reference,zone_id"
      )
      .eq("import_id", importId)
      .order("source_handle", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + TERRITORY_PAGE_SIZE - 1);
    if (error)
      throw new Error(
        `Não foi possível carregar os lotes publicados: ${error.message}`
      );
    const page = (data || []) as Array<Record<string, unknown>>;
    rows.push(...page);
    if (page.length < TERRITORY_PAGE_SIZE) return rows;
  }
}

async function fetchPublishedDxfEntities(
  importId: string
): Promise<DxfMapEntity[]> {
  const entities: DxfMapEntity[] = [];
  for (let offset = 0; ; offset += TERRITORY_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("census_map_dxf_entities")
      .select("entity_index,entity_type,layer_name,geometry,insertion_point")
      .eq("import_id", importId)
      .order("entity_index", { ascending: true })
      .range(offset, offset + TERRITORY_PAGE_SIZE - 1);
    if (error)
      throw new Error(
        `Não foi possível carregar as camadas da versão publicada: ${error.message}`
      );
    const page = (data || []) as Array<Record<string, unknown>>;
    entities.push(
      ...page
        .map(row => {
          const geometry = geometryPoints(row.geometry).map(
            ({ x, y }) => [x, y] as const
          );
          const insertion = geometryPoint(row.insertion_point);
          return {
            entity_index: Number(row.entity_index),
            entity_type: String(row.entity_type || "UNKNOWN"),
            layer_name:
              typeof row.layer_name === "string" ? row.layer_name : null,
            geometry: geometry.length ? geometry : null,
            insertion_point: insertion
              ? ([insertion.x, insertion.y] as const)
              : null,
          };
        })
        .filter(
          entity =>
            Number.isSafeInteger(entity.entity_index) &&
            entity.entity_index >= 0
        )
    );
    if (page.length < TERRITORY_PAGE_SIZE) return entities;
  }
}

async function fetchMunicipalLotRegistry(): Promise<RegistryRecord[]> {
  const rows: RegistryRecord[] = [];
  for (let offset = 0; ; offset += TERRITORY_PAGE_SIZE) {
    const { data, error } = await supabase
      .from("municipal_lots")
      .select(
        "id,map_lot_id,registry_code,property_type_code,registration_status,cadastral_label,block_reference,street_name,address_number,neighborhood_name,version"
      )
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(offset, offset + TERRITORY_PAGE_SIZE - 1);
    if (error)
      throw new Error(
        `Não foi possível carregar o cadastro municipal de lotes: ${error.message}`
      );
    const page = (data || []) as unknown as RegistryRecord[];
    rows.push(...page);
    if (page.length < TERRITORY_PAGE_SIZE) return rows;
  }
}

async function captureAsync<T>(
  request: PromiseLike<T>
): Promise<{ data: T | null; error: string | null }> {
  try {
    return { data: await request, error: null };
  } catch (error) {
    return {
      data: null,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

function toDisplayPoint(
  point: Point,
  bounds?: { minX: number; maxX: number; minY: number; maxY: number }
): Point {
  if (!bounds) return { x: 50, y: 50 };
  const width = Math.max(bounds.maxX - bounds.minX, 1);
  const height = Math.max(bounds.maxY - bounds.minY, 1);
  return {
    x: 7 + ((point.x - bounds.minX) / width) * 86,
    y: 9 + (1 - (point.y - bounds.minY) / height) * 78,
  };
}

function getPublishedMapBounds(
  lotRows: Array<Record<string, unknown>>,
  entities: DxfMapEntity[]
) {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  const include = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  for (const row of lotRows) {
    const points = geometryPoints(row.geometry);
    const geometry = points.map(({ x, y }) => [x, y] as const);
    if (!getLotGeometryBounds(geometry)) continue;
    points.forEach(({ x, y }) => include(x, y));
  }
  if (Number.isFinite(minX)) return { minX, minY, maxX, maxY };

  // Sem polígonos válidos, mantém a possibilidade de visualizar as camadas de referência.
  for (const entity of entities) {
    if (normalizeDxfLayerName(entity.layer_name) === "lotes urbanos") continue;
    for (const [x, y] of entity.geometry || []) include(x, y);
    if (entity.insertion_point)
      include(entity.insertion_point[0], entity.insertion_point[1]);
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : undefined;
}

function geometryStats(
  points: Point[],
  bounds?: { minX: number; maxX: number; minY: number; maxY: number }
) {
  if (!points.length) return { x: 50, y: 50, area: null as number | null };
  const centerX =
    points.reduce((sum, point) => sum + point.x, 0) / points.length;
  const centerY =
    points.reduce((sum, point) => sum + point.y, 0) / points.length;
  let area = 0;
  points.forEach((point, index) => {
    const next = points[(index + 1) % points.length];
    area += point.x * next.y - next.x * point.y;
  });
  const width = Math.max(
    (bounds?.maxX ?? centerX + 1) - (bounds?.minX ?? centerX - 1),
    1
  );
  const height = Math.max(
    (bounds?.maxY ?? centerY + 1) - (bounds?.minY ?? centerY - 1),
    1
  );
  return {
    x: 7 + ((centerX - (bounds?.minX ?? centerX - 1)) / width) * 86,
    y: 9 + (1 - (centerY - (bounds?.minY ?? centerY - 1)) / height) * 78,
    area: Math.abs(area / 2),
  };
}

function toLotRegistryView(record: RegistryRecord): LotRegistryView {
  return {
    id: record.id,
    mapLotId: record.map_lot_id,
    registryCode: record.registry_code || "",
    propertyTypeCode: record.property_type_code,
    registrationStatus: record.registration_status,
    cadastralLabel: record.cadastral_label || "",
    blockReference: record.block_reference || "",
    streetName: record.street_name || "",
    addressNumber: record.address_number || "",
    neighborhoodName: record.neighborhood_name || "",
    version: Number(record.version) || 1,
  };
}

function registrationStatusLabel(status: RegistryStatus): Lot["status"] {
  return status === "CONFIRMADO"
    ? "Conferido"
    : status === "INATIVO"
      ? "Inativo"
      : "Pendente";
}

function registryOnlyLot(
  record: RegistryRecord,
  propertyTypeLabel = "",
  household?: Household
): Lot {
  const registry = toLotRegistryView(record);
  const label =
    registry.cadastralLabel ||
    registry.registryCode ||
    "Lote cadastrado sem geometria atual";
  const block = registry.blockReference || "Não identificado";
  const street =
    household?.addressLine || registry.streetName || "Não identificado";
  const number =
    household?.addressNumber || registry.addressNumber || "Não identificado";
  const neighborhood =
    household?.neighborhood || registry.neighborhoodName || "Não identificado";
  return {
    id: record.id,
    mapLotId: null,
    registry,
    propertyTypeLabel,
    sourceHandle: "",
    label,
    block,
    number,
    street,
    neighborhood,
    searchText:
      `${record.id} ${registry.registryCode} ${label} ${block} ${number} ${street} ${neighborhood} ${propertyTypeLabel} ${household?.residentNames.join(" ") || ""} ${household?.searchTokens.join(" ") || ""}`.toLowerCase(),
    status: registrationStatusLabel(record.registration_status),
    geometry: [],
    displayGeometry: [],
    x: 50,
    y: 50,
    household,
  };
}

export function IntegratedTerritoryModule({
  user,
  onBack,
  onLogout,
}: {
  user: User;
  onBack: () => void;
  onLogout: () => void;
}) {
  const { alert, confirm } = useDialog();
  const [tab, setTab] = useState<Tab>("map");
  const [lots, setLots] = useState<Lot[]>([]);
  const [lotsLoadError, setLotsLoadError] = useState<string | null>(null);
  const [lotRegistryTypes, setLotRegistryTypes] = useState<RegistryType[]>([]);
  const [canManageMunicipalLots, setCanManageMunicipalLots] = useState(false);
  const [lotRegistryError, setLotRegistryError] = useState<string | null>(null);
  const [zones, setZones] = useState<Zone[]>([]);
  const [imports, setImports] = useState<ImportEntry[]>([]);
  const [publishedMap, setPublishedMap] = useState<PublishedMapVersion | null>(
    null
  );
  const [dxfEntityState, setDxfEntityState] = useState<
    MapLoadState<DxfMapEntity[]>
  >({ status: "loading", data: null, error: null });
  const [selectedLots, setSelectedLots] = useState<string[]>([]);
  const [focusedLotId, setFocusedLotId] = useState<FocusedLotId>(null);
  const [search, setSearch] = useState("");
  const [mapZoom, setMapZoom] = useState(1);
  const mapZoomRef = useRef(mapZoom);
  mapZoomRef.current = mapZoom;
  const [mapPan, setMapPan] = useState({ x: 0, y: 0 });
  const [mapDragging, setMapDragging] = useState(false);
  const mapRef = useRef<HTMLDivElement | null>(null);
  const mapDragRef = useRef({ x: 0, y: 0, panX: 0, panY: 0 });
  const mapMovedRef = useRef(false);
  const [loading, setLoading] = useState(true);
  const [showAreaForm, setShowAreaForm] = useState(false);
  const [areaName, setAreaName] = useState("");
  const [areaCode, setAreaCode] = useState("");
  const [areaColor, setAreaColor] = useState("#91cdb0");
  const [areaTeam, setAreaTeam] = useState("");
  const [areaAcs, setAreaAcs] = useState("");
  const [navDrawerOpen, setNavDrawerOpen] = useState(false);
  const navToggleRef = useRef<HTMLButtonElement | null>(null);
  const navCloseRef = useRef<HTMLButtonElement | null>(null);
  const sidebarRef = useRef<HTMLElement | null>(null);

  const displayName =
    user.user_metadata?.full_name ||
    user.user_metadata?.name ||
    user.email?.split("@")[0] ||
    "Usuário";
  const normalizedSearch = search.trim().toLowerCase();
  const filteredLots = useMemo(
    () => lots.filter(lot => lot.searchText.includes(normalizedSearch)),
    [lots, normalizedSearch]
  );
  const searchedStreet = useMemo(() => {
    if (
      !normalizedSearch ||
      /\d/.test(normalizedSearch) ||
      /[@/]/.test(normalizedSearch)
    )
      return "";
    return normalizedSearch;
  }, [normalizedSearch]);
  const pendingLots = useMemo(
    () => lots.filter(lot => lot.status === "Pendente"),
    [lots]
  );
  const lotById = useMemo(
    () => new globalThis.Map(lots.map(lot => [lot.id, lot] as const)),
    [lots]
  );
  const lotTypeByCode = useMemo(
    () =>
      new globalThis.Map(
        lotRegistryTypes.map(type => [type.code, type.label] as const)
      ),
    [lotRegistryTypes]
  );
  const mapLotCount = useMemo(
    () => lots.filter(lot => lot.mapLotId).length,
    [lots]
  );
  const focusedLot = focusedLotId ? lotById.get(focusedLotId) || null : null;

  const closeNavigationDrawer = () => {
    setNavDrawerOpen(false);
    navToggleRef.current?.focus();
  };

  const handleSidebarKeyDown = (event: React.KeyboardEvent<HTMLElement>) => {
    if (!navDrawerOpen) return;
    if (event.key === "Escape") {
      event.preventDefault();
      closeNavigationDrawer();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = [
      ...(sidebarRef.current?.querySelectorAll<HTMLElement>(
        "button:not([disabled])"
      ) || []),
    ];
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  useEffect(() => {
    if (!navDrawerOpen) return;
    const previousOverflow = document.body.style.overflow;
    const previousPaddingRight = document.body.style.paddingRight;
    const scrollbarWidth =
      window.innerWidth - document.documentElement.clientWidth;
    if (scrollbarWidth > 0)
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    document.body.style.overflow = "hidden";
    navCloseRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.paddingRight = previousPaddingRight;
    };
  }, [navDrawerOpen]);

  useEffect(() => {
    const closeOutsideCompactDesktop = () => {
      if (window.innerWidth > 900 && window.innerWidth < 1200) return;
      if (!navDrawerOpen) return;
      if (sidebarRef.current?.contains(document.activeElement)) {
        sidebarRef.current
          .querySelector<HTMLButtonElement>(
            ".integrated-nav-group button.active"
          )
          ?.focus();
      }
      setNavDrawerOpen(false);
    };
    window.addEventListener("resize", closeOutsideCompactDesktop);
    return () =>
      window.removeEventListener("resize", closeOutsideCompactDesktop);
  }, [navDrawerOpen]);

  const loadData = async (options: { reloadLayers?: boolean } = {}) => {
    setLoading(true);
    setLotsLoadError(null);
    setLotRegistryError(null);
    if (options.reloadLayers !== false) {
      setPublishedMap(null);
      setFocusedLotId(null);
      setDxfEntityState({ status: "loading", data: null, error: null });
    }
    const initialLoad = await captureAsync(
      Promise.all([
        supabase
          .from("census_map_imports")
          .select(
            "id,file_name,status,total_features,valid_features,problematic_features,created_at,is_current,published_at"
          )
          .order("created_at", { ascending: false })
          .limit(50),
        supabase
          .from("census_zones")
          .select("id,name,color,microarea_id")
          .eq("active", true)
          .limit(200),
        supabase
          .from("census_territory_map_imports")
          .select(
            "id,file_name,status,published_at,division_saved_at,is_current"
          )
          .order("published_at", { ascending: false })
          .limit(1),
        supabase
          .from("municipal_lot_types")
          .select("code,label,display_order,is_active")
          .eq("is_active", true)
          .order("display_order", { ascending: true })
          .limit(100),
        captureAsync(fetchMunicipalLotRegistry()),
        supabase.rpc("municipal_lot_registry_can_manage"),
      ])
    );
    if (initialLoad.error || !initialLoad.data) {
      const message =
        initialLoad.error ||
        "Não foi possível consultar o mapa territorial publicado.";
      setLotsLoadError(message);
      if (options.reloadLayers !== false)
        setDxfEntityState({ status: "error", data: null, error: message });
      setLoading(false);
      return;
    }
    const [
      importsResult,
      zonesResult,
      publishedImportsResult,
      registryTypesResult,
      registryRowsResult,
      managePermissionResult,
    ] = initialLoad.data;
    const loadedTypeLabels = new globalThis.Map(
      (registryTypesResult.data || []).map(
        row => [row.code, row.label] as const
      )
    );
    if (importsResult.error) {
      setImports([]);
      await alert(importsResult.error.message, {
        title: "Erro ao carregar histórico territorial",
        kind: "error",
      });
    } else
      setImports(
        (importsResult.data || []).map(row => ({
          id: row.id,
          file: row.file_name,
          lots: row.valid_features,
          features: row.total_features,
          problematic: row.problematic_features,
          date: new Date(row.created_at).toLocaleString("pt-BR"),
          status: row.status,
          current: row.is_current,
        }))
      );
    if (zonesResult.error) {
      setZones([]);
      await alert(zonesResult.error.message, {
        title: "Erro ao carregar zonas",
        kind: "error",
      });
    } else
      setZones(
        (zonesResult.data || []).map(row => ({
          id: row.id,
          name: row.name,
          color: row.color,
          microareaId: row.microarea_id,
        }))
      );
    const registryTypeRows = registryTypesResult.data || [];
    const registryLoadErrors = [
      registryTypesResult.error
        ? `Catálogo de classificação indisponível: ${registryTypesResult.error.message}`
        : registryTypeRows.length
          ? null
          : "O catálogo municipal não retornou tipos de uso; a gestão foi bloqueada.",
      registryRowsResult.error ||
        (!registryRowsResult.data
          ? "Não foi possível carregar o cadastro compartilhado de lotes."
          : null),
      managePermissionResult.error
        ? `Permissão de gestão não confirmada: ${managePermissionResult.error.message}`
        : null,
    ].filter((message): message is string => Boolean(message));
    setLotRegistryTypes(
      registryTypeRows.map(row => ({
        code: row.code,
        label: row.label,
        display_order: row.display_order,
      }))
    );
    setLotRegistryError(registryLoadErrors.join(" ") || null);
    setCanManageMunicipalLots(
      registryLoadErrors.length === 0 &&
        !managePermissionResult.error &&
        Boolean(managePermissionResult.data)
    );
    if (publishedImportsResult.error) {
      setLotsLoadError(publishedImportsResult.error.message);
      if (options.reloadLayers !== false)
        setDxfEntityState({
          status: "error",
          data: null,
          error: publishedImportsResult.error.message,
        });
      setLoading(false);
      return;
    }
    const publishedRow = ((publishedImportsResult.data || [])[0] ||
      null) as Record<string, unknown> | null;
    if (!publishedRow) {
      setLots(
        (registryRowsResult.data || []).map(record =>
          registryOnlyLot(
            record,
            loadedTypeLabels.get(record.property_type_code || "") || ""
          )
        )
      );
      setLotsLoadError(null);
      if (options.reloadLayers !== false)
        setDxfEntityState({ status: "ready", data: [], error: null });
      setLoading(false);
      return;
    }
    const publishedImportId = String(publishedRow.id || "");
    if (!publishedImportId) {
      const message =
        "A versão publicada não retornou um identificador válido.";
      setLotsLoadError(message);
      if (options.reloadLayers !== false)
        setDxfEntityState({ status: "error", data: null, error: message });
      setLoading(false);
      return;
    }
    const currentPublishedMap: PublishedMapVersion = {
      id: publishedImportId,
      fileName:
        typeof publishedRow.file_name === "string"
          ? publishedRow.file_name
          : null,
      status: "PUBLISHED",
      publishedAt:
        typeof publishedRow.published_at === "string"
          ? publishedRow.published_at
          : null,
      divisionSavedAt:
        typeof publishedRow.division_saved_at === "string"
          ? publishedRow.division_saved_at
          : null,
    };
    setPublishedMap(currentPublishedMap);
    const publishedDataLoad = await captureAsync(
      Promise.all([
        supabase
          .from("census_households")
          .select(
            "id,lot_id,municipal_lot_id,label,address_line,address_number,address_complement,neighborhood,locality,postal_code,property_type,occupancy_status"
          )
          .eq("active", true)
          .limit(5000),
        supabase
          .from("census_families")
          .select("id,household_id")
          .eq("active", true)
          .limit(5000),
        supabase
          .from("census_citizens")
          .select("id,family_id,full_name,cns,cpf")
          .eq("active", true)
          .limit(10000),
        supabase
          .from("census_family_members")
          .select("family_id,citizen_id,pessoa_id")
          .is("valid_until", null)
          .limit(10000),
        supabase
          .from("pessoa_identificadores")
          .select("pessoa_id,tipo,valor")
          .eq("situacao", "ATIVO")
          .limit(10000),
        captureAsync(fetchPublishedLots(publishedImportId)),
        options.reloadLayers === false
          ? Promise.resolve({ data: [] as DxfMapEntity[], error: null })
          : captureAsync(fetchPublishedDxfEntities(publishedImportId)),
      ])
    );
    if (publishedDataLoad.error || !publishedDataLoad.data) {
      const message =
        publishedDataLoad.error ||
        "Não foi possível carregar os dados do mapa publicado.";
      setLotsLoadError(message);
      if (options.reloadLayers !== false)
        setDxfEntityState({ status: "error", data: null, error: message });
      setLoading(false);
      await alert(message, {
        title: "Erro ao carregar mapa publicado",
        kind: "error",
      });
      return;
    }
    const [
      householdsResult,
      familiesResult,
      citizensResult,
      membersResult,
      identifiersResult,
      lotRowsResult,
      dxfRowsResult,
    ] = publishedDataLoad.data;
    if (lotRowsResult.error || !lotRowsResult.data) {
      const message =
        lotRowsResult.error ||
        "Não foi possível carregar os lotes da versão publicada.";
      setLotsLoadError(message);
      if (options.reloadLayers !== false)
        setDxfEntityState({ status: "error", data: null, error: message });
      setLoading(false);
      await alert(message, {
        title: "Erro ao carregar mapa publicado",
        kind: "error",
      });
      return;
    }
    const lotRows = lotRowsResult.data;
    const rawDxfEntities = dxfRowsResult.data || [];
    if (householdsResult.error)
      await alert(householdsResult.error.message, {
        title: "Erro ao carregar domicílios",
        kind: "error",
      });
    const householdRows = (householdsResult.data || []) as Array<
      Record<string, unknown>
    >;
    const familiesRows = (familiesResult.data || []) as Array<
      Record<string, unknown>
    >;
    const citizensRows = (citizensResult.data || []) as Array<
      Record<string, unknown>
    >;
    const membersRows = (membersResult.data || []) as Array<
      Record<string, unknown>
    >;
    const identifiersRows = (identifiersResult.data || []) as Array<
      Record<string, unknown>
    >;
    const bounds = getPublishedMapBounds(lotRows, rawDxfEntities);
    const familyById = new globalThis.Map(
      familiesRows.map(row => [String(row.id), String(row.household_id)])
    );
    const membersByFamily = new globalThis.Map<
      string,
      Array<Record<string, unknown>>
    >();
    membersRows.forEach(row =>
      membersByFamily.set(String(row.family_id), [
        ...(membersByFamily.get(String(row.family_id)) || []),
        row,
      ])
    );
    const identifiersByPessoa = new globalThis.Map<string, string[]>();
    identifiersRows.forEach(row =>
      identifiersByPessoa.set(String(row.pessoa_id), [
        ...(identifiersByPessoa.get(String(row.pessoa_id)) || []),
        String(row.valor || ""),
      ])
    );
    const citizensByHousehold = new globalThis.Map<
      string,
      { names: string[]; tokens: string[] }
    >();
    citizensRows.forEach(citizen => {
      const familyId = String(citizen.family_id || "");
      const householdId = familyById.get(familyId);
      if (!householdId) return;
      const members = membersByFamily.get(familyId) || [];
      const member = members.find(
        item => String(item.citizen_id) === String(citizen.id)
      );
      const tokens = [
        String(citizen.cpf || ""),
        String(citizen.cns || ""),
        ...(member?.pessoa_id
          ? identifiersByPessoa.get(String(member.pessoa_id)) || []
          : []),
      ].filter(Boolean);
      const current = citizensByHousehold.get(householdId) || {
        names: [],
        tokens: [],
      };
      citizensByHousehold.set(householdId, {
        names: [...current.names, String(citizen.full_name || "")],
        tokens: [...current.tokens, ...tokens],
      });
    });
    const householdByLot = new globalThis.Map<string, Household>();
    const householdByMunicipalLot = new globalThis.Map<string, Household>();
    householdRows.forEach(row => {
      const residents = citizensByHousehold.get(String(row.id)) || {
        names: [],
        tokens: [],
      };
      const household: Household = {
        label: String(row.label || "Domicílio"),
        addressLine: String(row.address_line || ""),
        addressNumber: String(row.address_number || ""),
        addressComplement: String(row.address_complement || ""),
        neighborhood: String(row.neighborhood || ""),
        locality: String(row.locality || ""),
        postalCode: String(row.postal_code || ""),
        propertyType: String(row.property_type || ""),
        occupancyStatus: String(row.occupancy_status || ""),
        residentNames: residents.names,
        searchTokens: residents.tokens,
      };
      if (row.lot_id) householdByLot.set(String(row.lot_id), household);
      if (row.municipal_lot_id)
        householdByMunicipalLot.set(String(row.municipal_lot_id), household);
    });
    const registryRecords = registryRowsResult.data || [];
    const registryByMapLotId = new globalThis.Map(
      registryRecords
        .filter(record => record.map_lot_id)
        .map(record => [record.map_lot_id!, record] as const)
    );
    const currentMapLotIds = new Set(lotRows.map(row => String(row.id)));
    const mappedLots: Lot[] = lotRows.map(row => {
      const geometry = geometryPoints(row.geometry);
      const stats = geometryStats(geometry, bounds);
      const id = String(row.id);
      const record = registryByMapLotId.get(id) || null;
      const registry = record ? toLotRegistryView(record) : null;
      const household =
        householdByLot.get(id) ||
        (record ? householdByMunicipalLot.get(record.id) : undefined);
      const label =
        registry?.cadastralLabel ||
        registry?.registryCode ||
        String(row.cadastral_label || row.label || "Lote sem identificação");
      const block =
        registry?.blockReference ||
        String(row.block_reference || "Não identificado");
      const number =
        household?.addressNumber ||
        registry?.addressNumber ||
        "Não identificado";
      const street =
        household?.addressLine ||
        registry?.streetName ||
        String(row.street_name || "Não identificado");
      const neighborhood =
        household?.neighborhood ||
        registry?.neighborhoodName ||
        String(row.neighborhood_name || "Não identificado");
      const propertyTypeLabel =
        loadedTypeLabels.get(registry?.propertyTypeCode || "") || "";
      const searchText =
        `${id} ${label} ${block} ${number} ${street} ${neighborhood} ${propertyTypeLabel} ${registry?.registryCode || ""} ${household?.residentNames.join(" ") || ""} ${household?.searchTokens.join(" ") || ""}`.toLowerCase();
      return {
        id,
        mapLotId: id,
        registry,
        propertyTypeLabel,
        sourceHandle: String(row.source_handle || ""),
        sourceCadastralLabel: String(row.cadastral_label || ""),
        sourceBlockReference: String(row.block_reference || ""),
        sourceStreetName: String(row.street_name || ""),
        sourceNeighborhoodName: String(row.neighborhood_name || ""),
        label,
        block,
        number,
        street,
        neighborhood,
        searchText,
        status: registry
          ? registrationStatusLabel(registry.registrationStatus)
          : "Pendente",
        geometry,
        displayGeometry: geometry.map(point => toDisplayPoint(point, bounds)),
        x: stats.x,
        y: stats.y,
        household,
      };
    });
    const registryOnlyRows = registryRecords
      .filter(
        record => !record.map_lot_id || !currentMapLotIds.has(record.map_lot_id)
      )
      .map(record =>
        registryOnlyLot(
          record,
          loadedTypeLabels.get(record.property_type_code || "") || "",
          householdByMunicipalLot.get(record.id)
        )
      );
    setLotsLoadError(null);
    setLots([...mappedLots, ...registryOnlyRows]);
    if (options.reloadLayers !== false && dxfRowsResult.error)
      setDxfEntityState({
        status: "error",
        data: null,
        error: dxfRowsResult.error,
      });
    else if (options.reloadLayers !== false) {
      const displayEntities: DxfMapEntity[] = rawDxfEntities.map(entity => ({
        ...entity,
        geometry:
          entity.geometry?.map(([x, y]) => {
            const point = toDisplayPoint({ x, y }, bounds);
            return [point.x, point.y] as MapLotPoint;
          }) || null,
        insertion_point: entity.insertion_point
          ? (() => {
              const point = toDisplayPoint(
                {
                  x: entity.insertion_point![0],
                  y: entity.insertion_point![1],
                },
                bounds
              );
              return [point.x, point.y] as MapLotPoint;
            })()
          : null,
      }));
      setDxfEntityState({
        status: "ready",
        data: displayEntities,
        error: null,
      });
    }
    setLoading(false);
  };

  useEffect(() => {
    void loadData();
  }, []);

  const saveMunicipalLot = async (input: {
    lotId: string | null;
    mapLotId: string | null;
    registryCode: string;
    cadastralLabel: string;
    blockReference: string;
    streetName: string;
    addressNumber: string;
    neighborhoodName: string;
    propertyTypeCode: string | null;
    registrationStatus: RegistryStatus;
    expectedVersion: number | null;
  }) => {
    const result = await supabase.rpc("municipal_lot_registry_save", {
      p_lot_id: input.lotId,
      p_map_lot_id: input.mapLotId,
      p_registry_code: input.registryCode || null,
      p_cadastral_label: input.cadastralLabel || null,
      p_block_reference: input.blockReference || null,
      p_street_name: input.streetName || null,
      p_address_number: input.addressNumber || null,
      p_neighborhood_name: input.neighborhoodName || null,
      p_property_type_code: input.propertyTypeCode,
      p_registration_status: input.registrationStatus,
      p_expected_version: input.expectedVersion,
    });
    if (result.error) throw new Error(result.error.message);
    await loadData({ reloadLayers: false });
  };
  const createArea = async (event: FormEvent) => {
    event.preventDefault();
    await alert(
      "A microárea deve ser criada no módulo de Saúde após a conferência dos lotes. Esta etapa não grava ACS automaticamente.",
      { title: "Etapa de Saúde", kind: "info" }
    );
    setShowAreaForm(false);
  };
  const zoomAtCursor = useCallback((factor: number, clientX?: number, clientY?: number) => {
    const currentZoom = mapZoomRef.current;
    const nextZoom = Math.max(0.7, Math.min(3.2, currentZoom * factor));
    const ratio = nextZoom / currentZoom;
    const bounds = mapRef.current?.getBoundingClientRect();
    const anchor = bounds && bounds.width > 0 && bounds.height > 0 && clientX !== undefined && clientY !== undefined
      ? { x: clientX - (bounds.left + bounds.width / 2), y: clientY - (bounds.top + bounds.height / 2) }
      : { x: 0, y: 0 };
    setMapPan(current => ({
      x: anchor.x - (anchor.x - current.x) * ratio,
      y: anchor.y - (anchor.y - current.y) * ratio,
    }));
    setMapZoom(nextZoom);
  }, []);
  const handleMainMapWheel = useCallback((event: WheelEvent) => {
    const bounds = mapRef.current?.getBoundingClientRect();
    if (!bounds || bounds.width <= 0 || bounds.height <= 0) return;
    event.preventDefault();
    zoomAtCursor(
      getMapWheelZoomFactor(event.deltaY, event.deltaMode, bounds.height),
      event.clientX,
      event.clientY,
    );
  }, [zoomAtCursor]);
  useEffect(() => {
    const viewport = mapRef.current;
    if (tab !== "map" || !viewport) return;
    viewport.addEventListener("wheel", handleMainMapWheel, { passive: false });
    return () => viewport.removeEventListener("wheel", handleMainMapWheel);
  }, [handleMainMapWheel, tab]);
  const startMapDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target;
    if (target instanceof Element && target.closest(".integrated-lot-shape, button, input, label, .integrated-map-legend")) return;
    mapDragRef.current = {
      x: event.clientX,
      y: event.clientY,
      panX: mapPan.x,
      panY: mapPan.y,
    };
    mapMovedRef.current = false;
    if (typeof event.currentTarget.setPointerCapture === "function") {
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    setMapDragging(true);
  };
  const moveMapDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!mapDragging) return;
    const dx = event.clientX - mapDragRef.current.x;
    const dy = event.clientY - mapDragRef.current.y;
    if (Math.hypot(dx, dy) > 5) mapMovedRef.current = true;
    setMapPan({
      x: mapDragRef.current.panX + dx,
      y: mapDragRef.current.panY + dy,
    });
  };
  const finishMapDrag = () => {
    setMapDragging(false);
    window.setTimeout(() => {
      mapMovedRef.current = false;
    }, 0);
  };
  useEffect(() => {
    if (tab === "map") return;
    setMapDragging(false);
    mapMovedRef.current = false;
  }, [tab]);
  const resetMapView = () => {
    setMapZoom(1);
    setMapPan({ x: 0, y: 0 });
  };
  const panMapBy = (deltaX: number, deltaY: number) => {
    setMapPan(current => ({ x: current.x + deltaX, y: current.y + deltaY }));
  };
  const rowsForExport = useMemo(
    () =>
      [
        ["id_lote", "quadra", "logradouro", "bairro", "numero", "situacao"],
        ...lots.map(lot => [
          lot.id,
          lot.block,
          lot.street,
          lot.neighborhood,
          lot.number,
          lot.status,
        ]),
      ] as string[][],
    [lots]
  );
  const canExportLots = [
    "map",
    "lots",
    "blocks",
    "streets",
    "neighborhoods",
    "addresses",
  ].includes(tab);
  const blockCount = useMemo(
    () =>
      new Set(
        lots.map(lot => lot.block).filter(value => value !== "Não identificado")
      ).size,
    [lots]
  );
  const visibleRows = useMemo(() => {
    if (tab !== "blocks") return filteredLots;
    const lotsByBlock = new globalThis.Map<string, Lot[]>();
    lots.forEach(lot =>
      lotsByBlock.set(lot.block, [...(lotsByBlock.get(lot.block) || []), lot])
    );
    return [...lotsByBlock].map(([block, blockLots]) => ({
      ...blockLots[0],
      id: block,
      label: block,
      number: `${blockLots.length} lotes`,
    }));
  }, [tab, lots, filteredLots]);
  const currentImport = publishedMap;
  const currentImportStatus = loading
    ? "—"
    : dxfEntityState.status === "error" && !publishedMap
      ? "Indisponível"
      : publishedMap
        ? "Publicado"
        : "Não publicado";
  return (
    <div className="dashboard-shell integrated-shell">
      <header className="app-header" inert={navDrawerOpen ? true : undefined}>
        <button className="header-back-button" type="button" onClick={onBack}>
          <span className="integrated-back-arrow">←</span> Voltar ao dashboard
        </button>
        <div className="integrated-header-context" aria-label="Módulo atual">
          <span>Núcleo compartilhado</span>
          <strong>Território Integrado</strong>
        </div>
        <div className="user-menu">
          <div className="user-copy">
            <strong>{displayName}</strong>
            <span>{user.email}</span>
          </div>
          <div className="user-avatar user-avatar--initials">
            {(displayName[0] || "U").toUpperCase()}
          </div>
          <button
            className="user-menu-button"
            type="button"
            aria-label="Sair"
            onClick={onLogout}
          >
            <ChevronDown size={17} />
          </button>
        </div>
      </header>
      <main className="integrated-main">
        <div className="integrated-layout">
          <aside
            ref={sidebarRef}
            className={`integrated-sidebar ${navDrawerOpen ? "is-drawer-open" : ""}`}
            aria-label="Navegação do Território Integrado"
            role={navDrawerOpen ? "dialog" : undefined}
            aria-modal={navDrawerOpen ? true : undefined}
            onKeyDown={handleSidebarKeyDown}
          >
            <div className="integrated-sidebar-controls">
              <button
                ref={navToggleRef}
                className="integrated-sidebar-toggle"
                type="button"
                aria-label={
                  navDrawerOpen ? "Recolher navegação" : "Abrir navegação"
                }
                aria-expanded={navDrawerOpen}
                aria-controls="integrated-sidebar-nav"
                onClick={() =>
                  navDrawerOpen
                    ? closeNavigationDrawer()
                    : setNavDrawerOpen(true)
                }
              >
                <Menu size={18} aria-hidden="true" />
              </button>
              <span className="integrated-sidebar-title">Navegação</span>
              <button
                ref={navCloseRef}
                className="integrated-sidebar-close"
                type="button"
                aria-label="Fechar navegação"
                onClick={closeNavigationDrawer}
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>
            <nav
              id="integrated-sidebar-nav"
              aria-label="Áreas do Território Integrado"
            >
              {tabGroups.map(group => (
                <div className="integrated-nav-group" key={group.title}>
                  {group.items.map(([key, label, Icon]) => (
                    <button
                      key={key}
                      className={tab === key ? "active" : ""}
                      type="button"
                      title={label}
                      aria-label={label}
                      aria-current={tab === key ? "page" : undefined}
                      onClick={() => {
                        setTab(key);
                        if (navDrawerOpen) closeNavigationDrawer();
                      }}
                    >
                      <Icon size={16} aria-hidden="true" />
                      <span>
                        <strong>{label}</strong>
                      </span>
                      {key === "pending" && pendingLots.length > 0 && (
                        <b
                          aria-label={`${pendingLots.length} pendências de conferência`}
                        >
                          {pendingLots.length}
                        </b>
                      )}
                    </button>
                  ))}
                </div>
              ))}
            </nav>
          </aside>
          <div
            className={`integrated-nav-scrim ${navDrawerOpen ? "is-visible" : ""}`}
            aria-hidden="true"
            onClick={closeNavigationDrawer}
          />
          <div
            className="integrated-workspace"
            inert={navDrawerOpen ? true : undefined}
          >
            <section className="integrated-metrics">
              <div>
                <strong>{loading ? "—" : lots.length}</strong>
                <span>Lotes do mapa</span>
                <small>{pendingLots.length} pendências</small>
              </div>
              <div>
                <strong>{loading ? "—" : blockCount}</strong>
                <span>Quadras</span>
                <small>
                  Valores distintos de quadra nos atributos dos lotes
                </small>
              </div>
              <div>
                <strong>{zones.length}</strong>
                <span>Zonas cadastradas</span>
                <small>sem ACS automático</small>
              </div>
              <div className="integrated-metric-status">
                <strong>{currentImportStatus}</strong>
                <span>Mapa atual</span>
                <small>
                  {currentImport?.fileName || "Nenhum mapa publicado"}
                </small>
              </div>
            </section>
            <section className="integrated-content">
              <div className="integrated-content-tools">
                {canExportLots && (
                  <button
                    className="integrated-export"
                    type="button"
                    onClick={() =>
                      csvDownload(
                        rowsForExport,
                        "territorio-lotes-enderecos.csv"
                      )
                    }
                  >
                    <Download size={15} /> Exportar lotes
                  </button>
                )}
              </div>
              {tab === "map" && (
                <>
                  <div className="integrated-map-toolbar">
                    <span>
                      <MapPinned size={14} />{" "}
                      {focusedLot
                        ? `Lote: ${focusedLot.label || focusedLot.id}`
                        : "Clique em um polígono do mapa"}
                    </span>
                    <label>
                      <Search size={14} />
                      <input
                        value={search}
                        onChange={event => setSearch(event.target.value)}
                        placeholder="Rua, nº, CPF, CNS, RG ou lote"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedLots(filteredLots.map(lot => lot.id))
                      }
                    >
                      Selecionar resultados
                    </button>
                    <button type="button" onClick={() => setSelectedLots([])}>
                      Limpar seleção
                    </button>
                    <button
                      type="button"
                      aria-label="Aumentar zoom"
                      onClick={() => zoomAtCursor(1.1)}
                    >
                      +
                    </button>
                    <strong>{Math.round(mapZoom * 100)}%</strong>
                    <button
                      type="button"
                      aria-label="Reduzir zoom"
                      onClick={() => zoomAtCursor(1 / 1.1)}
                    >
                      −
                    </button>
                    <button
                      type="button"
                      aria-label="Redefinir zoom"
                      onClick={resetMapView}
                    >
                      ⟳
                    </button>
                    <button type="button" aria-label="Deslocar mapa para cima" onClick={() => panMapBy(0, -48)}><ArrowUp size={14} aria-hidden="true" /></button>
                    <button type="button" aria-label="Deslocar mapa para esquerda" onClick={() => panMapBy(-48, 0)}><ArrowLeft size={14} aria-hidden="true" /></button>
                    <button type="button" aria-label="Deslocar mapa para direita" onClick={() => panMapBy(48, 0)}><ArrowRight size={14} aria-hidden="true" /></button>
                    <button type="button" aria-label="Deslocar mapa para baixo" onClick={() => panMapBy(0, 48)}><ArrowDown size={14} aria-hidden="true" /></button>
                  </div>
                  <div
                    ref={mapRef}
                    className={`integrated-map${mapDragging ? " is-dragging" : ""}`}
                    onPointerDown={startMapDrag}
                    onPointerMove={moveMapDrag}
                    onPointerUp={finishMapDrag}
                    onPointerCancel={finishMapDrag}
                    onLostPointerCapture={finishMapDrag}
                  >
                    <svg
                      className="integrated-map-svg"
                      style={{ transform: `translate(${mapPan.x}px, ${mapPan.y}px) scale(${mapZoom})` }}
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      role="img"
                      aria-label="Mapa cadastral com os lotes do DXF"
                    >
                      {filteredLots.map(lot => {
                        const points = lot.displayGeometry
                          .map(point => `${point.x},${point.y}`)
                          .join(" ");
                        const selected = selectedLots.includes(lot.id);
                        const activate = () => {
                          if (mapMovedRef.current) return;
                          setFocusedLotId(lot.id);
                          setSelectedLots(current =>
                            current.includes(lot.id)
                              ? current.filter(id => id !== lot.id)
                              : [...current, lot.id]
                          );
                        };
                        return (
                          <g
                            key={lot.id}
                            className={`integrated-lot-shape ${selected ? "selected" : ""} ${lot.status === "Pendente" ? "pending" : ""} ${searchedStreet && lot.street.toLowerCase().includes(searchedStreet) ? "street-highlight" : ""}`}
                            onClick={activate}
                            onKeyDown={event => {
                              if (event.key === "Enter" || event.key === " ") {
                                event.preventDefault();
                                activate();
                              }
                            }}
                            tabIndex={0}
                            role="button"
                            aria-label={`${lot.street}, ${lot.number}`}
                          >
                            <title>{`${lot.street} · ${lot.number} · ${lot.block}`}</title>
                            <polygon points={points} />
                            <text x={lot.x} y={lot.y}>
                              {selected ? lot.number : ""}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                    {!filteredLots.length && (
                      <div className="integrated-empty">
                        <XCircle size={24} /> Nenhum lote publicado no mapa
                        atual.
                      </div>
                    )}
                    <div className="integrated-map-legend">
                      <span>
                        <i className="lot-ok" /> Lote cadastral
                      </span>
                      <span>
                        <i className="lot-selected" /> Selecionado
                      </span>
                      <span>
                        <i className="lot-pending" /> Pendente territorial
                      </span>
                    </div>
                  </div>
                  {focusedLot && (
                    <aside className="integrated-dossier">
                      <div>
                        <span className="integrated-dossier-kicker">
                          Dossiê territorial do lote
                        </span>
                        <h3>
                          {focusedLot.street || "Logradouro não identificado"},{" "}
                          {focusedLot.number || "Número não identificado"}
                        </h3>
                        <p>
                          {focusedLot.neighborhood || "Bairro não identificado"}{" "}
                          · {focusedLot.block || "Quadra não identificada"} ·{" "}
                          {focusedLot.id}
                        </p>
                      </div>
                      <div className="integrated-dossier-grid">
                        <span>
                          <b>Bairro</b>
                          {focusedLot.neighborhood || "Pendente"}
                        </span>
                        <span>
                          <b>Quadra</b>
                          {focusedLot.block || "Pendente"}
                        </span>
                        <span>
                          <b>Número</b>
                          {focusedLot.number || "Pendente"}
                        </span>
                        <span>
                          <b>Família</b>Não cadastrada nesta etapa
                        </span>
                        <span>
                          <b>Pessoas</b>Não cadastradas nesta etapa
                        </span>
                      </div>
                    </aside>
                  )}
                </>
              )}
              {tab === "import" && (
                <MapPreparationWorkspace onPublished={() => loadData()} />
              )}
              {tab === "pending" && (
                <div className="integrated-pending-list">
                  {pendingLots.map(lot => (
                    <div className="integrated-pending-row" key={lot.id}>
                      <AlertTriangle size={17} />
                      <div>
                        <strong>
                          {lot.label || lot.id} · {lot.block}
                        </strong>
                        <span>
                          Atributos cadastrais e tipo de uso pendentes de conferência; esta ação não altera a validade geométrica.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setTab("lots");
                          setFocusedLotId(lot.id);
                        }}
                      >
                        <Layers3 size={14} /> Abrir gestão de lote
                      </button>
                    </div>
                  ))}
                  {!pendingLots.length && (
                    <div className="integrated-empty">
                      <CheckCircle2 size={24} /> Nenhuma pendência territorial.
                    </div>
                  )}
                </div>
              )}
              {["families", "people"].includes(tab) && (
                <div className="integrated-empty">
                  <UsersRound size={24} />
                  <strong>Cadastro posterior</strong>
                  <span>
                    Famílias e cidadãos não são criados pela importação do DXF.
                  </span>
                </div>
              )}
              {tab !== "lots" && !["map", "import", "pending", "families", "people"].includes(tab) && (
                  <div className="integrated-table-wrap">
                    <table className="integrated-table">
                      <thead>
                        <tr>
                          <th>Registro</th>
                          <th>Logradouro / referência</th>
                          <th>Situação</th>
                        </tr>
                      </thead>
                      <tbody>
                        {visibleRows.map(row => (
                          <tr key={row.id}>
                            <td>
                              <strong>{row.label}</strong>
                              <small>{row.id}</small>
                            </td>
                            <td>
                              {row.street || "—"} · {row.number || "—"}
                            </td>
                            <td>
                              <span className="integrated-status">
                                <i /> {row.status}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
              )}
              <IntegratedLotsWorkspace
                lots={lots}
                filteredLots={filteredLots}
                focusedLotId={focusedLotId}
                onFocusLot={setFocusedLotId}
                search={search}
                onSearchChange={setSearch}
                publishedMap={publishedMap}
                dxfEntityState={dxfEntityState}
                isLoading={loading}
                loadError={lotsLoadError}
                registryError={lotRegistryError}
                onReload={() => void loadData()}
                isVisible={tab === "lots"}
                lotTypes={lotRegistryTypes}
                canManageLots={canManageMunicipalLots}
                onSaveLot={saveMunicipalLot}
              />
            </section>
          </div>
        </div>
        <footer
          className="integrated-footer"
          inert={navDrawerOpen ? true : undefined}
        >
          <span>
            Dados territoriais reais · Supabase Inteligência Municipal
          </span>
          <span>
            Famílias, cidadãos e ACS não são criados pela importação do DXF
          </span>
          <button
            type="button"
            onClick={async () => {
              if (
                await confirm(
                  "Deseja recarregar os dados reais do Supabase? Nenhum registro será apagado.",
                  {
                    title: "Recarregar território",
                    kind: "info",
                    confirmLabel: "Recarregar",
                  }
                )
              )
                await loadData();
            }}
          >
            <History size={13} /> Recarregar dados
          </button>
        </footer>
      </main>
    </div>
  );
}
