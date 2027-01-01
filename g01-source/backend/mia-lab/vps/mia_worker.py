"""Dedicated MIA text pilot on an authorized VPS. No inbound service or DB access."""
import argparse
import getpass
import json
import os
import re
import signal
import stat
import struct
import threading
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field

PROJECT = "https://brxwdbksdcqadogjlzsj.supabase.co"
OLLAMA = "http://127.0.0.1:11434"
MODEL = "qwen3.5:4b"
MODEL_DIGEST = "d8b0f5e9760cd1682034f292d7ef72ec46f432149be0df7574bf2d6e92e38c04"
WEIGHTS_DIGEST = "a9d0a3e1d8c91732a3812becd31f8d4a8ff57414903f226306069f0437e2ac50"
UUID = re.compile(r"^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$")
STOP = 77

class Denied(Exception):
    """Do not restart automatically: review dedicated account/registration."""
class Transient(Exception):
    """No automatic replay of a lease or completion."""
class Invalid(Exception):
    """Malformed model or job contract; no raw payload in error."""
class HttpFailure(Exception):
    def __init__(self, status):
        self.status = status
        super().__init__(str(status))

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

class Http:
    def __init__(self):
        self.opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    def call(self, url, *, headers=None, payload=None, timeout=20):
        h = {"Accept":"application/json","Cache-Control":"no-store", **(headers or {})}
        body = None
        if payload is not None:
            body = json.dumps(payload, ensure_ascii=False).encode()
            h["Content-Type"] = "application/json"
        try:
            with self.opener.open(urllib.request.Request(url, data=body, headers=h), timeout=timeout) as r:
                data = r.read(65537)
                if len(data)>65536:
                    raise Invalid("oversize")
                result = json.loads(data)
                if not isinstance(result, dict):
                    raise Invalid("invalid reply")
                return result
        except urllib.error.HTTPError as e:
            status = e.code
            e.close()
            raise HttpFailure(status) from None
        except (OSError, ValueError):
            raise Transient("transport") from None

def status_event(event, **metrics):
    # Never print requests, responses, account identifiers, or exception text.
    print(json.dumps({"event":event, **metrics}, separators=(",",":")), flush=True)

@dataclass
class Session:
    http: Http
    project: str
    publishable: str = field(repr=False)
    now: object = time.monotonic
    access: str = field(default="",repr=False)
    refresh: str = field(default="",repr=False)
    expiry: float = 0

    def _exchange(self, grant, body):
        try:
            result = self.http.call(self.project + "/auth/v1/token?grant_type="+grant,
                                    headers={"apikey":self.publishable},payload=body)
        except (HttpFailure, Transient, Invalid):
            # An ambiguous rotation is not repeated. Explicit restart/login is
            # required; it does not expand authorization on the worker endpoint.
            raise Denied("session") from None
        a, r, duration = result.get("access_token"), result.get("refresh_token"), result.get("expires_in")
        if not isinstance(a,str) or not a or not isinstance(r,str) or not r or type(duration) is not int or duration<180:
            raise Denied("session")
        self.access, self.refresh, self.expiry = a, r, self.now()+duration

    def login(self,email,password):
        self._exchange("password",{"email":email,"password":password})

    def ensure(self):
        if self.expiry-self.now() < 160:
            if not self.refresh:
                raise Denied("session")
            self._exchange("refresh_token",{"refresh_token":self.refresh})
            status_event("session_refreshed")

    def worker(self, op, **fields):
        if op not in ("claim","complete","fail"):
            raise Invalid("operation")
        self.ensure()
        try:
            return self.http.call(self.project+"/functions/v1/pu-mia-worker",
                headers={"apikey":self.publishable,"Authorization":"Bearer "+self.access},
                payload={"op":op,**fields},timeout=20)
        except HttpFailure as e:
            if e.status==403 and op=="claim":
                raise Denied("worker_registration") from None
            if e.status==401:
                self.expiry=0
                # Refresh before a future claim only; never replay a job call.
                raise Transient("session") from None
            if e.status in (400,403,404,409,410,413) and op!="claim":
                raise Invalid("job_rejected") from None
            if e.status in (429,500,502,503,504):
                raise Transient("worker_unavailable") from None
            raise Denied("worker_response") from None

