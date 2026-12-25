"""Extrai candidatos a contornos DXF para triagem local, sem publicar ou alterar a origem."""
from __future__ import annotations

import argparse
import collections
import hashlib
import json
import math
import os
from pathlib import Path
import tempfile

import ezdxf

PARSER_VERSION = "1.1.0"
LAYERS = frozenset(("Lotes_Urbanos", "Edificacoes"))
AUX_LAYERS = frozenset(("Sistema_Viario", "Perimetro_Urbano_2025", "Meio_Fio"))
AUX_VERSION = "1.0.0"


def sha256_file(source: Path) -> str:
    digest = hashlib.sha256()
    with source.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def finite_value(value: float) -> float | str:
    if math.isfinite(value):
        return float(value)
    return repr(value)


def extract_entity(index: int, entity, duplicate_handle: bool) -> dict:
    # Retain vertices, widths and bulges even for unrepresentable geometry.
    points = [tuple(float(v) for v in point) for point in entity.get_points("xyseb")]
    handle = entity.dxf.get("handle")
    extrusion = tuple(float(v) for v in entity.dxf.extrusion)
    elevation = float(entity.dxf.elevation)
    raw_points = [[finite_value(v) for v in point] for point in points]
    attrs = {
        "closed": bool(entity.closed),
        "extrusion": [finite_value(v) for v in extrusion],
        "elevation": finite_value(elevation),
        "vertex_format": ["x", "y", "start_width", "end_width", "bulge"],
        "entity_type": entity.dxftype(),
    }
    coords = [(point[0], point[1]) for point in points]
    reason = None
    if not handle or not str(handle).strip():
        reason = "HANDLE_AUSENTE"
    elif duplicate_handle:
        reason = "HANDLE_DUPLICADO"
    elif not all(math.isfinite(v) for point in points for v in point) or not all(
        math.isfinite(v) for v in (*extrusion, elevation)
    ):
        reason = "COORDENADA_NAO_FINITA"
    elif not entity.closed:
        reason = "CONTORNO_ABERTO"
    elif any(point[4] != 0 for point in points):
        reason = "CURVA_NAO_LINEARIZADA"
    elif extrusion != (0.0, 0.0, 1.0) or elevation != 0:
        reason = "REFERENCIA_3D_NAO_SUPORTADA"
    elif len(set(coords)) < 3:
        reason = "VERTICES_INSUFICIENTES"

    # Do not silently repair invalid/self-intersecting polygons: retain raw WKT
    # and report validity via PostGIS. Closing a DXF closed ring is representational.
    wkt = None
    if reason is None:
        if coords[0] != coords[-1]:
            coords.append(coords[0])
        wkt = "POLYGON((" + ",".join(f"{x!r} {y!r}" for x, y in coords) + "))"
    return {
        "entidade_indice": index,
        "camada": entity.dxf.layer,
        "handle": str(handle) if handle else None,
        "pontos_brutos": raw_points,
        "atributos_brutos": attrs,
        "status_extracao": "revisao" if reason else "extraido",
        "motivo_revisao": reason,
        "original_wkt": wkt,
    }


def extract_reference(index: int, entity, duplicate_handle: bool) -> dict:
    """Raw-coordinate preview only; do not infer street/address or boundary."""
    kind = entity.dxftype()
    handle = entity.dxf.get("handle")
    extrusion = tuple(float(v) for v in entity.dxf.extrusion)
    reason = "HANDLE_AUSENTE" if not handle else ("HANDLE_DUPLICADO" if duplicate_handle else None)
    text = None
    closed = False
    if kind == "LWPOLYLINE":
        points = [tuple(float(v) for v in p) for p in entity.get_points("xyseb")]
        elevation = float(entity.dxf.elevation)
        closed = bool(entity.closed)
        if not all(math.isfinite(v) for pt in points for v in pt) or not all(math.isfinite(v) for v in (*extrusion, elevation)):
            reason = reason or "COORDENADA_NAO_FINITA"
        elif extrusion != (0.0, 0.0, 1.0) or elevation != 0:
            reason = reason or "REFERENCIA_3D_NAO_SUPORTADA"
        elif any(pt[4] != 0 for pt in points):
            reason = reason or "CURVA_NAO_LINEARIZADA"
        elif len({(pt[0], pt[1]) for pt in points}) < 2:
            reason = reason or "VERTICES_INSUFICIENTES"
        coords = [[pt[0], pt[1]] for pt in points]
        if closed and coords and coords[0] != coords[-1]:
            coords.append(coords[0])
    else:
        insert = tuple(float(v) for v in entity.dxf.insert)
        coords = [[insert[0], insert[1]]]
        points = [insert]
        text = entity.plain_text().strip()
        if not all(math.isfinite(v) for v in (*insert, *extrusion)):
            reason = reason or "COORDENADA_NAO_FINITA"
        elif extrusion != (0.0, 0.0, 1.0) or insert[2] != 0:
            reason = reason or "REFERENCIA_3D_NAO_SUPORTADA"
        elif not text or len(text) > 500:
            reason = reason or "ROTULO_NAO_SUPORTADO"
    return {
        "entidade_indice": index, "camada": entity.dxf.layer, "tipo": kind,
        "handle": str(handle) if handle else None, "fechado": closed,
        "rotulo": text if text is not None and len(text) <= 500 else None,
        "pontos_brutos": [[finite_value(v) for v in pt] for pt in points],
        "geometria": None if reason else {"type": "Point" if kind == "MTEXT" else "LineString",
                                           "coordinates": coords[0] if kind == "MTEXT" else coords},
        "status_extracao": "revisao" if reason else "extraido",
        "motivo_revisao": reason
    }


