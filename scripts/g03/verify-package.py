#!/usr/bin/env python3
"""Reconstruct cumulative package on a clean archive, compare complete trees."""
import hashlib,os,subprocess,sys,tarfile,tempfile
from pathlib import Path
repo=Path(__file__).resolve().parents[2]
package=Path(sys.argv[1]).resolve(); base=sys.argv[2]; head=sys.argv[3]
def git(*a):return subprocess.check_output(["git","-C",str(repo),*a])
def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
def tree(root):
 return {str(p.relative_to(root)):("symlink",os.readlink(p)) if p.is_symlink() else ("file",sha(p),bool(p.stat().st_mode&0o111)) for p in root.rglob("*") if p.is_file() or p.is_symlink()}
with tempfile.TemporaryDirectory(prefix="g03-verify-",dir="/tmp") as temp:
 tmp=Path(temp); before=tmp/"base"; after=tmp/"candidate"; before.mkdir();after.mkdir()
 for target,commit in [(before,base),(after,head)]:
  archive=tmp/(commit+".tar");archive.write_bytes(git("archive","--format=tar",commit))
  with tarfile.open(archive) as t:t.extractall(target,filter="tar")
 patch=package/"G03-cumulativo.patch"
 subprocess.run(["git","apply","--check",str(patch)],cwd=before,check=True)
 subprocess.run(["git","apply",str(patch)],cwd=before,check=True)
 bt,at=tree(before),tree(after)
 differing=[k for k in set(bt)|set(at) if bt.get(k)!=at.get(k)]
 if differing:raise RuntimeError(f"tree mismatch: {differing[:20]}")
 expected=git("diff","--name-only","--diff-filter=AM",base,head).decode().splitlines()
 for f in expected:
  if sha(after/f)!=sha(package/"arquivos"/f): raise RuntimeError("source mismatch "+f)
 print("PATCH_APPLY_CHECK PASS")
 print("PATCH_APPLY PASS")
 print("WHOLE_TREE_IDENTICAL",len(at),"files")
 print("SOURCE_FILES_IDENTICAL",len(expected))
 print("REMOVED",len(git("diff","--name-only","--diff-filter=D",base,head).decode().splitlines()))
