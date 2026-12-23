export type MapLotPoint = readonly [number, number]
export type MapViewState = { zoom: number; pan: { x: number; y: number } }
export type MapViewAnchor = { x: number; y: number }
export type FocusedLotId = string | null
export type PublishedMapVersion = {
  id: string
  fileName: string | null
  status: 'PUBLISHED'
  publishedAt: string | null
  divisionSavedAt: string | null
}
export type DxfLayerState = { key: string; label: string; visible: boolean; entityCount: number }
export type DxfMapEntity = {
  entity_index: number
  entity_type: string
  layer_name: string | null
  handle?: string | null
  text_content?: string | null
  metadata?: Readonly<{ closed?: boolean }> | null
  geometry: readonly MapLotPoint[] | null
  insertion_point: MapLotPoint | null
}
export type MapLoadState<T> =
  | { status: 'idle'; data: null; error: null }
  | { status: 'loading'; data: null; error: null; progress?: { pagesLoaded: number; entitiesLoaded: number } }
  | { status: 'ready'; data: T; error: null; progress?: { pagesLoaded: number; entitiesLoaded: number } }
  | { status: 'error'; data: null; error: string; progress?: { pagesLoaded: number; entitiesLoaded: number } }
export type MapGeometryBounds = { minX: number; minY: number; maxX: number; maxY: number }
export type MapViewportSize = { width: number; height: number }
export type MapFitOptions = { marginPx?: number; minZoom?: number; maxZoom?: number; targetOccupancy?: number }

export type MapLotAssignment = {
  id?: string
  source_handle: string
  zone_id?: string | null
  zone_number?: number | null
}

export type MapLotMergeMatch = { matched_lot_id: string | null; merge_status: 'MATCHED' | 'NEW' }

export type MapZoneColor = { id: string; color: string }
export type MapSelectionRect = { left: number; top: number; right: number; bottom: number }
export type MapPolygonForSelection = { key: string; points: MapLotPoint[] }
export type LotSaveGroup = { zoneId: string | null; lotIds: string[] }
export type DxfLotBoundary = {
  id?: string
  source_handle: string
  label: string | null
  cadastral_label?: string | null
  street_name?: string | null
  neighborhood_name?: string | null
  block_reference?: string | null
  layer_name: string
  geometry: [number, number][]
  area: number
  is_valid: true
  problem_reasons: string[]
  zone_number: null
}
export type DxfEntity = {
  entity_index: number
  entity_type: string
  layer_name: string | null
  handle: string | null
  text_content: string | null
  raw_text_content?: string | null
  insertion_point: [number, number] | null
  geometry: [number, number][] | null
  raw_pairs: [string, string][]
  metadata: { closed?: boolean; [key: string]: unknown }
}
export type DxfSourceMetadata = {
  codePage: string | null
  encoding: string
  unitsCode: number | null
  unitsLabel: string | null
  spatialReference: string | null
  warnings: string[]
}
export type DxfImportSummary = {
  totalEntities: number
  lotCandidates: number
  validLotPolygons: number
  invalidLotGeometries: number
  otherEntities: number
  nonDrawableEntities: number
  warnings: string[]
}
export type DxfLotParseResult = {
  lots: DxfLotBoundary[]
  entities: DxfEntity[]
  bbox: { minX: number; minY: number; maxX: number; maxY: number } | null
  sourceLayer: string
  ignoredGeometryCount: number
  sourceMetadata: DxfSourceMetadata
}

export const MIN_MAP_ZOOM = 0.65
export const MAX_MAP_ZOOM = 64

export function getLotKey(lot: MapLotAssignment) {
  return lot.id || lot.source_handle
}

export function withLotIds<T extends { id?: string }>(lots: T[], createId: () => string): Array<T & { id: string }> {
  return lots.map((lot) => ({ ...lot, id: createId() }))
}

function normalizedCoordinate(value: number) {
  return Object.is(value, -0) ? '0' : String(value)
}

/** Canonical exact fingerprint: ring start and winding direction do not affect a match. */
export function exactLotGeometryFingerprint(geometry: readonly MapLotPoint[]) {
  const points = geometry.map(([x, y]) => [normalizedCoordinate(x), normalizedCoordinate(y)] as const)
  if (points.length > 1 && points[0][0] === points[points.length - 1][0] && points[0][1] === points[points.length - 1][1]) points.pop()
  if (!points.length) return ''
  const rings = [points, [...points].reverse()]
  const candidates = rings.flatMap((ring) => ring.map((_, start) => [...ring.slice(start), ...ring.slice(0, start)].map(([x, y]) => `${x},${y}`).join(';')))
  return candidates.sort()[0]
}

