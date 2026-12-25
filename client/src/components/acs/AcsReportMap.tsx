import {useEffect,useMemo,useState} from "react";
import {prepareAcsMapProjection} from "@/lib/acsMapProjection";
import {reportMap,type ReportFilters,type ReportMapLot} from "@/lib/acsReports";
const status:Record<string,string>={NAO_AVALIADO:"Não aferido",PENDENTE:"Pendente",PARCIAL:"Parcial",CONCLUIDO:"Concluído",NAO_RESIDENCIAL:"Não residencial"};
const hues:Record<string,string>={NAO_AVALIADO:"#c4cbd2",PENDENTE:"#c4cbd2",PARCIAL:"#e99d33",CONCLUIDO:"#299b68",NAO_RESIDENCIAL:"#a4a5af"};
const EMPTY_LOTS:ReportMapLot[]=[];const LIST_PAGE=50;
export function AcsReportMap({manage,area,filters}:{manage:boolean;area:string|null;filters:ReportFilters}){
 const contextKey=JSON.stringify([manage,area,filters.unit,filters.team,filters.professional]);
 const [dataState,setDataState]=useState<{key:string;data:{lots:ReportMapLot[];published:boolean}}|null>(null),[error,setError]=useState(""),[loading,setLoading]=useState(true),[refresh,setRefresh]=useState(0),[stage,setStage]=useState<"etapa1"|"etapa2">("etapa1"),[filter,setFilter]=useState("ALL"),[view,setView]=useState<"map"|"list">("map"),[selected,setSelected]=useState<string|null>(null),[zoom,setZoom]=useState(1),[pan,setPan]=useState({x:0,y:0});
 const data=dataState?.key===contextKey?dataState.data:null;
 const [listPage,setListPage]=useState(0);
 useEffect(()=>{let alive=true;const controller=new AbortController();setLoading(true);setDataState(null);setError("");setSelected(null);reportMap(manage,area,filters,controller.signal).then(x=>{if(alive)setDataState({key:contextKey,data:x})}).catch(()=>{if(alive)setError("Não foi possível consultar o mapa de cobertura. Verifique a autorização e atualize a consulta.")}).finally(()=>{if(alive)setLoading(false)});return()=>{alive=false;controller.abort()}},[manage,area,filters.unit,filters.team,filters.professional,refresh]);
 const lots=data?.lots??EMPTY_LOTS;
 const condition=(l:ReportMapLot)=>l.eligibility==="NAO_RESIDENCIAL"?"NAO_RESIDENCIAL":l[stage];
 const filtered=useMemo(()=>lots.filter(l=>filter==="ALL"||condition(l)===filter),[lots,filter,stage]);
 const chosen=filtered.find(l=>l.id===selected);
 const projection=useMemo(()=>prepareAcsMapProjection(lots.map(l=>({key:l.id,geometry:l.geometry})),950,550),[lots]);
 const bounds=projection.bounds;
 const counts=useMemo(()=>{const counts:Record<string,number>={};for(const l of lots){const k=condition(l);counts[k]=(counts[k]||0)+1;}return counts},[lots,stage]);
 const noGeometry=useMemo(()=>filtered.filter(l=>!projection.paths.has(l.id)).length,[filtered,projection]);
 useEffect(()=>setListPage(0),[filtered]);
 useEffect(()=>{if(selected){const i=filtered.findIndex(l=>l.id===selected);if(i>=0)setListPage(Math.floor(i/LIST_PAGE));}},[selected,filtered]);
 const pageActual=Math.min(listPage,Math.max(0,Math.ceil(filtered.length/LIST_PAGE)-1));
 const shapes=useMemo(()=>filtered.map(l=>{const d=projection.paths.get(l.id);return d&&<path key={l.id} d={d} fillRule="evenodd" fill={hues[condition(l)]??hues.NAO_AVALIADO} stroke={selected===l.id?"#176dc1":"#576571"} strokeWidth={selected===l.id?3:1} vectorEffect="non-scaling-stroke" role="button" tabIndex={0} aria-label={"Lote "+(l.registry_code??"sem código")+": "+(status[condition(l)]??"A revisar")} onClick={()=>setSelected(l.id)} onKeyDown={e=>{if(e.key===" "||e.key==="Enter"){e.preventDefault();setSelected(l.id)}}}/>}),[filtered,projection,stage,selected]);
 return <section aria-label="Relatório de cobertura geográfica" className="acs-recognition">
 <h3>Cobertura geográfica e pendências cadastrais</h3><p>Posição atual dos lotes vinculados. O período e os filtros de contato não alteram esta visualização. Não mostra nomes, condições de saúde ou eventos individuais.</p>
 <button type="button" disabled={loading} onClick={()=>setRefresh(x=>x+1)}>Atualizar cobertura</button>
 {loading&&<p role="status">Consultando os lotes autorizados...</p>}{error&&<p role="alert">{error}</p>}
 {data&&!data.published&&<p>Não existe uma versão cartográfica publicada para esta consulta.</p>}
 {data?.published&&<>
 <div className="acs-recognition-controls"><label>Etapa de cadastro<select value={stage} onChange={e=>{setStage(e.target.value as typeof stage);setSelected(null)}}><option value="etapa1">Domicílios e famílias</option><option value="etapa2">Pessoas</option></select></label><label>Situação<select value={filter} onChange={e=>{setFilter(e.target.value);setSelected(null)}}><option value="ALL">Todas</option>{Object.entries(status).map(([code,label])=><option key={code} value={code}>{label}</option>)}</select></label><button aria-pressed={view==="map"} onClick={()=>setView("map")}>Mapa</button><button aria-pressed={view==="list"} onClick={()=>setView("list")}>Lista</button></div>
 <div className="acs-recognition-legend">{Object.entries(status).map(([code,label])=><span key={code} style={{display:"inline-block",marginRight:12}}><span aria-hidden="true" style={{display:"inline-block",width:12,height:12,backgroundColor:hues[code],marginRight:5}}/>{label}: {counts[code]||0}</span>)}</div>
 <p>{filtered.length} lote(s) de {lots.length} · {noGeometry} sem geometria publicada.</p>
 {view==="map"&&bounds&&<><div className="acs-recognition-controls"><button onClick={()=>setZoom(x=>Math.min(12,x*1.4))}>Aproximar</button><button onClick={()=>setZoom(x=>Math.max(.5,x/1.4))}>Afastar</button><button onClick={()=>{setZoom(1);setPan({x:0,y:0})}}>Área inteira</button><button onClick={()=>setPan(x=>({...x,x:x.x+80}))}>Mover ←</button><button onClick={()=>setPan(x=>({...x,x:x.x-80}))}>Mover →</button><button onClick={()=>setPan(x=>({...x,y:x.y+80}))}>Mover ↑</button><button onClick={()=>setPan(x=>({...x,y:x.y-80}))}>Mover ↓</button></div>
 <svg viewBox="0 0 1000 600" className="acs-recognition-svg" aria-label="Mapa não nominal dos lotes e etapas cadastradas" style={{width:"100%",maxHeight:520}}><g transform={`translate(${500+pan.x} ${300+pan.y}) scale(${zoom}) translate(-500 -300)`}>{shapes}</g></svg></>}
 {view==="map"&&!bounds&&<p>Sem geometrias publicadas. Consulte a lista de lotes.</p>}
 {view==="list"&&<div style={{maxHeight:440,overflow:"auto"}}><table><thead><tr><th>Lote</th><th>Microárea</th><th>Situação</th><th>Geometria</th></tr></thead><tbody>{filtered.slice(pageActual*LIST_PAGE,(pageActual+1)*LIST_PAGE).map(l=><tr key={l.id}><td><button onClick={()=>setSelected(l.id)}>{l.registry_code??"Sem código"}</button></td><td>{l.microarea}</td><td>{status[condition(l)]??"A revisar"}</td><td>{projection.paths.has(l.id)?"Disponível":"Não publicada"}</td></tr>)}</tbody></table>{filtered.length>LIST_PAGE&&<div className="acs-recognition-controls"><button disabled={pageActual===0} onClick={()=>setListPage(p=>Math.max(0,p-1))}>Lotes anteriores</button><span>{pageActual*LIST_PAGE+1}–{Math.min((pageActual+1)*LIST_PAGE,filtered.length)} de {filtered.length}</span><button disabled={(pageActual+1)*LIST_PAGE>=filtered.length} onClick={()=>setListPage(p=>p+1)}>Próximos lotes</button></div>}</div>}
 {chosen&&<p role="status">Lote {chosen.registry_code??"sem código"} · Microárea {chosen.microarea} · {status[condition(chosen)]??"A revisar"}</p>}
 {!filtered.length&&<p>Nenhum lote para estes filtros.</p>}
 </>}
 </section>;
}
