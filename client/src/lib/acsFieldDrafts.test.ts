import {describe,it,expect,vi} from "vitest";
const rpc=vi.hoisted(()=>vi.fn());
vi.mock("@/lib/supabase",()=>({supabase:{rpc}}));
import {answerFieldDraft,firstUnanswered,parseFieldAnswer,readFieldDraft,startFieldDraft,DraftError,type FieldDraft,type FieldQuestion} from "./acsFieldDrafts";
const q:FieldQuestion={key:"moradores",prompt:"Quantas pessoas?",kind:"INTEGER",required:true,options:null};
const draft:FieldDraft={id:"draft",flow:"DOMICILIO",revision:1,version:4,status:"RASCUNHO",lot_id:"lot",building_id:"building",expires_at:"2027-01-01",answers:{},questions:[q],ready:false};
describe("ACS field drafts",()=>{
 it("parses numeric input without turning missing into zero",()=>{expect(parseFieldAnswer(q,"2")).toBe(2);expect(()=>parseFieldAnswer(q,"")).toThrow();expect(()=>parseFieldAnswer(q,"0")).toThrow();expect(()=>parseFieldAnswer(q,"2.5")).toThrow();expect(parseFieldAnswer({...q,required:false},"")).toBeNull();});
 it("checks only allowed options",()=>{const select={...q,kind:"SELECT" as const,options:["NAO_INFORMADO","REDE"]};expect(parseFieldAnswer(select,"NAO_INFORMADO")).toBe("NAO_INFORMADO");expect(()=>parseFieldAnswer(select,"inventado")).toThrow();});
 it("distinguishes explicitly skipped and unanswered",()=>{expect(firstUnanswered(draft)).toBe(0);expect(firstUnanswered({...draft,answers:{moradores:null}})).toBe(-1);});
 it("pins map and operation without exposing a municipality argument",async()=>{rpc.mockResolvedValueOnce({data:draft,error:null});await startFieldDraft("op","lot","building","map");expect(rpc).toHaveBeenLastCalledWith("health_acs_start_draft",{p_operation:"op",p_lot:"lot",p_building:"building",p_map:"map"});});
 it("uses optimistic version and operation UUID",async()=>{rpc.mockResolvedValueOnce({data:{...draft,version:5},error:null});await answerFieldDraft(draft,"op","moradores",2);expect(rpc).toHaveBeenLastCalledWith("health_acs_answer_draft",{p_id:"draft",p_expected:4,p_operation:"op",p_key:"moradores",p_answer:2});});
 it("preserves security failure without a local fallback",async()=>{rpc.mockResolvedValueOnce({data:null,error:{message:"negado",code:"42501"}});await expect(readFieldDraft("draft")).rejects.toEqual(new DraftError("negado","42501"));});
});
