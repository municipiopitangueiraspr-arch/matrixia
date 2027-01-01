"""Run interactively on the authorized VPS by its administrator. Never echo a password."""
import getpass
import json
import os
import stat
from pathlib import Path
p=Path("/etc/matrixia-mia/mia.json")
if os.geteuid()!=0: raise SystemExit("A configuração é feita pelo administrador local.")
p.parent.mkdir(mode=0o700,exist_ok=True)
info=p.parent.lstat()
if not stat.S_ISDIR(info.st_mode) or info.st_uid!=0 or info.st_mode&0o077:
    raise SystemExit("Diretório de credenciais deve pertencer a root e ter modo 700.")
if p.exists(): raise SystemExit("Credencial já existe; parar serviço e fazer rotação explícita antes de substituir.")
key=input("Chave publicável do backend Prefeitura Única: ").strip()
if not key.startswith("sb_publishable_"): raise SystemExit("Use apenas chave publicável, nunca uma chave privilegiada.")
email=input("E-mail exclusivo da conta fictícia do motor: ").strip()
password=getpass.getpass("Senha da conta fictícia: ")
if not email or not password: raise SystemExit("Dados incompletos.")
fd=os.open(p,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
with os.fdopen(fd,"w") as f: json.dump({"publishable":key,"email":email,"password":password},f)
print("Credencial local criada com acesso restrito. Não envie o arquivo ou o conteúdo ao chat.")