/** Match only unique, byte-exact geometries; ambiguous or changed lots require human review. */
export function matchDraftLotsToCurrent<D extends { geometry: [number, number][]; zone_id?: string | null }, C extends { id?: string; geometry: readonly MapLotPoint[]; zone_id?: string | null }>(draftLots: D[], currentLots: C[]): Array<D & MapLotMergeMatch> {
  const byGeometry = new Map<string, C[]>()
  for (const lot of currentLots) {
    const fingerprint = exactLotGeometryFingerprint(lot.geometry)
    if (!fingerprint) continue
    byGeometry.set(fingerprint, [...(byGeometry.get(fingerprint) || []), lot])
  }
  const used = new Set<string>()
  return draftLots.map((lot) => {
    const candidates = byGeometry.get(exactLotGeometryFingerprint(lot.geometry)) || []
    const match = candidates.length === 1 && candidates[0].id && !used.has(candidates[0].id) ? candidates[0] : null
    if (match?.id) used.add(match.id)
    return {
      ...lot,
      matched_lot_id: match?.id || null,
      merge_status: match ? 'MATCHED' : 'NEW',
      ...(match ? { zone_id: match.zone_id ?? null } : {}),
    }
  })
}

/** Preserve the official zone only for an exact, unique geometry match; changed or ambiguous lots need human review. */
export function prepareDraftLotsForImport<D extends { geometry: [number, number][]; zone_id?: string | null; zone_number?: number | null }, C extends { id?: string; geometry: readonly MapLotPoint[]; zone_id?: string | null }>(draftLots: D[], currentLots: C[]): Array<D & MapLotMergeMatch> {
  return matchDraftLotsToCurrent(draftLots, currentLots).map((lot) => ({
    ...lot,
    zone_id: lot.matched_lot_id ? lot.zone_id ?? null : null,
    zone_number: null,
  }))
}

export function assignLotToZone<T extends MapLotAssignment>(lots: T[], key: string, zoneId: string | null): T[] {
  return lots.map((lot) => getLotKey(lot) === key ? { ...lot, zone_id: zoneId, zone_number: null } : lot)
}

export function assignLotsToZone<T extends MapLotAssignment>(lots: T[], keys: Iterable<string>, zoneId: string | null): T[] {
  const selected = new Set(keys)
  return lots.map((lot) => selected.has(getLotKey(lot)) ? { ...lot, zone_id: zoneId, zone_number: null } : lot)
}

export function mergeSelectedLotKeys(current: string[], picked: string[], additive: boolean) {
  return additive ? Array.from(new Set([...current, ...picked])) : picked
}

export function groupLotSaveAssignments(lots: MapLotAssignment[]): LotSaveGroup[] {
  const ids = lots.map((lot) => lot.id).filter((id): id is string => Boolean(id))
  if (ids.length !== lots.length) throw new Error('Há lote(s) sem UUID. Recarregue o mapa antes de salvar.')
  if (new Set(ids).size !== ids.length) throw new Error('Há UUIDs de lote repetidos. Recarregue o mapa antes de salvar.')
  const groups = new Map<string | null, string[]>()
  for (const lot of lots) {
    const id = lot.id as string
    const zoneId = lot.zone_id || null
    groups.set(zoneId, [...(groups.get(zoneId) || []), id])
  }
  return Array.from(groups, ([zoneId, lotIds]) => ({ zoneId, lotIds }))
}

export function getLotFillColor(lot: MapLotAssignment, zones: MapZoneColor[]) {
  return zones.find((zone) => zone.id === lot.zone_id)?.color || '#4b5563'
}

export function filterUnassignedLots<T extends { zone_id?: string | null }>(lots: T[], onlyUnassigned: boolean) {
  return onlyUnassigned ? lots.filter((lot) => !lot.zone_id) : lots
}

export function shouldStartMapPan(targetIsLot: boolean) {
  return !targetIsLot
}

export function zoomMapViewAtOffset(view: MapViewState, factor: number, anchor: MapViewAnchor): MapViewState {
  const currentZoom = Number.isFinite(view.zoom) && view.zoom > 0 ? view.zoom : 1
  const currentPan = {
    x: Number.isFinite(view.pan.x) ? view.pan.x : 0,
    y: Number.isFinite(view.pan.y) ? view.pan.y : 0,
  }
  const safeFactor = Number.isFinite(factor) && factor > 0 ? factor : 1
  const zoom = Math.min(MAX_MAP_ZOOM, Math.max(MIN_MAP_ZOOM, currentZoom * safeFactor))
  const ratio = zoom / currentZoom
  const safeAnchor = {
    x: Number.isFinite(anchor.x) ? anchor.x : 0,
    y: Number.isFinite(anchor.y) ? anchor.y : 0,
  }
  return {
    zoom,
    pan: {
      x: safeAnchor.x - (safeAnchor.x - currentPan.x) * ratio,
      y: safeAnchor.y - (safeAnchor.y - currentPan.y) * ratio,
    },
  }
}

/** Normaliza deltaY de mouse/trackpad e devolve um fator limitado para zoom por rolagem. */
export function getMapWheelZoomFactor(deltaY: number, deltaMode = 0, viewportHeight = 0) {
  if (!Number.isFinite(deltaY) || deltaY === 0) return 1
  const modeScale = deltaMode === 1 ? 16 : deltaMode === 2 ? Math.max(1, viewportHeight) : 1
  const normalizedDelta = Math.max(-300, Math.min(300, deltaY * modeScale))
  return Math.exp(-normalizedDelta * 0.0015)
}

export const DEFAULT_MAP_FIT_MARGIN_PX = 24

