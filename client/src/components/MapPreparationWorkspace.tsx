import { useEffect, useRef, useState } from "react"
import type { PointerEvent as ReactPointerEvent } from "react"
import { AlertCircle, Check, CheckCircle2, Download, Filter, LoaderCircle, MapPinned, Minus, Move, Plus, RotateCcw, Trash2, Upload } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { CensusWriteConfirmation } from "./CensusWriteConfirmation"
import "./CensusModuleOriginal.css"
import "./CensusDWG.css"
import "./CensusLotZoneClassification.css"
import { assignLotsToZone, decodeDxfBytes, getLotKey, groupLotSaveAssignments, prepareDraftLotsForImport, mergeSelectedLotKeys, parseDxfLotBoundaries, selectLotKeysInRect, shouldStartMapPan, summarizeDxfEntities, withLotIds, zoomMapViewAtOffset } from "./mapLogic"
import type { DxfEntity } from "./mapLogic"

type Point = [number, number]
type Lot = {
  id?: string
  source_handle: string
  label: string | null
  cadastral_label?: string | null
  street_name?: string | null
  neighborhood_name?: string | null
  block_reference?: string | null
  zone_id?: string | null
  zone_number?: number | null
  layer_name: string
  geometry: Point[]
  area: number
  is_valid: boolean
  problem_reasons: string[]
  matched_lot_id?: string | null
  merge_status?: "NEW" | "MATCHED" | "PUBLISHED"
}
type AreaSelectionGesture = { start: Point; current: Point; startClientX: number; startClientY: number; targetLotKey: string | null; additive: boolean }
type MapImport = {
  id: string; file_name: string; mime_type: string; file_size: number; storage_path: string; source_layer: string | null
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED" | "ERROR"; total_features: number; valid_features: number; problematic_features: number
  bbox: { minX: number; minY: number; maxX: number; maxY: number } | null; updated_at: string; published_at: string | null; division_saved_at: string | null; is_current?: boolean; raw_metadata?: Record<string, unknown> | null
}
type CensusZone = { id: string; name: string; color: string; active: boolean; microarea_id: string | null; microarea_code?: string | null; microarea_name?: string | null }
type PendingZoneAssignment = { draftImportId: string; lotIds: string[]; selectedKeys: string[]; zoneId: string | null; newZoneName?: string; newZoneColor?: string; operation: "ASSIGN" | "CLEAR" | "CREATE_AND_ASSIGN"; zoneLabel: string }
type DxfLayerSummary = { key: string; label: string; count: number; geometryCount: number; textCount: number; pointCount: number; typeCounts: Record<string, number>; typeSummary: string; color: string }
type CensusNoticeTone = "success" | "error" | "info"
type ImportProgress = 'uploading' | 'extracting' | 'completed' | null
const IMPORT_WORKFLOW_STEPS = [
  { id: 1, label: 'Selecionar arquivo', detail: 'Escolha o DXF' },
  { id: 2, label: 'Carregar e extrair', detail: 'Processamento do arquivo' },
  { id: 3, label: 'Conferir camadas', detail: 'Revise o mapa importado' },
  { id: 4, label: 'Publicar mapa', detail: 'Disponibilize a versão conferida' },
] as const
const TERRITORY_PAGE_SIZE = 1000
const IMPORT_LAYER_DEFINITIONS = [
  ['Lotes_Urbanos', 'Lotes urbanos', '#2563eb'],
  ['Edificacoes', 'Edificações', '#f97316'],
  ['Quadras_Point', 'Quadras e bairros', '#a855f7'],
  ['Sistema_Viario', 'Sistema viário', '#475569'],
  ['Rede_Hidrografica', 'Rede hidrográfica', '#0891b2'],
  ['Meio_Fio', 'Meio-fio', '#64748b'],
  ['Postes', 'Postes', '#eab308'],
  ['Perimetro_Urbano_2025', 'Perímetro urbano', '#dc2626'],
] as const
const UNKNOWN_LAYER_COLORS = ['#475569', '#4f46e5', '#0f766e', '#b45309', '#be123c', '#0369a1', '#7c3aed', '#15803d']
function summarizeDxfLayers(entities: DxfEntity[]): DxfLayerSummary[] {
  const grouped = new Map<string, DxfEntity[]>()
  for (const entity of entities) {
    const key = entity.layer_name?.trim() || ''
    const rows = grouped.get(key)
    if (rows) rows.push(entity)
    else grouped.set(key, [entity])
  }
  const knownIndex = (key: string) => IMPORT_LAYER_DEFINITIONS.findIndex(([name]) => name === key)
  return [...grouped.entries()]
    .sort(([left], [right]) => {
      const leftIndex = knownIndex(left)
      const rightIndex = knownIndex(right)
      if (leftIndex >= 0 || rightIndex >= 0) {
        if (leftIndex < 0) return 1
        if (rightIndex < 0) return -1
        return leftIndex - rightIndex
      }
      return (left || 'Camada sem nome').localeCompare(right || 'Camada sem nome', 'pt-BR', { sensitivity: 'base' })
    })
    .map(([key, rows]) => {
      const definition = IMPORT_LAYER_DEFINITIONS.find(([name]) => name === key)
      const typeCounts = new Map<string, number>()
      for (const row of rows) typeCounts.set(row.entity_type, (typeCounts.get(row.entity_type) || 0) + 1)
      return {
        key,
        label: definition?.[1] || key || 'Camada sem nome',
        color: dxfLayerColor(key),
        count: rows.length,
        geometryCount: rows.filter((entity) => Boolean(entity.geometry?.length)).length,
        textCount: rows.filter((entity) => Boolean(entity.text_content)).length,
        pointCount: rows.filter((entity) => ['POINT', 'INSERT', 'TEXT', 'MTEXT'].includes(entity.entity_type) && Boolean(entity.insertion_point) && !entity.geometry?.length).length,
        typeCounts: Object.fromEntries(typeCounts),
        typeSummary: [...typeCounts.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([type, count]) => `${type}: ${count.toLocaleString('pt-BR')}`).join(' · '),
      }
    })
}
async function fetchPublishedLayerSummary(db: NonNullable<typeof supabase>, importId: string): Promise<DxfLayerSummary[]> {
  const grouped = new Map<string, Map<string, number>>()
  for (let from = 0; ; from += TERRITORY_PAGE_SIZE) {
    const { data, error } = await db.from('census_map_dxf_entities').select('entity_index,entity_type,layer_name').eq('import_id', importId).order('entity_index').range(from, from + TERRITORY_PAGE_SIZE - 1)
    if (error) throw new Error(`Não foi possível comparar as camadas da versão publicada: ${error.message}`)
    const page = (data || []) as Array<{ entity_index: number; entity_type: string; layer_name: string | null }>
    for (const entity of page) {
      const key = entity.layer_name?.trim() || ''
      const types = grouped.get(key) || new Map<string, number>()
      types.set(entity.entity_type, (types.get(entity.entity_type) || 0) + 1)
      grouped.set(key, types)
    }
    if (page.length < TERRITORY_PAGE_SIZE) break
  }
  return [...grouped.entries()].map(([key, types]) => {
    const definition = IMPORT_LAYER_DEFINITIONS.find(([name]) => name === key)
    const typeCounts = Object.fromEntries(types)
    return { key, label: definition?.[1] || key || 'Camada sem nome', color: dxfLayerColor(key), count: [...types.values()].reduce((sum, count) => sum + count, 0), geometryCount: 0, textCount: 0, pointCount: 0, typeCounts, typeSummary: [...types.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([type, count]) => `${type}: ${count.toLocaleString('pt-BR')}`).join(' · ') }
  }).sort((left, right) => left.label.localeCompare(right.label, 'pt-BR', { sensitivity: 'base' }))
}
function dxfLayerColor(layer: string | null) {
  const key = layer?.trim() || ''
  const knownColor = IMPORT_LAYER_DEFINITIONS.find(([name]) => name === key)?.[2]
  if (knownColor) return knownColor
  const hash = Array.from(key).reduce((value, character) => (value * 31 + character.charCodeAt(0)) >>> 0, 0)
  return UNKNOWN_LAYER_COLORS[hash % UNKNOWN_LAYER_COLORS.length]
}
function normalizeDxfPoint(value: unknown): Point | null {
  const candidate = value as { x?: unknown; y?: unknown } | [unknown, unknown] | null
  const point = Array.isArray(candidate) ? { x: Number(candidate[0]), y: Number(candidate[1]) } : candidate ? { x: Number(candidate.x), y: Number(candidate.y) } : null
  return point && Number.isFinite(point.x) && Number.isFinite(point.y) ? [point.x, point.y] : null
}
function normalizeDxfGeometry(value: unknown): Point[] {
  if (!Array.isArray(value)) return []
  return value.map((point) => normalizeDxfPoint(point)).filter((point): point is Point => Boolean(point))
}
async function chunks<T>(values: T[], size: number, callback: (chunk: T[]) => Promise<void>) { for (let index = 0; index < values.length; index += size) await callback(values.slice(index, index + size)) }
async function fetchTerritoryLots(db: NonNullable<typeof supabase>, importId: string) {
  const rows: Lot[] = []
  for (let from = 0; ; from += TERRITORY_PAGE_SIZE) {
    const { data, error } = await db.from("census_territory_map_lots").select("id,source_handle,label,cadastral_label,street_name,neighborhood_name,block_reference,zone_id,zone_number,layer_name,geometry,area,is_valid").eq("import_id", importId).order("source_handle").order("id").range(from, from + TERRITORY_PAGE_SIZE - 1)
    if (error) throw new Error(`Não foi possível carregar os lotes publicados: ${error.message}`)
    const page = (data || []) as Lot[]; rows.push(...page.map((lot) => ({ ...lot, geometry: normalizeDxfGeometry(lot.geometry) }))); if (page.length < TERRITORY_PAGE_SIZE) return rows
  }
}
async function fetchPreparationLots(db: NonNullable<typeof supabase>, importId: string) {
  const rows: Lot[] = []
  for (let from = 0; ; from += TERRITORY_PAGE_SIZE) {
    const { data, error } = await db.from("census_map_lots").select("id,source_handle,label,cadastral_label,street_name,neighborhood_name,block_reference,zone_id,zone_number,layer_name,geometry,area,is_valid,problem_reasons,matched_lot_id,merge_status").eq("import_id", importId).order("source_handle").order("id").range(from, from + TERRITORY_PAGE_SIZE - 1)
    if (error) throw new Error(`Não foi possível carregar o rascunho: ${error.message}`)
    const page = (data || []) as Lot[]; rows.push(...page.map((lot) => ({ ...lot, geometry: normalizeDxfGeometry(lot.geometry) }))); if (page.length < TERRITORY_PAGE_SIZE) return rows
  }
}
async function fetchZoneCatalog(db: NonNullable<typeof supabase>): Promise<CensusZone[]> {
  const { data, error } = await db.from('census_zones').select('id,name,color,active,microarea_id').order('name').limit(TERRITORY_PAGE_SIZE)
  if (error) throw new Error(`Não foi possível carregar as zonas cartográficas: ${error.message}`)
  const zones = (data || []) as CensusZone[]
  const microareaIds = [...new Set(zones.map((zone) => zone.microarea_id).filter((id): id is string => Boolean(id)))]
  if (!microareaIds.length) return zones
  const { data: microareas, error: microareaError } = await db.from('health_microareas').select('id,code,name').in('id', microareaIds).limit(TERRITORY_PAGE_SIZE)
  if (microareaError) return zones
  const byId = new Map((microareas || []).map((microarea) => [microarea.id, microarea]))
  return zones.map((zone) => {
    const microarea = zone.microarea_id ? byId.get(zone.microarea_id) : null
    return { ...zone, microarea_code: microarea?.code ?? null, microarea_name: microarea?.name ?? null }
  })
}
function describeZoneMicroarea(zone: CensusZone) {
  if (!zone.microarea_id) return 'Sem vínculo de microárea'
  const officialLabel = [zone.microarea_code, zone.microarea_name].filter(Boolean).join(' · ')
  return officialLabel ? `Microárea ${officialLabel}` : `Microárea vinculada · ID ${zone.microarea_id}`
}
async function fetchDxfEntities(db: NonNullable<typeof supabase>, importId: string) {
  const rows: DxfEntity[] = []
  for (let from = 0; ; from += TERRITORY_PAGE_SIZE) {
    const { data, error } = await db.from('census_map_dxf_entities').select('entity_index,entity_type,layer_name,handle,text_content,insertion_point,geometry,raw_pairs,metadata').eq('import_id', importId).order('entity_index').range(from, from + TERRITORY_PAGE_SIZE - 1)
    if (error) throw new Error(`Não foi possível carregar as camadas do DXF: ${error.message}`)
    const page = ((data || []) as DxfEntity[]).map((row) => ({ ...row, raw_text_content: typeof row.metadata?.raw_text_content === 'string' ? row.metadata.raw_text_content : null })); rows.push(...page); if (page.length < TERRITORY_PAGE_SIZE) return rows
  }
}

