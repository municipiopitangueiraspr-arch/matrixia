#!/usr/bin/env python3
"""Generate evidence matrix. Never counts missing capture or duplicate case as a pass."""
import csv, json, re, sys
from pathlib import Path
from collections import Counter

repo=Path(__file__).resolve().parents[2]
root=Path(sys.argv[1]).resolve()
version=sys.argv[2]
devices={"desktop":"1440x900","tablet":"768x1024","mobile":"390x844"}
def load(p): return json.loads(p.read_text())
legacy=[x["id"] for x in load(repo/"scripts/g01/g01-cases.json")]
language=[x["id"] for x in load(repo/"scripts/g03/linguagem-cases.json")]
identity_data=load(repo/"scripts/g03/identity-cases.json")
identity=[x["id"] if isinstance(x,dict) else x for x in identity_data]
suites={
 "legacy-language":("matrix-ui.json",legacy+language),
 "identity":("identity-ui.json",identity),
 "delegation-scopes":("results.json",[f"L{gap:02}-{i:02}" for gap in (4,5) for i in range(1,7)]),
 "structure":("results.json",[f"L{gap:02}-F{i:02}" for gap in (6,7) for i in range(1,7)]),
 "account-only":("account-only-browser.json",[f"L08-{i:02}" for i in range(1,8)]+["G53-G03"]),
 "transfer":("matrix-ui.json",[f"TB{i:02}" for i in range(1,9)]),
}
rows=[]
for device,viewport in devices.items():
 for suite,(filename,expected) in suites.items():
  d=root/device/suite; p=d/filename
  actual=load(p) if p.exists() else []
  if not isinstance(actual,list): raise ValueError(f"unexpected evidence format: {p}")
  ids=Counter(x["id"] for x in actual)
  if any(n>1 for n in ids.values()): raise ValueError(f"duplicate result in {p}: {ids}")
  if set(ids)-set(expected): raise ValueError(f"unexpected IDs in {p}: {set(ids)-set(expected)}")
  by={x["id"]:x for x in actual}
  for id in expected:
   x=by.get(id,{})
   status=x.get("status","NÃO EXECUTADO")
   evidence=x.get("evidence") or x.get("screenshot") or x.get("capture") or (id+".jpg" if status=="PASSOU" else "")
   reason=x.get("reason") or x.get("error") or (x.get("observed") if status=="FALHOU" else "") or ""
   if evidence and not (d/evidence).is_file(): evidence=""
   if status=="PASSOU" and not evidence:
    status="FALHOU";reason="Captura obrigatória ausente"
   actualViewport=x.get("viewport") or x.get("device")
   if isinstance(actualViewport,dict): actualViewport=f"{actualViewport['width']}x{actualViewport['height']}"
   if actualViewport and actualViewport!=viewport:
    status="FALHOU";reason=f"Dimensão observada {actualViewport} diverge de {viewport}"
   rows.append(dict(id=id,device=device,viewport=viewport,suite=suite,status=status,mode=x.get("mode","Sem execução"),version=version,evidence=str(Path(device)/suite/evidence) if evidence else "",reason=str(reason)[:600]))
if len({(r["id"],r["device"]) for r in rows})!=len(rows):raise ValueError("duplicate scenario/device")
out=root/"MATRIZ-G03-FINAL.json";out.write_text(json.dumps(rows,ensure_ascii=False,indent=2)+"\n")
with (root/"MATRIZ-G03-FINAL.csv").open("w") as f:
 w=csv.DictWriter(f,fieldnames=list(rows[0]));w.writeheader();w.writerows(rows)
print("CENARIOS",len({x["id"] for x in rows}),"COMBINACOES",len(rows),dict(Counter(x["status"] for x in rows)))
for d in devices: print(d,dict(Counter(x["status"] for x in rows if x["device"]==d)))
for s in suites: print(s,dict(Counter(x["status"] for x in rows if x["suite"]==s)))