function isFiniteMapPoint(value: unknown): value is MapLotPoint {
  return Array.isArray(value) && value.length >= 2 && typeof value[0] === 'number' && Number.isFinite(value[0]) && typeof value[1] === 'number' && Number.isFinite(value[1])
}

export function getGeometryBounds(geometry: readonly MapLotPoint[] | null | undefined): MapGeometryBounds | null {
  if (!geometry?.length) return null
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = Number.NEGATIVE_INFINITY
  let maxY = Number.NEGATIVE_INFINITY
  for (const point of geometry) {
    if (!isFiniteMapPoint(point)) return null
    minX = Math.min(minX, point[0])
    minY = Math.min(minY, point[1])
    maxX = Math.max(maxX, point[0])
    maxY = Math.max(maxY, point[1])
  }
  return { minX, minY, maxX, maxY }
}

export function getLotGeometryBounds(geometry: readonly MapLotPoint[] | null | undefined): MapGeometryBounds | null {
  if (!geometry || geometry.length < 3) return null
  const bounds = getGeometryBounds(geometry)
  if (!bounds || bounds.maxX <= bounds.minX || bounds.maxY <= bounds.minY) return null
  const origin = geometry[0]
  let twiceArea = 0
  for (let index = 1; index < geometry.length - 1; index += 1) {
    const current = geometry[index]
    const next = geometry[index + 1]
    twiceArea += (current[0] - origin[0]) * (next[1] - origin[1]) - (next[0] - origin[0]) * (current[1] - origin[1])
  }
  return Number.isFinite(twiceArea) && twiceArea !== 0 ? bounds : null
}

function getBoundsDimensions(bounds: MapGeometryBounds | null | undefined) {
  if (!bounds || ![bounds.minX, bounds.minY, bounds.maxX, bounds.maxY].every(Number.isFinite)) return null
  const width = bounds.maxX - bounds.minX
  const height = bounds.maxY - bounds.minY
  return width > 0 && height > 0 ? { width, height } : null
}

/** Returns zoom and CSS-pixel pan for a center-origin transform over the full-map bounds. */
export function fitGeometryToViewport(
  geometry: readonly MapLotPoint[] | null | undefined,
  mapBounds: MapGeometryBounds | null | undefined,
  viewport: MapViewportSize,
  options: MapFitOptions = {},
): MapViewState | null {
  const targetBounds = getLotGeometryBounds(geometry)
  const targetDimensions = getBoundsDimensions(targetBounds)
  const mapDimensions = getBoundsDimensions(mapBounds)
  if (!targetBounds || !targetDimensions || !mapBounds || !mapDimensions) return null
  if (!Number.isFinite(viewport.width) || !Number.isFinite(viewport.height) || viewport.width <= 0 || viewport.height <= 0) return null

  const marginPx = options.marginPx ?? DEFAULT_MAP_FIT_MARGIN_PX
  const minZoom = options.minZoom ?? MIN_MAP_ZOOM
  const maxZoom = options.maxZoom ?? MAX_MAP_ZOOM
  const targetOccupancy = options.targetOccupancy ?? 1
  if (!Number.isFinite(marginPx) || marginPx < 0 || !Number.isFinite(minZoom) || !Number.isFinite(maxZoom) || !Number.isFinite(targetOccupancy) || targetOccupancy <= 0 || targetOccupancy > 1 || minZoom <= 0 || maxZoom < minZoom) return null
  const availableWidth = viewport.width - marginPx * 2
  const availableHeight = viewport.height - marginPx * 2
  if (availableWidth <= 0 || availableHeight <= 0) return null

  const baseScale = Math.min(viewport.width / mapDimensions.width, viewport.height / mapDimensions.height)
  const targetScale = Math.min(availableWidth / targetDimensions.width, availableHeight / targetDimensions.height)
  const fitZoom = targetScale / baseScale
  const desiredZoom = fitZoom * targetOccupancy
  if (!Number.isFinite(baseScale) || baseScale <= 0 || !Number.isFinite(desiredZoom) || desiredZoom <= 0) return null
  // An explicit occupancy is a framing contract; the manual zoom floor must not crop that geometry.
  const zoom = targetOccupancy < 1
    ? Math.min(maxZoom, desiredZoom)
    : Math.min(maxZoom, Math.max(minZoom, desiredZoom))
  const mapCenterX = (mapBounds.minX + mapBounds.maxX) / 2
  const mapCenterY = (mapBounds.minY + mapBounds.maxY) / 2
  const targetCenterX = (targetBounds.minX + targetBounds.maxX) / 2
  const targetCenterY = (targetBounds.minY + targetBounds.maxY) / 2
  const panX = -(targetCenterX - mapCenterX) * baseScale * zoom
  const panY = -(targetCenterY - mapCenterY) * baseScale * zoom
  const pan = {
    x: Object.is(panX, -0) ? 0 : panX,
    y: Object.is(panY, -0) ? 0 : panY,
  }
  return Number.isFinite(pan.x) && Number.isFinite(pan.y) ? { zoom, pan } : null
}

