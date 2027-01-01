"""MIA pilot worker: run in an authorized Colab runtime; no database access.
Requires a dedicated synthetic Supabase Auth identity registered by administrator.
Credentials entered with getpass; never place them in the notebook or commit.
No public tunnel. Worker's token is valid only for its registered inference job.
"""
import getpass
import time
import json
import requests

PROJECT = "https://brxwdbksdcqadogjlzsj.supabase.co"
OLLAMA = "http://127.0.0.1:11434/api/chat"
MODEL = "qwen3.5:4b"

def run():
    publishable = getpass.getpass("Chave publicável do projeto Prefeitura Única: ")
    login = input("E-mail da conta fictícia do motor MIA: ").strip()
    password = getpass.getpass("Senha da conta fictícia: ")
    with requests.Session() as session:
        session.headers.update({"apikey": publishable})
        authentication = session.post(PROJECT + "/auth/v1/token?grant_type=password", json={"email":login,"password":password}, timeout=20)
        del password
        authentication.raise_for_status()
        auth = authentication.json()
        session.headers.update({"Authorization":"Bearer "+auth["access_token"]})
        del auth
        endpoint = PROJECT + "/functions/v1/pu-mia-worker"
        def request(operation, **fields):
            result = session.post(endpoint, json={"op":operation, **fields}, timeout=20)
            result.raise_for_status()
            return result.json()
        print("Motor de laboratório conectado. Use somente dados fictícios.")
        count = 0
        end = time.monotonic() + 60 * 60
        while time.monotonic() < end:
            job = request("claim").get("job")
            if not job:
                time.sleep(3)
                continue
            args = {"id":job["id"],"lease":job["lease"]}
            try:
                prompt = job["request"]
                if prompt["model"] != MODEL:
                    raise ValueError("Modelo inválido")
                data = {"model":MODEL,"messages":prompt["messages"],"format":prompt["response_format"]["json_schema"]["schema"],"think":False,"stream":False,"options":{"temperature":0,"num_ctx":2048,"num_predict":128},"keep_alive":"15m"}
                response = requests.post(OLLAMA, json=data, timeout=175)
                response.raise_for_status()
                payload = response.json()
                if payload.get("model") != MODEL:
                    raise ValueError("Modelo inválido")
                result = json.loads(payload["message"]["content"])
                request("complete", **args, result=result)
                count += 1
                print("Conversas processadas:",count)
            except Exception:
                # An expired/cancelled job is intentionally not retried.
                try:
                    request("fail", **args)
                except requests.RequestException:
                    pass
                print("Uma solicitação não pôde ser concluída.")
        print("Sessão do motor encerrada; execute novamente para retomar.")

if __name__ == "__main__":
    run()
