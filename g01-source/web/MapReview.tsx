import {useState} from "react";
import type {Feature} from "./dxf";
import {MapDrawing} from "./MapDrawing";
import {api} from "./api";
export type Review={label:string;source_reference:string;reason:string;old_reference:string|null;old_version:string|null};
type Candidate={source_reference:string;map_version_id:string;version_label:string;layer_id:string};
const n=(ref:string)=>Number(ref.split(":").at(-1))+1;
export function MapReview({reviews,busy,resolve,label}:{reviews:Review[];busy:boolean;resolve:(r:Review,mode:string,c?:Candidate)=>Promise<boolean>;label:(s:string)=>string}){
 const [selected,setSelected]=useState<Review|null>(null),[opts,setOpts]=useState<{feature:Feature;candidates:Candidate[]}|null>(null),[choice,setChoice]=useState(""),[old,setOld]=useState<Feature|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(false);
 const chosen=opts?.candidates[Number(choice||"-1")];
 async function open(r:Review){setSelected(r);setLoading(true);setError("");setOpts(null);setChoice("");setOld(null);try{setOpts(await api("map_review_options",{source:r.source_reference,label:r.label}));}catch(e){setError((e as Error).message);}finally{setLoading(false);}}
 async function choose(i:string){setChoice(i);setOld(null);if(!i)return;setLoading(true);setError("");try{const c=opts!.candidates[Number(i)],v=await api("geometry",{version_id:c.map_version_id,layer:c.layer_id});const f=v.features.find((x:Feature&{source?:string})=>x.source===c.source_reference);if(!f)throw Error("Contorno anterior indisponível.");setOld(f);}catch(e){setError((e as Error).message);}finally{setLoading(false);}}
 return <section className="m02-panel"><h3>Conferir identidade dos contornos ({reviews.length})</h3><p>Os vínculos anteriores foram preservados. Compare os contornos e confirme se pertencem ao mesmo cadastro.</p>
 {reviews.map(r=><div key={r.label+r.source_reference} className="m02-review"><div><strong>{label(r.label)} · elemento {n(r.source_reference)}</strong><small>{r.reason}</small></div><button disabled={busy||loading} onClick={()=>void open(r)}>Conferir contorno</button></div>)}
 {selected&&<div className="m02-review-detail"><h4>Conferência: {label(selected.label)} · elemento {n(selected.source_reference)}</h4>{loading&&<p role="status">Carregando geometrias…</p>}{error&&<p role="alert">{error}</p>}
 {opts&&<><label>Possíveis cadastros anteriores<select disabled={loading||busy} value={choice} onChange={e=>void choose(e.target.value)}><option value="">Selecione para comparar</option>{opts.candidates.map((c,i)=><option key={c.map_version_id+c.source_reference} value={i}>{c.version_label} · elemento {n(c.source_reference)}{c.source_reference===selected.old_reference&&c.map_version_id===selected.old_version?" (referência sugerida)":""}</option>)}</select></label>
 <p className="m02-muted"><strong style={{color:"#287e72"}}>Atual</strong>{old&&<> · <strong style={{color:"#bf7b2c"}}>Anterior</strong></>} · mesmas coordenadas do desenho</p>
 <MapDrawing sheets={[{label:"Atual",color:"#287e72",features:[opts.feature]},...(old?[{label:"Anterior",color:"#bf7b2c",features:[old]}]:[])]}/>
 <div className="m02-inline"><button disabled={!chosen||!old||loading||busy} className="primary" onClick={()=>{if(confirm("Confirma que corresponde ao cadastro anterior?"))void resolve(selected,"existing",chosen).then(ok=>{if(ok)setSelected(null)});}}>Manter vínculo anterior</button><button disabled={loading||busy} onClick={()=>{if(confirm("Confirma que é um novo cadastro, sem vínculo com um anterior?"))void resolve(selected,"new").then(ok=>{if(ok)setSelected(null)});}}>Cadastrar novo</button><button disabled={loading||busy} onClick={()=>setSelected(null)}>Cancelar</button></div></>}
 </div>}
 </section>
}
