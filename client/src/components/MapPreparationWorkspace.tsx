import { useEffect, useRef, useState } from "react"
import type { PointerEvent as ReactPointerEvent } from "react"
import { AlertCircle, Check, CheckCircle2, Download, Filter, LoaderCircle, MapPinned, Minus, Move, Plus, RotateCcw, Save, Upload } from "lucide-react"
import { supabase } from "@/lib/supabase"
import { CensusWriteConfirmation } from "./CensusWriteConfirmation"
import "./CensusModuleOriginal.css"
import "./CensusDWG.css"
import { assignLotToZone, assignLotsToZone, filterUnassignedLots, getLotFillColor, getLotKey, groupLotSaveAssignments, matchDraftLotsToCurrent, mergeSelectedLotKeys, parseDxfLotBoundaries, selectLotKeysInRect, shouldStartMapPan, withLotIds, zoomMapViewAtOffset } from "./mapLogic"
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
  layer_name: string
  geometry: Point[]
  area: number
  is_valid: boolean
  problem_reasons: string[]
  zone_number: number | null
  zone_id?: string | null
  matched_lot_id?: string | null
  merge_status?: "NEW" | "MATCHED" | "PUBLISHED"
}
type CensusZone = { id: string; name: string; color: string; microarea_id: string | null; active: boolean }
type AreaSelectionGesture = { start: Point; current: Point; startClientX: number; startClientY: number; targetLotKey: string | null; additive: boolean }
type MapImport = {
  id: string; file_name: string; mime_type: string; file_size: number; storage_path: string; source_layer: string | null
  status: "DRAFT" | "PUBLISHED" | "ARCHIVED" | "ERROR"; total_features: number; valid_features: number; problematic_features: number
  bbox: { minX: number; minY: number; maxX: number; maxY: number } | null; updated_at: string; published_at: string | null; division_saved_at: string | null; is_current?: boolean
}
type DxfLayerSummary = { key: string; label: string; count: number; geometryCount: number; textCount: number; pointCount: number; color: string }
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
      return {
        key,
        label: definition?.[1] || key || 'Camada sem nome',
        color: dxfLayerColor(key),
        count: rows.length,
        geometryCount: rows.filter((entity) => Boolean(entity.geometry?.length)).length,
        textCount: rows.filter((entity) => Boolean(entity.text_content)).length,
        pointCount: rows.filter((entity) => Boolean(entity.insertion_point) && !entity.geometry?.length).length,
      }
    })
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
    const { data, error } = await db.from("census_territory_map_lots").select("id,source_handle,label,cadastral_label,street_name,neighborhood_name,block_reference,layer_name,geometry,area,is_valid,zone_number,zone_id").eq("import_id", importId).order("source_handle").order("id").range(from, from + TERRITORY_PAGE_SIZE - 1)
    if (error) throw new Error(`Não foi possível carregar os lotes publicados: ${error.message}`)
    const page = (data || []) as Lot[]; rows.push(...page.map((lot) => ({ ...lot, geometry: normalizeDxfGeometry(lot.geometry) }))); if (page.length < TERRITORY_PAGE_SIZE) return rows
  }
}
async function fetchPreparationLots(db: NonNullable<typeof supabase>, importId: string) {
  const rows: Lot[] = []
  for (let from = 0; ; from += TERRITORY_PAGE_SIZE) {
    const { data, error } = await db.from("census_map_lots").select("id,source_handle,label,cadastral_label,street_name,neighborhood_name,block_reference,layer_name,geometry,area,is_valid,problem_reasons,zone_number,zone_id,matched_lot_id,merge_status").eq("import_id", importId).order("source_handle").order("id").range(from, from + TERRITORY_PAGE_SIZE - 1)
    if (error) throw new Error(`Não foi possível carregar o rascunho: ${error.message}`)
    const page = (data || []) as Lot[]; rows.push(...page.map((lot) => ({ ...lot, geometry: normalizeDxfGeometry(lot.geometry) }))); if (page.length < TERRITORY_PAGE_SIZE) return rows
  }
}
async function fetchDxfEntities(db: NonNullable<typeof supabase>, importId: string) {
  const rows: DxfEntity[] = []
  for (let from = 0; ; from += TERRITORY_PAGE_SIZE) {
    const { data, error } = await db.from('census_map_dxf_entities').select('entity_index,entity_type,layer_name,handle,text_content,insertion_point,geometry,raw_pairs,metadata').eq('import_id', importId).order('entity_index').range(from, from + TERRITORY_PAGE_SIZE - 1)
    if (error) throw new Error(`Não foi possível carregar as camadas do DXF: ${error.message}`)
    const page = (data || []) as DxfEntity[]; rows.push(...page); if (page.length < TERRITORY_PAGE_SIZE) return rows
  }
}

