import type { DxfMapEntity, PublishedMapVersion } from "../mapLogic";

export type SyntheticLot = {
  id: string;
  label: string;
  block: string;
  number: string;
  street: string;
  neighborhood: string;
  status: "Conferido" | "Pendente";
  displayGeometry: Array<{ x: number; y: number }>;
};

export const syntheticLots: SyntheticLot[] = [
  {
    id: "synthetic-lot-001",
    label: "Lote sintético Alfa",
    block: "Q-S1",
    number: "101",
    street: "Rua Cenário",
    neighborhood: "Bairro Sintético",
    status: "Conferido",
    displayGeometry: [{ x: 10, y: 10 }, { x: 30, y: 10 }, { x: 30, y: 30 }, { x: 10, y: 30 }],
  },
  {
    id: "synthetic-lot-002",
    label: "Lote sintético Beta",
    block: "Q-S2",
    number: "202",
    street: "Avenida Modelo",
    neighborhood: "Bairro Sintético",
    status: "Pendente",
    displayGeometry: [{ x: 60, y: 10 }, { x: 85, y: 10 }, { x: 85, y: 35 }, { x: 60, y: 35 }],
  },
  {
    id: "synthetic-lot-no-geometry",
    label: "Lote sintético sem geometria",
    block: "Q-S3",
    number: "303",
    street: "Rua de Teste",
    neighborhood: "Bairro Sintético",
    status: "Pendente",
    displayGeometry: [],
  },
  {
    id: "synthetic-lot-invalid-geometry",
    label: "",
    block: "",
    number: "",
    street: "",
    neighborhood: "",
    status: "Pendente",
    displayGeometry: [{ x: 110, y: 10 }, { x: 120, y: 10 }, { x: 130, y: 10 }],
  },
];

export const syntheticPublishedMap: PublishedMapVersion = {
  id: "synthetic-published-version-001",
  fileName: "mapa-sintetico-publicado.dxf",
  status: "PUBLISHED",
  publishedAt: "2026-01-01T00:00:00.000Z",
  divisionSavedAt: null,
};

export const syntheticPublishedEntities: DxfMapEntity[] = [
  {
    entity_index: 1,
    entity_type: "LWPOLYLINE",
    layer_name: "Sistema Viário",
    geometry: [[4, 50], [45, 50]],
    insertion_point: null,
  },
  {
    entity_index: 2,
    entity_type: "LWPOLYLINE",
    layer_name: "Edificações",
    handle: "SYN-AREA-02",
    metadata: { closed: true },
    geometry: [[50, 40], [70, 40], [70, 60], [50, 60], [50, 40]],
    insertion_point: null,
  },
  {
    entity_index: 3,
    entity_type: "POINT",
    layer_name: "Ponto de referência sintético",
    geometry: null,
    insertion_point: [90, 45],
  },
  {
    entity_index: 4,
    entity_type: "LINE",
    layer_name: "Camada desconhecida sintética",
    geometry: [[90, 70], [100, 70]],
    insertion_point: null,
  },
  {
    entity_index: 5,
    entity_type: "LWPOLYLINE",
    layer_name: "Lotes Urbanos",
    geometry: [[5, 5], [8, 5], [8, 8]],
    insertion_point: null,
  },
  {
    entity_index: 6,
    entity_type: "MTEXT",
    layer_name: "Anotações sintéticas",
    handle: "SYN-TEXT-06",
    text_content: "Q-SINT-06",
    geometry: null,
    insertion_point: [75, 45],
  },
];

// Existe apenas para provar que o cenário sem vínculo publicado não fornece
// esta coleção à workspace como fallback.
export const syntheticDraftOnlyEntities: DxfMapEntity[] = [
  {
    entity_index: 901,
    entity_type: "LINE",
    layer_name: "Camada exclusiva do rascunho sintético",
    geometry: [[200, 200], [210, 210]],
    insertion_point: null,
  },
];
