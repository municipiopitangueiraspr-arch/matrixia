import {AcsMapIndicatorSummary,AcsMapNominalSearch} from "./AcsMapIndicators";
import {fetchMapIndicators,indicatorStatus,indicatorGroups,type IndicatorGroup,type LotIndicators} from "@/lib/acsMapIndicators";
import {AcsTerritoryObservation} from "./AcsTerritoryObservation";
import {useAcsGovernance} from "./AcsGovernanceContext";
import {AcsMapVisitEntry} from "./AcsMapVisitEntry";
import type {FamilyJourneyTarget} from "@/lib/acsFieldDrafts";
import {AcsHouseholdPanel} from "./AcsHouseholdPanel";
import {memo,useCallback,useEffect,useMemo,useRef,useState,type RefObject} from "react";
import {prepareAcsMapProjection} from "@/lib/acsMapProjection";
import {clearFieldMapCache,dropFieldMapCache,fetchFieldTerritory,readFieldMapCache,writeFieldMapCache,type FieldSnapshot,type FieldLot} from "@/lib/acsFieldTerritory";
type MapStage="etapa1"|"etapa2"|"reconhecimento"|IndicatorGroup;
const statuses:Record<string,string>={REGISTRADO:"Registro existente",ATRASADO:"Atrasado",NAO_AVALIADO:"Não aferido",PENDENTE:"Pendente",PARCIAL:"Em andamento",CONCLUIDO:"Concluído",NAO_RESIDENCIAL:"Não residencial",REVISAR:"Revisar",REVISAR_CONFLITO:"Revisar possível conflito",RESIDENCIAL_POTENCIAL:"Residencial potencial",USO_MISTO:"Uso misto"};
const label=(s:string)=>statuses[s]||s.replaceAll("_"," ").toLowerCase();
type DragState={x:number;y:number;px:number;py:number;moved:boolean};
const TerritoryShape=memo(function TerritoryShape({id,d,fill,active,building,lot,label,onSelect,drag}:{id:string;d:string;fill:string;active:boolean;building:boolean;lot:string;label:string;onSelect:(lot:string,building?:string)=>void;drag:RefObject<DragState|null>}){
 return <path d={d} fillRule="evenodd" fill={fill} stroke={building?"#435160":active?"#176dc1":"#576571"} strokeWidth={building?1.3:active?3:1} vectorEffect="non-scaling-stroke" role="button" tabIndex={0} aria-label={label} onClick={()=>{if(!drag.current?.moved)onSelect(lot,building?id:undefined)}} onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();onSelect(lot,building?id:undefined)}}}/>;
});
const EMPTY_LOTS:FieldLot[]=[];const EMPTY_INDICATORS:Record<string,LotIndicators>={};const LIST_PAGE=50;
const indicatorStage=(s:MapStage):s is IndicatorGroup=>s in indicatorGroups;
const color=(lot:FieldLot,stage:MapStage,indicators:Record<string,LotIndicators>)=>{if(indicatorStage(stage)){const value=indicatorStatus(indicators[lot.id],stage);return value==="ATRASADO"?"#c74c42":value==="PENDENTE"?"#e99d33":value==="CONCLUIDO"?"#299b68":value==="REGISTRADO"?"#6ca4db":"#c4cbd2";}
return stage==="reconhecimento"?lot.reconhecido?"#299b68":"#c4cbd2":lot.elegibilidade==="NAO_RESIDENCIAL"?"#a4a5af":lot[stage]==="CONCLUIDO"?"#299b68":lot[stage]==="PARCIAL"?"#e99d33":"#c4cbd2";
};
export function AcsRecognitionMap({userId,onStartDraft,onUpdateHousehold,onFamilyJourney,initialSearch=""}:{userId:string;initialSearch?:string;onStartDraft?:(lot:string,building:string,map:string)=>void;onUpdateHousehold?:(household:string,map:string)=>void;onFamilyJourney?:(t:FamilyJourneyTarget)=>void}){
 const can=useAcsGovernance();
 const mapGrant=can("acs.territorio.reconhecer","acs.territorio.consultar");
 const groups:IndicatorGroup[]=mapGrant?[...(can("acs.cadastro.consultar","acs.cadastro.atualizar_domicilio","acs.cadastro.familia_pessoa")?["cadastro" as const]:[]),...(can("acs.visita.consultar","acs.visita.corrigir","acs.visita.registrar","acs.visita.reprogramar")?["visitas" as const]:[]),...(can("acs.visita.consultar","acs.visita.registrar","acs.visita.reprogramar")?["retornos" as const]:[]),...(can("acs.acompanhamento.registrar","acs.acompanhamento.consultar")?["acompanhamentos" as const]:[]),...(can("acs.busca.registrar","acs.busca.consultar")?["buscas" as const]:[])]:[];
 const groupKey=groups.join(",");
 const accessKey=groupKey+"|"+can("acs.visita.consultar","acs.visita.corrigir")+"|"+can("acs.visita.consultar","acs.visita.registrar","acs.visita.reprogramar");
 const [indicatorResult,setIndicatorResult]=useState<{snapshot:FieldSnapshot;key:string;rows:Record<string,LotIndicators>}|null>(null),[indicatorLoading,setIndicatorLoading]=useState(false),[indicatorError,setIndicatorError]=useState("");
 const fieldGrant=can("acs.territorio.reconhecer","acs.territorio.consultar","acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio","acs.cadastro.familia_pessoa","acs.cadastro.movimentar","acs.cadastro.obito","acs.cadastro.consultar","acs.esus.complementar");
 const [mapState,setMapState]=useState<{user:string;snapshot:FieldSnapshot}|null>(null),[stale,setStale]=useState(false),[loading,setLoading]=useState(true),[error,setError]=useState("");
 const snapshot=fieldGrant&&mapState?.user===userId?mapState.snapshot:null;
 const [refresh,setRefresh]=useState(0),[search,setSearch]=useState(initialSearch.slice(0,100)),[stage,setStage]=useState<MapStage>("etapa1"),[filter,setFilter]=useState("ALL");
 const [showBuildings,setShowBuildings]=useState(true),[location,setLocation]=useState<{x:number;y:number}|null>(null),[locationError,setLocationError]=useState(""),[observationNotice,setObservationNotice]=useState("");

 const [selected,setSelected]=useState<string|null>(null),[building,setBuilding]=useState<string|null>(null),[zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0});
 const [listPage,setListPage]=useState(0);
 const drag=useRef<DragState|null>(null),svg=useRef<SVGSVGElement>(null);
 const panFrame=useRef<number|null>(null),pendingPan=useRef<{x:number;y:number}|null>(null),geoGeneration=useRef(0);
 useEffect(()=>{geoGeneration.current++;setLocation(null);setLocationError("");setSelected(null);setBuilding(null);setSearch("");setFilter("ALL");setObservationNotice("");setPan({x:0,y:0});setZoom(1)},[userId]);
 useEffect(()=>()=>{if(panFrame.current!==null)cancelAnimationFrame(panFrame.current)},[]);
 useEffect(()=>{let current=true;const controller=new AbortController();setLoading(true);setError("");setMapState(null);
   clearFieldMapCache(userId);
   if(!fieldGrant){dropFieldMapCache(userId);setLoading(false);setStale(false);setError("Mapa não autorizado para as jornadas atuais.");return()=>controller.abort();}
   const offline=()=>{const cached=readFieldMapCache(userId);if(cached){setMapState({user:userId,snapshot:cached});setStale(true);setError("");}else{setError("Sem conexão e sem mapa autorizado válido nesta sessão.");setStale(false);}setLoading(false);};
   if(!navigator.onLine)offline();
   else void fetchFieldTerritory(controller.signal).then(s=>{if(!current)return;const old=readFieldMapCache(userId);if(old?.context.map_version_id&&old.context.map_version_id!==s.context.map_version_id)setError("Uma nova versão do mapa foi carregada.");
      setMapState({user:userId,snapshot:s});setStale(false);setSelected(previous=>s.lots.some(l=>l.id===previous)?previous:null);setBuilding(null);writeFieldMapCache(userId,s);
   }).catch(e=>{if(!current)return;if(!navigator.onLine)offline();else{dropFieldMapCache(userId);setMapState(null);setStale(false);setError(e.message||"Não foi possível consultar o mapa autorizado.");}}).finally(()=>{if(current)setLoading(false);});
   return()=>{current=false;controller.abort()};
 },[userId,refresh,fieldGrant]);
 useEffect(()=>{const online=()=>setRefresh(r=>r+1);const offline=()=>setRefresh(r=>r+1);window.addEventListener("online",online);window.addEventListener("offline",offline);return()=>{window.removeEventListener("online",online);window.removeEventListener("offline",offline);};},[]);
 // A lease expira também durante a tela offline.
 useEffect(()=>{if(!stale)return;const timer=window.setInterval(()=>{if(!readFieldMapCache(userId)){setMapState(null);setStale(false);setError("A validade do mapa offline expirou. Conecte-se para atualizar.");}},30000);return()=>window.clearInterval(timer)},[stale,userId]);
 const lots=snapshot?.lots||EMPTY_LOTS;
 const lotIds=useMemo(()=>snapshot?.lots.map(l=>l.id)||[],[snapshot]);
 useEffect(()=>{if(indicatorStage(stage)&&(!groups.includes(stage)||stale)){setStage("reconhecimento");setFilter("ALL");}},[stage,groupKey,stale]);
 useEffect(()=>{let live=true;const controller=new AbortController();setIndicatorResult(null);setIndicatorError("");if(!snapshot||stale||!groupKey){setIndicatorLoading(false);return;}
 setIndicatorLoading(true);void fetchMapIndicators(snapshot,controller.signal).then(data=>{if(live)setIndicatorResult({snapshot,key:accessKey,rows:data})}).catch(e=>{if(live){setIndicatorError(e.message);setStage(s=>indicatorStage(s)?"reconhecimento":s);setFilter("ALL")}}).finally(()=>{if(live)setIndicatorLoading(false)});return()=>{live=false;controller.abort()};},[snapshot,stale,accessKey]);
 const indicators=!stale&&indicatorResult?.snapshot===snapshot&&indicatorResult.key===accessKey?indicatorResult.rows:EMPTY_INDICATORS;
 const stageValue=(lot:FieldLot)=>indicatorStage(stage)?indicatorStatus(indicators[lot.id],stage):stage==="reconhecimento"?(lot.reconhecido?"CONCLUIDO":"NAO_AVALIADO"):lot[stage];
 const stageIsOperational=indicatorStage(stage);
 const operationalReady=Boolean(!stale&&indicatorResult?.snapshot===snapshot&&indicatorResult.key===accessKey&&!indicatorLoading&&!indicatorError&&Object.keys(indicators).length===lots.length);
 const shownGroups=useMemo(()=>groups.filter(g=>!stale&&operationalReady&&Object.values(indicators).some(r=>Boolean(r[g]))),[groupKey,stale,operationalReady,indicators]);

 const normalizedSearch=search.trim().normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9]+/g," ").trim();
 const searchIndex=useMemo(()=>new Map(lots.map(l=>[l.id,((l.registry_code||"")+" "+l.tipo+" "+(l.endereco||"")).normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^a-z0-9]+/g," ")])),[lots]);
 const filtered=useMemo(()=>lots.filter(l=>(filter==="ALL"||filter==="NAO_RESIDENCIAL"&&l.elegibilidade===filter||(stageIsOperational||stage==="reconhecimento"||l.elegibilidade!=="NAO_RESIDENCIAL")&&stageValue(l)===filter)&&(!normalizedSearch||normalizedSearch.split(" ").every(token=>searchIndex.get(l.id)?.split(" ").some(word=>word.startsWith(token))))),[lots,filter,stage,stageIsOperational,indicators,normalizedSearch,searchIndex]);
 const chosen=filtered.find(l=>l.id===selected),chosenBuilding=chosen?.edificacoes.find(b=>b.id===building);
 const projection=useMemo(()=>prepareAcsMapProjection(lots.flatMap(l=>[{key:"lot:"+l.id,geometry:l.geometria},...l.edificacoes.map(b=>({key:"building:"+b.id,geometry:b.geometria}))])),[lots]);
 const bounds=projection.bounds;
 const selectId=useCallback((lot:string,building?:string)=>{setObservationNotice("");setSelected(lot);setBuilding(building||null)},[]);
 const select=useCallback((lot:FieldLot)=>selectId(lot.id),[selectId]);
 const counts=useMemo(()=>{const n:Record<string,number>={};for(const l of lots){if(l.elegibilidade==="NAO_RESIDENCIAL")n.NAO_RESIDENCIAL=(n.NAO_RESIDENCIAL||0)+1;if(stageIsOperational||stage==="reconhecimento"||l.elegibilidade!=="NAO_RESIDENCIAL"){const k=stageValue(l);if(k!=="NAO_RESIDENCIAL")n[k]=(n[k]||0)+1;}}return n;},[lots,stage,stageIsOperational,indicators]);
 const count=(value:string)=>counts[value]||0;
 useEffect(()=>setListPage(0),[filter,stage,normalizedSearch,lots]);
 useEffect(()=>{if(selected){const i=filtered.findIndex(l=>l.id===selected);if(i>=0)setListPage(Math.floor(i/LIST_PAGE));}},[selected,filtered]);
 const listPageActual=Math.min(listPage,Math.max(0,Math.ceil(filtered.length/LIST_PAGE)-1));
 const noGeometry=useMemo(()=>filtered.filter(l=>!projection.paths.has("lot:"+l.id)).length,[filtered,projection]);
 const mapShapes=useMemo(()=><>{filtered.map(l=>{const d=projection.paths.get("lot:"+l.id);return d&&<TerritoryShape key={"lot:"+l.id} id={l.id} lot={l.id} building={false} d={d} fill={color(l,stage,indicators)} active={selected===l.id} label={"Lote "+(l.registry_code||"sem código")} onSelect={selectId} drag={drag}/>})}
 {showBuildings&&filtered.flatMap(l=>l.edificacoes.map((b,i)=>{const d=projection.paths.get("building:"+b.id);return d&&<TerritoryShape key={"building:"+b.id} id={b.id} lot={l.id} building d={d} fill={building===b.id?"#0d75b7":"#f4f1e9"} active={building===b.id} label={"Edificação "+(i+1)+" do lote "+(l.registry_code||"sem código")} onSelect={selectId} drag={drag}/>}))}</>,[filtered,projection,stage,indicators,selected,building,showBuildings,selectId]);
 const listItems=useMemo(()=>filtered.slice(listPageActual*LIST_PAGE,(listPageActual+1)*LIST_PAGE).map((l,i)=><li key={l.id}><button type="button" aria-pressed={selected===l.id} onClick={()=>select(l)}>Lote {l.registry_code||"sem código "+(listPageActual*LIST_PAGE+i+1)} · {label(l.elegibilidade)} · {l.edificacoes.length} edificação(ões){stageIsOperational?" · "+label(stageValue(l)):""}{!projection.paths.has("lot:"+l.id)?" · sem geometria":""}</button></li>),[filtered,listPageActual,selected,select,stage,stageIsOperational,indicators,projection]);
 const locationPoint=location?projection.project(location.x,location.y):null;
 return <section className="acs-recognition" aria-label="Reconhecimento da microárea">
  <h1>Minha microárea</h1>
  {snapshot&&<p>{snapshot.context.microarea_code} — {snapshot.context.microarea_name} · {snapshot.context.team_name} · {snapshot.context.establishment_name}</p>}
  <button type="button" disabled={loading} onClick={()=>setRefresh(r=>r+1)}>Atualizar mapa</button>
  {loading&&<p role="status">Conferindo sua atribuição territorial…</p>}
  {error&&<p role="alert">{error}</p>}{observationNotice&&<p role="status">{observationNotice}</p>}
  {stale&&snapshot&&<p role="status">Sem conexão. Mapa de consulta armazenado nesta sessão às {new Date(snapshot.fetchedAt).toLocaleTimeString("pt-BR")}; pode estar desatualizado. Nenhuma gravação disponível.</p>}
  {snapshot&&!snapshot.context.map_version_id&&<p>Não há mapa cartográfico operacional publicado para o município. Procure a gestão territorial; não será usado um mapa de outra área.</p>}
  {snapshot?.context.map_version_id&&<>
   <div className="acs-recognition-controls"><label>Buscar lote <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Código, endereço ou tipo"/></label>
   <label>Etapa <select value={stage} onChange={e=>{setStage(e.target.value as MapStage);setFilter("ALL")}}><option value="reconhecimento">Reconhecimento territorial</option><option value="etapa1">Domicílio e famílias</option><option value="etapa2">Cadastro das pessoas</option>{!stale&&groups.map(g=><option key={g} value={g} disabled={!operationalReady||!shownGroups.includes(g)}>{indicatorGroups[g]}</option>)}</select></label>
   <label>Filtro <select value={filter} onChange={e=>setFilter(e.target.value)}><option value="ALL">Todos</option>{(stageIsOperational?["NAO_AVALIADO","REGISTRADO","PENDENTE","ATRASADO","CONCLUIDO"]:["NAO_AVALIADO","PENDENTE","PARCIAL","CONCLUIDO","NAO_RESIDENCIAL"]).map(k=><option key={k} value={k}>{label(k)}</option>)}</select></label></div>
   {!stale&&mapGrant&&can("acs.cadastro.consultar")&&<AcsMapNominalSearch key={snapshot.context.map_version_id+snapshot.context.assignment_id} map={snapshot.context.map_version_id} allowedLots={lotIds} onPick={(lot,building)=>{setSearch("");setFilter("ALL");setSelected(lot);setBuilding(building||null)}}/>}
   {indicatorLoading&&<p role="status">Conferindo indicadores operacionais autorizados…</p>}{indicatorError&&<p role="alert">{indicatorError} <button onClick={()=>setRefresh(r=>r+1)}>Atualizar indicadores</button></p>}
   <div className="acs-recognition-controls"><label style={{display:"flex",flex:"0 1 auto",alignItems:"center",minHeight:44}}><input type="checkbox" style={{width:20,height:20,minHeight:20,padding:0}} checked={showBuildings} onChange={e=>setShowBuildings(e.target.checked)}/> Exibir edificações</label><button onClick={()=>{setLocationError("");if(!navigator.geolocation){setLocationError("Localização indisponível neste dispositivo.");return;}const g=++geoGeneration.current;navigator.geolocation.getCurrentPosition(p=>{if(g===geoGeneration.current)setLocation({x:p.coords.longitude,y:p.coords.latitude})},()=>{if(g===geoGeneration.current)setLocationError("Não foi possível obter a localização autorizada.")},{timeout:10000});}}>Minha localização</button>{location&&<button onClick={()=>{geoGeneration.current++;setLocation(null)}}>Ocultar localização</button>}{locationError&&<p role="alert">{locationError}</p>}{location&&bounds&&(location.x<bounds.minX||location.x>bounds.maxX||location.y<bounds.minY||location.y>bounds.maxY)&&<p role="status">Sua localização está fora do mapa carregado.</p>}</div><p className="acs-recognition-legend">{stageIsOperational&&!operationalReady?<>Indicadores aguardando atualização autorizada.</>:stageIsOperational?<>Cinza: {count("NAO_AVALIADO")} sem registro · Azul: {count("REGISTRADO")} com registro · Laranja: {count("PENDENTE")} pendentes · Vermelho: {count("ATRASADO")} atrasados · Verde: {count("CONCLUIDO")} encerrados/cumpridos</>:<>Cinza: {count("NAO_AVALIADO")} não aferidos, {count("PENDENTE")} pendentes · Laranja: {count("PARCIAL")} parciais · Verde: {count("CONCLUIDO")} concluídos · Cinza escuro: {count("NAO_RESIDENCIAL")} não residenciais</>}</p>
   <div className="acs-recognition-layout"><div>
   <div className="acs-recognition-controls"><button onClick={()=>setZoom(z=>Math.min(12,z*1.35))}>Aproximar</button><button onClick={()=>setZoom(z=>Math.max(.5,z/1.35))}>Afastar</button><button onClick={()=>{setZoom(1);setPan({x:0,y:0})}}>Área inteira</button><button onClick={()=>setPan(p=>({x:p.x+50,y:p.y}))}>Mover ←</button><button onClick={()=>setPan(p=>({x:p.x-50,y:p.y}))}>Mover →</button><button onClick={()=>setPan(p=>({x:p.x,y:p.y+50}))}>Mover ↑</button><button onClick={()=>setPan(p=>({x:p.x,y:p.y-50}))}>Mover ↓</button></div>
   {bounds?<svg ref={svg} viewBox="0 0 1000 600" aria-label="Mapa de lotes e edificações autorizados" className="acs-recognition-svg"
     onPointerDown={e=>{drag.current={x:e.clientX,y:e.clientY,px:pan.x,py:pan.y,moved:false};}}
     onPointerMove={e=>{const d=drag.current;if(!d)return;const dx=e.clientX-d.x,dy=e.clientY-d.y;if(Math.abs(dx)+Math.abs(dy)>6)d.moved=true;if(d.moved){svg.current?.setPointerCapture(e.pointerId);const rect=svg.current?.getBoundingClientRect();if(rect){pendingPan.current={x:d.px+dx*1000/rect.width,y:d.py+dy*600/rect.height};if(panFrame.current===null)panFrame.current=requestAnimationFrame(()=>{panFrame.current=null;if(pendingPan.current)setPan(pendingPan.current);pendingPan.current=null});}}}}
     onPointerUp={()=>{if(panFrame.current!==null){cancelAnimationFrame(panFrame.current);panFrame.current=null;}if(pendingPan.current){setPan(pendingPan.current);pendingPan.current=null;}if(drag.current?.moved)setTimeout(()=>{drag.current=null},0);else drag.current=null;}} onPointerCancel={()=>{if(panFrame.current!==null){cancelAnimationFrame(panFrame.current);panFrame.current=null;}pendingPan.current=null;drag.current=null;}}>
     <g transform={`translate(${500+pan.x} ${300+pan.y}) scale(${zoom}) translate(-500 -300)`}>
     {mapShapes}
     {locationPoint&&<circle cx={locationPoint.x} cy={locationPoint.y} r={6} fill="#0b78cf" stroke="white" strokeWidth={2}><title>Sua localização (não armazenada)</title></circle>}
     </g></svg>:<p>Não há geometrias publicadas para os lotes atribuídos.</p>}
     <p>{filtered.length} de {lots.length} lote(s) · {noGeometry} sem geometria publicada.</p>
     {filtered.length>LIST_PAGE&&<div className="acs-recognition-controls" aria-label="Página da lista de lotes"><button type="button" disabled={listPageActual===0} onClick={()=>setListPage(p=>Math.max(0,p-1))}>Lotes anteriores</button><span>{listPageActual*LIST_PAGE+1}–{Math.min((listPageActual+1)*LIST_PAGE,filtered.length)} de {filtered.length}</span><button type="button" disabled={(listPageActual+1)*LIST_PAGE>=filtered.length} onClick={()=>setListPage(p=>p+1)}>Próximos lotes</button></div>}
     <ul className="acs-recognition-lots">{listItems}</ul>
   </div><aside className="acs-recognition-detail">{chosen?<><h2>Lote {chosen.registry_code||"sem código"}</h2>{chosen.endereco&&<p>Endereço: {chosen.endereco}</p>}<p>Uso: {label(chosen.tipo)} · {label(chosen.elegibilidade)}</p><p>Etapa 1: {label(chosen.etapa1)} · Etapa 2: {label(chosen.etapa2)}</p>{shownGroups.length>0&&indicators[chosen.id]&&<AcsMapIndicatorSummary groups={shownGroups} row={indicators[chosen.id]}/>}{!stale&&snapshot?.context.map_version_id&&<AcsMapVisitEntry lot={chosen.id} building={chosenBuilding?.id} map={snapshot.context.map_version_id}/>}<h3>{chosen.edificacoes.length} edificação(ões) vinculada(s)</h3>
   {chosen.edificacoes.map((b,i)=><button key={b.id} aria-pressed={building===b.id} onClick={()=>setBuilding(b.id)}>Edificação {i+1} · {label(b.uso)}{!b.geometria?" · sem geometria":""}</button>)}
   {chosenBuilding&&<section><h4>Edificação selecionada</h4><p>{label(chosenBuilding.uso)}</p>{can("acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio","acs.cadastro.familia_pessoa","acs.cadastro.movimentar","acs.cadastro.obito","acs.cadastro.consultar","acs.esus.complementar")&& (onStartDraft||onUpdateHousehold||onFamilyJourney)&&chosenBuilding.uso==="RESIDENCIAL_POTENCIAL"&&snapshot?.context.map_version_id&&!stale?<AcsHouseholdPanel key={chosenBuilding.id} lot={chosen.id} building={chosenBuilding.id} map={snapshot.context.map_version_id} onNew={onStartDraft} onUpdate={onUpdateHousehold} onFamilyJourney={onFamilyJourney} onInventoryConfirmed={()=>setRefresh(r=>r+1)}/>:<p>Domicílios e famílias: {stale?"consultar quando conectado.":"ainda não aferidos no cadastro canônico."}</p>}</section>}
   {!chosen.edificacoes.length&&<p>Nenhuma edificação vinculada ao lote. Não significa que o imóvel esteja vazio.</p>}
   {!stale&&snapshot?.context.map_version_id&&can("acs.territorio.reconhecer","acs.territorio.consultar")&&<AcsTerritoryObservation key={chosen.id} lot={chosen.id} map={snapshot.context.map_version_id} editable={can("acs.territorio.reconhecer")} onSaved={()=>{setObservationNotice("Observação registrada. O mapa foi atualizado com a decisão confirmada pelo servidor.");setRefresh(r=>r+1)}}/>}<p>Reconhecimento não cadastra famílias ou pessoas. Para atualizar moradores, abra uma jornada própria.</p></>:<p>Toque em um lote no mapa ou escolha um item da lista.</p>}</aside></div>
  </>}
 </section>;
}
