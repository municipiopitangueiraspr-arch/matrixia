import {useEffect,useMemo,useRef,useState} from "react";
import {UploadCloud,Layers,History,CheckCircle2,MapPin,RefreshCw,Info} from "lucide-react";
import type {Org} from "./Structure";
import {orgActive} from "./Structure";
import {parseDxf,type Feature} from "./dxf";
import {MapDrawing,type Sheet} from "./MapDrawing";
import {api} from "./api";
import type {JourneyId} from "./AdminJourneys";
import "./map-m02.css";
import {MapReview,type Review} from "./MapReview";
type Layer={id:string;label:string;version:string;total:number;scopes:string[]};
type Version={id:string;label:string;registered_at:string;source_label:string;digest:string;inventory:Record<string,Record<string,number>>;omissions:Record<string,number>;published_at:string|null};
type Diff={label:string;unchanged:number;added:number;absent:number;changed:number;ambiguous:number;valid:number;invalid:number;oldUnresolved:number;archivalChanged?:boolean};
type Status={current:string|null;selected:string|null;versions:Version[];layers:Layer[];revision:string;comparison:Diff[]};
type Health={revision:string;microareas:{id:string;display_name:string}[];lots:{lot_id:string;registry_code:string;source_reference:string}[]};
type Notice={label:string;summary:Partial<Diff>&{initial?:boolean;total?:number};created_at:string};
const names:Record<string,string>={Lotes_Urbanos:"Lotes urbanos",Edificacoes:"Edificações",Perimetro_Urbano_2025:"Perímetro urbano (2025)",Sistema_Viario:"Sistema viário",Rede_Hidrografica:"Rede hidrográfica",Meio_Fio:"Meio-fio",Quadras_Point:"Identificação de quadras",Postes:"Postes",Defpoints:"Defpoints"};
const label=(s:string)=>names[s]??s;
const colors=["#315abe","#09877d","#9460bf","#bc7325","#2189b6","#77839c","#6d6335","#a75b73"];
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
      {working&&<p role="status">Lendo o desenho…</p>}{error&&<p role="alert">{error}</p>}
      {preview&&file&&<><div className="m02-preview-info"><strong>{file.name}</strong><span>{preview.layers.size} camadas · {preview.points.toLocaleString("pt-BR")} pontos</span></div>
        <details><summary>Ver inventário e prévia</summary><div className="m02-layer-list">{[...preview.layers].map(([k,v])=><label key={k}><input type="checkbox" disabled={!v.length} checked={selected.includes(k)} onChange={e=>setSelected(old=>e.target.checked?[...old,k]:old.filter(x=>x!==k))}/><span>{label(k)}</span><small>{v.length}</small></label>)}</div>
        {sheets.length>0&&<MapDrawing sheets={sheets}/>}<p className="m02-muted">Preenchimentos e elementos CAD não interpretados ficam no original. A validade geométrica será verificada no servidor.</p></details>
        <label>Nome da versão<input required minLength={2} maxLength={120} value={version} onChange={e=>setVersion(e.target.value)} placeholder="Ex.: Mapa municipal 2027"/></label>
        <button type="submit" className="primary" disabled={busy||working}>Importar para conferência</button></>}
    </form></section>
}
export function Maps({dir,layers:initialLayers,journey,refresh}:Props){
  const admin=!!dir;
  const [showImport,setShowImport]=useState(journey==="import-map");
  const [status,setStatus]=useState<Status|null>(null),[layers,setLayers]=useState(initialLayers),[version,setVersion]=useState(""),[notices,setNotices]=useState<Notice[]>([]),[health,setHealth]=useState<Health|null>(null),[reviews,setReviews]=useState<Review[]>([]);
  const [layerLoading,setLayerLoading]=useState(false);
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[message,setMessage]=useState(""),[error,setError]=useState(""),[sheets,setSheets]=useState<Sheet[]>([]),[reviewConfirmed,setReviewConfirmed]=useState(false),[reason,setReason]=useState(""),[areaName,setAreaName]=useState(""),[lot,setLot]=useState(""),[area,setArea]=useState(""),[filter,setFilter]=useState("");
  const seq=useRef(0),drawSeq=useRef(0),guard=useRef(false),alive=useRef(true);
  const selected=status?.versions.find(v=>v.id===status.selected);
  const staged=selected&&!selected.published_at&&status?.selected!==status?.current;
  const published=admin?status?.selected===status?.current:true;
  async function load(target?:string){
    const g=++seq.current;setLoading(true);setError("");setSheets([]);++drawSeq.current;setLayerLoading(false);setReviewConfirmed(false);
    try{
      if(admin){const [s,r]=await Promise.all([api("map_status",target?{version_id:target}:{}),api("map_review")]);if(g!==seq.current||!alive.current)return;setStatus(s);setLayers(s.layers);setVersion(s.selected??"");setReviews(r);}
      else{const [ls,n,h]=await Promise.all([api("layers"),api("map_notices"),api("map_health")]);if(g!==seq.current||!alive.current)return;setLayers(ls);setNotices(n);setHealth(h);setLot("");}
    }catch(e){if(g===seq.current&&alive.current){setStatus(null);setLayers([]);setHealth(null);setError(e instanceof Error?e.message:"Não foi possível consultar o mapa.");}}
    finally{if(g===seq.current&&alive.current)setLoading(false);}
  }
  useEffect(()=>{alive.current=true;void load();return()=>{alive.current=false;++seq.current;++drawSeq.current;};},[admin]);
  async function action(op:string,fields:Record<string,unknown>,file?:File,target?:string){
    if(guard.current)return false;guard.current=true;setBusy(true);setError("");setMessage("");
    try{const result=await api(op,fields,file);if(!alive.current)return false;setMessage(op==="import"?"Versão guardada para conferência.":op==="map_publish"?"Mapa publicado.": "Alteração confirmada.");
      await load(op==="import"?result.version_id:target);if(refresh)try{await refresh();}catch{setError("Alteração confirmada. Não foi possível atualizar a mesa; atualize a consulta.");}return true;
    }catch(e){if(alive.current){await load(target);setError((e as Error).message||"Não foi possível confirmar. Confira o estado antes de repetir.");}return false;}finally{guard.current=false;if(alive.current)setBusy(false);}
  }
  async function toggleLayer(l:Layer){
    if(sheets.some(x=>x.label===l.label)){setSheets(old=>old.filter(x=>x.label!==l.label));return;}
    const g=++drawSeq.current;setError("");setLayerLoading(true);try{const data=await api("geometry",{layer:l.id,...(admin&&version?{version_id:version}:{})});if(g!==drawSeq.current||!alive.current)return;setSheets(old=>[...old.filter(x=>x.label!==l.label),{label:l.label,features:data.features,color:colors[layers.indexOf(l)%colors.length]}]);}catch(e){if(g===drawSeq.current&&alive.current){setSheets([]);setError((e as Error).message);}}finally{if(g===drawSeq.current&&alive.current)setLayerLoading(false);}
  }
  const pick=(name:string,f:Feature&{source?:string})=>{if(health&&name==="Lotes_Urbanos"){const match=health.lots.find(x=>x.source_reference===f.source);setLot(match?.lot_id??"");}};
  return <div className="m02">
    <div className="m02-top"><div><h2>Base territorial municipal</h2><p className="m02-muted">Camadas compartilhadas com as secretarias.</p></div><button type="button" disabled={loading||busy} onClick={()=>void load(version||undefined)}><RefreshCw size={16}/> Atualizar</button></div>
    <div className="m02-note"><Info size={18}/><span>Coordenadas do DXF original. Localização GPS e distâncias reais dependem da confirmação do sistema de referência.</span></div>
    {message&&<p className="m02-success" role="status"><CheckCircle2 size={18}/>{message}</p>}{error&&<p role="alert" className="m02-error">{error}</p>}
    {admin&&journey!=="share-map"&&((showImport||(!loading&&!status?.versions.length))?<><div className="m02-import-toggle">{!!status?.versions.length&&journey!=="import-map"&&<button onClick={()=>setShowImport(false)}>Recolher importação</button>}</div><ImportPanel busy={busy} onUpload={async(file,name)=>{const ok=await action("import",{version:name},file);if(ok)setShowImport(false);return ok;}}/></>:<button className="m02-new-button" onClick={()=>setShowImport(true)}><UploadCloud size={18}/> Importar nova versão</button>)}
    {loading&&<p role="status">Consultando o mapa…</p>}
    {!loading&&admin&&status&&<section className="m02-panel m02-version"><h3><History size={20}/> Versões do mapa</h3>
      {status.versions.length===0?<p className="m02-muted">Nenhuma versão importada. Comece pelo DXF municipal.</p>:<>
      <label className="m02-version-select">Consultar versão<select value={version} disabled={busy} onChange={e=>void load(e.target.value)}>{status.versions.map(v=><option value={v.id} key={v.id}>{v.label}{v.id===status.current?" · publicada":v.published_at?" · histórica":" · aguardando conferência"}</option>)}</select></label>
      {selected&&<div className="m02-preview-info"><span>{selected.source_label}</span><small>Importação: <DateLabel date={selected.registered_at}/></small></div>}
      {selected&&<details><summary>Inventário do arquivo original</summary><div className="m02-table-wrap"><table className="m02-table"><thead><tr><th>Camada</th><th>Objetos no DXF</th></tr></thead><tbody>{Object.entries(selected.inventory).map(([k,v])=><tr key={k}><th>{label(k)}</th><td>{Object.values(v).reduce((a,b)=>a+b,0)}</td></tr>)}</tbody></table></div></details>}
      </>}
    </section>}
    {!loading&&admin&&status&&staged&&<><Summary status={status}/><section className="m02-panel"><h3>Publicar versão revisada</h3><p>As camadas já compartilhadas continuam disponíveis para as mesmas secretarias. Camadas novas ficam privadas até serem compartilhadas. Os vínculos existentes não serão removidos.</p>
      <label>Motivo da atualização<input value={reason} maxLength={240} onChange={e=>setReason(e.target.value)} placeholder="Ex.: atualização da base cartográfica"/></label>
      <label className="m02-check"><input type="checkbox" checked={reviewConfirmed} onChange={e=>setReviewConfirmed(e.target.checked)}/> Conferi as diferenças e o compartilhamento existente.</label>
      <button className="primary" disabled={busy||!reviewConfirmed||reason.trim().length<3} onClick={()=>void action("map_publish",{version_id:version,revision:status.revision,reason,confirmed:true},undefined,version)}>Publicar mapa</button>
    </section></>}
    {journey!=="import-map"&&!loading&&<section className="m02-panel m02-workspace"><div className="m02-top"><h3><Layers size={20}/> Camadas disponíveis</h3>{published&&<span className="m02-pill">{layers.length} camadas</span>}</div>
      {layers.length===0?<p className="m02-muted">Nenhuma camada disponível neste contexto.</p>:<div className="m02-layout"><aside className="m02-layer-list" aria-label="Camadas do mapa">{layers.map((l,i)=><div className="m02-layer" key={l.id}><label><input type="checkbox" checked={sheets.some(x=>x.label===l.label)} disabled={!l.total||busy||layerLoading} onChange={()=>void toggleLayer(l)}/><i style={{background:colors[i%colors.length]}}/><span>{label(l.label)}</span><small>{l.total.toLocaleString("pt-BR")}</small></label>
      {admin&&published&&l.total>0&&<details><summary>{l.scopes.length?l.scopes.length+" secretaria(s)":"Compartilhar"}</summary>{dir!.sections.filter(orgActive).map(s=><div className="m02-share-row" key={s.code}><span>{s.name}</span><button type="button" disabled={busy} onClick={()=>{const yes=l.scopes.includes(s.code);if(confirm((yes?"Retirar de ":"Compartilhar com ")+s.name+"?"))void action(yes?"unshare":"share",{layer:l.id,sec:s.code},undefined,version);}}>{l.scopes.includes(s.code)?"Retirar":"Compartilhar"}</button></div>)}</details>}</div>)}</aside>
      <div className="m02-map">{layerLoading&&<p className="m02-muted" role="status">Carregando camada…</p>}{sheets.length?<MapDrawing sheets={sheets} onPick={pick}/>:<div className="m02-map-empty"><MapPin size={34}/><strong>Selecione uma camada</strong><p>Ative as camadas que deseja sobrepor e explore o desenho.</p></div>}</div></div>}
    </section>}
    {admin&&published&&reviews.length>0&&<MapReview reviews={reviews} busy={busy} label={label} resolve={(r,mode,c)=>action("map_resolve",{label:r.label,source:r.source_reference,mode,old_reference:c?.source_reference,old_version:c?.map_version_id,confirmed:true,revision:status!.revision},undefined,version)}/>}
    {!admin&&notices.length>0&&<section className="m02-panel"><h3>Atualizações do território</h3>{notices.map(n=><div className="m02-review" key={n.label}><div><strong>{label(n.label)}</strong><small>{n.summary.initial?"Camada compartilhada pela Governança.":(n.summary.added??0)+" novos · "+(n.summary.changed??0)+" alterados · "+(n.summary.absent??0)+" ausentes"}</small></div><small><DateLabel date={n.created_at}/></small></div>)}</section>}
    {health&&<section className="m02-panel"><h3>Organização das microáreas</h3><p className="m02-muted">{health.lots.length} lotes aguardam atribuição. Escolha um lote no mapa ou na lista.</p>
      <form className="m02-inline" onSubmit={e=>{e.preventDefault();void action("map_microarea",{name:areaName}).then(ok=>ok&&setAreaName(""));}}><label>Nova microárea<input required minLength={2} maxLength={100} value={areaName} onChange={e=>setAreaName(e.target.value)} placeholder="Ex.: Microárea Centro"/></label><button disabled={busy}>Cadastrar</button></form>
      {health.lots.length>0&&<form onSubmit={e=>{e.preventDefault();void action("map_assign",{lot,microarea:area,revision:health.revision});}}>
      <label>Buscar lote pelo número na camada<input type="search" value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Número do elemento"/></label>
      <label>Lote pendente<select required value={lot} onChange={e=>setLot(e.target.value)}><option value="">Selecione o lote</option>{health.lots.filter(x=>x.lot_id===lot||String(Number(x.source_reference.split(":").at(-1))+1).includes(filter)).map(x=><option value={x.lot_id} key={x.lot_id}>Lote · elemento {Number(x.source_reference.split(":").at(-1))+1}</option>)}</select></label>
      <label>Microárea<select value={area} required onChange={e=>setArea(e.target.value)}><option value="">Selecione a microárea</option>{health.microareas.map(m=><option key={m.id} value={m.id}>{m.display_name}</option>)}</select></label><button type="submit" className="primary" disabled={busy||!lot||!area}>Atribuir lote</button></form>}
    </section>}
  </div>
}