def extract(source: Path, srid_candidate: int | None = None) -> dict:
    if srid_candidate is not None and srid_candidate <= 0:
        raise ValueError("SRID candidato deve ser positivo ou omitido.")
    initial_hash = sha256_file(source)
    size = source.stat().st_size
    doc = ezdxf.readfile(source)
    modelspace = doc.modelspace()
    layers = collections.Counter((e.dxf.layer, e.dxftype()) for e in modelspace)
    selected = [(index, e) for index, e in enumerate(modelspace)
                if e.dxftype() == "LWPOLYLINE" and e.dxf.layer in LAYERS]
    handles = collections.Counter(
        str(e.dxf.handle).upper() for _, e in selected if e.dxf.get("handle")
    )
    records = [
        extract_entity(index, e, handles[str(e.dxf.get("handle")).upper()] > 1)
        for index, e in selected
    ]
    auxiliary = [(index, e) for index, e in enumerate(modelspace)
                 if e.dxf.layer in AUX_LAYERS and (e.dxftype() == "LWPOLYLINE" or
                    (e.dxf.layer == "Sistema_Viario" and e.dxftype() == "MTEXT"))]
    all_handles = collections.Counter(str(e.dxf.handle).upper() for _, e in selected + auxiliary if e.dxf.get("handle"))
    references = [extract_reference(index, e, all_handles[str(e.dxf.get("handle")).upper()] > 1) for index, e in auxiliary]
    if initial_hash != sha256_file(source) or size != source.stat().st_size:
        raise RuntimeError("DXF mudou durante leitura; saída descartada.")
    return {
        "arquivo_sha256": initial_hash,
        "arquivo_nome": source.name,
        "arquivo_tamanho": size,
        "parser_versao": PARSER_VERSION,
        "srid_candidato": srid_candidate,
        "srid_original": 0,
        "camadas_entidades": [
            {"camada": layer, "tipo": kind, "quantidade": count}
            for (layer, kind), count in sorted(layers.items())
        ],
        "contornos": records,
        "auxiliares_versao": AUX_VERSION,
        "referencias_auxiliares": references,
    }


def write_new_manifest(output: Path, data: dict) -> None:
    # Exclusive output: never overwrite an existing user's file, including DXF.
    output.parent.mkdir(parents=True, exist_ok=True)
    temp_name = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", encoding="utf8", dir=output.parent,
                                         prefix=".territorio-", delete=False) as tmp:
            temp_name = tmp.name
            json.dump(data, tmp, ensure_ascii=False, allow_nan=False, separators=(",", ":"))
            tmp.write("\n")
        os.link(temp_name, output)  # Atomic create-only on same filesystem.
    finally:
        if temp_name and os.path.exists(temp_name):
            os.unlink(temp_name)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("dxf", type=Path)
    parser.add_argument("--output", required=True, type=Path,
                        help="Novo manifesto JSON (não deve existir).")
    parser.add_argument("--srid-candidato", type=int, default=None,
                        help="Hipótese EPSG; não atribui CRS definitivo ao DXF.")
    args = parser.parse_args()
    if args.output.exists() or args.output.suffix.lower() != ".json":
        parser.error("Saída deve ser um JSON novo, sem sobrescrever arquivos.")
    manifest = extract(args.dxf, args.srid_candidato)
    write_new_manifest(args.output, manifest)
    summary = collections.Counter((r["camada"], r["status_extracao"])
                                  for r in manifest["contornos"])
    print("SHA-256:", manifest["arquivo_sha256"])
    print("SRID original: 0; hipótese:", manifest["srid_candidato"])
    for (layer, status), count in sorted(summary.items()):
        print(f"{layer}: {status} = {count}")


if __name__ == "__main__":
    main()