/** Enquadra uma feição cartográfica genérica, incluindo linhas e pontos isolados. */
export function fitMapFeatureToViewport(
  geometry: readonly MapLotPoint[] | null | undefined,
  mapBounds: MapGeometryBounds | null | undefined,
  viewport: MapViewportSize,
  options: MapFitOptions & { minimumSpanRatio?: number } = {},
): MapViewState | null {
  const targetBounds = getGeometryBounds(geometry)
  const mapDimensions = getBoundsDimensions(mapBounds)
  if (!targetBounds || !mapBounds || !mapDimensions) return null
  if (!Number.isFinite(viewport.width) || !Number.isFinite(viewport.height) || viewport.width <= 0 || viewport.height <= 0) return null

  const marginPx = options.marginPx ?? DEFAULT_MAP_FIT_MARGIN_PX
  const minZoom = options.minZoom ?? MIN_MAP_ZOOM
  const maxZoom = options.maxZoom ?? MAX_MAP_ZOOM
  const targetOccupancy = options.targetOccupancy ?? 0.45
  const minimumSpanRatio = options.minimumSpanRatio ?? 0.025
  if (!Number.isFinite(marginPx) || marginPx < 0 || !Number.isFinite(minZoom) || !Number.isFinite(maxZoom) || !Number.isFinite(targetOccupancy) || targetOccupancy <= 0 || targetOccupancy > 1 || minZoom <= 0 || maxZoom < minZoom || !Number.isFinite(minimumSpanRatio) || minimumSpanRatio <= 0 || minimumSpanRatio > 1) return null

  const availableWidth = viewport.width - marginPx * 2
  const availableHeight = viewport.height - marginPx * 2
  if (availableWidth <= 0 || availableHeight <= 0) return null

  const minimumSpan = Math.max(Math.min(mapDimensions.width, mapDimensions.height) * minimumSpanRatio, Number.EPSILON)
  const targetWidth = Math.max(targetBounds.maxX - targetBounds.minX, minimumSpan)
  const targetHeight = Math.max(targetBounds.maxY - targetBounds.minY, minimumSpan)
  const baseScale = Math.min(viewport.width / mapDimensions.width, viewport.height / mapDimensions.height)
  const targetScale = Math.min(availableWidth / targetWidth, availableHeight / targetHeight)
  const desiredZoom = (targetScale / baseScale) * targetOccupancy
  if (!Number.isFinite(baseScale) || baseScale <= 0 || !Number.isFinite(desiredZoom) || desiredZoom <= 0) return null

  const zoom = Math.min(maxZoom, Math.max(minZoom, desiredZoom))
  const mapCenterX = (mapBounds.minX + mapBounds.maxX) / 2
  const mapCenterY = (mapBounds.minY + mapBounds.maxY) / 2
  const targetCenterX = (targetBounds.minX + targetBounds.maxX) / 2
  const targetCenterY = (targetBounds.minY + targetBounds.maxY) / 2
  const pan = {
    x: -(targetCenterX - mapCenterX) * baseScale * zoom,
    y: -(targetCenterY - mapCenterY) * baseScale * zoom,
  }
  return Number.isFinite(pan.x) && Number.isFinite(pan.y) ? { zoom, pan } : null
}

export function normalizeDxfLayerName(layer: string | null | undefined) {
  return layer?.normalize('NFKC').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ') || ''
}

const DXF_LAYER_PRESENTATION_LABELS: Record<string, string> = {
  edificacoes: 'Edificações (DXF)',
  edificações: 'Edificações (DXF)',
  'quadras point': 'Pontos de quadra (DXF)',
  quadras: 'Quadras (DXF)',
  bairros: 'Bairros (DXF)',
  'bairros point': 'Pontos de bairro (DXF)',
  'sistema viario': 'Sistema viário (DXF)',
  'sistema viário': 'Sistema viário (DXF)',
  'rede hidrografica': 'Rede hidrográfica (DXF)',
  'rede hidrográfica': 'Rede hidrográfica (DXF)',
  'meio fio': 'Meio-fio (DXF)',
  postes: 'Postes (DXF)',
  'perimetro urbano 2025': 'Perímetro urbano 2025 (DXF)',
}

export function getDxfLayerPresentationLabel(layer: string | null | undefined) {
  const normalized = normalizeDxfLayerName(layer)
  const sourceName = layer?.trim()
  return DXF_LAYER_PRESENTATION_LABELS[normalized] || sourceName || 'Camada sem nome'
}

export function getDxfLayerKey(layer: string | null | undefined) {
  const normalized = normalizeDxfLayerName(layer)
  return normalized ? `dxf:${encodeURIComponent(normalized)}` : 'dxf:unnamed'
}

function normalizedLayerName(layer: string | null | undefined) {
  return normalizeDxfLayerName(layer)
}

export function isImportableLotGeometry(layer: string, closed: boolean, points: MapLotPoint[]) {
  if (normalizedLayerName(layer) !== 'lotes urbanos' || !closed || points.length < 3) return false
  const area = Math.abs(points.reduce((sum, point, index) => {
    const next = points[(index + 1) % points.length]
    return sum + point[0] * next[1] - next[0] * point[1]
  }, 0) / 2)
  return area > 0
}