/** Contagem exata via HEAD (sem baixar linhas): prova que todas as entidades/camadas foram gravadas. */
async function countImportRows(db: NonNullable<typeof supabase>, table: 'census_map_dxf_entities' | 'census_map_lots', importId: string): Promise<number> {
  const { count, error } = await db.from(table).select('id', { count: 'exact', head: true }).eq('import_id', importId)
  if (error) throw new Error(`Não foi possível conferir a gravação em ${table}: ${error.message}`)
  return count ?? 0
}

async function removeStorageObject(db: NonNullable<typeof supabase>, storagePath: string | null | undefined) {
  if (!storagePath) return
  const { error } = await db.storage.from('census-maps').remove([storagePath])
  if (error) throw new Error(`Não foi possível remover o arquivo original do rascunho anterior: ${error.message}`)
}

export function MapPreparationWorkspace({ onPublished }: { onPublished?: () => void | Promise<void> } = {}) {
  const [mapImport, setMapImport] = useState<MapImport | null>(null)
  const [publishedMapImport, setPublishedMapImport] = useState<MapImport | null>(null)
  const [lots, setLots] = useState<Lot[]>([])
  const [publishedLots, setPublishedLots] = useState<Lot[]>([])
  const [zones, setZones] = useState<CensusZone[]>([])
  const [selectedZoneId, setSelectedZoneId] = useState("")
  const [isCreatingZone, setIsCreatingZone] = useState(false)
  const [newZoneName, setNewZoneName] = useState("")
  const [newZoneColor, setNewZoneColor] = useState("#2563eb")
  const [pendingZoneAssignment, setPendingZoneAssignment] = useState<PendingZoneAssignment | null>(null)
  const [publishedLayerSummary, setPublishedLayerSummary] = useState<DxfLayerSummary[]>([])
  const [dxfEntities, setDxfEntities] = useState<DxfEntity[]>([])
  const [publishedDxfEntities, setPublishedDxfEntities] = useState<DxfEntity[]>([])
  const [showOnlyNewLots, setShowOnlyNewLots] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [noticeTone, setNoticeTone] = useState<CensusNoticeTone>('success')
  const [importProgress, setImportProgress] = useState<ImportProgress>(null)
  const [pendingWrite, setPendingWrite] = useState<'import' | 'publish' | 'discard-draft' | null>(null)
  const [activeWrite, setActiveWrite] = useState<'import' | 'publish' | 'export' | 'classification' | 'discard-draft' | null>(null)
  const [mapView, setMapView] = useState({ zoom: 1, pan: { x: 0, y: 0 } })
  const { zoom, pan } = mapView
  const [dragging, setDragging] = useState(false)
  const [areaSelectMode, setAreaSelectMode] = useState(false)
  const [isAreaSelecting, setIsAreaSelecting] = useState(false)
  const [selectedLotKeys, setSelectedLotKeys] = useState<string[]>([])
  const [focusedLotKey, setFocusedLotKey] = useState<string | null>(null)
  const [visibleLayerKeys, setVisibleLayerKeys] = useState<string[]>([])
  const [visiblePublishedLayerKeys, setVisiblePublishedLayerKeys] = useState<string[]>([])
  const dragStart = useRef({ x: 0, y: 0, panX: 0, panY: 0 })
  const mapViewportRef = useRef<HTMLDivElement | null>(null)
  const areaGestureRef = useRef<AreaSelectionGesture | null>(null)
  const areaRectOverlayRef = useRef<SVGRectElement | null>(null)
  const pointerMapRef = useRef(new Map<number, { x: number; y: number }>())
  const pinchRef = useRef<{ distance: number; zoom: number; pan: { x: number; y: number }; anchor: { x: number; y: number } } | null>(null)
  const pinchWasActiveRef = useRef(false)
  const pendingLotKeyRef = useRef<string | null>(null)
  const movedRef = useRef(false)

  const loadWorkspace = async () => {
    if (!supabase) { setLoading(false); return }
    setLoading(true)
    try {
      const [{ data: territoryImports, error: territoryError }, { data: drafts, error: draftError }, loadedZones] = await Promise.all([
        supabase.from('census_territory_map_imports').select('id,file_name,status,bbox,updated_at,division_saved_at,published_at,is_current').order('published_at', { ascending: false }).limit(1),
        supabase.from('census_map_imports').select('id,file_name,mime_type,file_size,storage_path,source_layer,status,total_features,valid_features,problematic_features,bbox,raw_metadata,updated_at,published_at,division_saved_at,is_current').eq('status', 'DRAFT').order('updated_at', { ascending: false }).limit(1),
        fetchZoneCatalog(supabase),
      ])
      setZones(loadedZones)
      if (territoryError) throw new Error(territoryError.message)
      if (draftError) throw new Error(draftError.message)
      const active = (territoryImports?.[0] || null) as MapImport | null
      setPublishedMapImport(active)
      const [currentRows, currentLayerSummary] = active ? await Promise.all([fetchTerritoryLots(supabase, active.id), fetchPublishedLayerSummary(supabase, active.id)]) : [[], []]
      setPublishedLots(currentRows)
      setPublishedLayerSummary(currentLayerSummary)
      const draft = (drafts?.[0] || null) as MapImport | null
      if (draft) {
        setMapImport(draft)
        setLots(await fetchPreparationLots(supabase, draft.id))
        setDxfEntities(await fetchDxfEntities(supabase, draft.id))
        setPublishedDxfEntities(active ? await fetchDxfEntities(supabase, active.id).catch(() => []) : [])
      } else {
        setMapImport(active)
        setLots(currentRows)
        // Sem rascunho, a conferência mostra as camadas reais do mapa publicado (nunca lista vazia).
        const publishedEntities = active ? await fetchDxfEntities(supabase, active.id).catch(() => []) : []
        setDxfEntities(publishedEntities)
        setPublishedDxfEntities(publishedEntities)
      }
    } catch (error) {
      setNoticeTone('error')
      setNotice(`Não foi possível carregar a preparação do mapa: ${error instanceof Error ? error.message : 'tente novamente.'}`)
      setMapImport(null); setLots([]); setZones([]); setDxfEntities([]); setPublishedDxfEntities([]); setPublishedMapImport(null); setPublishedLots([]); setPublishedLayerSummary([])
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { void loadWorkspace() }, [])
  useEffect(() => {
    setVisibleLayerKeys(summarizeDxfLayers(dxfEntities).map((layer) => layer.key))
  }, [dxfEntities])
  useEffect(() => {
    setVisiblePublishedLayerKeys(summarizeDxfLayers(publishedDxfEntities).map((layer) => layer.key))
  }, [publishedDxfEntities])
  useEffect(() => {
    if (importProgress !== 'completed') return
    const timer = window.setTimeout(() => setImportProgress(null), 2600)
    return () => window.clearTimeout(timer)
  }, [importProgress])
  useEffect(() => {
    const viewport = mapViewportRef.current
    if (!viewport) return

    const handleWheel = (event: WheelEvent) => {
      event.preventDefault()
      const bounds = viewport.getBoundingClientRect()
      const anchor = {
        x: event.clientX - (bounds.left + bounds.width / 2),
        y: event.clientY - (bounds.top + bounds.height / 2),
      }
      const factor = event.deltaY < 0 ? 1.15 : 1 / 1.15
      setMapView((current) => zoomMapViewAtOffset(current, factor, anchor))
    }

    viewport.addEventListener('wheel', handleWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', handleWheel)
  }, [loading])

  const bbox = mapImport?.bbox || (lots.length ? { minX: Math.min(...lots.flatMap((lot) => lot.geometry.map((point) => point[0]))), minY: Math.min(...lots.flatMap((lot) => lot.geometry.map((point) => point[1]))), maxX: Math.max(...lots.flatMap((lot) => lot.geometry.map((point) => point[0]))), maxY: Math.max(...lots.flatMap((lot) => lot.geometry.map((point) => point[1]))) } : null)
  const width = bbox ? Math.max(bbox.maxX - bbox.minX, 1) : 1
  const height = bbox ? Math.max(bbox.maxY - bbox.minY, 1) : 1
  const toSvgPoint = (point: Point): Point => bbox ? [((point[0] - bbox.minX) / width) * 1000, ((bbox.maxY - point[1]) / height) * 1000] : [0, 0]
  const toSvg = (point: Point) => toSvgPoint(point).join(',')
  const mergeMatchIds = new Set(lots.map((lot) => lot.matched_lot_id).filter((id): id is string => Boolean(id)))
  const matchedLotsCount = mapImport?.status === 'DRAFT' ? lots.filter((lot) => lot.merge_status === 'MATCHED').length : 0
  const newCandidateCount = mapImport?.status === 'DRAFT' ? lots.filter((lot) => lot.merge_status !== 'MATCHED').length : 0
  const missingFromNewMapCount = mapImport?.status === 'DRAFT' && publishedMapImport ? publishedLots.filter((lot) => lot.id && !mergeMatchIds.has(lot.id)).length : 0
  const comparisonLots = showOnlyNewLots && mapImport?.status === 'DRAFT' ? lots.filter((lot) => lot.merge_status !== 'MATCHED') : lots
  const visibleLots = visibleLayerKeys.includes('Lotes_Urbanos') ? comparisonLots : []
  const visibleLotKeys = new Set(visibleLots.map(getLotKey))
  const firstVisibleLotKey = visibleLots.length ? getLotKey(visibleLots[0]) : null
  const rovingLotKey = focusedLotKey && visibleLotKeys.has(focusedLotKey) ? focusedLotKey : firstVisibleLotKey
  const visibleLotsCount = visibleLots.length
  const zoneById = new Map(zones.map((zone) => [zone.id, zone]))
  const activeZones = zones.filter((zone) => zone.active)
  const validLots = lots.filter((lot) => lot.is_valid)
  const classifiedLotsCount = validLots.filter((lot) => Boolean(lot.zone_id)).length
  const unclassifiedLotsCount = validLots.length - classifiedLotsCount
  const selectedKeySet = new Set(selectedLotKeys)
  const selectedLots = lots.filter((lot) => selectedKeySet.has(getLotKey(lot)))
  const invalidSelectedLotsCount = selectedLots.filter((lot) => !lot.id || !lot.is_valid).length
  const layerSummary = summarizeDxfLayers(dxfEntities)
  const comparableLayerSummary = [...new Set([...publishedLayerSummary, ...layerSummary].map((layer) => layer.key))].map((key) => ({
    key,
    draft: layerSummary.find((layer) => layer.key === key),
    published: publishedLayerSummary.find((layer) => layer.key === key),
  }))
  const importCounts = summarizeDxfEntities(dxfEntities, lots.length, 0, Array.isArray(mapImport?.raw_metadata?.warnings) ? mapImport.raw_metadata.warnings.filter((warning): warning is string => typeof warning === 'string') : [])
  const reviewEntities = dxfEntities.map((entity) => ({ ...entity, geometry: normalizeDxfGeometry(entity.geometry) })).filter((entity) => visibleLayerKeys.includes(entity.layer_name?.trim() || '') && entity.layer_name?.trim() !== 'Lotes_Urbanos' && (entity.geometry.length || normalizeDxfPoint(entity.insertion_point)))
  const publishedReviewEntities = publishedDxfEntities.map((entity) => ({ ...entity, geometry: normalizeDxfGeometry(entity.geometry) })).filter((entity) => visiblePublishedLayerKeys.includes(entity.layer_name?.trim() || '') && entity.layer_name?.trim() !== 'Lotes_Urbanos' && (entity.geometry.length || normalizeDxfPoint(entity.insertion_point)))
  const publishedLayerSummaryFromEntities = summarizeDxfLayers(publishedDxfEntities)
  const isPublishedMap = mapImport?.status === 'PUBLISHED'
  const hasPublishableDraft = mapImport?.status === 'DRAFT' && lots.length > 0
  const saveCardTitle = saving && activeWrite === 'publish'
    ? 'Publicando mapa…'
    : isPublishedMap
      ? 'Mapa publicado'
      : mapImport?.status === 'DRAFT'
        ? lots.length ? 'Rascunho pronto para publicar' : 'Rascunho sem lotes disponíveis'
        : mapImport?.status === 'ERROR'
          ? 'Falha na preparação'
          : mapImport?.status === 'ARCHIVED'
            ? 'Mapa arquivado'
            : file ? 'Arquivo selecionado' : 'Nenhum mapa em preparação'
  const saveCardDetail = saving && activeWrite === 'publish'
    ? 'Aguarde a confirmação da publicação.'
    : isPublishedMap
      ? `${lots.length.toLocaleString('pt-BR')} lotes · versão operacional atual`
      : mapImport?.status === 'DRAFT' && lots.length
        ? `${lots.length.toLocaleString('pt-BR')} lotes · ${dxfEntities.length.toLocaleString('pt-BR')} entidades · ${layerSummary.length} camadas`
        : mapImport?.status === 'DRAFT'
          ? 'O rascunho não contém lotes carregados.'
          : file
            ? `${file.name} · confirme a importação para iniciar a conferência.`
            : 'Selecione um arquivo DXF para iniciar a preparação.'

  function toggleLayerVisibility(layerKey: string) {
    setVisibleLayerKeys((current) => current.includes(layerKey) ? current.filter((key) => key !== layerKey) : [...current, layerKey])
    setSelectedLotKeys([])
    setFocusedLotKey(null)
  }

  function togglePublishedLayerVisibility(layerKey: string) {
    setVisiblePublishedLayerKeys((current) => current.includes(layerKey) ? current.filter((key) => key !== layerKey) : [...current, layerKey])
  }

  function clientToSvgPoint(clientX: number, clientY: number): Point | null {
    const svg = mapViewportRef.current?.querySelector('svg')
    const matrix = svg?.getScreenCTM()
    if (!matrix) return null
    const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse())
    return [point.x, point.y]
  }
  function updateAreaRectOverlay(start: Point, current: Point, crossing: boolean) {
    const overlay = areaRectOverlayRef.current
    if (!overlay) return
    overlay.setAttribute('x', String(Math.min(start[0], current[0])))
    overlay.setAttribute('y', String(Math.min(start[1], current[1])))
    overlay.setAttribute('width', String(Math.abs(current[0] - start[0])))
    overlay.setAttribute('height', String(Math.abs(current[1] - start[1])))
    overlay.setAttribute('class', `census-area-selection-rect ${crossing ? 'crossing' : 'window'}`)
    overlay.removeAttribute('display')
  }
  function clearAreaRectOverlay() {
    areaRectOverlayRef.current?.setAttribute('display', 'none')
  }

  function startDrag(event: ReactPointerEvent<HTMLDivElement>) {
    pointerMapRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    if (pointerMapRef.current.size === 2 && !areaSelectMode) {
      const points = [...pointerMapRef.current.values()]
      const bounds = mapViewportRef.current?.getBoundingClientRect()
      const mid = { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 }
      pinchRef.current = { distance: Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y), zoom: mapView.zoom, pan: { ...mapView.pan }, anchor: bounds ? { x: mid.x - bounds.left - bounds.width / 2, y: mid.y - bounds.top - bounds.height / 2 } : { x: 0, y: 0 } }
      pinchWasActiveRef.current = true
      movedRef.current = true
      setDragging(false)
      event.currentTarget.setPointerCapture(event.pointerId)
      return
    }
    if (areaSelectMode) {
      const start = clientToSvgPoint(event.clientX, event.clientY)
      if (!start) return
      const target = event.target instanceof Element ? event.target.closest('[data-lot-key]') : null
      const targetLotKey = target?.getAttribute('data-lot-key') || null
      areaGestureRef.current = { start, current: start, startClientX: event.clientX, startClientY: event.clientY, targetLotKey, additive: event.shiftKey || event.ctrlKey || event.metaKey }
      setIsAreaSelecting(true)
      event.currentTarget.setPointerCapture(event.pointerId)
      updateAreaRectOverlay(start, start, false)
      event.preventDefault()
      return
    }
    const targetIsLot = event.target instanceof Element && event.target.closest('polygon') !== null
    const target = event.target instanceof Element ? event.target.closest('[data-lot-key]') : null
    pendingLotKeyRef.current = target?.getAttribute('data-lot-key') || null
    movedRef.current = false
    if (!shouldStartMapPan(targetIsLot) && !pendingLotKeyRef.current) { pointerMapRef.current.delete(event.pointerId); return }
    dragStart.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y }; event.currentTarget.setPointerCapture(event.pointerId)
  }
  function moveDrag(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointerMapRef.current.has(event.pointerId)) return
    pointerMapRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
    const gesture = areaGestureRef.current
    if (areaSelectMode && gesture) {
      const current = clientToSvgPoint(event.clientX, event.clientY)
      if (!current) return
      gesture.current = current
      updateAreaRectOverlay(gesture.start, current, event.clientX < gesture.startClientX)
      return
    }
    if (pointerMapRef.current.size >= 2 && pinchRef.current) {
      const points = [...pointerMapRef.current.values()]
      const distance = Math.hypot(points[1].x - points[0].x, points[1].y - points[0].y)
      if (pinchRef.current.distance > 0) {
        const bounds = mapViewportRef.current?.getBoundingClientRect()
        const mid = { x: (points[0].x + points[1].x) / 2, y: (points[0].y + points[1].y) / 2 }
        const anchor = bounds ? { x: mid.x - bounds.left - bounds.width / 2, y: mid.y - bounds.top - bounds.height / 2 } : pinchRef.current.anchor
        const next = zoomMapViewAtOffset({ zoom: pinchRef.current.zoom, pan: pinchRef.current.pan }, distance / pinchRef.current.distance, anchor)
        setMapView(next)
      }
      return
    }
    if (Math.hypot(event.clientX - dragStart.current.x, event.clientY - dragStart.current.y) < 8) return
    movedRef.current = true
    if (!dragging) setDragging(true)
    setMapView((current) => ({ ...current, pan: { x: dragStart.current.panX + event.clientX - dragStart.current.x, y: dragStart.current.panY + event.clientY - dragStart.current.y } }))
  }
  function finishPointerAction(event: ReactPointerEvent<HTMLDivElement>) {
    const tapLotKey = pendingLotKeyRef.current
    const wasTap = !movedRef.current && !pinchWasActiveRef.current && pointerMapRef.current.size === 1
    pointerMapRef.current.delete(event.pointerId)
    const tappedLot = tapLotKey ? lots.find((lot) => getLotKey(lot) === tapLotKey) : null
    if (wasTap && tappedLot && !areaSelectMode) setFocusedLotKey(getLotKey(tappedLot))
    if (pointerMapRef.current.size < 2) pinchRef.current = null
    if (!pointerMapRef.current.size) pinchWasActiveRef.current = false
    pendingLotKeyRef.current = null
    movedRef.current = false
    const gesture = areaGestureRef.current
    if (!gesture) { setDragging(false); return }
    const end = clientToSvgPoint(event.clientX, event.clientY) || gesture.current
    const distance = Math.hypot(event.clientX - gesture.startClientX, event.clientY - gesture.startClientY)
    let picked: string[]
    if (distance < 4) {
      picked = gesture.targetLotKey ? [gesture.targetLotKey] : []
    } else {
      const rect = { left: Math.min(gesture.start[0], end[0]), top: Math.min(gesture.start[1], end[1]), right: Math.max(gesture.start[0], end[0]), bottom: Math.max(gesture.start[1], end[1]) }
      const polygons = visibleLots.map((lot) => ({ key: getLotKey(lot), points: lot.geometry.map(toSvgPoint) }))
      picked = selectLotKeysInRect(polygons, rect, event.clientX < gesture.startClientX ? 'crossing' : 'window')
    }
    setSelectedLotKeys((current) => mergeSelectedLotKeys(current, picked, gesture.additive))
    areaGestureRef.current = null
    setIsAreaSelecting(false)
    setDragging(false)
    clearAreaRectOverlay()
  }
  function cancelPointerAction() {
    pointerMapRef.current.clear()
    pinchRef.current = null
    pinchWasActiveRef.current = false
    pendingLotKeyRef.current = null
    movedRef.current = false
    areaGestureRef.current = null
    setIsAreaSelecting(false)
    setDragging(false)
    clearAreaRectOverlay()
  }
  function zoomBy(factor: number) { setMapView((current) => zoomMapViewAtOffset(current, factor, { x: 0, y: 0 })) }
  function resetView() { setMapView({ zoom: 1, pan: { x: 0, y: 0 } }); setSelectedLotKeys([]); setAreaSelectMode(false); cancelPointerAction() }
  function toggleAreaSelectMode() {
    if (areaSelectMode) {
      setAreaSelectMode(false)
      cancelPointerAction()
    } else {
      setAreaSelectMode(true)
    }
  }
  useEffect(() => {
    if (!areaSelectMode) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setSelectedLotKeys([])
      setAreaSelectMode(false)
      areaGestureRef.current = null
      setIsAreaSelecting(false)
      setDragging(false)
      areaRectOverlayRef.current?.setAttribute('display', 'none')
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [areaSelectMode])
  function requestZoneAssignment(zoneId: string | null, newZone?: { name: string; color: string }) {
    if (!mapImport || mapImport.status !== 'DRAFT') {
      setNoticeTone('error'); setNotice('A classificação só pode ser alterada no rascunho do Território compartilhado.'); return
    }
    if (!selectedLotKeys.length) {
      setNoticeTone('error'); setNotice('Selecione ao menos um lote válido no mapa antes de continuar.'); return
    }
    if (newZone) {
      const normalizedName = newZone.name.trim()
      if (!normalizedName || normalizedName.length > 80 || !/^#[0-9a-f]{6}$/i.test(newZone.color)) {
        setNoticeTone('error'); setNotice('Informe um nome de até 80 caracteres e uma cor hexadecimal válida para a zona.'); return
      }
      newZone = { name: normalizedName, color: newZone.color.toLowerCase() }
    } else if (zoneId && !activeZones.some((zone) => zone.id === zoneId)) {
      setNoticeTone('error'); setNotice('Selecione uma zona ativa existente ou crie uma nova zona explicitamente.'); return
    }
    const selection = lots.filter((lot) => selectedKeySet.has(getLotKey(lot)))
    if (selection.length !== selectedLotKeys.length) {
      setNoticeTone('error'); setNotice('A seleção mudou. Limpe-a e selecione novamente os lotes do rascunho.'); return
    }
    if (selection.some((lot) => !lot.is_valid)) {
      setNoticeTone('error'); setNotice('A seleção contém geometria inválida. Somente lotes válidos podem ser classificados.'); return
    }
    let lotIds: string[]
    try {
      lotIds = groupLotSaveAssignments(selection).flatMap((group) => group.lotIds)
    } catch (error) {
      setNoticeTone('error'); setNotice(error instanceof Error ? error.message : 'Não foi possível validar os identificadores dos lotes.'); return
    }
    const targetZone = zoneId ? zoneById.get(zoneId) : null
    setPendingWrite(null)
    setPendingZoneAssignment({
      draftImportId: mapImport.id,
      lotIds,
      selectedKeys: selection.map(getLotKey),
      zoneId,
      ...(newZone ? { newZoneName: newZone.name, newZoneColor: newZone.color } : {}),
      operation: newZone ? 'CREATE_AND_ASSIGN' : zoneId ? 'ASSIGN' : 'CLEAR',
      zoneLabel: newZone?.name || targetZone?.name || 'Sem zona',
    })
    setNotice('')
  }

  async function saveDraftZoneAssignment(assignment: PendingZoneAssignment) {
    const db = supabase
    if (!db || mapImport?.id !== assignment.draftImportId || mapImport.status !== 'DRAFT') {
      setNoticeTone('error'); setNotice('O rascunho foi alterado ou deixou de estar disponível. Recarregue antes de gravar.'); return
    }
    setSaving(true); setActiveWrite('classification'); setNotice('')
    try {
      const { data, error } = await db.rpc('census_map_save_draft_lot_zone_assignment', {
        p_draft_import_id: assignment.draftImportId,
        p_lot_ids: assignment.lotIds,
        p_zone_id: assignment.zoneId,
        p_new_zone_name: assignment.newZoneName ?? null,
        p_new_zone_color: assignment.newZoneColor ?? null,
      })
      if (error) throw new Error(error.message)
      const result = (Array.isArray(data) ? data[0] : data) as { zone_id?: string | null; zone_name?: string | null; zone_color?: string | null } | null
      setLots((current) => assignLotsToZone(current, assignment.selectedKeys, assignment.zoneId))
      if (assignment.operation === 'CREATE_AND_ASSIGN' && result?.zone_id) {
        const createdZone: CensusZone = { id: result.zone_id, name: result.zone_name || assignment.newZoneName || 'Nova zona', color: result.zone_color || assignment.newZoneColor || '#2563eb', active: true, microarea_id: null }
        setZones((current) => [...current.filter((zone) => zone.id !== createdZone.id), createdZone].sort((left, right) => left.name.localeCompare(right.name, 'pt-BR', { sensitivity: 'base' })))
        setSelectedZoneId(createdZone.id)
      }
      const savedAt = new Date().toISOString()
      setMapImport((current) => current?.id === assignment.draftImportId ? { ...current, division_saved_at: savedAt, updated_at: savedAt } : current)
      setSelectedLotKeys([])
      setAreaSelectMode(false)
      setIsCreatingZone(false)
      setNewZoneName('')
      setNoticeTone('success')
      setNotice(assignment.operation === 'CLEAR'
        ? `${assignment.lotIds.length.toLocaleString('pt-BR')} lote(s) tiveram a classificação de zona removida no rascunho.`
        : `${assignment.lotIds.length.toLocaleString('pt-BR')} lote(s) classificados na zona “${assignment.zoneLabel}” no rascunho.`)
    } catch (error) {
      setNoticeTone('error'); setNotice(`Não foi possível gravar a classificação dos lotes: ${error instanceof Error ? error.message : 'tente novamente.'}`)
    } finally { setSaving(false); setActiveWrite(null) }
  }

  async function importWorkspaceMap() {
    const db = supabase
    if (!db || !file) return
    setSaving(true); setActiveWrite('import'); setImportProgress('uploading'); setNotice('')
    try {
      if (!/\.dxf$/i.test(file.name)) throw new Error('Selecione um arquivo DXF ASCII.')
      const dxfBytes = await file.arrayBuffer()
      setImportProgress('extracting')
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
      const decoded = decodeDxfBytes(dxfBytes)
      const parsed = parseDxfLotBoundaries(decoded.text, decoded)
      if (!parsed.lots.length) throw new Error('A camada Lotes Urbanos não contém polígonos fechados com área válida.')
      if (!parsed.entities.length) throw new Error('O DXF não contém entidades cartográficas para preservar.')
      // Rascunho anterior NÃO bloqueia mais a importação: ele só é substituído depois que a
      // nova importação for gravada e conferida (todas as entidades/camadas). O publicado nunca é tocado.
      const replacedDraft = mapImport?.status === 'DRAFT' ? mapImport : null
      const id = crypto.randomUUID(); const path = `imports/${id}/${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const matchedRows = prepareDraftLotsForImport(withLotIds(parsed.lots, () => crypto.randomUUID()), publishedLots)
      const upload = await db.storage.from('census-maps').upload(path, file, { contentType: file.type || 'application/dxf', upsert: false })
      if (upload.error) throw new Error(upload.error.message)
      const layerSummary = summarizeDxfLayers(parsed.entities)
      const counts = summarizeDxfEntities(parsed.entities, parsed.lots.length, parsed.ignoredGeometryCount, parsed.sourceMetadata.warnings)
      const record = { id, file_name: file.name, mime_type: file.type || 'application/dxf', file_size: file.size, storage_path: path, source_layer: parsed.sourceLayer, status: 'DRAFT', is_current: false, total_features: counts.totalEntities, valid_features: counts.validLotPolygons, problematic_features: counts.invalidLotGeometries, bbox: parsed.bbox, division_saved_at: null, raw_metadata: { parser: 'client-dxf-entities-v5', count_semantics_version: 'territory-import-counts-v1', counts: { total_entities: counts.totalEntities, lot_candidates: counts.lotCandidates, valid_lot_polygons: counts.validLotPolygons, invalid_lot_geometries: counts.invalidLotGeometries, other_entities: counts.otherEntities, non_drawable_entities: counts.nonDrawableEntities, warning_count: counts.warnings.length }, entity_count: counts.totalEntities, ignored_geometry_count: counts.invalidLotGeometries, text_entity_count: parsed.entities.filter((entity) => Boolean(entity.text_content)).length, exact_geometry_matches: matchedRows.filter((lot) => lot.merge_status === 'MATCHED').length, layer_summary: layerSummary, dxf_source: { code_page: parsed.sourceMetadata.codePage, encoding: parsed.sourceMetadata.encoding, units_code: parsed.sourceMetadata.unitsCode, units_label: parsed.sourceMetadata.unitsLabel, spatial_reference: parsed.sourceMetadata.spatialReference, spatial_reference_status: 'UNCONFIRMED' }, warnings: counts.warnings, preparation_stage: 'IMPORT_AND_REVIEW_ONLY' } }
      const inserted = await db.from('census_map_imports').insert(record)
      if (inserted.error) throw new Error(inserted.error.message)
      const rows = matchedRows.map((lot) => ({ ...lot, import_id: id }))
      await chunks(rows, 100, async (chunk) => { const result = await db.from('census_map_lots').insert(chunk); if (result.error) throw new Error(result.error.message) })
      const entityRows = parsed.entities.map((entity: DxfEntity) => { const { raw_text_content, ...stored } = entity; return { import_id: id, ...stored, metadata: { ...entity.metadata, raw_text_content } } })
      await chunks(entityRows, 100, async (chunk) => { const result = await db.from('census_map_dxf_entities').insert(chunk); if (result.error) throw new Error(`Não foi possível preservar as entidades originais do DXF: ${result.error.message}`) })
      // Prova de preservação: confere no banco se TODAS as entidades e lotes foram gravados.
      const persistedEntities = await countImportRows(db, 'census_map_dxf_entities', id)
      const persistedLots = await countImportRows(db, 'census_map_lots', id)
      if (persistedEntities !== parsed.entities.length || persistedLots !== rows.length) {
        throw new Error(`A conferência da importação encontrou ${persistedEntities.toLocaleString('pt-BR')} de ${parsed.entities.length.toLocaleString('pt-BR')} entidades e ${persistedLots.toLocaleString('pt-BR')} de ${rows.length.toLocaleString('pt-BR')} lotes gravados. O rascunho anterior foi mantido; reinicie o rascunho ou importe novamente.`)
      }
      // Só agora substitui o rascunho anterior (a RPC recusa qualquer versão não-DRAFT).
      if (replacedDraft && replacedDraft.id !== id) {
        const { error: discardError } = await db.rpc('census_map_discard_draft', { p_draft_import_id: replacedDraft.id })
        if (discardError) throw new Error(`A nova importação foi gravada, mas o rascunho anterior não pôde ser substituído: ${discardError.message}`)
        await removeStorageObject(db, replacedDraft.storage_path).catch(() => undefined)
      }
      setMapImport({ ...record, status: 'DRAFT', updated_at: new Date().toISOString(), published_at: null, division_saved_at: null } as MapImport); setLots((rows as Lot[]).map((lot) => ({ ...lot, geometry: normalizeDxfGeometry(lot.geometry) }))); setDxfEntities(parsed.entities); setShowOnlyNewLots(false); setFile(null); resetView(); setNoticeTone('success'); setNotice(`${counts.totalEntities.toLocaleString('pt-BR')} entidades preservadas em ${layerSummary.length} camadas (${persistedEntities.toLocaleString('pt-BR')} conferidas no banco); ${counts.validLotPolygons.toLocaleString('pt-BR')} polígonos de lote válidos; ${counts.invalidLotGeometries.toLocaleString('pt-BR')} geometrias de lote inválidas; ${counts.otherEntities.toLocaleString('pt-BR')} demais entidades cartográficas preservadas. ${counts.warnings.length.toLocaleString('pt-BR')} aviso(s) de conferência, incluindo CRS não confirmado.${replacedDraft ? ' O rascunho anterior foi substituído; o mapa publicado permanece inalterado.' : ''}`); setImportProgress('completed')
    } catch (error) { setImportProgress(null); setNoticeTone('error'); setNotice(error instanceof Error ? error.message : 'Não foi possível importar o mapa.') }
    finally { setSaving(false); setActiveWrite(null) }
  }

  async function discardDraft() {
    const db = supabase
    if (!db || !mapImport || mapImport.status !== 'DRAFT') return
    const discarded = mapImport
    setSaving(true); setActiveWrite('discard-draft'); setNotice('')
    try {
      const { data, error } = await db.rpc('census_map_discard_draft', { p_draft_import_id: discarded.id })
      if (error) throw new Error(error.message)
      const result = (Array.isArray(data) ? data[0] : data) as { discarded_lots?: number; discarded_entities?: number; storage_path?: string | null } | null
      await removeStorageObject(db, result?.storage_path || discarded.storage_path).catch(() => undefined)
      // Volta a exibir a versão publicada (com suas camadas); o publicado nunca é alterado.
      const publishedEntities = publishedMapImport ? await fetchDxfEntities(db, publishedMapImport.id).catch(() => publishedDxfEntities) : []
      setMapImport(publishedMapImport); setLots(publishedLots); setDxfEntities(publishedEntities); setPublishedDxfEntities(publishedEntities); setSelectedLotKeys([]); setFocusedLotKey(null); setFile(null); resetView()
      setNoticeTone('success'); setNotice(`Rascunho reiniciado: ${Number(result?.discarded_entities || 0).toLocaleString('pt-BR')} entidades e ${Number(result?.discarded_lots || 0).toLocaleString('pt-BR')} lotes descartados. O mapa publicado permanece inalterado; importe um DXF para começar uma nova preparação.`)
    } catch (error) {
      setNoticeTone('error'); setNotice(`Não foi possível reiniciar o rascunho: ${error instanceof Error ? error.message : 'tente novamente.'}`)
    } finally { setSaving(false); setActiveWrite(null) }
  }
  async function publishWorkspace() {
    const db = supabase
    if (!db || !mapImport || mapImport.status !== 'DRAFT') return
    setSaving(true); setActiveWrite('publish'); setNotice('')
    try {
      if (!lots.length) throw new Error('Não há lotes carregados para publicar. Recarregue o mapa e tente novamente.')
      if (!mapImport.division_saved_at) {
        const reviewedAt = new Date().toISOString()
        const reviewed = await db.from('census_map_imports').update({ division_saved_at: reviewedAt }).eq('id', mapImport.id).select('id').single()
        if (reviewed.error) throw new Error(reviewed.error.message)
      }
      const { data, error } = await db.rpc('census_map_publish_draft', { p_draft_import_id: mapImport.id })
      if (error) throw new Error(error.message)
      const result = data as { matched_existing_lots?: number; new_or_changed_lots?: number; published_lots?: number } | null
      setNoticeTone('success')
      setNotice(`Versão cartográfica publicada com ${Number(result?.published_lots || lots.length).toLocaleString('pt-BR')} lotes.`)
      await loadWorkspace()
      await onPublished?.()
    } catch (error) {
      setNoticeTone('error'); setNotice(`Não foi possível publicar o mapa: ${error instanceof Error ? error.message : 'tente novamente.'}`)
    } finally { setSaving(false); setActiveWrite(null) }
  }

  async function exportDxfPackage() {
    const db = supabase
    if (!db || !mapImport) return
    setSaving(true); setActiveWrite('export'); setNotice('')
    try {
      const entities: DxfEntity[] = []
      for (let from = 0; ; from += TERRITORY_PAGE_SIZE) {
        const { data, error } = await db.from('census_map_dxf_entities').select('entity_index,entity_type,layer_name,handle,text_content,insertion_point,geometry,raw_pairs,metadata').eq('import_id', mapImport.id).order('entity_index').range(from, from + TERRITORY_PAGE_SIZE - 1)
        if (error) throw new Error(error.message)
        const page = (data || []) as DxfEntity[]
        entities.push(...page)
        if (page.length < TERRITORY_PAGE_SIZE) break
      }
      const lots = await fetchPreparationLots(db, mapImport.id)
      const original = await db.storage.from('census-maps').createSignedUrl(mapImport.storage_path, 3600)
      const payload = { format: 'inteligencia-municipal.dxf-archive.v1', exported_at: new Date().toISOString(), original_dxf: { file_name: mapImport.file_name, storage_path: mapImport.storage_path, signed_url: original.data?.signedUrl || null }, import: mapImport, entities, lots }
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${mapImport.file_name.replace(/\.dxf$/i, '')}-dados-completos.json`; anchor.click(); URL.revokeObjectURL(url)
      setNoticeTone('success'); setNotice(`Exportação concluída com ${entities.length.toLocaleString('pt-BR')} entidades DXF e ${lots.length.toLocaleString('pt-BR')} lotes.`)
    } catch (error) { setNoticeTone('error'); setNotice(`Não foi possível exportar os dados originais do DXF: ${error instanceof Error ? error.message : 'tente novamente.'}`) }
    finally { setSaving(false); setActiveWrite(null) }
  }

  async function downloadOriginalDxf() {
    const db = supabase
    if (!db || !mapImport) return
    const result = await db.storage.from('census-maps').createSignedUrl(mapImport.storage_path, 3600)
    if (result.error || !result.data?.signedUrl) { setNoticeTone('error'); setNotice('Não foi possível gerar o download do DXF original.'); return }
    const anchor = document.createElement('a'); anchor.href = result.data.signedUrl; anchor.download = mapImport.file_name; anchor.target = '_blank'; anchor.rel = 'noreferrer'; anchor.click()
  }

  function confirmPendingWrite() {
    if (pendingZoneAssignment) {
      const assignment = pendingZoneAssignment
      setPendingZoneAssignment(null)
      void saveDraftZoneAssignment(assignment)
      return
    }
    const action = pendingWrite
    setPendingWrite(null)
    if (action === 'import') void importWorkspaceMap()
    if (action === 'publish') void publishWorkspace()
    if (action === 'discard-draft') void discardDraft()
  }
  const confirmation = pendingZoneAssignment
      ? {
          title: pendingZoneAssignment.operation === 'CLEAR' ? 'Remover a zona destes lotes?' : pendingZoneAssignment.operation === 'CREATE_AND_ASSIGN' ? 'Criar a zona e classificar os lotes?' : 'Classificar os lotes na zona selecionada?',
          description: pendingZoneAssignment.operation === 'CLEAR'
            ? `A classificação será removida de ${pendingZoneAssignment.lotIds.length.toLocaleString('pt-BR')} lote(s) válido(s) deste rascunho. Nenhuma geometria ou versão publicada será alterada.`
            : pendingZoneAssignment.operation === 'CREATE_AND_ASSIGN'
              ? `Será criada a zona “${pendingZoneAssignment.zoneLabel}” (${pendingZoneAssignment.newZoneColor}) sem vínculo automático de microárea e ela será atribuída a ${pendingZoneAssignment.lotIds.length.toLocaleString('pt-BR')} lote(s) válido(s) deste rascunho.`
              : `A zona “${pendingZoneAssignment.zoneLabel}” será atribuída a ${pendingZoneAssignment.lotIds.length.toLocaleString('pt-BR')} lote(s) válido(s) deste rascunho. Nenhuma geometria ou versão publicada será alterada.`,
          confirmLabel: pendingZoneAssignment.operation === 'CLEAR' ? 'Remover classificação' : pendingZoneAssignment.operation === 'CREATE_AND_ASSIGN' ? 'Criar e classificar' : 'Confirmar classificação',
        }
      : pendingWrite === 'import'
        ? { title: 'Importar este mapa?', description: mapImport?.status === 'DRAFT' ? 'Um novo rascunho cartográfico será criado com todas as camadas do DXF. Depois da conferência de gravação, o rascunho atual será substituído. A versão publicada anteriormente permanecerá inalterada.' : 'Um novo rascunho cartográfico será criado com todas as camadas do DXF para conferência antes da publicação. A versão publicada anteriormente permanecerá inalterada.', confirmLabel: mapImport?.status === 'DRAFT' ? 'Importar e substituir rascunho' : 'Importar mapa' }
        : pendingWrite === 'publish'
          ? { title: 'Publicar esta versão cartográfica?', description: `Após a publicação, esta será a versão cartográfica operacional e substituirá a versão anterior.${unclassifiedLotsCount ? ` Há ${unclassifiedLotsCount.toLocaleString('pt-BR')} lote(s) válido(s) sem zona; A publicação continuará disponível e a classificação não é obrigatória.` : ''}`, confirmLabel: 'Publicar mapa' }
        : pendingWrite === 'discard-draft'
            ? { title: 'Reiniciar o rascunho?', description: `O rascunho atual (${mapImport?.file_name || 'mapa em preparação'}) e seus lotes/entidades serão descartados. O mapa já publicado NÃO será alterado. Depois disso, importe um DXF para começar uma nova preparação.`, confirmLabel: 'Reiniciar rascunho' }
            : null
  const workflowStep = importProgress ? 2 : mapImport?.status === 'PUBLISHED' ? 4 : mapImport?.status === 'DRAFT' ? 3 : 1

  return (
    <section className="census-workspace" aria-busy={loading || saving}>
      <div className="census-workspace-top">
        <div className="census-workspace-upload">
          <label className="census-file-picker"><Upload size={18} aria-hidden="true" /><span><strong>{file ? file.name : 'Importar novo mapa DXF'}</strong><small id="census-file-picker-help">{file ? 'Arquivo selecionado para um rascunho' : mapImport?.status === 'DRAFT' ? 'Selecione o DXF; a nova importação substitui o rascunho atual após a conferência' : 'O mapa operacional continuará ativo durante a preparação'}</small></span><input type="file" accept=".dxf,application/dxf" aria-label="Selecionar arquivo DXF" aria-describedby="census-file-picker-help" disabled={loading || saving} onChange={(event) => setFile(event.target.files?.[0] || null)} /></label>
          <button type="button" className="fleet-primary-button" disabled={!file || loading || saving} onClick={() => setPendingWrite('import')}>{activeWrite === 'import' ? <LoaderCircle className="spin" size={15} /> : <Upload size={15} />}{activeWrite === 'import' ? 'Importando mapa…' : mapImport?.status === 'DRAFT' ? 'Importar e substituir rascunho' : 'Importar como rascunho'}</button>
          {mapImport?.status === 'DRAFT' && <button type="button" className="fleet-secondary-button" disabled={saving || loading} onClick={() => setPendingWrite('discard-draft')}>{activeWrite === 'discard-draft' ? <LoaderCircle className="spin" size={15} /> : <Trash2 size={15} />}{activeWrite === 'discard-draft' ? 'Reiniciando rascunho…' : 'Reiniciar rascunho'}</button>}
          {mapImport && <><button type="button" className="fleet-secondary-button" disabled={saving} onClick={() => void downloadOriginalDxf()}><Download size={15} />Baixar DXF original</button><button type="button" className="fleet-secondary-button" disabled={saving} onClick={() => void exportDxfPackage()}><Download size={15} />Exportar dados completos</button></>}
        </div>
      </div>
      <nav className="census-import-steps" aria-label="Etapas da importação do mapa">
        {IMPORT_WORKFLOW_STEPS.map((step, index) => {
          const completed = step.id < workflowStep || (step.id === 4 && mapImport?.status === 'PUBLISHED')
          const active = step.id === workflowStep
          return <div className={`census-import-step${active ? ' active' : ''}${completed ? ' completed' : ''}`} key={step.id} aria-current={active ? 'step' : undefined}><span className="census-import-step-marker">{completed ? <Check size={15} /> : step.id}</span><span className="census-import-step-copy"><strong>{step.label}</strong><small>{step.detail}</small></span>{index < IMPORT_WORKFLOW_STEPS.length - 1 && <i className={`census-import-step-line${completed ? ' completed' : ''}`} aria-hidden="true" />}</div>
        })}
      </nav>
      {mapImport?.status === 'PUBLISHED' && <div className="census-workspace-notice info" role="status"><MapPinned size={16} />Esta é a versão cartográfica operacional publicada. Para atualizá-la, importe um DXF; a nova versão ficará em rascunho até a publicação.</div>}
      {mapImport?.status === 'DRAFT' && <div className="census-map-merge-summary" role="status"><div className="census-map-merge-heading"><strong>Conferência da importação</strong><span>O arquivo foi importado como rascunho cartográfico para revisão das geometrias e camadas.</span></div><div className="census-map-merge-metrics census-map-import-counts"><div><strong>{importCounts.totalEntities.toLocaleString('pt-BR')}</strong><span>entidades totais</span></div><div className="review"><strong>{importCounts.lotCandidates.toLocaleString('pt-BR')}</strong><span>candidatos a lote</span></div><div><strong>{importCounts.validLotPolygons.toLocaleString('pt-BR')}</strong><span>polígonos de lote válidos</span></div><div className="removed"><strong>{importCounts.invalidLotGeometries.toLocaleString('pt-BR')}</strong><span>geometrias de lote inválidas</span></div><div><strong>{importCounts.otherEntities.toLocaleString('pt-BR')}</strong><span>outras entidades preservadas</span></div><div className="review"><strong>{importCounts.nonDrawableEntities.toLocaleString('pt-BR')}</strong><span>entidades sem geometria desenhável</span></div><div className="review"><strong>{importCounts.warnings.length.toLocaleString('pt-BR')}</strong><span>avisos de conferência</span></div></div><small>Entidades fora da camada de lotes não são classificadas como erro. CRS não confirmado; consulte os avisos e confirme com a fonte cartográfica.</small><small>{publishedMapImport ? `${matchedLotsCount.toLocaleString('pt-BR')} correspondências exatas e únicas · ${newCandidateCount.toLocaleString('pt-BR')} lote(s) novo(s) ou sem correspondência · ${missingFromNewMapCount.toLocaleString('pt-BR')} lote(s) da versão publicada sem correspondência no rascunho.` : 'Sem versão publicada anterior para comparação automática.'} Correspondências ambíguas ou alteradas permanecem para revisão humana.</small></div>}
      {mapImport?.status === 'DRAFT' && publishedMapImport && <details className="census-map-version-comparison"><summary>Comparar entidades por camada e tipo com a versão publicada</summary><div>{comparableLayerSummary.map(({ key, draft, published }) => { const types = [...new Set([...Object.keys(published?.typeCounts || {}), ...Object.keys(draft?.typeCounts || {})])].sort(); return <div key={key}><strong>{draft?.label || published?.label || key || 'Camada sem nome'}</strong><span>{(published?.count || 0).toLocaleString('pt-BR')} → {(draft?.count || 0).toLocaleString('pt-BR')} entidades</span><small>{types.map((type) => `${type} ${(published?.typeCounts[type] || 0).toLocaleString('pt-BR')} → ${(draft?.typeCounts[type] || 0).toLocaleString('pt-BR')}`).join(' · ') || 'Sem tipos DXF'}</small></div> })}</div></details>}
      {saving && <div className="census-write-progress" role="status"><LoaderCircle className="spin" size={19} /><span>{activeWrite === 'import' ? 'Enviando o arquivo e preparando as geometrias…' : 'Publicando a nova versão cartográfica…'}</span></div>}
      {notice && <div className={`census-workspace-notice ${noticeTone}`} role={noticeTone === 'error' ? 'alert' : 'status'}>{noticeTone === 'error' ? <AlertCircle size={16} /> : noticeTone === 'info' ? <MapPinned size={16} /> : <CheckCircle2 size={16} />}{notice}</div>}
      {loading ? (
        <div className="census-workspace-loading" role="status" aria-live="polite">
          <div className="census-loading-status"><LoaderCircle className="spin" size={19} aria-hidden="true" /><span><strong>Carregando dados do mapa</strong><small>Verificando a versão publicada e os rascunhos disponíveis.</small></span></div>
          <div className="census-loading-grid" aria-hidden="true">
            <div className="census-loading-map"><div className="census-skeleton census-skeleton-toolbar" /><div className="census-skeleton-canvas">{Array.from({ length: 8 }, (_, index) => <i key={index} className={`census-skeleton census-skeleton-feature census-skeleton-feature-${index}`} />)}</div></div>
            <div className="census-loading-layers"><div className="census-skeleton census-skeleton-heading" />{Array.from({ length: 5 }, (_, index) => <div key={index} className="census-loading-layer-row"><i className="census-skeleton census-skeleton-dot" /><span><i className="census-skeleton census-skeleton-line" /><i className="census-skeleton census-skeleton-line short" /></span><b className="census-skeleton census-skeleton-count" /></div>)}</div>
          </div>
        </div>
      ) : <>
        <section className="census-zone-classification census-zone-classification-featured" aria-label="Classificação manual de lotes por zona">
          <div className="census-zone-classification-heading">
            <div className="census-zone-classification-title"><span className="fleet-kicker">RASCUNHO CARTOGRÁFICO</span><strong>Classificação manual dos lotes por zona</strong></div>
            <span>{classifiedLotsCount.toLocaleString('pt-BR')} classificados · {unclassifiedLotsCount.toLocaleString('pt-BR')} sem zona</span>
          </div>
          {mapImport?.status === 'DRAFT' ? <>
            <p>Selecione os polígonos de lote no mapa e associe-os a uma zona. A gravação afeta somente este rascunho; lotes e geometrias publicados permanecem inalterados.</p>
            {validLots.length === 0 ? <div className="census-zone-classification-empty" role="status" aria-live="polite">
              <AlertCircle size={19} aria-hidden="true" />
              <span><strong>Sem polígonos de lote válidos neste rascunho</strong><small>Foram identificados {importCounts.lotCandidates.toLocaleString('pt-BR')} candidatos a lote e {importCounts.validLotPolygons.toLocaleString('pt-BR')} polígonos válidos. Revise a camada que contém os lotes e confirme que o DXF tem polígonos fechados e válidos. Entidades sem geometria desenhável não podem ser classificadas como lote.</small></span>
            </div> : <>
              {!visibleLots.length && <div className="census-zone-classification-empty is-warning" role="status"><AlertCircle size={19} aria-hidden="true" /><span><strong>Nenhum lote está visível para seleção</strong><small>Ative a camada que contém os lotes na lista de camadas importadas e volte ao mapa para selecionar as geometrias.</small></span></div>}
              <div className="census-zone-classification-actions">
                <button type="button" className={`fleet-secondary-button${areaSelectMode ? ' active' : ''}`} aria-pressed={areaSelectMode} disabled={saving || !visibleLots.length} onClick={toggleAreaSelectMode}>{areaSelectMode ? 'Sair da seleção de lotes' : 'Selecionar lotes no mapa'}</button>
                <button type="button" className="fleet-secondary-button" disabled={saving || !selectedLotKeys.length} onClick={() => setSelectedLotKeys([])}>Limpar seleção</button>
              </div>
              <div className="census-zone-classification-selection" role="status"><strong>{selectedLots.length.toLocaleString('pt-BR')}</strong><span>lote(s) selecionado(s)</span><small>{invalidSelectedLotsCount ? `${invalidSelectedLotsCount.toLocaleString('pt-BR')} não pode(m) ser classificado(s)` : `${(selectedLots.length - invalidSelectedLotsCount).toLocaleString('pt-BR')} válido(s) para classificação`}</small></div>
              {invalidSelectedLotsCount > 0 && <small className="census-zone-classification-warning">A seleção inclui lote sem UUID ou com geometria inválida. Remova esses itens da seleção antes de gravar.</small>}
              <label className="census-zone-classification-field">Zona ativa existente<select value={selectedZoneId} onChange={(event) => setSelectedZoneId(event.target.value)} disabled={saving || !activeZones.length}><option value="">Selecione uma zona ativa</option>{activeZones.map((zone) => <option key={zone.id} value={zone.id}>{zone.name} · {describeZoneMicroarea(zone)}</option>)}</select></label>
              <div className="census-zone-classification-actions"><button type="button" className="fleet-primary-button" disabled={saving || !selectedLotKeys.length || invalidSelectedLotsCount > 0 || !selectedZoneId} onClick={() => requestZoneAssignment(selectedZoneId)}>{saving && activeWrite === 'classification' ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : <Check size={15} aria-hidden="true" />}Atribuir zona aos lotes selecionados</button><button type="button" className="fleet-secondary-button" disabled={saving || !selectedLotKeys.length || invalidSelectedLotsCount > 0} onClick={() => requestZoneAssignment(null)}>Remover zona dos lotes selecionados</button></div>
              <div className="census-zone-classification-zone-list" aria-label="Legenda das zonas cartográficas">{zones.map((zone) => <div key={zone.id} className={!zone.active ? 'inactive' : ''}><i style={{ background: zone.color }} aria-hidden="true" /><span><strong>{zone.name}</strong><small>{describeZoneMicroarea(zone)}{!zone.active ? ' · inativa' : ''}</small></span></div>)}</div>
              {isCreatingZone ? <form className="census-zone-classification-create" onSubmit={(event) => { event.preventDefault(); requestZoneAssignment(null, { name: newZoneName, color: newZoneColor }) }}><label className="census-zone-classification-field">Nome da nova zona<input value={newZoneName} maxLength={80} onChange={(event) => setNewZoneName(event.target.value)} placeholder="Ex.: Zona Centro" required /></label><label className="census-zone-classification-field">Cor da zona<span className="census-zone-color-picker"><input type="color" value={newZoneColor} onChange={(event) => setNewZoneColor(event.target.value)} /><code>{newZoneColor.toUpperCase()}</code></span></label><div className="census-zone-classification-actions"><button type="submit" className="fleet-primary-button" disabled={saving || !selectedLotKeys.length || invalidSelectedLotsCount > 0}><Plus size={15} aria-hidden="true" />Criar zona e classificar seleção</button><button type="button" className="fleet-secondary-button" disabled={saving} onClick={() => setIsCreatingZone(false)}>Cancelar</button></div></form> : <button type="button" className="fleet-secondary-button" disabled={saving || !selectedLotKeys.length || invalidSelectedLotsCount > 0} onClick={() => setIsCreatingZone(true)}><Plus size={15} aria-hidden="true" />Criar nova zona e classificar</button>}
              <small className="census-zone-classification-footnote">Uma zona nova não recebe microárea automaticamente. Vínculos existentes são exibidos apenas pela relação oficial zona → microárea.</small>
            </>}
          </> : <div className="census-zone-classification-readonly" role="status"><MapPinned size={18} aria-hidden="true" /><p>Consulta somente leitura. A classificação lote→zona fica disponível apenas enquanto o mapa estiver em rascunho.</p></div>}
        </section>
        <div className="census-workspace-grid">
        <div className={`census-workspace-map${saving ? ' saving' : ''}`}>
          <div className="census-map-toolbar"><span><Move size={14} /> {areaSelectMode ? 'Arraste para selecionar lotes na área. Esc cancela.' : 'Arraste para mover · clique para destacar um lote · role para aproximar no cursor'}</span><div><button type="button" className={`census-area-selection-toggle${areaSelectMode ? ' active' : ''}`} aria-pressed={areaSelectMode} disabled={saving || !visibleLots.length || mapImport?.status !== 'DRAFT'} onClick={toggleAreaSelectMode}><Move size={14} /><span>{areaSelectMode ? 'Sair da seleção por área' : 'Selecionar por área'}</span></button><button type="button" disabled={saving} onClick={() => zoomBy(1.25)} aria-label="Aumentar zoom"><Plus size={15} /></button><b>{Math.round(zoom * 100)}%</b><button type="button" disabled={saving} onClick={() => zoomBy(1 / 1.25)} aria-label="Reduzir zoom"><Minus size={15} /></button><button type="button" disabled={saving} onClick={resetView} aria-label="Restaurar enquadramento"><RotateCcw size={15} /></button></div></div>
          <div ref={mapViewportRef} className={`census-map-viewport${dragging ? ' dragging' : ''}${areaSelectMode ? ' area-select-mode' : ''}${isAreaSelecting ? ' area-selecting' : ''}`} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={finishPointerAction} onPointerCancel={cancelPointerAction}>
            {bbox ? <><svg className="census-workspace-svg" viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }} role="group" aria-label="Mapa importado para conferência. Use as setas para navegar pelos lotes; Enter ou espaço para destacar."><g aria-label="Camadas cartográficas importadas">{(isPublishedMap ? publishedReviewEntities : reviewEntities).map((entity, index) => entity.geometry?.length ? <polyline key={`entity-${entity.entity_index}-${index}`} points={entity.geometry.map(toSvg).join(' ')} fill="none" stroke={dxfLayerColor(entity.layer_name)} strokeWidth="0.8" opacity="0.72" vectorEffect="non-scaling-stroke"><title>{`${entity.layer_name || 'Camada sem nome'} · ${entity.entity_type}`}</title></polyline> : (() => { const point = normalizeDxfPoint(entity.insertion_point); if (!point) return null; const [cx, cy] = toSvgPoint(point); return <circle key={`point-${entity.entity_index}-${index}`} cx={cx} cy={cy} r="2" fill={dxfLayerColor(entity.layer_name)} opacity="0.9"><title>{`${entity.layer_name || 'Camada sem nome'} · ${entity.entity_type}`}</title></circle> })())}</g>{lots.map((lot, index) => { const lotKey = getLotKey(lot); if (!visibleLotKeys.has(lotKey)) return null; const selected = selectedLotKeys.includes(lotKey) || focusedLotKey === lotKey; const areaSelected = selectedLotKeys.includes(lotKey); const zone = lot.zone_id ? zoneById.get(lot.zone_id) : undefined; const zoneLabel = zone ? `${zone.name} · ${describeZoneMicroarea(zone)}` : 'Sem zona'; const lotName = `Lote ${String(index + 1).padStart(4, '0')}${lot.label ? ` · ${lot.label}` : ''}`; return <polygon key={lotKey} data-lot-key={lotKey} className={`census-map-lot${selected ? ' census-lot-selected' : ''}`} points={lot.geometry.map(toSvg).join(' ')} fill={selected ? '#2563eb' : zone?.color || 'rgba(37, 99, 235, 0.18)'} stroke={zone?.color || '#2563eb'} strokeWidth="0.8" vectorEffect="non-scaling-stroke" tabIndex={rovingLotKey === lotKey ? 0 : -1} role="button" aria-label={`${areaSelectMode ? 'Selecionar' : 'Destacar'} ${lotName}${zone ? ` · zona ${zone.name}` : ' · sem zona'}`} aria-pressed={areaSelectMode ? areaSelected : undefined} onFocus={() => setFocusedLotKey(lotKey)} onKeyDown={(event) => { const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0; if (direction) { const polygons = Array.from(mapViewportRef.current?.querySelectorAll<SVGPolygonElement>('polygon[data-lot-key]') || []); const currentIndex = polygons.indexOf(event.currentTarget); if (polygons.length && currentIndex >= 0) { event.preventDefault(); const nextPolygon = polygons[(currentIndex + direction + polygons.length) % polygons.length]; if (nextPolygon) { const nextLotKey = nextPolygon.dataset.lotKey; if (nextLotKey) setFocusedLotKey(nextLotKey); nextPolygon.focus(); } } return; } if (event.key !== 'Enter' && event.key !== ' ') return; event.preventDefault(); setFocusedLotKey(lotKey); if (areaSelectMode) setSelectedLotKeys((current) => current.includes(lotKey) ? current.filter((key) => key !== lotKey) : [...current, lotKey]); }}><title>{`${lotName} · ${zoneLabel}`}</title></polygon> })}<rect ref={areaRectOverlayRef} className="census-area-selection-rect window" display="none" pointerEvents="none" /></svg></> : <div className="census-map-empty" role="status"><MapPinned size={30} aria-hidden="true" /><strong>{file ? 'Arquivo selecionado para conferência' : isPublishedMap ? 'Geometrias indisponíveis para conferência' : 'Área de conferência do DXF'}</strong><span>{file ? 'Clique em “Importar como rascunho” para carregar o arquivo e liberar a revisão individual das camadas.' : isPublishedMap ? 'A revisão individual das camadas fica disponível após importar um DXF para preparação.' : 'Selecione um arquivo DXF e importe-o como rascunho para carregar as geometrias e conferir as camadas.'}</span></div>}
          </div>
        </div>
        <aside className="census-workspace-zones">
          <section className="census-prep-map-filter" aria-label="Filtro de lotes">
            <div className="census-prep-map-filter-heading"><span><Filter size={15} /><strong>Conferência do arquivo</strong></span><small>{(isPublishedMap ? publishedDxfEntities : dxfEntities).length.toLocaleString('pt-BR')} entidades</small></div>
            <p>{mapImport?.status === 'DRAFT' ? 'A importação está em conferência cartográfica antes da publicação da nova versão.' : 'Versão cartográfica operacional exibida em modo de consulta, com todas as camadas do DXF publicado.'}</p>
          </section>
          {isPublishedMap ? <>
          <div className="census-workspace-zones-heading"><div><span className="fleet-kicker">CAMADAS DO MAPA PUBLICADO</span><h2>Conferir conteúdo</h2></div><span>{publishedLayerSummaryFromEntities.length} encontradas</span></div>
          {publishedLayerSummaryFromEntities.length ? <div className="census-workspace-zone-list census-layer-toggle-list" aria-label="Camadas do mapa publicado">{publishedLayerSummaryFromEntities.map((layer, index) => <label className={`census-layer-review-row${visiblePublishedLayerKeys.includes(layer.key) ? ' active' : ''}`} key={layer.key}><input type="checkbox" aria-label={`Exibir camada ${layer.label}`} aria-describedby={`census-published-layer-detail-${index}`} checked={visiblePublishedLayerKeys.includes(layer.key)} onChange={() => togglePublishedLayerVisibility(layer.key)} disabled={saving} /><i style={{ background: layer.color }} aria-hidden="true" /><span><strong>{layer.label}</strong><small id={`census-published-layer-detail-${index}`}>{layer.count.toLocaleString('pt-BR')} entidades · {layer.geometryCount.toLocaleString('pt-BR')} geometrias · {layer.textCount.toLocaleString('pt-BR')} textos · {layer.pointCount.toLocaleString('pt-BR')} pontos · {layer.typeSummary || 'tipos não classificados'}</small></span><b aria-hidden="true">{layer.count.toLocaleString('pt-BR')}</b></label>)}</div> : <div className="census-layer-empty" role="status"><Filter size={18} aria-hidden="true" /><strong>Camadas não carregadas para revisão</strong><span>Recarregue a página. Se o problema persistir, importe um DXF para conferir individualmente as camadas encontradas no arquivo.</span></div>}
          </> : <>
          <div className="census-workspace-zones-heading"><div><span className="fleet-kicker">CAMADAS IMPORTADAS</span><h2>Conferir conteúdo</h2></div><span>{layerSummary.length} encontradas</span></div>
          {layerSummary.length ? <div className="census-workspace-zone-list census-layer-toggle-list" aria-label="Camadas importadas">{layerSummary.map((layer, index) => <label className={`census-layer-review-row${visibleLayerKeys.includes(layer.key) ? ' active' : ''}`} key={layer.key}><input type="checkbox" aria-label={`Exibir camada ${layer.label}`} aria-describedby={`census-layer-detail-${index}`} checked={visibleLayerKeys.includes(layer.key)} onChange={() => toggleLayerVisibility(layer.key)} disabled={saving} /><i style={{ background: layer.color }} aria-hidden="true" /><span><strong>{layer.label}</strong><small id={`census-layer-detail-${index}`}>{layer.count.toLocaleString('pt-BR')} entidades · {layer.geometryCount.toLocaleString('pt-BR')} geometrias · {layer.textCount.toLocaleString('pt-BR')} textos · {layer.pointCount.toLocaleString('pt-BR')} pontos · {layer.typeSummary || 'tipos não classificados'}</small></span><b aria-hidden="true">{layer.count.toLocaleString('pt-BR')}</b></label>)}</div> : <div className="census-layer-empty" role="status"><Filter size={18} aria-hidden="true" /><strong>{file ? 'Camadas aguardando importação' : isPublishedMap ? 'Camadas não carregadas para revisão' : dxfEntities.length ? 'Nenhuma camada identificada' : 'Nenhuma camada em conferência'}</strong><span>{file ? 'Após o carregamento, cada camada identificada poderá ser exibida ou ocultada individualmente.' : 'Selecione e importe um DXF para conferir individualmente as camadas encontradas no arquivo.'}</span></div>}
          </>}
          <div className={`census-save-card${hasPublishableDraft ? ' is-ready' : ''}${isPublishedMap ? ' is-published' : ''}`}><div className="census-save-card-summary"><span className="census-save-card-icon">{saving && activeWrite === 'publish' ? <LoaderCircle className="spin" size={19} aria-hidden="true" /> : isPublishedMap || hasPublishableDraft ? <CheckCircle2 size={19} aria-hidden="true" /> : <MapPinned size={19} aria-hidden="true" />}</span><span><strong>{saveCardTitle}</strong><small>{saveCardDetail}</small></span></div>{mapImport?.status === 'DRAFT' && <button type="button" className="census-save-button fleet-primary-button" disabled={saving || loading || !lots.length} onClick={() => setPendingWrite('publish')}>{activeWrite === 'publish' ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : <MapPinned size={15} aria-hidden="true" />}Publicar mapa</button>}</div>
          <div className="census-workspace-tip"><MapPinned size={16} /><span>As cores identificam as camadas do DXF. Use zoom e arraste o mapa para verificar lotes, edificações, vias, hidrografia, meio-fio, postes e perímetro urbano.</span></div>
        </aside>
        </div>
      </>}
      {importProgress && <div className={`census-import-progress-backdrop${importProgress === 'completed' ? ' completed' : ''}`} role="status" aria-live="polite" aria-atomic="true"><div className="census-import-progress-dialog"><span className="census-import-progress-icon">{importProgress === 'completed' ? <CheckCircle2 size={28} aria-hidden="true" /> : <LoaderCircle className="spin" size={28} aria-hidden="true" />}</span><strong>{importProgress === 'uploading' ? 'Carregando arquivo' : importProgress === 'extracting' ? 'Extraindo informações' : 'Arquivo carregado com sucesso'}</strong><p>{importProgress === 'uploading' ? 'O carregamento do arquivo DXF está sendo preparado.' : importProgress === 'extracting' ? 'O sistema está lendo as camadas e preparando as geometrias. A conferência ficará disponível após a conclusão.' : 'Entidades e lotes foram carregados. Agora confira cada camada individualmente antes de publicar o mapa.'}</p><small className="census-import-progress-stage">{importProgress === 'completed' ? 'Próxima etapa: conferir camadas' : 'Etapa 2 de 4 · O processamento continuará até a conclusão'}</small></div></div>}
      {confirmation && <CensusWriteConfirmation {...confirmation} onCancel={() => { setPendingWrite(null); setPendingZoneAssignment(null) }} onConfirm={confirmPendingWrite} />}
    </section>
  )
}
