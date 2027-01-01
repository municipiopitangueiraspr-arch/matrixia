import {TransactionNotice} from "./TransactionNotice";
import {useEffect,useMemo,useRef,useState,useCallback} from "react";
import {UploadCloud,Layers,History,CheckCircle2,MapPin,RefreshCw,Info,X,Bell,SlidersHorizontal,ChevronLeft,Plus,Map as MapIcon,AlertCircle,Eye,Share2} from "lucide-react";
import type {Org} from "./Structure";
import {orgActive} from "./Structure";
import {parseDxf,type Feature} from "./dxf";
import {MapDrawing,type Sheet,type MapFeature,type MapFocus} from "./MapDrawing";
import {api} from "./api";
import type {JourneyId} from "./AdminJourneys";
import "./map-m02.css";
import {MapReview,type Review} from "./MapReview";
import {MapModal} from "./MapModal";
import {balancedAreas,areaPalette} from "./MapProvisional";
import {MapSearch,elementNumber,featureTitle,featureKey,type MapRecord,type MapPick} from "./MapSearch";
type Layer={id:string;label:string;version:string;version_id?:string;total:number;scopes:string[]};
type Version={id:string;label:string;registered_at:string;source_label:string;digest:string;inventory:Record<string,Record<string,number>>;omissions:Record<string,number>;published_at:string|null};
type Diff={label:string;unchanged:number;added:number;absent:number;changed:number;ambiguous:number;valid:number;invalid:number;oldUnresolved:number;archivalChanged?:boolean};
type Status={current:string|null;selected:string|null;versions:Version[];layers:Layer[];revision:string;comparison:Diff[];catalogue?:MapRecord[]};
type Health={version_id:string;revision:string;microareas:{id:string;display_name:string}[];lots:{lot_id:string;registry_code:string;source_reference:string}[];lot_statuses:Omit<MapRecord,"label">[]};
type Notice={label:string;summary:Partial<Diff>&{initial?:boolean;total?:number};created_at:string};
const names:Record<string,string>={Lotes_Urbanos:"Lotes urbanos",Edificacoes:"Edificações",Perimetro_Urbano_2025:"Perímetro urbano (2025)",Sistema_Viario:"Sistema viário",Rede_Hidrografica:"Rede hidrográfica",Meio_Fio:"Meio-fio",Quadras_Point:"Identificação de quadras",Postes:"Postes",Defpoints:"Defpoints"};
const label=(s:string)=>names[s]??s;
const colors=["#315abe","#09877d","#9460bf","#bc7325","#2189b6","#77839c","#6d6335","#a75b73"];
const layerColors:Record<string,string>={Lotes_Urbanos:"#315abe",Edificacoes:"#647f92",Perimetro_Urbano_2025:"#995c31",Sistema_Viario:"#78838c",Rede_Hidrografica:"#2189b6",Meio_Fio:"#9a8d73",Quadras_Point:"#9460bf",Postes:"#a75b73"};
const colorFor=(l:string,i:number)=>layerColors[l]??colors[i%colors.length];
type Props={dir:{sections:Org[]}|null;layers:Layer[];run:(op:string,data:Record<string,string>,file?:File)=>Promise<boolean>;journey?:JourneyId;refresh?:()=>Promise<unknown>};
function DateLabel({date}:{date:string}){return <>{new Date(date).toLocaleString("pt-BR")}</>}
function Summary({status}: {status:Status}){
  if(!status.comparison.length)return null;
  return <section className="m02-panel"><h3>O que mudou?</h3><p className="m02-muted">A comparação usa a geometria exata, não o identificador do desenho. Contornos alterados precisam de conferência.</p>
    <div className="m02-table-wrap"><table className="m02-table"><thead><tr><th>Camada</th><th>Iguais</th><th>Novos</th><th>Ausentes</th><th>Alterados</th><th>Ambíguos</th><th>Inválidos</th><th>CAD original</th></tr></thead><tbody>{status.comparison.map(x=><tr key={x.label}><th>{label(x.label)}</th><td>{x.unchanged}</td><td>{x.added}</td><td>{x.absent}</td><td>{x.changed}</td><td>{x.ambiguous}</td><td>{x.invalid}</td><td>{x.archivalChanged?"Alterado":"Sem alteração"}</td></tr>)}</tbody></table></div>
    {status.comparison.some(x=>x.oldUnresolved>0)&&<p className="m02-note">Há contornos com identificação pendente. Os vínculos existentes serão preservados. A conferência estará disponível depois da publicação.</p>}
  </section>;
}
function ImportPanel({busy,onUpload}:{busy:boolean;onUpload:(file:File,name:string)=>Promise<boolean>}){
  const [file,setFile]=useState<File>(),[preview,setPreview]=useState<ReturnType<typeof parseDxf>>(),[version,setVersion]=useState(""),[error,setError]=useState(""),[working,setWorking]=useState(false),[selected,setSelected]=useState<string[]>([]);
  const generation=useRef(0);
  const sheets=useMemo(()=>[...preview?.layers??[]].filter(([k,v])=>selected.includes(k)&&v.length).map(([k,v],i)=>({label:label(k),features:v,color:colors[i%colors.length]})),[preview,selected]);
  return <section className="m02-panel m02-import"><h3><UploadCloud size={20}/> Nova versão</h3><p className="m02-muted">O DXF original fica guardado. Importar não altera o mapa publicado.</p>
    <form onSubmit={async e=>{e.preventDefault();if(file&&preview&&await onUpload(file,version)){setFile(undefined);setPreview(undefined);setVersion("");}}}>
      <label className="m02-upload">Selecione o DXF <small>Arquivo textual · até 10 MiB</small><input key={file?"loaded":"empty"} required={!file} type="file" accept=".dxf" disabled={busy||working} onChange={async e=>{const f=e.target.files?.[0],g=++generation.current;setFile(undefined);setPreview(undefined);setError("");if(!f)return;setWorking(true);try{if(f.size>10485760)throw Error("O arquivo deve ter até 10 MiB.");const p=parseDxf(new Uint8Array(await f.arrayBuffer()));if(g!==generation.current)return;setPreview(p);setFile(f);setSelected([...p.layers].filter(([k,v])=>k==="Lotes_Urbanos"&&v.length).map(([k])=>k));}catch(err){if(g===generation.current)setError((err as Error).message);}finally{if(g===generation.current)setWorking(false);}}}/></label>
      {working&&<p role="status">Lendo o desenho…</p>}{error&&<TransactionNotice kind="error" text={error}/>}
      {preview&&file&&<><div className="m02-preview-info"><strong>{file.name}</strong><span>{preview.layers.size} camadas · {preview.points.toLocaleString("pt-BR")} pontos</span></div>
        <details><summary>Ver inventário e prévia</summary><div className="m02-layer-list">{[...preview.layers].map(([k,v])=><label key={k}><input type="checkbox" disabled={!v.length} checked={selected.includes(k)} onChange={e=>setSelected(old=>e.target.checked?[...old,k]:old.filter(x=>x!==k))}/><span>{label(k)}</span><small>{v.length}</small></label>)}</div>
        {sheets.length>0&&<MapDrawing sheets={sheets}/>}<p className="m02-muted">Preenchimentos e elementos CAD não interpretados ficam no original. A validade geométrica será verificada no servidor.</p></details>
        <label>Nome da versão<input required minLength={2} maxLength={120} value={version} onChange={e=>setVersion(e.target.value)} placeholder="Ex.: Mapa municipal 2027"/></label>
        <button type="submit" className="primary" disabled={busy||working}>Importar para conferência</button></>}
    </form></section>
}
type Panel="import"|"history"|"publication"|"review"|"share"|"health"|"notices"|null;
const panelNames:Record<Exclude<Panel,null>,string>={import:"Importar nova versão",history:"Histórico de versões",publication:"Conferir e publicar",review:"Conferir contornos",share:"Compartilhar camadas",health:"Organização das microáreas",notices:"Atualizações do território"};
export function Maps({dir,layers:initialLayers,journey,refresh}:Props){
 const admin=!!dir;
 const [panel,setPanel]=useState<Panel>(journey==="import-map"?"import":journey==="share-map"?"share":null);
 const [status,setStatus]=useState<Status|null>(null),[layers,setLayers]=useState(initialLayers),[version,setVersion]=useState(""),[notices,setNotices]=useState<Notice[]>([]),[health,setHealth]=useState<Health|null>(null),[reviews,setReviews]=useState<Review[]>([]);
 const [layerLoading,setLayerLoading]=useState(false),[busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[message,setMessage]=useState(""),[error,setError]=useState(""),[sheets,setSheets]=useState<Sheet[]>([]);
 const [reviewConfirmed,setReviewConfirmed]=useState(false),[reason,setReason]=useState(""),[areaName,setAreaName]=useState(""),[lot,setLot]=useState(""),[area,setArea]=useState(""),[filter,setFilter]=useState(""),[layerPanel,setLayerPanel]=useState(()=>typeof window==="undefined"||window.innerWidth>850);
 const [selection,setSelection]=useState<MapPick|null>(null),[focus,setFocus]=useState<MapFocus|null>(null),[onlyPending,setOnlyPending]=useState(false),[shareLayer,setShareLayer]=useState("");
 const [shareConfirm,setShareConfirm]=useState<{layer:string;sec:string;name:string;remove:boolean}|null>(null);
 const [proposalOpen,setProposalOpen]=useState(false),[proposalConfirmed,setProposalConfirmed]=useState(false);
 const proposal=useMemo(()=>health&&health.lots.length===health.lot_statuses.length?balancedAreas(health.lots,sheets.find(x=>x.label==="Lotes_Urbanos")?.features??[],health.microareas):[],[health,sheets]);
 const areaColors=useMemo(()=>{const areas=[...(health?.microareas??[])].sort((a,b)=>a.display_name.localeCompare(b.display_name,"pt-BR",{numeric:true})||a.id.localeCompare(b.id));return new Map(areas.map((a,i)=>[a.id,areaPalette[i%areaPalette.length]]));},[health]);
 const areaTones=useMemo(()=>new Map((health?.lot_statuses??[]).flatMap(l=>l.microarea_id&&areaColors.has(l.microarea_id)?[[l.source_reference,areaColors.get(l.microarea_id)!] as const]:[])),[health,areaColors]);
 const detailRef=useRef<HTMLElement>(null);
 const seq=useRef(0),drawSeq=useRef(0),guard=useRef(false),alive=useRef(true),focusSeq=useRef(0);
 const retryMapAction=useRef<(()=>void)|null>(null);
 const selected=status?.versions.find(v=>v.id===status.selected);
 const staged=!!selected&&!selected.published_at&&status?.selected!==status?.current;
 const published=admin?!!status?.current&&status.selected===status.current:true;
 const records=useMemo(()=>{const r=new Map<string,MapRecord>();for(const x of status?.catalogue??[])r.set(featureKey(x.label,x.source_reference),x);for(const x of health?.lot_statuses??[])r.set(featureKey("Lotes_Urbanos",x.source_reference),{label:"Lotes_Urbanos",...x});return r},[status,health]);
 const tones=useMemo(()=>new Map((health?.lot_statuses??[]).map(x=>[x.source_reference,x.microarea_id?"assigned" as const:"pending" as const])),[health]);
 const pendingRefs=useMemo(()=>new Set(health?.lots.map(x=>x.source_reference)??[]),[health]);
 const selectedRecord=selection?records.get(featureKey(selection.label,selection.feature.source)):undefined;
 const activeShare=layers.find(l=>l.id===shareLayer);
 const visibleVersion=admin?selected?.label:layers[0]?.version;
 useEffect(()=>{if(selection&&typeof window!=="undefined"&&window.innerWidth<=850){
   const id=requestAnimationFrame(()=>detailRef.current?.scrollIntoView?.({block:"nearest",behavior:window.matchMedia?.("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"}));return()=>cancelAnimationFrame(id);
 }},[selection]);
 useEffect(()=>{setShareConfirm(null);setProposalOpen(false);setProposalConfirmed(false);},[panel,shareLayer,version]);
 function clearSelection(){setSelection(null);setFocus(null);setLot("");setArea("");}
 async function readGeometry(l:Layer,target?:string){
   const data=await api("geometry",{layer:l.id,...(admin&&target?{version_id:target}:{})});
   if(l.version_id&&data.version_id!==l.version_id)throw Error("O mapa foi atualizado. Consulte a versão atual.");
   return {label:l.label,features:data.features as MapFeature[],color:colorFor(l.label,0)};
 }
 async function load(target?:string){
   const g=++seq.current;setLoading(true);setError("");setSheets([]);setProposalConfirmed(false);++drawSeq.current;setLayerLoading(false);setReviewConfirmed(false);clearSelection();setHealth(null);setNotices([]);setReviews([]);setOnlyPending(false);
   try{
     let next:Layer[]=[],targetId:string|undefined;
     if(admin){
       const [s,r]=await Promise.all([api("map_status",target?{version_id:target}:{}),api("map_review")]);
       if(g!==seq.current||!alive.current)return;
       setStatus(s);next=s.layers;targetId=s.selected??undefined;setLayers(next);setVersion(targetId??"");setReviews(r);
     }else{
       const [ls,n,h]=await Promise.all([api("layers"),api("map_notices"),api("map_health")]);
       if(g!==seq.current||!alive.current)return;
       next=ls;setLayers(ls);setNotices(n);setVersion(ls[0]?.version_id??"");
       if(h&&ls.some((l:Layer)=>l.label==="Lotes_Urbanos"&&l.version_id===h.version_id))setHealth(h);
       else if(h)setError("O mapa foi atualizado. Atualize a consulta para conferir as microáreas.");
     }
     setShareLayer(next.find(l=>l.id===shareLayer&&l.total)?.id??next.find(l=>l.label==="Lotes_Urbanos"&&l.total)?.id??next.find(l=>l.total)?.id??"");
     const primary=next.find(l=>l.label==="Lotes_Urbanos"&&l.total)||next.find(l=>l.total);
     // Always load the most useful layer by default, except in the import-only journey.
     if(primary&&journey!=="import-map"&&primary.version_id){
        const sheet=await readGeometry(primary,targetId);
        if(g===seq.current&&alive.current)setSheets([sheet]);
     }
   }catch(e){if(g===seq.current&&alive.current){setStatus(null);setLayers([]);setHealth(null);setSheets([]);setNotices([]);setReviews([]);setError(e instanceof Error?e.message:"Não foi possível consultar o mapa.");}}
   finally{if(g===seq.current&&alive.current)setLoading(false);}
 }
 useEffect(()=>{alive.current=true;void load();return()=>{alive.current=false;++seq.current;++drawSeq.current;};},[admin]);
 async function action(op:string,fields:Record<string,unknown>,file?:File,target?:string){
   if(guard.current)return false;guard.current=true;retryMapAction.current=null;setBusy(true);setError("");setMessage("");
   try{
     const result=await api(op,fields,file);if(!alive.current)return false;
     setMessage(op==="import"?"Versão guardada para conferência.":op==="map_publish"?"Mapa publicado.":"Alteração confirmada.");
     await load(op==="import"?result.version_id:target);
     if(op==="map_assign"&&onlyPending)setOnlyPending(true);
     if(op==="import")setPanel("publication");else if(op==="map_publish"){setPanel(null);setReason("");}
     if(refresh)try{await refresh();}catch{setError("Alteração confirmada. Não foi possível atualizar a mesa; atualize a consulta.");}
     return true;
   }catch(e){if(alive.current){await load(target);retryMapAction.current=op==="map_assign_batch"?()=>{void action(op,fields,file,target)}:null;setError((e as Error).message||"Não foi possível confirmar. Confira o estado antes de repetir.");}return false;}
   finally{guard.current=false;if(alive.current)setBusy(false);}
 }
 async function toggleLayer(l:Layer){
   if(sheets.some(x=>x.label===l.label)){setSheets(old=>old.filter(x=>x.label!==l.label));if(selection?.label===l.label)clearSelection();return;}
   const g=++drawSeq.current;setError("");setLayerLoading(true);
   try{const sheet=await readGeometry(l,version);if(g!==drawSeq.current||!alive.current)return;setSheets(old=>[...old.filter(x=>x.label!==l.label),{...sheet,color:colorFor(l.label,layers.indexOf(l))}]);}
   catch(e){if(g===drawSeq.current&&alive.current){setSheets([]);clearSelection();setError((e as Error).message);}}
   finally{if(g===drawSeq.current&&alive.current)setLayerLoading(false);}
 }
 const pick=useCallback((name:string,f:MapFeature,index:number)=>{setSelection({label:name,feature:f,index});setFocus(null);const match=health?.lots.find(x=>name==="Lotes_Urbanos"&&x.source_reference===f.source);setLot(match?.lot_id??"");setArea("");},[health]);
 const searchPick=(p:MapPick)=>{pick(p.label,p.feature,p.index);setFocus({label:p.label,source:p.feature.source,index:p.index,nonce:++focusSeq.current});};
 function noticesContent(){return <section className="m02-panel"><h3>Alterações recentes</h3>{notices.length?notices.map(n=><div className="m02-review" key={n.label}><div><strong>{label(n.label)}</strong><small>{n.summary.initial?"Camada compartilhada pela Governança.":(n.summary.added??0)+" novos · "+(n.summary.changed??0)+" alterados · "+(n.summary.absent??0)+" ausentes"}</small></div><small><DateLabel date={n.created_at}/></small></div>):<p>Nenhum aviso de atualização.</p>}</section>}
 function alerts(){return <>{message&&<TransactionNotice kind="success" text={message} onClose={()=>setMessage(old=>old===message?"":old)} className="m02-success"/>}{error&&<TransactionNotice kind="error" text={error} className="m02-error" onRetry={retryMapAction.current??undefined}/>}</>}
 const showMap=journey!=="import-map";
 return <section className="m02 m03" aria-label="Espaço de trabalho cartográfico">
   <div className="m03-header"><div className="m03-heading"><span className="m03-heading-icon"><MapIcon size={23}/></span><div><h2>Base territorial</h2><p>{visibleVersion??"Nenhuma versão publicada"} {staged&&<span className="m03-badge warning">Em conferência</span>}{admin&&published&&<span className="m03-badge success">Publicada</span>}{admin&&selected?.published_at&&!published&&<span className="m03-badge">Histórica</span>}</p></div></div>
   <div className="m03-actions">{admin&&journey!=="share-map"&&<button className="primary" disabled={busy||loading} onClick={()=>setPanel("import")}><UploadCloud size={17}/> Importar nova versão</button>}
     {admin&&<button disabled={busy||loading} onClick={()=>setPanel("history")}><History size={17}/> Histórico</button>}
     {admin&&published&&reviews.length>0&&<button className="m03-attention" disabled={busy||loading} onClick={()=>setPanel("review")}><AlertCircle size={17}/> Conferências <span>{reviews.length}</span></button>}
     {admin&&staged&&<button className="m03-attention" disabled={busy||loading} onClick={()=>setPanel("publication")}>Conferir e publicar</button>}
     {!admin&&notices.length>0&&<button disabled={busy||loading} onClick={()=>setPanel("notices")}><Bell size={17}/> Avisos <span className="m03-badge">{notices.length}</span></button>}
     {health&&<button disabled={busy||loading} onClick={()=>setPanel("health")}><MapPin size={17}/> Microáreas</button>}
     <button className="m03-icon-button" title="Atualizar consulta" aria-label="Atualizar mapa" disabled={busy||loading} onClick={()=>void load(version||undefined)}><RefreshCw size={17}/></button>
   </div></div>
   {!panel&&alerts()}
   {showMap&&<div className="m03-shell">
     <div className="m03-toolrow">
       <button type="button" className={layerPanel?"m03-tool-active":""} aria-expanded={layerPanel} aria-controls="m03-layers" onClick={()=>setLayerPanel(v=>!v)}><Layers size={18}/> Camadas <span className="m03-count">{sheets.length}/{layers.filter(l=>l.total>0).length}</span></button>
       <MapSearch sheets={sheets} records={records} display={label} select={searchPick} filterPending={onlyPending?pendingRefs:undefined}/>
       {health&&<button type="button" className={onlyPending?"m03-tool-active m03-pending":"m03-pending"} aria-pressed={onlyPending} onClick={()=>{setOnlyPending(v=>!v);clearSelection();}}><span className="m03-dot pending"/> {health.lots.length} pendentes</button>}
     </div>
     <div className={"m03-stage"+(layerPanel?" with-layers":"")+(selection?" with-detail":"")}>
       {layerPanel&&<aside className="m03-layer-sidebar" id="m03-layers" aria-label="Camadas do mapa"><div className="m03-sidebar-head"><h3>Camadas disponíveis</h3><button type="button" aria-label="Recolher camadas" className="m03-plain-icon" onClick={()=>setLayerPanel(false)}><ChevronLeft size={18}/></button></div>
       {layers.length===0?<p className="m02-muted">Sem camadas disponíveis.</p>:<div className="m02-layer-list">{layers.map((l,i)=><div className="m02-layer" key={l.id}><label><input type="checkbox" checked={sheets.some(x=>x.label===l.label)} disabled={!l.total||busy||layerLoading||loading} onChange={()=>void toggleLayer(l)}/><i style={{background:colorFor(l.label,i)}}/><span>{label(l.label)}</span><small>{l.total.toLocaleString("pt-BR")}</small></label>
       {admin&&published&&l.total>0&&<button type="button" className="m03-share-link" disabled={busy||loading} onClick={()=>{setShareLayer(l.id);setPanel("share")}}><Share2 size={13}/> {l.scopes.length?l.scopes.length+" secretaria(s)":"Compartilhar"}</button>}</div>)}</div>}
       {health&&<div className="m03-legend"><h4>Microáreas</h4><div><i className="m03-dot pending"/> Aguardando atribuição</div><div><i className="m03-dot assigned"/> Lote atribuído</div>{health.microareas.map(m=><div key={m.id}><i className="m03-dot" style={{background:areaColors.get(m.id)}}/> {m.display_name}</div>)}<div><i className="m03-dot neutral"/> Sem cadastro operacional</div><small>O destaque não modifica o mapa original.</small></div>}
       </aside>}
       <div className="m02-map m03-map">
          {loading?<div className="m03-empty" role="status"><RefreshCw size={30}/><strong>Consultando o território…</strong></div>:sheets.length?<MapDrawing sheets={sheets} workspace onPick={pick} focus={focus} tones={health?tones:undefined} onlyPending={onlyPending} areaTones={health?areaTones:undefined}/>:<div className="m03-empty"><MapPin size={42}/><strong>{layers.length?"Selecione uma camada":"Seu mapa começa aqui"}</strong><p>{layers.length?"Ative as camadas que deseja explorar.":"As camadas disponíveis aparecerão após a importação e publicação do mapa."}</p>{admin&&!layers.length&&journey!=="share-map"&&<button className="primary" onClick={()=>setPanel("import")}><UploadCloud size={17}/> Importar DXF</button>}{layers.length>0&&!layerPanel&&<button onClick={()=>setLayerPanel(true)}>Escolher camadas</button>}</div>}
          {layerLoading&&<p className="m03-loading" role="status">Carregando camada…</p>}
          <div className="m03-map-footer"><span><Info size={14}/> Coordenadas do desenho original · sem georreferenciamento confirmado</span><span>{sheets.length} camada(s) visível(is)</span></div>
       </div>
       {selection&&<aside className="m03-detail" ref={detailRef} aria-label="Ficha do elemento"><div className="m03-sidebar-head"><h3>Ficha do elemento</h3><button type="button" className="m03-plain-icon" aria-label="Fechar ficha do elemento" onClick={clearSelection}><X size={18}/></button></div>
         <div className="m03-detail-title"><span className="m03-detail-icon"><MapPin size={22}/></span><strong>{featureTitle(selection.label,selection.feature,selection.index,label)}</strong><small>{visibleVersion}</small></div>
         {selection.feature.valid===false&&<p className="m03-alert-note">Contorno excluído dos vínculos operacionais; preservado no DXF.</p>}
         {selectedRecord&&<><span className="m03-badge success">Registro territorial vinculado</span>{health&&selection.label==="Lotes_Urbanos"&&<dl><dt>Microárea</dt><dd>{selectedRecord.microarea_name??"Aguardando atribuição"}</dd></dl>}</>}
         {!selectedRecord&&health&&selection.label==="Lotes_Urbanos"&&<p className="m02-muted">Este contorno não tem um cadastro territorial válido nesta versão.</p>}
         {selection.feature.text&&<dl><dt>Identificação no desenho</dt><dd>{selection.feature.text}</dd></dl>}
         <dl><dt>Geometria</dt><dd>{selection.feature.closed?"Contorno fechado":selection.feature.xy.length===2?"Ponto de referência":"Traçado"}</dd></dl>
         {health&&lot&&<form onSubmit={e=>{e.preventDefault();void action("map_assign",{lot,microarea:area,revision:health.revision})}}><label>Microárea<select required value={area} onChange={e=>setArea(e.target.value)}><option value="">Selecionar microárea</option>{health.microareas.map(m=><option key={m.id} value={m.id}>{m.display_name}</option>)}</select></label><button className="primary" type="submit" disabled={busy||!area}>Atribuir lote</button>{!health.microareas.length&&<button type="button" onClick={()=>setPanel("health")}><Plus size={15}/> Criar microárea</button>}</form>}
         {health&&selectedRecord?.microarea_name&&<span className="m03-badge success">Vínculo confirmado</span>}
         <details className="m03-technical"><summary>Dados cartográficos</summary><dl>{selectedRecord&&<><dt>Registro territorial</dt><dd>{selectedRecord.registry_code}</dd></>}<dt>Referência DXF</dt><dd>{selection.feature.ref??"Não informada"}</dd></dl></details>
         <button className="m03-detail-locate" onClick={()=>setFocus({label:selection.label,source:selection.feature.source,index:selection.index,nonce:++focusSeq.current})}><MapPin size={16}/> Centralizar elemento</button>
       </aside>}
     </div>
   </div>}
   {!showMap&&!panel&&<div className="m03-empty"><strong>{selected?.label??"Importação do mapa"}</strong><button className="primary" onClick={()=>setPanel(staged?"publication":"import")}>{staged?"Conferir versão":"Importar nova versão"}</button></div>}
   {panel&&<MapModal key={panel} title={panelNames[panel]} wide={panel==="publication"||panel==="review"||panel==="import"||panel==="health"} busy={busy} close={()=>setPanel(null)}>
     {alerts()}
     {panel==="import"&&admin&&<ImportPanel busy={busy} onUpload={(file,name)=>action("import",{version:name},file)}/>}
     {panel==="history"&&admin&&<section className="m02-panel"><h3>Versões registradas</h3>{!status?.versions.length?<p>Nenhuma versão importada.</p>:<><div className="m03-version-list">{status.versions.map(v=><button key={v.id} type="button" disabled={busy||loading} aria-pressed={v.id===version} onClick={async()=>{await load(v.id);setPanel(!v.published_at?"publication":null)}}><div><strong>{v.label}</strong><small>{v.source_label} · <DateLabel date={v.registered_at}/></small></div><span className={"m03-badge "+(v.id===status.current?"success":!v.published_at?"warning":"")}>{v.id===status.current?"Publicada":v.published_at?"Histórica":"Em conferência"}</span></button>)}</div>{selected&&<details><summary>Inventário: {selected.label}</summary><div className="m02-table-wrap"><table className="m02-table"><thead><tr><th>Camada</th><th>Objetos no DXF</th></tr></thead><tbody>{Object.entries(selected.inventory).map(([k,v])=><tr key={k}><th>{label(k)}</th><td>{Object.values(v).reduce((a,b)=>a+b,0)}</td></tr>)}</tbody></table></div></details>}</>}</section>}
     {panel==="publication"&&admin&&status&&staged&&<><Summary status={status}/><section className="m02-panel"><h3>Publicar versão revisada</h3><p>As camadas já compartilhadas continuam disponíveis para as mesmas secretarias. Camadas novas ficam privadas até serem compartilhadas. Os vínculos existentes não serão removidos.</p><label>Motivo da atualização<input value={reason} maxLength={240} onChange={e=>setReason(e.target.value)} placeholder="Ex.: atualização da base cartográfica"/></label><label className="m02-check"><input type="checkbox" checked={reviewConfirmed} onChange={e=>setReviewConfirmed(e.target.checked)}/> Conferi as diferenças e o compartilhamento existente.</label><button className="primary" disabled={busy||!reviewConfirmed||reason.trim().length<3} onClick={()=>void action("map_publish",{version_id:version,revision:status.revision,reason,confirmed:true},undefined,version)}>Publicar mapa</button></section></>}
     {panel==="publication"&&!staged&&!loading&&<p>A versão já está publicada ou não está disponível para publicação. Consulte o histórico.</p>}
     {panel==="review"&&admin&&published&&<MapReview reviews={reviews} busy={busy} label={label} resolve={(r,mode,c)=>action("map_resolve",{label:r.label,source:r.source_reference,mode,old_reference:c?.source_reference,old_version:c?.map_version_id,confirmed:true,revision:status!.revision},undefined,version)}/>}
     {panel==="share"&&admin&&<section className="m02-panel"><h3>Secretarias autorizadas</h3>{published?<><label>Camada<select value={shareLayer} onChange={e=>setShareLayer(e.target.value)}><option value="">Selecione a camada</option>{layers.filter(l=>l.total>0).map(l=><option key={l.id} value={l.id}>{label(l.label)}</option>)}</select></label>{activeShare&&dir!.sections.filter(orgActive).map(s=><div className="m03-share-row" key={s.code}><span>{s.name}</span><button type="button" disabled={busy} onClick={()=>setShareConfirm({layer:activeShare.id,sec:s.code,name:s.name,remove:activeShare.scopes.includes(s.code)})}>{activeShare.scopes.includes(s.code)?"Retirar":"Compartilhar"}</button></div>)}{shareConfirm&&shareConfirm.layer===activeShare?.id&&<section role="group" aria-label="Confirmação de compartilhamento" className="m02-panel"><p><strong>{shareConfirm.remove?"Retirar acesso de ":"Compartilhar camada com "}{shareConfirm.name}?</strong></p><p>A camada original permanece inalterada.</p><button type="button" disabled={busy} onClick={()=>setShareConfirm(null)}>Cancelar</button><button type="button" className="primary" disabled={busy} onClick={()=>{const c=shareConfirm;setShareConfirm(null);void action(c.remove?"unshare":"share",{layer:c.layer,sec:c.sec},undefined,version)}}>{shareConfirm.remove?"Confirmar retirada":"Confirmar compartilhamento"}</button></section>}</>:<p>Selecione uma versão publicada antes de compartilhar.</p>}</section>}
     {panel==="notices"&&!admin&&noticesContent()}
     {panel==="health"&&health&&<section className="m02-panel"><h3>Organização das microáreas</h3><p className="m02-muted">{health.lots.length} lotes aguardam atribuição, {health.lot_statuses.length-health.lots.length} atribuídos.</p>{proposal.length>0&&<section className="m02-panel"><h3>Divisão provisória por proximidade</h3><p>Distribui lotes ainda sem vínculo em faixas geográficas de quantidade semelhante. Não estima moradores nem altera o DXF. Confira a proposta antes da gravação.</p><button type="button" disabled={busy||loading} onClick={()=>{setProposalOpen(v=>!v);setProposalConfirmed(false)}}>{proposalOpen?"Recolher proposta":"Sugerir divisão provisória"}</button>{proposalOpen&&<><div className="m03-legend">{proposal.map(g=><div key={g.area.id}><i className="m03-dot" style={{background:g.color}}/>{g.area.display_name}: {g.entries.length} lotes</div>)}</div><MapDrawing sheets={proposal.map(g=>({label:g.area.display_name,color:g.color,features:g.entries.map(e=>e.feature)}))}/><label className="m02-check"><input type="checkbox" checked={proposalConfirmed} onChange={e=>setProposalConfirmed(e.target.checked)}/> Conferi a divisão provisória e confirmo os vínculos.</label><button type="button" className="primary" disabled={busy||loading||!proposalConfirmed} onClick={()=>{const assignments=proposal.flatMap(g=>g.entries.map(e=>({lot:e.lot.lot_id,microarea:g.area.id})));setProposalOpen(false);setProposalConfirmed(false);void action("map_assign_batch",{assignments,revision:health.revision,confirmed:true})}}>Aplicar divisão provisória</button></>}</section>}<form className="m02-inline" onSubmit={e=>{e.preventDefault();void action("map_microarea",{name:areaName}).then(ok=>ok&&setAreaName(""))}}><label>Nova microárea<input required minLength={2} maxLength={100} value={areaName} onChange={e=>setAreaName(e.target.value)} placeholder="Ex.: Microárea Centro"/></label><button disabled={busy}>Cadastrar</button></form>
     {health.lots.length>0&&<form onSubmit={e=>{e.preventDefault();void action("map_assign",{lot,microarea:area,revision:health.revision})}}><label>Buscar lote pelo número ou registro<input type="search" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Nº do elemento ou registro"/></label><label>Lote pendente<select required value={lot} onChange={e=>setLot(e.target.value)}><option value="">Selecione o lote</option>{health.lots.filter(x=>x.lot_id===lot||String(Number(x.source_reference.split(":").at(-1))+1).includes(filter)||x.registry_code.toLowerCase().includes(filter.toLowerCase())).map(x=><option value={x.lot_id} key={x.lot_id}>Lote · elemento {Number(x.source_reference.split(":").at(-1))+1}</option>)}</select></label><label>Microárea<select value={area} required onChange={e=>setArea(e.target.value)}><option value="">Selecione a microárea</option>{health.microareas.map(m=><option key={m.id} value={m.id}>{m.display_name}</option>)}</select></label><button className="primary" type="submit" disabled={busy||!lot||!area}>Atribuir lote</button></form>}</section>}
   </MapModal>}
 </section>;
}