function cleanDxfText(value: string) {
  return value
    .replace(/\\U\+([0-9A-F]{4})/gi, (_match, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replace(/\\S([^;]*);/gi, '$1')
    .replace(/\\[Pp]/g, ' ')
    .replace(/\\~/g, ' ')
    .replace(/\\[A-Za-z][^;]*;/g, '')
    .replace(/\\([\\{}])/g, '$1')
    .replace(/[{}]/g, '')
    .replace(/\\/g, '')
    .replace(/[\t\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function readDxfPairs(text: string): [string, string][] {
  const lines = text.replace(/\r/g, '').split('\n')
  const pairs: [string, string][] = []
  for (let index = 0; index + 1 < lines.length; index += 2) pairs.push([lines[index].trim(), lines[index + 1]])
  return pairs
}

function dxfCodePageToEncoding(codePage: string | null) {
  if (!codePage) return 'windows-1252'
  const normalized = codePage.trim().toUpperCase().replace(/^ANSI_/, '')
  const encodings: Record<string, string> = {
    '65001': 'utf-8', '1250': 'windows-1250', '1251': 'windows-1251', '1252': 'windows-1252',
    '1253': 'windows-1253', '1254': 'windows-1254', '1255': 'windows-1255', '1256': 'windows-1256',
    '1257': 'windows-1257', '1258': 'windows-1258', '874': 'windows-874', '932': 'shift_jis',
    '936': 'gbk', '949': 'euc-kr', '950': 'big5', 'UTF-8': 'utf-8', 'UTF8': 'utf-8',
  }
  return encodings[normalized] || 'windows-1252'
}

function readHeaderValue(pairs: [string, string][], name: string, valueCode: string) {
  let inHeader = false
  let foundVariable = false
  for (const [code, value] of pairs) {
    if (code === '0' && value.trim().toUpperCase() === 'SECTION') { inHeader = false; continue }
    if (code === '2' && value.trim().toUpperCase() === 'HEADER') { inHeader = true; continue }
    if (code === '0' && value.trim().toUpperCase() === 'ENDSEC') { inHeader = false; foundVariable = false; continue }
    if (!inHeader) continue
    if (code === '9') { foundVariable = value.trim().toUpperCase() === name; continue }
    if (foundVariable && code === valueCode) return value.trim()
  }
  return null
}

export function decodeDxfBytes(bytes: ArrayBuffer | Uint8Array) {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const probe = new TextDecoder('windows-1252').decode(view)
  const codePage = readHeaderValue(readDxfPairs(probe), '$DWGCODEPAGE', '3')
  const encoding = dxfCodePageToEncoding(codePage)
  let decodedWith = encoding
  let text: string
  try { text = new TextDecoder(encoding).decode(view) }
  catch { decodedWith = 'windows-1252'; text = new TextDecoder('windows-1252').decode(view) }
  return { text, codePage, encoding: decodedWith }
}

function readCoordinatePairs(pairs: [string, string][], xCode: string, yCode: string) {
  const coordinates: [number, number][] = []
  let x: number | null = null
  for (const [code, value] of pairs) {
    if (code === xCode) { const parsed = Number(value); x = Number.isFinite(parsed) ? parsed : null }
    else if (code === yCode && x !== null) { const parsed = Number(value); if (Number.isFinite(parsed)) coordinates.push([x, parsed]); x = null }
  }
  return coordinates
}

function parseHatchBoundary(pairs: [string, string][]) {
  for (let start = 0; start < pairs.length; start += 1) {
    if (pairs[start][0] !== '92') continue
    const flags = Number(pairs[start][1])
    const polylinePath = (flags & 2) !== 0
    const externalPath = (flags & 1) !== 0
    if (!polylinePath) continue
    let closed = false
    let vertexCount: number | null = null
    let coordsStart = -1
    const points: [number, number][] = []
    for (let index = start + 1; index < pairs.length; index += 1) {
      const [code, value] = pairs[index]
      if (code === '92' || code === '97' || code === '75') break
      if (code === '73') closed = Number(value) === 1
      if (code === '93') { vertexCount = Number(value); coordsStart = index + 1 }
      if (coordsStart > 0 && (code === '10' || code === '20')) {
        const point = readCoordinatePairs([pairs[index]], '10', '20')
        if (point.length) points.push(point[0])
        else if (code === '10') {
          const x = Number(value)
          const next = pairs[index + 1]
          if (Number.isFinite(x) && next?.[0] === '20' && Number.isFinite(Number(next[1]))) points.push([x, Number(next[1])])
        }
      }
    }
    if (!closed || !vertexCount || points.length !== vertexCount) continue
    return { geometry: points, closed, externalPath, pathFlags: flags }
  }
  return null
}

function sourceMetadataFromPairs(pairs: [string, string][], encoding = 'windows-1252', codePage: string | null = null): DxfSourceMetadata {
  const unitsValue = readHeaderValue(pairs, '$INSUNITS', '70')
  const unitsCode = unitsValue === null ? null : Number(unitsValue)
  const units = new Map<number, string>([[0, 'unidades não definidas'], [1, 'polegadas'], [2, 'pés'], [3, 'milhas'], [4, 'milímetros'], [5, 'centímetros'], [6, 'metros'], [7, 'quilômetros'], [8, 'micropolegadas'], [9, 'mils'], [10, 'jardas'], [11, 'ångströms'], [12, 'nanômetros'], [13, 'micrômetros'], [14, 'decímetros'], [15, 'decâmetros'], [16, 'hectômetros'], [17, 'gigametros'], [18, 'unidades astronômicas'], [19, 'anos-luz'], [20, 'parsecs']])
  const warnings: string[] = []
  if (!codePage) warnings.push('Codepage DXF não declarada; foi usado windows-1252 como fallback.')
  else if (dxfCodePageToEncoding(codePage) === 'windows-1252' && !/^(?:ANSI_)?1252$/i.test(codePage.trim())) warnings.push(`Codepage DXF “${codePage}” não reconhecida; foi usado windows-1252 como fallback.`)
  if (unitsCode === null || !units.has(unitsCode)) warnings.push('Unidades de desenho ausentes ou não reconhecidas.')
  warnings.push('CRS não informado pelo DXF; sistema de coordenadas requer confirmação humana.')
  return { codePage, encoding, unitsCode: Number.isFinite(unitsCode) ? unitsCode : null, unitsLabel: unitsCode === null ? null : units.get(unitsCode) || null, spatialReference: null, warnings }
}

export function summarizeDxfEntities(entities: DxfEntity[], validLotPolygons: number, invalidLotGeometryCount = 0, sourceWarnings: string[] = []): DxfImportSummary {
  const candidates = entities.filter((entity) => ['LWPOLYLINE', 'HATCH'].includes(entity.entity_type) && normalizedLayerName(entity.layer_name) === 'lotes urbanos')
  const invalidLotGeometries = Math.max(invalidLotGeometryCount, candidates.length - validLotPolygons, 0)
  const duplicateHandles = new Set<string>()
  const seenHandles = new Set<string>()
  for (const entity of entities) {
    if (!entity.handle) continue
    if (seenHandles.has(entity.handle)) duplicateHandles.add(entity.handle)
    seenHandles.add(entity.handle)
  }
  const unsupportedTextCount = entities.filter((entity) => entity.raw_text_content?.includes('\uFFFD')).length
  const warnings = [...sourceWarnings]
  if (duplicateHandles.size) warnings.push(`${duplicateHandles.size} handle(s) DXF duplicado(s).`)
  if (unsupportedTextCount) warnings.push(`${unsupportedTextCount} texto(s) contêm caractere de substituição; conferir a codificação original.`)
  const hasRenderableGeometry = (entity: DxfEntity) => Boolean(
    entity.geometry?.length
    || (['POINT', 'INSERT', 'TEXT', 'MTEXT', 'CIRCLE', 'ARC'].includes(entity.entity_type) && entity.insertion_point),
  )
  return {
    totalEntities: entities.length,
    lotCandidates: candidates.length,
    validLotPolygons,
    invalidLotGeometries,
    otherEntities: entities.length - candidates.length,
    nonDrawableEntities: entities.filter((entity) => !hasRenderableGeometry(entity)).length,
    warnings,
  }
}

export function summarizeDxfImport(parsed: Pick<DxfLotParseResult, 'entities' | 'lots' | 'ignoredGeometryCount' | 'sourceMetadata'>): DxfImportSummary {
  return summarizeDxfEntities(parsed.entities, parsed.lots.length, parsed.ignoredGeometryCount, parsed.sourceMetadata.warnings)
}

export function parseDxfLotBoundaries(text: string, decodeOptions: { encoding?: string; codePage?: string | null } = {}): DxfLotParseResult {
  const pairs = readDxfPairs(text)
  const sourceMetadata = sourceMetadataFromPairs(pairs, decodeOptions.encoding || 'windows-1252', decodeOptions.codePage || readHeaderValue(pairs, '$DWGCODEPAGE', '3'))
  const entities: DxfEntity[] = []
  let section = ''
  let entity: { type: string; layer: string | null; handle: string | null; text: string[]; rawText: string[]; closed: boolean; raw: [string, string][]; vertices: [number, number][]; pendingVertex: { x?: number } | null } | null = null
  const flush = () => {
    if (!entity || section !== 'ENTITIES') return
    const textRaw = entity.rawText.join('')
    const lwPolylinePoints = readCoordinatePairs(entity.raw, '10', '20')
    const linePoints = [...readCoordinatePairs(entity.raw, '10', '20'), ...readCoordinatePairs(entity.raw, '11', '21')]
    const hatch = entity.type === 'HATCH' ? parseHatchBoundary(entity.raw) : null
    let geometry: [number, number][] | null = null
    let closed = entity.closed
    if (entity.type === 'LWPOLYLINE' && lwPolylinePoints.length) {
      geometry = [...lwPolylinePoints]
      if (closed && geometry.length > 2 && (geometry[0][0] !== geometry.at(-1)?.[0] || geometry[0][1] !== geometry.at(-1)?.[1])) geometry.push([...geometry[0]])
    } else if (entity.type === 'LINE' && linePoints.length >= 2) geometry = linePoints.slice(0, 2)
    else if (hatch) { geometry = hatch.geometry; closed = hatch.closed }
    // POLYLINE legada (vertices VERTEX): preserva a geometria em vez de descartá-la.
    else if (entity.type === 'POLYLINE' && entity.vertices.length >= 2) {
      geometry = entity.vertices.map((vertex) => [...vertex] as [number, number])
      if (closed && geometry.length > 2 && (geometry[0][0] !== geometry.at(-1)?.[0] || geometry[0][1] !== geometry.at(-1)?.[1])) geometry.push([...geometry[0]])
    }
    // CIRCLE/ARC: o centro (10/20) é o ponto de inserção; sem ele a camada sumia da revisão.
    else if (entity.type === 'CIRCLE' || entity.type === 'ARC') {
      const center = readCoordinatePairs(entity.raw, '10', '20')[0] || null
      if (center) geometry = [center]
    }
    const pointTypes = new Set(['POINT', 'INSERT', 'TEXT', 'MTEXT', 'CIRCLE', 'ARC'])
    const insertionPair = pointTypes.has(entity.type) ? readCoordinatePairs(entity.raw, '10', '20')[0] || null : null
    // HATCH sem boundary extraível: usa o primeiro par 10/20 como âncora para a entidade
    // continuar visível/contável na camada (nunca como lote). INSERT/POINT já têm inserção real.
    const hatchAnchor = entity.type === 'HATCH' && !insertionPair ? readCoordinatePairs(entity.raw, '10', '20')[0] || null : null
    const declaredVertexCount = entity.raw.find(([code]) => code === '90')?.[1]
    const bulgeCount = entity.raw.filter(([code, value]) => code === '42' && Number(value) !== 0).length
    const metadata: DxfEntity['metadata'] = {
      closed,
      shape_kind: hatch ? 'hatch-boundary-polyline' : entity.type === 'LWPOLYLINE' || entity.type === 'POLYLINE' ? 'polyline' : entity.type === 'LINE' ? 'line' : entity.type === 'CIRCLE' || entity.type === 'ARC' ? 'center-point' : pointTypes.has(entity.type) ? 'point-or-text-insertion' : 'unsupported-or-non-linear',
      geometry_supported: Boolean(geometry?.length || insertionPair || hatchAnchor),
      declared_vertex_count: declaredVertexCount === undefined ? null : Number(declaredVertexCount),
      extracted_vertex_count: geometry?.length || 0,
      bulge_count: bulgeCount,
      hatch_path_flags: hatch?.pathFlags ?? null,
      hatch_external_path: hatch?.externalPath ?? null,
      encoding: sourceMetadata.encoding,
      code_page: sourceMetadata.codePage,
    }
    entities.push({
      entity_index: entities.length,
      entity_type: entity.type.trim(),
      layer_name: entity.layer,
      handle: entity.handle,
      text_content: entity.text.length ? cleanDxfText(entity.text.join('')) : null,
      raw_text_content: textRaw || null,
      insertion_point: insertionPair || hatchAnchor,
      geometry,
      raw_pairs: entity.raw,
      metadata,
    })
  }
  for (const [code, value] of pairs) {
    const control = value.trim()
    if (code === '0' && control === 'SECTION') { flush(); entity = null; section = 'PENDING'; continue }
    if (section === 'PENDING' && code === '2') { section = control.toUpperCase(); continue }
    if (code === '0' && control === 'ENDSEC') { flush(); entity = null; section = ''; continue }
    if (code === '0') {
      // VERTEX pertence à POLYLINE legada aberta: acumula vértices sem fechar a entidade.
      if (control === 'VERTEX' && entity?.type === 'POLYLINE') {
        entity.pendingVertex = {}
        continue
      }
      flush()
      entity = section === 'ENTITIES' ? { type: control, layer: null, handle: null, text: [], rawText: [], closed: false, raw: [], vertices: [], pendingVertex: null } : null
      continue
    }
    if (!entity || section !== 'ENTITIES') continue
    if (entity.pendingVertex) {
      if (code === '10') entity.pendingVertex.x = Number(value)
      if (code === '20' && entity.pendingVertex.x !== undefined) {
        const y = Number(value)
        if (Number.isFinite(entity.pendingVertex.x) && Number.isFinite(y)) entity.vertices.push([entity.pendingVertex.x, y])
        entity.pendingVertex = null
      }
      continue
    }
    entity.raw.push([code, value])
    if (code === '5') entity.handle = value.trim() || null
    if (code === '8') entity.layer = value
    if (code === '1' || code === '3') { entity.text.push(value); entity.rawText.push(value) }
    if (code === '70' && (entity.type === 'LWPOLYLINE' || entity.type === 'POLYLINE')) entity.closed = (Number(value) & 1) === 1
  }
  flush()

  const candidates = entities.filter((item) => ['LWPOLYLINE', 'HATCH'].includes(item.entity_type) && normalizedLayerName(item.layer_name) === 'lotes urbanos')
  const source = candidates.filter((item) => isImportableLotGeometry(item.layer_name || '', Boolean(item.metadata.closed), item.geometry || []))
  const cadastralTexts = entities.filter((item) => item.entity_type === 'MTEXT' && normalizedLayerName(item.layer_name) === 'lotes urbanos' && item.text_content && item.insertion_point)
  const textInside = (point: [number, number], polygon: [number, number][]) => { let inside = false; for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) { const a = polygon[i]; const b = polygon[j]; const cross = ((a[1] > point[1]) !== (b[1] > point[1])) && point[0] < (b[0] - a[0]) * (point[1] - a[1]) / (b[1] - a[1]) + a[0]; if (cross) inside = !inside } return inside }
  const lots: DxfLotBoundary[] = source.map((item, index) => {
    const geometry = (item.geometry || []) as [number, number][]
    const area = Math.abs(geometry.reduce((sum, point, pointIndex) => {
      const next = geometry[(pointIndex + 1) % geometry.length]
      return sum + point[0] * next[1] - next[0] * point[1]
    }, 0) / 2)
    const cadastral = cadastralTexts.find((text) => text.insertion_point && textInside(text.insertion_point, geometry))?.text_content || null
    return { source_handle: item.handle || `entity-${index + 1}`, label: cadastral, cadastral_label: cadastral, street_name: null, neighborhood_name: null, block_reference: null, layer_name: item.layer_name || 'Lotes Urbanos', geometry, area, is_valid: true, problem_reasons: [], zone_number: null }
  })

  let bbox: DxfLotParseResult['bbox'] = null
  for (const entity of entities) {
    const points = entity.geometry || (entity.insertion_point ? [entity.insertion_point] : [])
    for (const [x, y] of points) {
      if (!bbox) bbox = { minX: x, minY: y, maxX: x, maxY: y }
      else { bbox.minX = Math.min(bbox.minX, x); bbox.minY = Math.min(bbox.minY, y); bbox.maxX = Math.max(bbox.maxX, x); bbox.maxY = Math.max(bbox.maxY, y) }
    }
  }

  return { lots, entities, bbox, sourceLayer: source[0]?.layer_name || candidates[0]?.layer_name || 'Lotes Urbanos', ignoredGeometryCount: candidates.length - source.length, sourceMetadata }
}

function pointInRect(point: MapLotPoint, rect: MapSelectionRect) {
  return point[0] >= rect.left && point[0] <= rect.right && point[1] >= rect.top && point[1] <= rect.bottom
}

function pointOnSegment(point: MapLotPoint, start: MapLotPoint, end: MapLotPoint) {
  const cross = (point[1] - start[1]) * (end[0] - start[0]) - (point[0] - start[0]) * (end[1] - start[1])
  if (Math.abs(cross) > 1e-7) return false
  return point[0] >= Math.min(start[0], end[0]) - 1e-7 && point[0] <= Math.max(start[0], end[0]) + 1e-7 && point[1] >= Math.min(start[1], end[1]) - 1e-7 && point[1] <= Math.max(start[1], end[1]) + 1e-7
}

function pointInPolygon(point: MapLotPoint, polygon: MapLotPoint[]) {
  let inside = false
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const current = polygon[i]
    const previous = polygon[j]
    if (pointOnSegment(point, previous, current)) return true
    const crosses = (current[1] > point[1]) !== (previous[1] > point[1]) && point[0] < (previous[0] - current[0]) * (point[1] - current[1]) / (previous[1] - current[1]) + current[0]
    if (crosses) inside = !inside
  }
  return inside
}

function orientation(a: MapLotPoint, b: MapLotPoint, c: MapLotPoint) {
  const value = (b[1] - a[1]) * (c[0] - b[0]) - (b[0] - a[0]) * (c[1] - b[1])
  return Math.abs(value) < 1e-7 ? 0 : value > 0 ? 1 : 2
}

function segmentsIntersect(a: MapLotPoint, b: MapLotPoint, c: MapLotPoint, d: MapLotPoint) {
  const o1 = orientation(a, b, c)
  const o2 = orientation(a, b, d)
  const o3 = orientation(c, d, a)
  const o4 = orientation(c, d, b)
  if (o1 !== o2 && o3 !== o4) return true
  return (o1 === 0 && pointOnSegment(c, a, b)) || (o2 === 0 && pointOnSegment(d, a, b)) || (o3 === 0 && pointOnSegment(a, c, d)) || (o4 === 0 && pointOnSegment(b, c, d))
}

function polygonIntersectsRect(polygon: MapLotPoint[], rect: MapSelectionRect) {
  if (!polygon.length) return false
  if (polygon.some((point) => pointInRect(point, rect))) return true
  const corners: MapLotPoint[] = [[rect.left, rect.top], [rect.right, rect.top], [rect.right, rect.bottom], [rect.left, rect.bottom]]
  if (corners.some((corner) => pointInPolygon(corner, polygon))) return true
  const rectEdges: Array<[MapLotPoint, MapLotPoint]> = corners.map((point, index) => [point, corners[(index + 1) % corners.length]])
  return polygon.some((point, index) => rectEdges.some(([start, end]) => segmentsIntersect(point, polygon[(index + 1) % polygon.length], start, end)))
}

export function selectLotKeysInRect(polygons: MapPolygonForSelection[], rect: MapSelectionRect, mode: 'window' | 'crossing') {
  return polygons.filter(({ points }) => mode === 'window' ? points.length > 0 && points.every((point) => pointInRect(point, rect)) : polygonIntersectsRect(points, rect)).map(({ key }) => key)
}
