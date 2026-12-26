#!/usr/bin/env python3
from pathlib import Path
import hashlib,zipfile,sys
z=Path(sys.argv[1])
with zipfile.ZipFile(z) as f:
 names=f.namelist()
 assert len(set(names))==len(names),"duplicate name"
 assert f.testzip() is None,"CRC mismatch"
 manifest=f.read("MANIFESTO.sha256").decode().splitlines()
 entries={line.split("  ",1)[1]:line.split("  ",1)[0] for line in manifest}
 assert set(entries)==set(names)-{"MANIFESTO.sha256"},"manifest mismatch"
 for name,digest in entries.items():
  assert not name.startswith("/") and ".." not in Path(name).parts, "unsafe path"
  assert hashlib.sha256(f.read(name)).hexdigest()==digest,name
 print("ZIP_CRC PASS")
 print("MANIFEST_PASS",len(entries))
 print("ARCHIVE_ENTRIES",len(names))
 print("ZIP_BYTES",z.stat().st_size)
 print("SHA256",hashlib.sha256(z.read_bytes()).hexdigest())
