import {useAcsGovernance} from "./AcsGovernanceContext";
import {AcsContactHub} from "./AcsContactPanel";
import type {FamilyJourneyTarget} from "@/lib/acsFieldDrafts";
import {AcsHouseholdPanel} from "./AcsHouseholdPanel";
import {useEffect,useMemo,useRef,useState} from "react";
import {clearFieldMapCache,dropFieldMapCache,fetchFieldTerritory,readFieldMapCache,writeFieldMapCache,type FieldSnapshot,type FieldLot,type Geometry} from "@/lib/acsFieldTerritory";
const statuses:Record<string,string>={NAO_AVALIADO:"Não aferido",PENDENTE:"Pendente",PARCIAL:"Em andamento",CONCLUIDO:"Concluído",NAO_RESIDENCIAL:"Não residencial",REVISAR:"Revisar",REVISAR_CONFLITO:"Revisar possível conflito",RESIDENCIAL_POTENCIAL:"Residencial potencial",USO_MISTO:"Uso misto"};
const label=(s:string)=>statuses[s]||s.replaceAll("_"," ").toLowerCase();
const points=(g:Geometry|null):number[][]=>g?.type==="Polygon"?g.coordinates.flat().filter(p=>p.length>=2&&p.every(Number.isFinite)):[];
const color=(lot:FieldLot,stage:"etapa1"|"etapa2")=>lot.elegibilidade==="NAO_RESIDENCIAL"?"#a4a5af":lot[stage]==="CONCLUIDO"?"#299b68":lot[stage]==="PARCIAL"?"#e99d33":"#c4cbd2";
export function AcsRecognitionMap({userId,onStartDraft,onUpdateHousehold,onFamilyJourney}:{userId:string;onStartDraft?:(lot:string,building:string,map:string)=>void;onUpdateHousehold?:(household:string,map:string)=>void;onFamilyJourney?:(t:FamilyJourneyTarget)=>void}){
 const can=useAcsGovernance();
 const [snapshot,setSnapshot]=useState<FieldSnapshot|null>(null),[stale,setStale]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const [refresh,setRefresh]=useState(0),[search,setSearch]=useState(""),[stage,setStage]=useState<"etapa1"|"etapa2">("etapa1"),[filter,setFilter]=useState("ALL");
 const [selected,setSelected]=useState<string|null>(null),[building,setBuilding]=useState<string|null>(null),[zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0});
 const drag=useRef<{x:number;y:number;px:number;py:number;moved:boolean}|null>(null),svg=useRef<SVGSVGElement>(null);
 useEffect(()=>{let current=true;setLoading(true);setError("");setSnapshot(null);
   clearFieldMapCache(userId);
   const offline=()=>{const cached=readFieldMapCache(userId);if(cached){setSnapshot(cached);setStale(true);setError("");}else{setError("Sem conexão e sem mapa autorizado válido nesta sessão.");setStale(false);}setLoading(false);};
   if(!navigator.onLine)offline();
   else void fetchFieldTerritory().then(s=>{if(!current)return;const old=readFieldMapCache(userId);if(old?.context.map_version_id&&old.context.map_version_id!==s.context.map_version_id)setError("Uma nova versão do mapa foi carregada.");
      setSnapshot(s);setStale(false);setSelected(previous=>s.lots.some(l=>l.id===previous)?previous:null);setBuilding(null);writeFieldMapCache(userId,s);
   }).catch(e=>{if(!current)return;if(!navigator.onLine)offline();else{dropFieldMapCache(userId);setSnapshot(null);setStale(false);setError(e.message||"Não foi possível consultar o mapa autorizado.");}}).finally(()=>{if(current)setLoading(false);});
   return()=>{current=false};
 },[userId,refresh]);
 useEffect(()=>{const online=()=>setRefresh(r=>r+1);const offline=()=>setRefresh(r=>r+1);window.addEventListener("online",online);window.addEventListener("offline",offline);return()=>{window.removeEventListener("online",online);window.removeEventListener("offline",offline);};},[]);
 // A lease expira também durante a tela offline.
 useEffect(()=>{if(!stale)return;const timer=window.setInterval(()=>{if(!readFieldMapCache(userId)){setSnapshot(null);setStale(false);setError("A validade do mapa offline expirou. Conecte-se para atualizar.");}},30000);return()=>window.clearInterval(timer)},[stale,userId]);
 const lots=snapshot?.lots||[];
 const filtered=lots.filter(l=>(filter==="ALL"||filter==="NAO_RESIDENCIAL"&&l.elegibilidade===filter||l.elegibilidade!=="NAO_RESIDENCIAL"&&l[stage]===filter)&&(!search.trim()||(`${l.registry_code||""} ${l.tipo}`).toLowerCase().includes(search.toLowerCase().trim())));
 const chosen=filtered.find(l=>l.id===selected),chosenBuilding=chosen?.edificacoes.find(b=>b.id===building);
 const bounds=useMemo(()=>{let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
   for(const l of lots)for(const g of [l.geometria,...l.edificacoes.map(b=>b.geometria)])for(const [x,y] of points(g)){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}
   return Number.isFinite(minX)?{minX,maxX,minY,maxY}:null;
 },[lots]);
 const cosine=bounds?Math.max(0.1,Math.cos((bounds.minY+bounds.maxY)/2*Math.PI/180)):1;
 const scale=bounds?Math.min(930/(Math.max(bounds.maxX-bounds.minX,0.000001)*cosine),560/Math.max(bounds.maxY-bounds.minY,0.000001)):1;
 const center=bounds?{x:(bounds.minX+bounds.maxX)/2,y:(bounds.minY+bounds.maxY)/2}:{x:0,y:0};
 const path=(g:Geometry|null)=>!g||g.type!=="Polygon"?"":g.coordinates.map(r=>r.filter(p=>p.length>=2&&p.every(Number.isFinite)).map(([x,y],i)=>`${i?"L":"M"} ${500+(x-center.x)*scale*cosine} ${300-(y-center.y)*scale}`).join(" ")+" Z").join(" ");
 const select=(lot:FieldLot)=>{setSelected(lot.id);setBuilding(null)};
 const count=(value:string)=>lots.filter(l=>value==="NAO_RESIDENCIAL"?l.elegibilidade===value:l.elegibilidade!=="NAO_RESIDENCIAL"&&l[stage]===value).length;
 return <section className="acs-recognition" aria-label="Reconhecimento da microárea">
  <h1>Minha microárea</h1>
  {snapshot&&<p>{snapshot.context.microarea_code} — {snapshot.context.microarea_name} · {snapshot.context.team_name} · {snapshot.context.establishment_name}</p>}
  <button type="button" disabled={loading} onClick={()=>setRefresh(r=>r+1)}>Atualizar mapa</button>
  {loading&&<p role="status">Conferindo sua atribuição territorial…</p>}
  {error&&<p role="alert">{error}</p>}
  {stale&&snapshot&&<p role="status">Sem conexão. Mapa de consulta armazenado nesta sessão às {new Date(snapshot.fetchedAt).toLocaleTimeString("pt-BR")}; pode estar desatualizado. Nenhuma gravação disponível.</p>}
  {snapshot&&!snapshot.context.map_version_id&&<p>Não há mapa cartográfico operacional publicado para o município. Procure a gestão territorial; não será usado um mapa de outra área.</p>}
  {snapshot?.context.map_version_id&&<>
   <div className="acs-recognition-controls"><label>Buscar lote <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Código ou tipo"/></label>
   <label>Etapa <select value={stage} onChange={e=>setStage(e.target.value as "etapa1"|"etapa2")}><option value="etapa1">Domicílio e famílias</option><option value="etapa2">Cadastro das pessoas</option></select></label>
   <label>Filtro <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="ALL">Todos</option>{["NAO_AVALIADO","PENDENTE","PARCIAL","CONCLUIDO","NAO_RESIDENCIAL"].map(k=><option key={k} value={k}>{label(k)}</option>)}</select></label></div>
   <p className="acs-recognition-legend">Cinza: {count("NAO_AVALIADO")} não aferidos, {count("PENDENTE")} pendentes · Laranja: {count("PARCIAL")} parciais · Verde: {count("CONCLUIDO")} concluídos · Cinza escuro: {count("NAO_RESIDENCIAL")} não residenciais</p>
   <div className="acs-recognition-layout"><div>
   <div className="acs-recognition-controls"><button onClick={()=>setZoom(z=>Math.min(12,z*1.35))}>Aproximar</button><button onClick={()=>setZoom(z=>Math.max(.5,z/1.35))}>Afastar</button><button onClick={()=>{setZoom(1);setPan({x:0,y:0})}}>Área inteira</button><button onClick={()=>setPan(p=>({x:p.x+50,y:p.y}))}>Mover ←</button><button onClick={()=>setPan(p=>({x:p.x-50,y:p.y}))}>Mover →</button><button onClick={()=>setPan(p=>({x:p.x,y:p.y+50}))}>Mover ↑</button><button onClick={()=>setPan(p=>({x:p.x,y:p.y-50}))}>Mover ↓</button></div>
   {bounds?<svg ref={svg} viewBox="0 0 1000 600" aria-label="Mapa de lotes e edificações autorizados" className="acs-recognition-svg"
     onPointerDown={e=>{drag.current={x:e.clientX,y:e.clientY,px:pan.x,py:pan.y,moved:false};}}
     onPointerMove={e=>{const d=drag.current;if(!d)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.abs(dx)+Math.abs(dy)>6)d.moved=true;if(d.moved){svg.current?.setPointerCapture(e.pointerId);const rect=svg.current?.getBoundingClientRect();if(rect)setPan({x:d.px+dx*1000/rect.width,y:d.py+dy*600/rect.height});}}}
     onPointerUp={()=>{if(drag.current?.moved)setTimeout(()=>{drag.current=null},0);else drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}>
     <g transform={`translate(${500+pan.x} ${300+pan.y}) scale(${zoom}) translate(-500 -300)`}>
     {filtered.map(l=>l.geometria&&<path key={l.id} d={path(l.geometria)} fill={color(l,stage)} stroke={selected===l.id?"#176dc1":"#576571"} strokeWidth={selected===l.id?3:1} vectorEffect="non-scaling-stroke" role="button" tabIndex={0} aria-label={`Lote ${l.registry_code||"sem código"}`} onClick={()=>{if(!drag.current?.moved)select(l)}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select(l)}}}/>)}
     {filtered.flatMap(l=>l.edificacoes.map((b,i)=>b.geometria&&<path key={b.id} d={path(b.geometria)} fill={building===b.id?"#0d75b7":"#f4f1e9"} stroke="#435160" strokeWidth={1.3} vectorEffect="non-scaling-stroke" role="button" tabIndex={0} aria-label={`Edificação ${i+1} do lote ${l.registry_code||"sem código"}`} onClick={()=>{if(!drag.current?.moved){select(l);setBuilding(b.id)}}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select(l);setBuilding(b.id)}}}/>))}
     </g></svg>:<p>Não há geometrias publicadas para os lotes atribuídos.</p>}
     <p>{filtered.length} de {lots.length} lote(s) · {filtered.filter(l=>!l.geometria).length} sem geometria publicada.</p>
     <ul className="acs-recognition-lots">{filtered.map((l,i)=><li key={l.id}><button type="button" aria-pressed={selected===l.id} onClick={()=>select(l)}>Lote {l.registry_code||`sem código ${i+1}`} · {label(l.elegibilidade)} · {l.edificacoes.length} edificação(ões){!l.geometria?" · sem geometria":""}</button></li>)}</ul>
   </div><aside className="acs-recognition-detail">{chosen?<><h2>Lote {chosen.registry_code||"sem código"}</h2><p>Uso: {label(chosen.tipo)} · {label(chosen.elegibilidade)}</p><p>Etapa 1: {label(chosen.etapa1)} · Etapa 2: {label(chosen.etapa2)}</p>
   {!stale&&can("acs.visita.agendar","acs.visita.registrar","acs.visita.consultar","acs.visita.corrigir")&&<AcsContactHub subject={{kind:"LOTE",id:chosen.id,label:chosen.registry_code??"Lote"}}/>}<h3>{chosen.edificacoes.length} edificação(ões) vinculada(s)</h3>
   {chosen.edificacoes.map((b,i)=><button key={b.id} aria-pressed={building===b.id} onClick={()=>setBuilding(b.id)}>Edificação {i+1} · {label(b.uso)}{!b.geometria?" · sem geometria":""}</button>)}
   {chosenBuilding&&<section><h4>Edificação selecionada</h4><p>{label(chosenBuilding.uso)}</p>{can("acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio","acs.cadastro.familia_pessoa","acs.cadastro.movimentar","acs.cadastro.obito","acs.cadastro.consultar","acs.esus.complementar")&& (onStartDraft||onUpdateHousehold||onFamilyJourney)&&chosenBuilding.uso==="RESIDENCIAL_POTENCIAL"&&snapshot?.context.map_version_id&&!stale?<AcsHouseholdPanel key={chosenBuilding.id} lot={chosen.id} building={chosenBuilding.id} map={snapshot.context.map_version_id} onNew={onStartDraft} onUpdate={onUpdateHousehold} onFamilyJourney={onFamilyJourney} onInventoryConfirmed={()=>setRefresh(r=>r+1)}/>:<p>Domicílios e famílias: {stale?"consultar quando conectado.":"ainda não aferidos no cadastro canônico."}</p>}</section>}
   {!chosen.edificacoes.length&&<p>Nenhuma edificação vinculada ao lote. Não significa que o imóvel esteja vazio.</p>}
   <p>Reconhecer o território não grava dados. Para cadastrar ou atualizar, abra uma jornada própria.</p></>:<p>Toque em um lote no mapa ou escolha um item da lista.</p>}</aside></div>
  </>}
 </section>;
}
