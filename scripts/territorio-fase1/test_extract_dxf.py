import hashlib
import json
from pathlib import Path
import tempfile
import unittest

import ezdxf

from extract_dxf import extract, extract_entity, write_new_manifest


class ExtractDxfTests(unittest.TestCase):
    def test_extracts_only_target_polylines_and_preserves_original(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / "test.dxf"
            dest = Path(temp) / "output.json"
            doc = ezdxf.new()
            model = doc.modelspace()
            model.add_lwpolyline([(0, 0), (10, 0), (10, 10), (0, 10)],
                                 close=True, dxfattribs={"layer": "Lotes_Urbanos"})
            model.add_lwpolyline([(0, 0), (2, 2), (3, 3)],
                                 close=False, dxfattribs={"layer": "Edificacoes"})
            model.add_lwpolyline([(0, 0, 0, 0, 1), (2, 0, 0, 0, 0), (2, 2, 0, 0, 0)],
                                 format="xyseb", close=True, dxfattribs={"layer": "Edificacoes"})
            model.add_text("20 m2", dxfattribs={"layer": "Edificacoes"})
            model.add_lwpolyline([(0, 0), (1, 0), (1, 1)], close=True,
                                 dxfattribs={"layer": "Outra"})
            doc.saveas(source)
            before = hashlib.sha256(source.read_bytes()).hexdigest()
            manifest = extract(source, 31982)
            write_new_manifest(dest, manifest)
            self.assertEqual(hashlib.sha256(source.read_bytes()).hexdigest(), before)
            self.assertEqual(manifest["arquivo_sha256"], before)
            self.assertEqual(manifest["srid_original"], 0)
            self.assertEqual(manifest["srid_candidato"], 31982)
            rows = manifest["contornos"]
            self.assertEqual(len(rows), 3)
            self.assertTrue(rows[0]["original_wkt"].startswith("POLYGON(("))
            self.assertEqual(rows[0]["status_extracao"], "extraido")
            self.assertEqual(rows[1]["motivo_revisao"], "CONTORNO_ABERTO")
            self.assertIsNone(rows[1]["original_wkt"])
            self.assertEqual(rows[2]["motivo_revisao"], "CURVA_NAO_LINEARIZADA")
            self.assertEqual(rows[2]["pontos_brutos"][0][4], 1)
            self.assertEqual(json.loads(dest.read_text())["arquivo_sha256"], before)
            self.assertIn({"camada":"Edificacoes","tipo":"TEXT","quantidade":1},
                          manifest["camadas_entidades"])
            self.assertEqual(extract(source)["srid_candidato"], None)
            with self.assertRaises(ValueError):
                extract(source, 0)
            with self.assertRaises(FileExistsError):
                write_new_manifest(dest, {"not": "overwrite"})
            self.assertEqual(json.loads(dest.read_text())["arquivo_sha256"], before)

    def test_auxiliary_map_lines_and_labels_keep_original_reference(self):
        with tempfile.TemporaryDirectory() as temp:
            source = Path(temp) / "aux.dxf"
            doc = ezdxf.new()
            m = doc.modelspace()
            m.add_lwpolyline([(1, 1), (2, 2)], dxfattribs={"layer":"Sistema_Viario"})
            m.add_mtext("Rua sintética", dxfattribs={"layer":"Sistema_Viario", "insert":(1, 2, 0)})
            m.add_lwpolyline([(0, 0), (3, 0), (3, 3)], close=True,dxfattribs={"layer":"Perimetro_Urbano_2025"})
            m.add_lwpolyline([(0, 0, 0, 0, 1), (2, 0, 0, 0, 0)], format="xyseb",dxfattribs={"layer":"Meio_Fio"})
            doc.saveas(source)
            initial=hashlib.sha256(source.read_bytes()).hexdigest()
            a=extract(source,31982)
            self.assertEqual(a["contornos"],[])
            self.assertEqual(a["auxiliares_versao"],"1.0.0")
            roads, label, perimeter, curved=a["referencias_auxiliares"]
            self.assertEqual(roads["geometria"],{"type":"LineString","coordinates":[[1.0,1.0],[2.0,2.0]]})
            self.assertIsNone(roads["rotulo"])
            self.assertEqual(label["rotulo"],"Rua sintética")
            self.assertEqual(label["geometria"]["type"],"Point")
            self.assertEqual(perimeter["geometria"]["type"],"LineString")
            self.assertEqual(perimeter["geometria"]["coordinates"][0],perimeter["geometria"]["coordinates"][-1])
            self.assertIsNone(curved["geometria"])
            self.assertEqual(curved["motivo_revisao"],"CURVA_NAO_LINEARIZADA")
            self.assertEqual(hashlib.sha256(source.read_bytes()).hexdigest(),initial)
            self.assertEqual(a["srid_original"],0)

    def test_duplicate_handle_quarantined(self):
        doc = ezdxf.new()
        e = doc.modelspace().add_lwpolyline([(0, 0), (1, 0), (1, 1)], close=True,
                                            dxfattribs={"layer": "Lotes_Urbanos"})
        row = extract_entity(2, e, True)
        self.assertEqual(row["motivo_revisao"], "HANDLE_DUPLICADO")
        self.assertIsNone(row["original_wkt"])
        self.assertEqual(row["entidade_indice"], 2)

    def test_invalid_geometry_not_silently_repaired(self):
        doc = ezdxf.new()
        e = doc.modelspace().add_lwpolyline([(0, 0), (1, 1), (0, 1), (1, 0)],
                                            close=True, dxfattribs={"layer": "Edificacoes"})
        row = extract_entity(0, e, False)
        # Structural extraction succeeds. PostGIS identifies self-intersection
        # later; extraction must not rewrite vertices to turn it into a polygon.
        self.assertEqual(row["status_extracao"], "extraido")
        self.assertEqual([p[:2] for p in row["pontos_brutos"]],
                         [[0, 0], [1, 1], [0, 1], [1, 0]])


if __name__ == "__main__":
    unittest.main()