export function MapPreparationWorkspace({ onPublished }: { onPublished?: () => void | Promise<void> } = {}) {
  const [mapImport, setMapImport] = useState<MapImport | null>(null)
  const [publishedMapImport, setPublishedMapImport] = useState<MapImport | null>(null)
  const [lots, setLots] = useState<Lot[]>([])
  const [publishedLots, setPublishedLots] = useState<Lot[]>([])
  const [dxfEntities, setDxfEntities] = useState<DxfEntity[]>([])
  const [zones, setZones] = useState<CensusZone[]>([])
  const [activeZoneId, setActiveZoneId] = useState('')
  const [showOnlyUnassigned, setShowOnlyUnassigned] = useState(false)
  const [showOnlyNewLots, setShowOnlyNewLots] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')
  const [noticeTone, setNoticeTone] = useState<CensusNoticeTone>('success')
  const [importProgress, setImportProgress] = useState<ImportProgress>(null)
  const [pendingWrite, setPendingWrite] = useState<'import' | 'save' | 'publish' | null>(null)
  const [activeWrite, setActiveWrite] = useState<'import' | 'save' | 'publish' | 'export' | null>(null)
  const [mapView, setMapView] = useState({ zoom: 1, pan: { x: 0, y: 0 } })
  const { zoom, pan } = mapView
  const [dragging, setDragging] = useState(false)
  const [areaSelectMode, setAreaSelectMode] = useState(false)
  const [isAreaSelecting, setIsAreaSelecting] = useState(false)
  const [selectedLotKeys, setSelectedLotKeys] = useState<string[]>([])
  const [focusedLotKey, setFocusedLotKey] = useState<string | null>(null)
  const [visibleLayerKeys, setVisibleLayerKeys] = useState<string[]>([])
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
      const [{ data: territoryImports, error: territoryError }, { data: drafts, error: draftError }, { data: zoneRows }] = await Promise.all([
        supabase.from('census_territory_map_imports').select('id,file_name,status,bbox,updated_at,division_saved_at,published_at,is_current').order('published_at', { ascending: false }).limit(1),
        supabase.from('census_map_imports').select('id,file_name,mime_type,file_size,storage_path,source_layer,status,total_features,valid_features,problematic_features,bbox,updated_at,published_at,division_saved_at,is_current').eq('status', 'DRAFT').order('updated_at', { ascending: false }).limit(1),
      supabase.from('census_zones').select('id,name,color,microarea_id,active').eq('active', true).order('created_at').limit(100),
      ])
      if (territoryError) throw new Error(territoryError.message)
      if (draftError) throw new Error(draftError.message)
      const nextZones = (zoneRows || []) as CensusZone[]
      setZones(nextZones); setActiveZoneId((current) => current || nextZones[0]?.id || '')
      const active = (territoryImports?.[0] || null) as MapImport | null
      setPublishedMapImport(active)
      const currentRows = active ? await fetchTerritoryLots(supabase, active.id) : []
      setPublishedLots(currentRows)
      const draft = (drafts?.[0] || null) as MapImport | null
      if (draft) {
        setMapImport(draft)
        setLots(await fetchPreparationLots(supabase, draft.id))
        setDxfEntities(await fetchDxfEntities(supabase, draft.id))
      } else {
        setMapImport(active)
        setLots(currentRows)
        setDxfEntities([])
      }
    } catch (error) {
      setNoticeTone('error')
      setNotice(`Não foi possível carregar a preparação do mapa: ${error instanceof Error ? error.message : 'tente novamente.'}`)
      setMapImport(null); setLots([]); setDxfEntities([]); setPublishedMapImport(null); setPublishedLots([])
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { void loadWorkspace() }, [])
  useEffect(() => {
    setVisibleLayerKeys(summarizeDxfLayers(dxfEntities).map((layer) => layer.key))
  }, [dxfEntities])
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
  const assignedCount = lots.filter((lot) => lot.zone_id).length
  const mergeMatchIds = new Set(lots.map((lot) => lot.matched_lot_id).filter((id): id is string => Boolean(id)))
  const matchedLotsCount = mapImport?.status === 'DRAFT' ? lots.filter((lot) => lot.merge_status === 'MATCHED').length : 0
  const newCandidateCount = mapImport?.status === 'DRAFT' ? lots.filter((lot) => lot.merge_status !== 'MATCHED').length : 0
  const missingFromNewMapCount = mapImport?.status === 'DRAFT' && publishedMapImport ? publishedLots.filter((lot) => lot.id && !mergeMatchIds.has(lot.id)).length : 0
  const comparisonLots = showOnlyNewLots && mapImport?.status === 'DRAFT' ? lots.filter((lot) => lot.merge_status !== 'MATCHED') : lots
  const visibleLots = visibleLayerKeys.includes('Lotes_Urbanos') ? filterUnassignedLots(comparisonLots, showOnlyUnassigned) : []
  const visibleLotKeys = new Set(visibleLots.map(getLotKey))
  const firstVisibleLotKey = visibleLots.length ? getLotKey(visibleLots[0]) : null
  const rovingLotKey = focusedLotKey && visibleLotKeys.has(focusedLotKey) ? focusedLotKey : firstVisibleLotKey
  const visibleLotsCount = visibleLots.length
  const visibleAssignedCount = visibleLots.filter((lot) => lot.zone_id).length
  const zoneCount = (zoneId: string) => visibleLots.filter((lot) => lot.zone_id === zoneId).length
  const layerSummary = summarizeDxfLayers(dxfEntities)
  const reviewEntities = dxfEntities.map((entity) => ({ ...entity, geometry: normalizeDxfGeometry(entity.geometry) })).filter((entity) => visibleLayerKeys.includes(entity.layer_name?.trim() || '') && entity.layer_name?.trim() !== 'Lotes_Urbanos' && (entity.geometry.length || normalizeDxfPoint(entity.insertion_point)))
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

  function toggleUnassignedFilter() {
    setShowOnlyUnassigned((current) => !current)
    setSelectedLotKeys([])
    setFocusedLotKey(null)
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

  function assignLot(lot: Lot, multiSelect = false) {
    if (mapImport?.status !== 'DRAFT') {
      setNoticeTone('info'); setNotice('A versão operacional está protegida. Importe um novo DXF para preparar e revisar um rascunho sem alterar o mapa usado pelos ACSs.'); return
    }
    if (areaSelectMode || multiSelect) {
      const key = getLotKey(lot)
      setFocusedLotKey(key)
      setSelectedLotKeys((current) => current.includes(key) ? current.filter((item) => item !== key) : [...current, key])
      return
    }
    if (!activeZoneId) { setNoticeTone('info'); setNotice('Cadastre e selecione uma zona antes de clicar nos lotes.'); return }
    const key = getLotKey(lot)
    setFocusedLotKey(key)
    setLots((current) => assignLotToZone(current, key, activeZoneId))
  }
  function assignSelectedLots() {
    if (mapImport?.status !== 'DRAFT') { setNoticeTone('info'); setNotice('Importe um novo DXF para criar um rascunho antes de alterar zonas.'); return }
    if (!activeZoneId) { setNoticeTone('info'); setNotice('Selecione uma zona antes de atribuir os lotes.'); return }
    if (!selectedLotKeys.length) return
    setLots((current) => assignLotsToZone(current, selectedLotKeys, activeZoneId))
    setSelectedLotKeys([])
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
  async function importWorkspaceMap() {
    const db = supabase
    if (!db || !file) return
    setSaving(true); setActiveWrite('import'); setImportProgress('uploading'); setNotice('')
    try {
      const { data: existingDrafts, error: draftError } = await db.from('census_map_imports').select('id').eq('status', 'DRAFT').limit(1)
      if (draftError) throw new Error(draftError.message)
      if (existingDrafts?.length) throw new Error('Já existe um rascunho em preparação. Salve e publique-o antes de importar outro mapa.')
      if (!/\.dxf$/i.test(file.name)) throw new Error('Selecione um arquivo DXF ASCII.')
      const dxfBytes = await file.arrayBuffer()
      setImportProgress('extracting')
      await new Promise<void>((resolve) => window.setTimeout(resolve, 0))
      const parsed = parseDxfLotBoundaries(new TextDecoder('windows-1252').decode(dxfBytes))
      if (!parsed.lots.length) throw new Error('A camada Lotes Urbanos não contém polígonos fechados com área válida.')
      const id = crypto.randomUUID(); const path = `imports/${id}/${file.name.replace(/[^a-zA-Z0-9._-]/g, '_')}`
      const matchedRows = matchDraftLotsToCurrent(withLotIds(parsed.lots, () => crypto.randomUUID()), publishedLots).map((lot) => ({ ...lot, zone_id: null, zone_number: null }))
      const upload = await db.storage.from('census-maps').upload(path, file, { contentType: file.type || 'application/dxf', upsert: false })
      if (upload.error) throw new Error(upload.error.message)
      const layerSummary = summarizeDxfLayers(parsed.entities)
      const record = { id, file_name: file.name, mime_type: file.type || 'application/dxf', file_size: file.size, storage_path: path, source_layer: parsed.sourceLayer, status: 'DRAFT', is_current: false, total_features: parsed.entities.length, valid_features: parsed.lots.length, problematic_features: parsed.ignoredGeometryCount, bbox: parsed.bbox, division_saved_at: null, raw_metadata: { parser: 'client-dxf-entities-v4', entity_count: parsed.entities.length, ignored_geometry_count: parsed.ignoredGeometryCount, text_entity_count: parsed.entities.filter((entity) => Boolean(entity.text_content)).length, exact_geometry_matches: matchedRows.filter((lot) => lot.merge_status === 'MATCHED').length, layer_summary: layerSummary, spatial_reference: 'SIRGAS 2000 / UTM 22S (EPSG:31982)', preparation_stage: 'IMPORT_AND_REVIEW_ONLY' } }
      const inserted = await db.from('census_map_imports').insert(record)
      if (inserted.error) throw new Error(inserted.error.message)
      const rows = matchedRows.map((lot) => ({ ...lot, import_id: id }))
      await chunks(rows, 100, async (chunk) => { const result = await db.from('census_map_lots').insert(chunk); if (result.error) throw new Error(result.error.message) })
      const entityRows = parsed.entities.map((entity: DxfEntity) => ({ import_id: id, ...entity }))
      await chunks(entityRows, 100, async (chunk) => { const result = await db.from('census_map_dxf_entities').insert(chunk); if (result.error) throw new Error(`Não foi possível preservar as entidades originais do DXF: ${result.error.message}`) })
      setMapImport({ ...record, status: 'DRAFT', updated_at: new Date().toISOString(), published_at: null, division_saved_at: null } as MapImport); setLots((rows as Lot[]).map((lot) => ({ ...lot, geometry: normalizeDxfGeometry(lot.geometry) }))); setDxfEntities(parsed.entities); setShowOnlyUnassigned(false); setShowOnlyNewLots(false); setFile(null); resetView(); setNoticeTone('success'); setNotice(`${parsed.lots.length.toLocaleString('pt-BR')} lotes importados para conferência, com ${parsed.entities.length.toLocaleString('pt-BR')} entidades DXF preservadas em ${layerSummary.filter((layer) => layer.count > 0).length} camadas. Nenhuma zona ou microárea foi criada ou atribuída. ${matchedRows.filter((lot) => lot.merge_status === 'MATCHED').length.toLocaleString('pt-BR')} lotes têm geometria correspondente ao mapa anterior, mas permanecem sem zona nesta etapa.${parsed.ignoredGeometryCount ? ` ${parsed.ignoredGeometryCount.toLocaleString('pt-BR')} geometria(s) de lote inválida(s) foram sinalizadas.` : ''}`); setImportProgress('completed')
    } catch (error) { setImportProgress(null); setNoticeTone('error'); setNotice(error instanceof Error ? error.message : 'Não foi possível importar o mapa.') }
    finally { setSaving(false); setActiveWrite(null) }
  }
  async function saveWorkspace() {
    const db = supabase
    if (!db || !mapImport) return
    if (mapImport.status !== 'DRAFT') { setNoticeTone('info'); setNotice('A versão operacional não pode ser alterada diretamente. Importe um novo DXF para criar um rascunho.'); return }
    setSaving(true); setActiveWrite('save'); setNotice('')
    try {
      if (!lots.length) throw new Error('Não há lotes carregados para salvar. Recarregue o mapa e tente novamente.')
      const groups = groupLotSaveAssignments(lots)
      const lotIds = groups.flatMap((group) => group.lotIds)
      const existingIds = new Set<string>()
      await chunks(lotIds, 100, async (chunkIds) => {
        const { data, error } = await db.from('census_map_lots').select('id').eq('import_id', mapImport.id).in('id', chunkIds)
        if (error) throw new Error(`Não foi possível conferir os lotes antes de salvar: ${error.message}`)
        for (const row of data || []) existingIds.add(row.id)
      })
      const missingIds = lotIds.filter((id) => !existingIds.has(id))
      if (missingIds.length) throw new Error(`${missingIds.length.toLocaleString('pt-BR')} lote(s) não foram localizados nesta importação. Nenhuma alteração foi enviada ao banco; recarregue o mapa e tente novamente.`)

      const invalidated = await db.from('census_map_imports').update({ division_saved_at: null }).eq('id', mapImport.id).select('id').single()
      if (invalidated.error) throw new Error(`Não foi possível suspender a divisão publicada durante a atualização: ${invalidated.error.message}`)

      for (const group of groups) {
        await chunks(group.lotIds, 100, async (chunkIds) => {
          const { data, error } = await db.from('census_map_lots').update({ zone_id: group.zoneId, zone_number: null }).eq('import_id', mapImport.id).in('id', chunkIds).select('id')
          if (error) throw new Error(error.message)
          const updatedIds = new Set((data || []).map((row) => row.id))
          if (updatedIds.size !== chunkIds.length) throw new Error(`A atualização alcançou ${updatedIds.size} de ${chunkIds.length} lotes após a conferência. Recarregue o mapa e confira a divisão; uma parte pode já ter sido salva.`)
        })
      }
      const savedAt = new Date().toISOString()
      const result = await db.from('census_map_imports').update({ status: 'DRAFT', is_current: false, published_at: null, division_saved_at: savedAt }).eq('id', mapImport.id).select('id').single()
      if (result.error) throw new Error(result.error.message)
      setMapImport((current) => current ? { ...current, updated_at: savedAt, division_saved_at: savedAt } : current)
      setNoticeTone('success'); setNotice('Divisão salva com sucesso como rascunho.')
    } catch (error) { setNoticeTone('error'); setNotice(error instanceof Error ? error.message : 'Não foi possível salvar a divisão.') }
    finally { setSaving(false); setActiveWrite(null) }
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
      setNotice(`Mapa publicado com ${Number(result?.published_lots || lots.length).toLocaleString('pt-BR')} lotes. A configuração de zonas e microáreas permanece para uma etapa posterior.`)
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
    const action = pendingWrite
    setPendingWrite(null)
    if (action === 'import') void importWorkspaceMap()
    if (action === 'save') void saveWorkspace()
    if (action === 'publish') void publishWorkspace()
  }
  const confirmation = pendingWrite === 'import'
      ? { title: 'Importar este mapa?', description: 'Um novo rascunho será enviado ao sistema e seus lotes serão cadastrados. O mapa importado anteriormente não será apagado.', confirmLabel: 'Importar mapa' }
      : pendingWrite === 'save'
      ? { title: 'Salvar o rascunho?', description: `${assignedCount.toLocaleString('pt-BR')} de ${lots.length.toLocaleString('pt-BR')} lotes estão com zona. A versão atualmente usada pelos ACSs continuará ativa.`, confirmLabel: 'Salvar rascunho' }
      : pendingWrite === 'publish'
        ? { title: 'Publicar este mapa?', description: 'Após a publicação, esta será a versão operacional do mapa. A configuração de zonas e microáreas permanece para uma etapa posterior.', confirmLabel: 'Publicar mapa' }
      : null
  const workflowStep = importProgress ? 2 : mapImport?.status === 'PUBLISHED' ? 4 : mapImport?.status === 'DRAFT' ? 3 : 1

  return (
    <section className="census-workspace" aria-busy={loading || saving}>
      <div className="census-workspace-top">
        <div className="census-workspace-upload">
          <label className="census-file-picker"><Upload size={18} aria-hidden="true" /><span><strong>{file ? file.name : 'Importar novo mapa DXF'}</strong><small id="census-file-picker-help">{file ? 'Arquivo selecionado para um rascunho' : mapImport?.status === 'DRAFT' ? 'Finalize ou publique o rascunho atual antes de importar outro' : 'O mapa operacional continuará ativo durante a preparação'}</small></span><input type="file" accept=".dxf,application/dxf" aria-label="Selecionar arquivo DXF" aria-describedby="census-file-picker-help" disabled={loading || saving || mapImport?.status === 'DRAFT'} onChange={(event) => setFile(event.target.files?.[0] || null)} /></label>
          <button type="button" className="fleet-primary-button" disabled={!file || loading || saving || mapImport?.status === 'DRAFT'} onClick={() => setPendingWrite('import')}>{activeWrite === 'import' ? <LoaderCircle className="spin" size={15} /> : <Upload size={15} />}{activeWrite === 'import' ? 'Importando mapa…' : 'Importar como rascunho'}</button>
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
      {mapImport?.status === 'PUBLISHED' && <div className="census-workspace-notice info" role="status"><MapPinned size={16} />Esta é a versão operacional publicada. Para mudar o mapa ou a divisão, importe um DXF; suas alterações ficarão em rascunho até você publicar.</div>}
      {mapImport?.status === 'DRAFT' && <div className="census-map-merge-summary" role="status"><div className="census-map-merge-heading"><strong>Conferência da importação</strong><span>O arquivo foi importado como rascunho cartográfico. Zonas e microáreas serão configuradas em uma etapa posterior.</span></div><div className="census-map-merge-metrics"><div><strong>{dxfEntities.length.toLocaleString('pt-BR')}</strong><span>entidades DXF<br />preservadas</span></div><div className="review"><strong>{layerSummary.filter((layer) => layer.count > 0).length}</strong><span>camadas encontradas<br />no arquivo</span></div><div className="removed"><strong>{lots.filter((lot) => !lot.zone_id).length.toLocaleString('pt-BR')}</strong><span>lotes sem zona<br />nesta etapa</span></div></div><small>A conferência pode validar geometria, camada, textos e quantidade de entidades sem alterar o mapa operacional dos ACSs.</small></div>}
      {saving && <div className="census-write-progress" role="status"><LoaderCircle className="spin" size={19} /><span>{activeWrite === 'import' ? 'Enviando o mapa e registrando os lotes no banco…' : activeWrite === 'publish' ? 'Publicando a nova versão de forma segura…' : `Conferindo e salvando ${lots.length.toLocaleString('pt-BR')} lotes…`}</span></div>}
      {notice && <div className={`census-workspace-notice ${noticeTone}`} role={noticeTone === 'error' ? 'alert' : 'status'}>{noticeTone === 'error' ? <AlertCircle size={16} /> : noticeTone === 'info' ? <MapPinned size={16} /> : <CheckCircle2 size={16} />}{notice}</div>}
      {loading ? (
        <div className="census-workspace-loading" role="status" aria-live="polite">
          <div className="census-loading-status"><LoaderCircle className="spin" size={19} aria-hidden="true" /><span><strong>Carregando dados do mapa</strong><small>Verificando a versão publicada e os rascunhos disponíveis.</small></span></div>
          <div className="census-loading-grid" aria-hidden="true">
            <div className="census-loading-map"><div className="census-skeleton census-skeleton-toolbar" /><div className="census-skeleton-canvas">{Array.from({ length: 8 }, (_, index) => <i key={index} className={`census-skeleton census-skeleton-feature census-skeleton-feature-${index}`} />)}</div></div>
            <div className="census-loading-layers"><div className="census-skeleton census-skeleton-heading" />{Array.from({ length: 5 }, (_, index) => <div key={index} className="census-loading-layer-row"><i className="census-skeleton census-skeleton-dot" /><span><i className="census-skeleton census-skeleton-line" /><i className="census-skeleton census-skeleton-line short" /></span><b className="census-skeleton census-skeleton-count" /></div>)}</div>
          </div>
        </div>
      ) : <div className="census-workspace-grid">
        <div className={`census-workspace-map${saving ? ' saving' : ''}`}>
          <div className="census-map-toolbar"><span><Move size={14} /> {areaSelectMode ? 'Arraste para selecionar lotes na área. Esc cancela.' : 'Arraste para mover · clique para destacar um lote · role para aproximar no cursor'}</span><div><button type="button" className={`census-area-selection-toggle${areaSelectMode ? ' active' : ''}`} aria-pressed={areaSelectMode} disabled={saving} onClick={toggleAreaSelectMode}><Move size={14} /><span>{areaSelectMode ? 'Sair da seleção por área' : 'Selecionar por área'}</span></button><button type="button" disabled={saving} onClick={() => zoomBy(1.25)} aria-label="Aumentar zoom"><Plus size={15} /></button><b>{Math.round(zoom * 100)}%</b><button type="button" disabled={saving} onClick={() => zoomBy(1 / 1.25)} aria-label="Reduzir zoom"><Minus size={15} /></button><button type="button" disabled={saving} onClick={resetView} aria-label="Restaurar enquadramento"><RotateCcw size={15} /></button></div></div>
          <div ref={mapViewportRef} className={`census-map-viewport${dragging ? ' dragging' : ''}${areaSelectMode ? ' area-select-mode' : ''}${isAreaSelecting ? ' area-selecting' : ''}`} onPointerDown={startDrag} onPointerMove={moveDrag} onPointerUp={finishPointerAction} onPointerCancel={cancelPointerAction}>
            {bbox ? <><svg className="census-workspace-svg" viewBox="0 0 1000 1000" preserveAspectRatio="none" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }} role="group" aria-label="Mapa importado para conferência. Use as setas para navegar pelos lotes; Enter ou espaço para destacar."><g aria-label="Camadas cartográficas importadas">{reviewEntities.map((entity, index) => entity.geometry?.length ? <polyline key={`entity-${entity.entity_index}-${index}`} points={entity.geometry.map(toSvg).join(' ')} fill="none" stroke={dxfLayerColor(entity.layer_name)} strokeWidth="0.8" opacity="0.72" vectorEffect="non-scaling-stroke"><title>{`${entity.layer_name || 'Camada sem nome'} · ${entity.entity_type}`}</title></polyline> : (() => { const point = normalizeDxfPoint(entity.insertion_point); if (!point) return null; const [cx, cy] = toSvgPoint(point); return <circle key={`point-${entity.entity_index}-${index}`} cx={cx} cy={cy} r="2" fill={dxfLayerColor(entity.layer_name)} opacity="0.9"><title>{`${entity.layer_name || 'Camada sem nome'} · ${entity.entity_type}`}</title></circle> })())}</g>{lots.map((lot, index) => { const lotKey = getLotKey(lot); if (!visibleLotKeys.has(lotKey)) return null; const selected = selectedLotKeys.includes(lotKey) || focusedLotKey === lotKey; const areaSelected = selectedLotKeys.includes(lotKey); const lotName = `Lote ${String(index + 1).padStart(4, '0')}${lot.label ? ` · ${lot.label}` : ''}`; return <polygon key={lotKey} data-lot-key={lotKey} className={`census-map-lot${selected ? ' census-lot-selected' : ''}`} points={lot.geometry.map(toSvg).join(' ')} fill={selected ? '#2563eb' : 'rgba(37, 99, 235, 0.18)'} stroke="#2563eb" strokeWidth="0.8" vectorEffect="non-scaling-stroke" tabIndex={rovingLotKey === lotKey ? 0 : -1} role="button" aria-label={`Destacar ${lotName}`} aria-pressed={areaSelectMode ? areaSelected : undefined} onFocus={() => setFocusedLotKey(lotKey)} onKeyDown={(event) => { const direction = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0; if (direction) { const polygons = Array.from(mapViewportRef.current?.querySelectorAll<SVGPolygonElement>('polygon[data-lot-key]') || []); const currentIndex = polygons.indexOf(event.currentTarget); if (polygons.length && currentIndex >= 0) { event.preventDefault(); const nextPolygon = polygons[(currentIndex + direction + polygons.length) % polygons.length]; if (nextPolygon) { const nextLotKey = nextPolygon.dataset.lotKey; if (nextLotKey) setFocusedLotKey(nextLotKey); nextPolygon.focus(); } } return; } if (event.key !== 'Enter' && event.key !== ' ') return; event.preventDefault(); setFocusedLotKey(lotKey); if (areaSelectMode) setSelectedLotKeys((current) => current.includes(lotKey) ? current.filter((key) => key !== lotKey) : [...current, lotKey]); }}><title>{lotName}</title></polygon> })}<rect ref={areaRectOverlayRef} className="census-area-selection-rect window" display="none" pointerEvents="none" /></svg></> : <div className="census-map-empty" role="status"><MapPinned size={30} aria-hidden="true" /><strong>{file ? 'Arquivo selecionado para conferência' : isPublishedMap ? 'Geometrias indisponíveis para conferência' : 'Área de conferência do DXF'}</strong><span>{file ? 'Clique em “Importar como rascunho” para carregar o arquivo e liberar a revisão individual das camadas.' : isPublishedMap ? 'A revisão individual das camadas fica disponível após importar um DXF para preparação.' : 'Selecione um arquivo DXF e importe-o como rascunho para carregar as geometrias e conferir as camadas.'}</span></div>}
          </div>
        </div>
        <aside className="census-workspace-zones">
          <section className="census-prep-map-filter" aria-label="Filtro de lotes">
            <div className="census-prep-map-filter-heading"><span><Filter size={15} /><strong>Conferência do arquivo</strong></span><small>{dxfEntities.length.toLocaleString('pt-BR')} entidades</small></div>
            <p>{mapImport?.status === 'DRAFT' ? 'A importação está em conferência. Nenhuma zona ou microárea é criada ou atribuída nesta etapa.' : 'Mapa operacional exibido em modo de consulta.'}</p>
          </section>
          <div className="census-workspace-zones-heading"><div><span className="fleet-kicker">CAMADAS IMPORTADAS</span><h2>Conferir conteúdo</h2></div><span>{layerSummary.length} encontradas</span></div>
          {layerSummary.length ? <div className="census-workspace-zone-list census-layer-toggle-list" aria-label="Camadas importadas">{layerSummary.map((layer, index) => <label className={`census-layer-review-row${visibleLayerKeys.includes(layer.key) ? ' active' : ''}`} key={layer.key}><input type="checkbox" aria-label={`Exibir camada ${layer.label}`} aria-describedby={`census-layer-detail-${index}`} checked={visibleLayerKeys.includes(layer.key)} onChange={() => toggleLayerVisibility(layer.key)} disabled={saving} /><i style={{ background: layer.color }} aria-hidden="true" /><span><strong>{layer.label}</strong><small id={`census-layer-detail-${index}`}>{layer.count.toLocaleString('pt-BR')} entidades · {layer.geometryCount.toLocaleString('pt-BR')} geometrias · {layer.textCount.toLocaleString('pt-BR')} textos · {layer.pointCount.toLocaleString('pt-BR')} pontos</small></span><b aria-hidden="true">{layer.count.toLocaleString('pt-BR')}</b></label>)}</div> : <div className="census-layer-empty" role="status"><Filter size={18} aria-hidden="true" /><strong>{file ? 'Camadas aguardando importação' : isPublishedMap ? 'Camadas não carregadas para revisão' : dxfEntities.length ? 'Nenhuma camada identificada' : 'Nenhuma camada em conferência'}</strong><span>{file ? 'Após o carregamento, cada camada identificada poderá ser exibida ou ocultada individualmente.' : 'Selecione e importe um DXF para conferir individualmente as camadas encontradas no arquivo.'}</span></div>}
          <div className={`census-save-card${hasPublishableDraft ? ' is-ready' : ''}${isPublishedMap ? ' is-published' : ''}`}><div className="census-save-card-summary"><span className="census-save-card-icon">{saving && activeWrite === 'publish' ? <LoaderCircle className="spin" size={19} aria-hidden="true" /> : isPublishedMap || hasPublishableDraft ? <CheckCircle2 size={19} aria-hidden="true" /> : <MapPinned size={19} aria-hidden="true" />}</span><span><strong>{saveCardTitle}</strong><small>{saveCardDetail}</small></span></div>{mapImport?.status === 'DRAFT' && <button type="button" className="census-save-button fleet-primary-button" disabled={saving || loading || !lots.length} onClick={() => setPendingWrite('publish')}>{activeWrite === 'publish' ? <LoaderCircle className="spin" size={15} aria-hidden="true" /> : <MapPinned size={15} aria-hidden="true" />}Publicar mapa</button>}</div>
          <div className="census-workspace-tip"><MapPinned size={16} /><span>As cores identificam as camadas do DXF. Use zoom e arraste o mapa para verificar lotes, edificações, vias, hidrografia, meio-fio, postes e perímetro urbano.</span></div>
        </aside>
      </div>}
      {importProgress && <div className={`census-import-progress-backdrop${importProgress === 'completed' ? ' completed' : ''}`} role="status" aria-live="polite" aria-atomic="true"><div className="census-import-progress-dialog"><span className="census-import-progress-icon">{importProgress === 'completed' ? <CheckCircle2 size={28} aria-hidden="true" /> : <LoaderCircle className="spin" size={28} aria-hidden="true" />}</span><strong>{importProgress === 'uploading' ? 'Carregando arquivo' : importProgress === 'extracting' ? 'Extraindo informações' : 'Arquivo carregado com sucesso'}</strong><p>{importProgress === 'uploading' ? 'O carregamento do arquivo DXF está sendo preparado.' : importProgress === 'extracting' ? 'O sistema está lendo as camadas e preparando as geometrias. A conferência ficará disponível após a conclusão.' : 'Entidades e lotes foram carregados. Agora confira cada camada individualmente antes de publicar o mapa.'}</p><small className="census-import-progress-stage">{importProgress === 'completed' ? 'Próxima etapa: conferir camadas' : 'Etapa 2 de 4 · O processamento continuará até a conclusão'}</small></div></div>}
      {confirmation && <CensusWriteConfirmation {...confirmation} onCancel={() => setPendingWrite(null)} onConfirm={confirmPendingWrite} />}
    </section>
  )
}
