import json
import threading
import unittest
from collections import deque
from mia_worker import Worker,Session,Denied,Transient,HttpFailure,Invalid,MODEL,MODEL_DIGEST

ID="00000000-0000-0000-0000-000000000001"
LEASE="00000000-0000-0000-0000-000000000002"
PROJECT="https://fixture.invalid"
OLLAMA="http://127.0.0.1:11434"
AUTH={"access_token":"synthetic-access","refresh_token":"synthetic-refresh","expires_in":3600}
TAG={"models":[{"name":MODEL,"digest":MODEL_DIGEST}]}
REQUEST={"model":MODEL,"messages":[{"role":"system","content":"Classifique somente a intenção."},{"role":"user","content":"Informação fictícia"}],"response_format":{"json_schema":{"schema":{"type":"object"}}}}
JOB={"job":{"id":ID,"lease":LEASE,"request":REQUEST}}
REPLY={"model":MODEL,"done":True,"message":{"content":json.dumps({"kind":"overview","roles":[],"time_scope":"current"})}}
class Fake:
    def __init__(self,*responses):
        self.responses=deque(responses)
        self.calls=[]
    def call(self,url,**kw):
        self.calls.append((url,kw))
        res=self.responses.popleft()
        if isinstance(res,Exception): raise res
        return res
class Cases(unittest.TestCase):
    def fixture(self,*responses):
        http=Fake(AUTH,*responses)
        tick=[100.]
        session=Session(http,PROJECT,"sb_publishable_synthetic",lambda:tick[0])
        session.login("worker@example.invalid","synthetic")
        events=[]
        w=Worker(session,http,threading.Event(),2,OLLAMA,lambda:tick[0],lambda event,**kw:events.append((event,kw)))
        return http,session,w,tick,events
    def test_normal_and_separation(self):
        h,s,w,t,e=self.fixture(TAG,JOB,REPLY,{"ok":True})
        self.assertTrue(w.step())
        self.assertEqual([c[0] for c in h.calls],[PROJECT+"/auth/v1/token?grant_type=password",OLLAMA+"/api/tags",PROJECT+"/functions/v1/pu-mia-worker",OLLAMA+"/api/chat",PROJECT+"/functions/v1/pu-mia-worker"])
        self.assertNotIn("headers",h.calls[3][1])
        self.assertEqual(h.calls[3][1]["payload"]["options"]["num_thread"],2)
        self.assertEqual(h.calls[-1][1]["payload"]["op"],"complete")
        self.assertEqual(w.completed,1)
        self.assertNotIn("sintét",str(e).lower())
    def test_idle_no_inference(self):
        h,s,w,t,e=self.fixture(TAG,{"job":None})
        self.assertFalse(w.step())
        self.assertEqual(len(h.calls),3)
    def test_revoked_worker_stops_before_inference(self):
        h,s,w,t,e=self.fixture(TAG,HttpFailure(403))
        with self.assertRaises(Denied): w.step()
        self.assertEqual(len(h.calls),3)
    def test_wrong_model_stops_before_claim(self):
        h,s,w,t,e=self.fixture({"models":[{"name":MODEL,"digest":"other"}]})
        with self.assertRaises(Denied): w.step()
        self.assertEqual(len(h.calls),2)
    def test_rotation_uses_new_access_token(self):
        newer={**AUTH,"access_token":"synthetic-new","refresh_token":"synthetic-new-refresh"}
        h,s,w,t,e=self.fixture(TAG,newer,{"job":None})
        t[0]=3550
        self.assertFalse(w.step())
        self.assertEqual(h.calls[2][1]["payload"],{"refresh_token":"synthetic-refresh"})
        self.assertEqual(h.calls[3][1]["headers"]["Authorization"],"Bearer synthetic-new")
        self.assertEqual(s.refresh,"synthetic-new-refresh")
    def test_refresh_ambiguous_stops_no_replay(self):
        h,s,w,t,e=self.fixture(TAG,Transient())
        t[0]=3550
        with self.assertRaises(Denied):w.step()
        self.assertEqual(len(h.calls),3)
    def test_lost_completion_no_replay_no_fail(self):
        h,s,w,t,e=self.fixture(TAG,JOB,REPLY,Transient())
        self.assertTrue(w.step())
        self.assertEqual(w.completed,0)
        self.assertEqual(e[-1][0],"delivery_unconfirmed")
        self.assertEqual(len(h.calls),5)
    def test_negative_completion_no_false_success(self):
        h,s,w,t,e=self.fixture(TAG,JOB,REPLY,{"ok":False})
        self.assertTrue(w.step())
        self.assertEqual(w.completed,0)
        self.assertEqual(e[-1][0],"delivery_unconfirmed")
    def test_invalid_model_output_marks_fail_once(self):
        h,s,w,t,e=self.fixture(TAG,JOB,{**REPLY,"message":{"content":"not json"}},{"ok":True})
        self.assertTrue(w.step())
        self.assertEqual(h.calls[-1][1]["payload"]["op"],"fail")
        self.assertNotIn("not json",str(e))
    def test_401_claim_refresh_future_no_replay(self):
        h,s,w,t,e=self.fixture(TAG,HttpFailure(401),{**AUTH,"access_token":"new"}, {"job":None})
        with self.assertRaises(Transient):w.step()
        self.assertFalse(w.step())
        self.assertEqual([x[1]["payload"]["op"] for x in h.calls if "payload" in x[1] and "op" in x[1]["payload"]],["claim","claim"])
    def test_foreign_or_untrusted_job_never_executes(self):
        h,s,w,t,e=self.fixture(TAG,{"job":{"id":"invalid","lease":LEASE,"request":REQUEST}})
        with self.assertRaises(Invalid):w.step()
        self.assertEqual(len(h.calls),3)
    def test_shutdown_does_not_complete_unprocessed_job(self):
        h,s,w,t,e=self.fixture(TAG,JOB,{"ok":True})
        w.stop.set()
        self.assertTrue(w.step())
        self.assertEqual(h.calls[-1][1]["payload"]["op"],"fail")
if __name__=="__main__": unittest.main()