class Worker:
    def __init__(self,session,http,stop,threads=2,ollama=OLLAMA,now=time.monotonic,event=status_event):
        if threads not in (1,2,3,4): raise Invalid("threads")
        self.s,self.http,self.stop,self.threads,self.ollama,self.now,self.event=session,http,stop,threads,ollama,now,event
        self.model_checked_until=0
        self.completed=0

    def verify_model(self):
        try:
            tags=self.http.call(self.ollama+"/api/tags",timeout=10)
        except (HttpFailure,Transient,Invalid):
            raise Transient("model_not_ready") from None
        matches=[m for m in tags.get("models",[]) if isinstance(m,dict) and m.get("name")==MODEL]
        if len(matches)!=1 or matches[0].get("digest")!=MODEL_DIGEST:
            raise Denied("model_mismatch")
        self.model_checked_until=self.now()+300

    def infer(self,request):
        if not isinstance(request,dict) or request.get("model")!=MODEL:
            raise Invalid("model")
        messages=request.get("messages")
        if (not isinstance(messages,list) or len(messages)!=2 or
            [m.get("role") for m in messages if isinstance(m,dict)]!=["system","user"] or
            any(set(m)!={"role","content"} or not isinstance(m["content"],str) for m in messages) or
            len(messages[0]["content"])>14000 or len(messages[1]["content"])>500):
            raise Invalid("messages")
        try: schema=request["response_format"]["json_schema"]["schema"]
        except (KeyError,TypeError): raise Invalid("schema") from None
        if not isinstance(schema,dict) or schema.get("type")!="object" or len(json.dumps(schema))>10000:
            raise Invalid("schema")
        output=self.http.call(self.ollama+"/api/chat",payload={
            "model":MODEL,"messages":messages,"format":schema,"think":False,"stream":False,
            "options":{"temperature":0,"num_ctx":2048,"num_predict":192,"num_thread":self.threads},
            "keep_alive":"15m"},timeout=100)
        try:
            if output.get("model")!=MODEL or output.get("done") is not True:
                raise Invalid("model_reply")
            content=output["message"]["content"]
            if not isinstance(content,str) or len(content)>4096: raise Invalid("model_reply")
            result=json.loads(content)
            if not isinstance(result,dict): raise Invalid("model_reply")
            return result
        except (KeyError,TypeError,ValueError): raise Invalid("model_reply") from None

    def step(self):
        if self.now()>=self.model_checked_until: self.verify_model()
        self.s.ensure()
        raw=self.s.worker("claim")
        if "job" not in raw: raise Invalid("claim_reply")
        job=raw["job"]
        if job is None: return False
        if not isinstance(job,dict) or any(not isinstance(job.get(key),str) or not UUID.fullmatch(job[key]) for key in ("id","lease")):
            raise Invalid("job")
        args={"id":job["id"],"lease":job["lease"]}
        started=self.now()
        try:
            if self.stop.is_set(): raise Invalid("shutdown")
            answer=self.infer(job.get("request"))
            if self.stop.is_set(): raise Invalid("shutdown")
        except (HttpFailure,Transient,Invalid):
            try: self.s.worker("fail",**args)
            except (Transient,Invalid): pass
            self.event("inference_failed",elapsed_ms=round((self.now()-started)*1000))
            return True
        try:
            receipt=self.s.worker("complete",**args,result=answer)
            if receipt.get("ok") is not True: raise Invalid("completion_reply")
        except (Transient,Invalid):
            # Completion may already be committed. Never repeat it or send fail.
            self.event("delivery_unconfirmed")
            return True
        self.completed+=1
        self.event("completed",count=self.completed,elapsed_ms=round((self.now()-started)*1000))
        return True

    def run(self):
        idle=3
        failures=0
        self.event("starting",threads=self.threads)
        while not self.stop.is_set():
            try:
                handled=self.step()
                failures=0
                idle=3 if handled else min(12,idle+2)
                self.stop.wait(0.2 if handled else idle)
            except (Transient,Invalid):
                failures+=1
                self.event("temporarily_unavailable",attempt=failures)
                self.stop.wait(min(60,3*2**min(failures-1,5)))
        self.event("stopped")

def credential_permissions(fd, directory):
    st=os.fstat(fd)
    if not stat.S_ISREG(st.st_mode):
        return False
    mode=stat.S_IMODE(st.st_mode)
    if mode in (0o400,0o600) and st.st_uid in (0,os.geteuid()):
        return True
    # systemd LoadCredential may use a named read-only ACL for the service UID;
    # the apparent group bits in 0440 are the ACL mask, not group access.
    # Accept only the exact protected ACL, never generic group-readable files.
    uid=os.geteuid()
    if (mode!=0o440 or st.st_uid!=0 or st.st_gid!=0 or uid==0
        or os.path.dirname(directory)!="/run/credentials"
        or not os.path.basename(directory).endswith(".service")):
        return False
    try:
        data=os.getxattr(fd,"system.posix_acl_access")
        if len(data)!=44 or struct.unpack_from("<I",data)[0]!=2:
            return False
        undefined=0xffffffff
        entries=list(struct.iter_unpack("<HHI",data[4:]))
        expected=[(1,4,undefined),(2,4,uid),(4,0,undefined),(16,4,undefined),(32,0,undefined)]
        return sorted(entries)==sorted(expected)
    except (OSError,AttributeError,struct.error):
        return False

def credentials():
    directory=os.environ.get("CREDENTIALS_DIRECTORY")
    if directory:
        path=os.path.join(directory,"mia.json")
        with open(path,"rb") as f:
            if not credential_permissions(f.fileno(),directory): raise Denied("credential_file_permissions")
            body=json.load(f)
    else:
        body={"publishable":input("Chave publicável: ").strip(),
              "email":input("E-mail da conta fictícia exclusiva: ").strip(),
              "password":getpass.getpass("Senha: ")}
    if set(body)!={"publishable","email","password"} or not all(isinstance(x,str) and x for x in body.values()) or not body["publishable"].startswith("sb_publishable_"):
        raise Denied("credential_type")
    return body

def main():
    p=argparse.ArgumentParser(description="MIA: motor de texto piloto, somente para testes sintéticos.")
    p.add_argument("--threads",type=int,choices=[1,2,3,4],default=2)
    p.add_argument("--check-model",action="store_true",help="Verifica o modelo local sem acessar Supabase.")
    args=p.parse_args()
    stop=threading.Event()
    for sig in (signal.SIGINT,signal.SIGTERM): signal.signal(sig,lambda *_:stop.set())
    http=Http()
    try:
        if args.check_model:
            Worker(None,http,stop,args.threads).verify_model()
            status_event("model_verified")
            return 0
        c=credentials()
        session=Session(http,PROJECT,c["publishable"])
        session.login(c["email"],c["password"])
        del c
        Worker(session,http,stop,args.threads).run()
        return 0
    except (Denied,Invalid,ValueError,OSError,Transient):
        status_event("stopped_review_required")
        return STOP

if __name__=="__main__":
    raise SystemExit(main())
