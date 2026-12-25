import {CartographyAuxiliaryWorkspace,type AuxiliaryReference} from "./CartographyAuxiliaryWorkspace";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, FolderOpen, Layers3, RefreshCw, Upload } from "lucide-react";
import { supabase } from "@/lib/supabase";
import { useDialog } from "@/contexts/DialogContext";
import "./cartography-admin.css";

type Geo = { type: string; coordinates: unknown };
type Importacao = { arquivo_sha256: string; parser_versao: string; arquivo_nome: string; srid_candidato: number | null; total: number };
type Versao = { id: string; arquivo_sha256: string; parser_versao: string; estado: "RASCUNHO" | "APROVADA" | "PUBLICADA" | "ARQUIVADA" | "CANCELADA"; versao_estado: number; srid_confirmado: number | null; revisadas: number; base_publicada_id: string | null };
type Tipo = {code: string;label: string;permite_edificacao: boolean|null};
type Resumo = {importacoes: Importacao[];versoes: Versao[];publicada: string|null;tipos: Tipo[]};
type Feicao = {entidade_indice: number;camada: string;handle: string|null;valida: boolean|null;status_extracao: string;motivo_revisao: string|null;geometria_bruta: Geo|null;geometria_wgs84?: Geo|null;lote_id: string|null;lote_version?: number|null;lote_uso?:string|null;edificacao_id: string|null;edificacao_version?:number|null;decisao: "INCLUIR"|"EXCLUIR"|null};
type Pagina<T> = {items:T[];total:number;offset:number;versao_id?:string|null};
type Omissao = {entidade_base_indice:number;lote_id:string|null;edificacao_id:string|null;revisada:boolean};
type Candidato = {municipal_lot_id:string;relacao_geometrica:string;fracao_area_bruta:number;lote_version:number;registry_code:string|null};
type Detalhe = {vinculo:{municipal_lot_id:string|null;version:number}|null;uso:{property_type_code:string|null;ocupacao:string;version:number}|null;elegibilidade:string;candidatos:Candidato[]};
type Identidade = {id:string;version:number;registry_code?:string|null;registration_status:string};
type Comparacao = {comparacao:{tipo:string;mudanca:string;total:number}[]};
type Manifesto = {arquivo_sha256:string;arquivo_nome:string;arquivo_tamanho:number;parser_versao:string;srid_original:number;srid_candidato:number|null;contornos:unknown[];auxiliares_versao?:string;referencias_auxiliares?:AuxiliaryReference[]};
const importKey=(r:Importacao|Versao)=>r.arquivo_sha256+":"+r.parser_versao;
const estadoLabel:Record<string,string>={RASCUNHO:"Rascunho",APROVADA:"Aprovada",PUBLICADA:"Publicada (novo contrato)",ARQUIVADA:"Arquivada",CANCELADA:"Cancelada"};
const erro=(e:unknown)=>e instanceof Error?e.message:typeof e==="object"&&e!==null&&"message" in e?String(e.message):String(e);
async function consultar<T>(tipo:string,filtros:Record<string,unknown>={}):Promise<T>{
 const {data,error}=await supabase.rpc("territorio_admin_consultar",{p_tipo:tipo,p_filtros:filtros});
 if(error) throw new Error(error.message);
 if(data==null) throw new Error("Consulta territorial retornou sem dados.");
 return data as T;
}
async function comando(acao:string,payload:Record<string,unknown>){
 const {data,error}=await supabase.rpc("territorio_admin_comando",{p_acao:acao,p_payload:payload});
 if(error) throw new Error(error.message);
 return data as Record<string,unknown>;
}
export async function conferirManifestoCartografico(dxf:File,manifestoFile:File):Promise<Manifesto>{
 if(!/\.dxf$/i.test(dxf.name)||!/\.json$/i.test(manifestoFile.name)) throw new Error("Selecione o DXF original e o manifesto JSON do extrator.");
 if(manifestoFile.size>16000000) throw new Error("Manifesto acima do limite de importação.");
 const manifest:unknown=JSON.parse(await manifestoFile.text());
 if(!manifest||typeof manifest!=="object") throw new Error("Manifesto inválido.");
 const m=manifest as Partial<Manifesto>;
 if(m.parser_versao!=="1.1.0"||m.srid_original!==0||!Array.isArray(m.contornos)||m.contornos.length===0||m.contornos.length>12000
   ||typeof m.arquivo_sha256!=="string"||!(/^[0-9a-f]{64}$/).test(m.arquivo_sha256)||m.arquivo_tamanho!==dxf.size) throw new Error("Manifesto não corresponde ao contrato do extrator ou ao tamanho do DXF.");
 if(m.referencias_auxiliares!==undefined){
   if(m.auxiliares_versao!=="1.0.0"||!Array.isArray(m.referencias_auxiliares)||m.referencias_auxiliares.length>2000||m.referencias_auxiliares.some(r=>!r||!Number.isInteger(r.entidade_indice)||r.entidade_indice<0||!["Sistema_Viario","Perimetro_Urbano_2025","Meio_Fio"].includes(r.camada)||!["LWPOLYLINE","MTEXT"].includes(r.tipo)||!["extraido","revisao"].includes(r.status_extracao)||typeof r.fechado!=="boolean"||(r.rotulo!==null&&(typeof r.rotulo!=="string"||r.rotulo.length>500))||(r.handle!==null&&typeof r.handle!=="string")||!Array.isArray(r.pontos_brutos)||(r.motivo_revisao!==null&&typeof r.motivo_revisao!=="string")||(r.geometria!==null&&(!["Point","LineString"].includes(r.geometria.type)||!Array.isArray(r.geometria.coordinates)))))throw new Error("Referências auxiliares inválidas. Use o manifesto atualizado do extrator.");
 }
 if(!globalThis.crypto?.subtle) throw new Error("O navegador não disponibiliza verificação criptográfica; não foi importado.");
 const digest=await globalThis.crypto.subtle.digest("SHA-256",await dxf.arrayBuffer());
 const sha=Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
 if(sha!==m.arquivo_sha256) throw new Error("O SHA-256 do DXF não coincide com o manifesto. Nenhum dado foi enviado.");
 return m as Manifesto;
}
type Pt=[number,number];
function polygonRings(g:Geo|null|undefined):Pt[][] {
 if(g?.type!=="Polygon"||!Array.isArray(g.coordinates))return [];
 return g.coordinates.map((r:unknown)=>Array.isArray(r)?r.filter((p):p is Pt=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])):[]).filter(r=>r.length>=3);
}
function CartoPreview({rows,selected,published,onSelect}:{rows:Feicao[];selected:number|null;published?:boolean;onSelect:(index:number)=>void}){
 const geoms=useMemo(()=>rows.map(row=>({row,rings:polygonRings(published?row.geometria_wgs84:row.geometria_bruta)})).filter(r=>r.rings.length),[rows,published]);
 const bounds=useMemo(()=>{let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;for(const g of geoms)for(const ring of g.rings)for(const [x,y] of ring){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);}return {minX,maxX,minY,maxY};},[geoms]);
 if(!geoms.length)return <div className="carto-preview-empty">Nenhum contorno disponível nesta página.</div>;
 const width=700,height=320,pad=16,scale=Math.min((width-2*pad)/(bounds.maxX-bounds.minX||1),(height-2*pad)/(bounds.maxY-bounds.minY||1));
 const ox=(width-(bounds.maxX-bounds.minX)*scale)/2,oy=(height-(bounds.maxY-bounds.minY)*scale)/2;
 const draw=(rings:Pt[][])=>rings.map(r=>r.map(([x,y],i)=>`${i?"L":"M"} ${ox+(x-bounds.minX)*scale} ${oy+(bounds.maxY-y)*scale}`).join(" ")+" Z").join(" ");
 return <figure className="carto-preview"><figcaption>{published?"Mapa do novo contrato publicado — WGS84 (página atual)":"Prévia geométrica da página — origem sem CRS definido"}</figcaption><svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={published?"Feições da versão publicada":"Prévia dos contornos originais"}>
 {geoms.map(({row,rings})=><path key={row.entidade_indice} d={draw(rings)} fillRule="evenodd" className={`carto-shape ${row.entidade_indice===selected?"selected":""} ${row.camada==="Edificacoes"||row.edificacao_id?"building":""} ${row.valida===false?"invalid":""}`} onClick={()=>onSelect(row.entidade_indice)}><title>Entidade {row.entidade_indice} {row.camada||""}</title></path>)}
 </svg><small>A seleção por teclado está disponível na lista de feições. A prévia bruta não certifica posição territorial.</small></figure>;
}

export function CartographyAdminWorkspace(){
 const {confirm}=useDialog();
 const [summary,setSummary]=useState<Resumo|null>(null);
 const [importacao,setImportacao]=useState("");
 const [version,setVersion]=useState("");
 const [mode,setMode]=useState<"import"|"review"|"published"|"aux">("review");
 const [page,setPage]=useState<Pagina<Feicao>>({items:[],total:0,offset:0});
 const [offset,setOffset]=useState(0);
 const [selected,setSelected]=useState<number|null>(null);
 const [checked,setChecked]=useState<number[]>([]);
 const [details,setDetails]=useState<Detalhe|null>(null);
 const [omissions,setOmissions]=useState<Pagina<Omissao>>({items:[],total:0,offset:0});
 const [comparison,setComparison]=useState<Comparacao["comparacao"]>([]);
 const [ids,setIds]=useState<Pagina<Identidade>|null>(null);
 const [identityTarget,setIdentityTarget]=useState("");
 const [identityVersion,setIdentityVersion]=useState("1");
 const [lotTarget,setLotTarget]=useState("");
 const [lotTargetVersion,setLotTargetVersion]=useState("1");
 const [useCode,setUseCode]=useState("");
 const [occupancy,setOccupancy]=useState("NAO_VERIFICADA");
 const [reason,setReason]=useState("");
 const [crs,setCrs]=useState("");
 const [crsEvidence,setCrsEvidence]=useState("");
 const [dxf,setDxf]=useState<File|null>(null);
 const [manifestFile,setManifestFile]=useState<File|null>(null);
 const [manifest,setManifest]=useState<Manifesto|null>(null);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState<string|null>(null);
 const [message,setMessage]=useState<string|null>(null);
 const [refresh,setRefresh]=useState(0);
 const chosenImport=summary?.importacoes.find(i=>importKey(i)===importacao);
 const chosenVersion=summary?.versoes.find(v=>v.id===version);
 const selectedRow=page.items.find(r=>r.entidade_indice===selected);
 const draft=chosenVersion?.estado==="RASCUNHO";
 const readyToReview=draft&&chosenVersion.srid_confirmado!==null;
 const resetPage=()=>{setOffset(0);setSelected(null);setChecked([]);setIds(null);};
 const reload=useCallback(()=>setRefresh(n=>n+1),[]);
 useEffect(()=>{let live=true;consultar<Resumo>("RESUMO").then(r=>{if(!live)return;setSummary(r);setImportacao(prev=>r.importacoes.some(i=>importKey(i)===prev)?prev:r.importacoes[0]?importKey(r.importacoes[0]):"");setVersion(prev=>r.versoes.some(v=>v.id===prev)?prev:"");}).catch(e=>{if(live)setError(erro(e));});return()=>{live=false;};},[refresh]);
 useEffect(()=>{let live=true;setPage({items:[],total:0,offset:0});setChecked([]);
  if(mode==="import"||mode==="aux"||(!chosenImport&&mode==="review"))return()=>{live=false;};
  const type=mode==="published"?"PUBLICADA":"FEICOES";
  const params=mode==="published"?{offset}:{offset,arquivo_sha256:chosenImport?.arquivo_sha256,parser_versao:chosenImport?.parser_versao,versao_id:version||null};
  consultar<Pagina<Feicao>>(type,params).then(r=>{if(live)setPage(r);}).catch(e=>{if(live)setError(erro(e));});return()=>{live=false;};
 },[mode,importacao,version,offset,refresh,chosenImport?.arquivo_sha256,chosenImport?.parser_versao]);
 useEffect(()=>{let live=true;setDetails(null);setIds(null);setIdentityTarget("");setLotTarget("");setUseCode(selectedRow?.lote_uso??"");setOccupancy("NAO_VERIFICADA");
  if(mode==="review"&&chosenImport&&selectedRow?.edificacao_id)consultar<Detalhe>("EDIFICACAO",{edificacao_id:selectedRow.edificacao_id,arquivo_sha256:chosenImport.arquivo_sha256,parser_versao:chosenImport.parser_versao}).then(d=>{if(live){setDetails(d);setUseCode(d.uso?.property_type_code??"");setOccupancy(d.uso?.ocupacao??"NAO_VERIFICADA");}}).catch(e=>{if(live)setError(erro(e));});
  return()=>{live=false;};
 },[mode,selectedRow?.entidade_indice,selectedRow?.edificacao_id,selectedRow?.lote_uso,importacao,refresh]);
 useEffect(()=>{let live=true;setOmissions({items:[],total:0,offset:0});setComparison([]);
  if(mode==="review"&&version)Promise.all([consultar<Pagina<Omissao>>("OMISSOES",{versao_id:version,offset:0}),consultar<Comparacao>("COMPARAR",{versao_id:version})]).then(([o,c])=>{if(live){setOmissions(o);setComparison(c.comparacao);}}).catch(e=>{if(live)setError(erro(e));});
  return()=>{live=false;};
 },[version,mode,refresh]);
 async function perform(action:()=>Promise<unknown>,success:string,refreshData=true){
   setBusy(true);setError(null);setMessage(null);
   try{await action();setMessage(success);if(refreshData)reload();}catch(e){setError(erro(e));}finally{setBusy(false);}
 }
 async function send(action:string,payload:Record<string,unknown>,message:string,question?:string){
  if(question&&!(await confirm(question,{title:"Confirmar revisão cartográfica",kind:"info",confirmLabel:"Confirmar"})))return;
  await perform(()=>comando(action,payload),message);
 }
 const validReason=reason.trim().length>0;
 const identityType=selectedRow?.camada==="Lotes_Urbanos"?"LOTE":"EDIFICACAO";
 const known=Boolean(selectedRow?.lote_id||selectedRow?.edificacao_id);
 const basePayload=chosenImport?{arquivo_sha256:chosenImport.arquivo_sha256,parser_versao:chosenImport.parser_versao}:{};
 const revPayload=(row:Feicao,decision:"INCLUIR"|"EXCLUIR")=>({entidade_indice:row.entidade_indice,decisao:decision,lote_id:decision==="INCLUIR"?row.lote_id:null,edificacao_id:decision==="INCLUIR"?row.edificacao_id:null,justificativa:reason});
 function setImport(key:string){setImportacao(key);setVersion("");resetPage();setReason("");}
 function setChosenVersion(v:string){setVersion(v);resetPage();setReason("");}
 function selectedRows(){return page.items.filter(r=>checked.includes(r.entidade_indice)&&!r.decisao);}
 return <section className="carto-admin">
   <header><h2>Gestão da base cartográfica PostGIS</h2><p>Importação e revisão por município. O mapa legado continua intacto.</p></header>
   <nav aria-label="Jornada cartográfica" className="carto-tabs">{([["import","1. Importar origem"],["review","2. Revisar e aprovar"],["published","3. Mapa vigente"],["aux","Referências auxiliares"]] as const).map(([k,label])=><button key={k} type="button" aria-current={mode===k?"page":undefined} disabled={busy} onClick={()=>{setMode(k);resetPage();}}>{label}</button>)}
   <button type="button" disabled={busy} aria-label="Atualizar gestão cartográfica" onClick={()=>{setError(null);reload();}}><RefreshCw size={16}/> Atualizar</button></nav>
   {error&&<div className="carto-alert carto-error" role="alert"><AlertTriangle size={18}/><div><strong>Operação não concluída</strong><p>{error}</p></div></div>}
   {message&&<div className="carto-alert carto-ok" role="status"><CheckCircle2 size={18}/>{message}</div>}
   {!summary&&!error&&<p role="status">Verificando autorização e versões…</p>}
   {summary&&mode==="import"&&<div className="carto-card">
      <h3><FolderOpen size={19}/> Qual é o arquivo de origem?</h3>
      <p>Selecione o DXF original e o manifesto JSON gerado pelo extrator aprovado (versão 1.1.0). O SHA-256 é conferido no navegador; o DXF não será enviado. Guarde o original no repositório privado autorizado.</p>
      <div className="carto-grid"><label>DXF original<input type="file" accept=".dxf" aria-label="DXF original" disabled={busy} onChange={e=>{setDxf(e.target.files?.[0]||null);setManifest(null);}}/></label>
      <label>Manifesto JSON<input type="file" accept=".json,application/json" aria-label="Manifesto JSON" disabled={busy} onChange={e=>{setManifestFile(e.target.files?.[0]||null);setManifest(null);}}/></label></div>
      <button type="button" disabled={busy||!dxf||!manifestFile} onClick={()=>void perform(async()=>{if(dxf&&manifestFile)setManifest(await conferirManifestoCartografico(dxf,manifestFile));},"Origem conferida localmente. Falta confirmar a importação.",false)}>Conferir arquivo e hash</button>
      {manifest&&<div className="carto-confirm"><p><strong>{manifest.arquivo_nome}</strong> · {manifest.contornos.length} contornos · SHA-256 verificado</p><p>CRS candidato: {manifest.srid_candidato??"não informado"} (não confirmado).</p>
      <button type="button" disabled={busy||summary.importacoes.some(i=>importKey(i)===manifest.arquivo_sha256+":"+manifest.parser_versao)} onClick={async()=>{if(await confirm("Importar o manifesto como origem bruta privada? Nenhuma geometria ou mapa será publicado.",{title:"Importar origem",kind:"info",confirmLabel:"Importar"}))await perform(async()=>{await comando("IMPORTAR_MANIFESTO",{manifesto:manifest,confirmacao:"IMPORTAR_ORIGEM"});setImportacao(manifest.arquivo_sha256+":"+manifest.parser_versao);setVersion("");setMode(manifest.referencias_auxiliares?.length?"import":"review");resetPage();if(!manifest.referencias_auxiliares?.length)setManifest(null);},"Origem importada para revisão.");}}><Upload size={16}/> Confirmar importação</button>{summary.importacoes.some(i=>importKey(i)===manifest.arquivo_sha256+":"+manifest.parser_versao)&&<p>Origem principal já registrada. Não será duplicada.</p>}</div>}
      {manifest?.referencias_auxiliares?.length?<CartographyAuxiliaryWorkspace sha={manifest.arquivo_sha256} parser={manifest.parser_versao} manifest={manifest} originExists={summary.importacoes.some(i=>importKey(i)===manifest.arquivo_sha256+":"+manifest.parser_versao)}/>:null}
   </div>}
   {summary&&mode==="aux"&&<div className="carto-card carto-aux"><label>Origem das referências<select value={importacao} onChange={e=>setImport(e.target.value)}><option value="">Selecione</option>{summary.importacoes.map(i=><option value={importKey(i)} key={importKey(i)}>{i.arquivo_nome}</option>)}</select></label>{chosenImport&&<CartographyAuxiliaryWorkspace key={importacao} sha={chosenImport.arquivo_sha256} parser={chosenImport.parser_versao} originExists/>}</div>}
   {summary&&mode==="review"&&<>
     <div className="carto-card"><h3>Qual origem você deseja revisar?</h3>
       <div className="carto-grid"><label>Importação<select value={importacao} disabled={busy} onChange={e=>setImport(e.target.value)}><option value="">Selecione</option>{summary.importacoes.map(i=><option value={importKey(i)} key={importKey(i)}>{i.arquivo_nome} · {i.total} contornos</option>)}</select></label>
       <label>Versão de revisão<select value={version} disabled={busy||!chosenImport} onChange={e=>setChosenVersion(e.target.value)}><option value="">Sem versão selecionada (origem bruta)</option>{summary.versoes.filter(v=>importKey(v)===importacao).map(v=><option key={v.id} value={v.id}>{estadoLabel[v.estado]} · {v.id.slice(0,8)}</option>)}</select></label></div>
       <label>Justificativa da decisão<textarea value={reason} onChange={e=>setReason(e.target.value)} placeholder="Explique o que foi verificado." rows={2} disabled={busy}/></label>
       <button type="button" disabled={busy||!chosenImport||!validReason} onClick={async()=>{const newId=crypto.randomUUID();if(await confirm("Abrir um rascunho novo? A origem será congelada para preservar esta versão.",{title:"Abrir versão",kind:"info",confirmLabel:"Abrir"}))await perform(async()=>{await comando("ABRIR_VERSAO",{...basePayload,versao_id:newId,justificativa:reason});setVersion(newId);resetPage();},"Rascunho criado.");}}>Abrir nova versão</button>
       {chosenVersion&&<p><strong>{estadoLabel[chosenVersion.estado]}</strong> · revisão {chosenVersion.versao_estado} · {chosenVersion.revisadas} de {chosenImport?.total??"—"} feições revisadas</p>}
     </div>
     {draft&&chosenVersion.srid_confirmado===null&&<div className="carto-card carto-caution"><h3>Qual é o CRS confirmado da cartografia?</h3><p>A hipótese registrada não é uma confirmação. Informe somente o EPSG e a evidência da validação técnica/documental feita por responsável.</p>
     <div className="carto-grid"><label>EPSG confirmado<input type="number" min="1" value={crs} onChange={e=>setCrs(e.target.value)} disabled={busy}/></label><label>Evidência de confirmação<textarea value={crsEvidence} onChange={e=>setCrsEvidence(e.target.value)} rows={2} disabled={busy}/></label></div>
     <button type="button" disabled={busy||!Number.isInteger(Number(crs))||Number(crs)<1||!crsEvidence.trim()} onClick={()=>void send("CONFIRMAR_CRS",{versao_id:version,versao_estado:chosenVersion.versao_estado,srid:Number(crs),evidencia:crsEvidence,confirmacao:"CONFIRMO_CRS"},"CRS registrado nesta versão.","Confirma que existe evidência técnica de CRS? Esta escolha será imutável nesta versão.")}>Confirmar CRS documentado</button></div>}
     {chosenImport&&<div className="carto-card"><h3><Layers3 size={18}/> Qual feição deseja conferir?</h3>
       <CartoPreview rows={page.items} selected={selected} onSelect={setSelected}/>
       <div className="carto-paging"><span>{page.total?offset+1:0}–{Math.min(offset+page.items.length,page.total)} de {page.total}</span><button type="button" disabled={busy||offset===0} onClick={()=>setOffset(Math.max(0,offset-100))}>Anterior</button><button type="button" disabled={busy||offset+100>=page.total} onClick={()=>setOffset(offset+100)}>Próxima</button></div>
       <div className="carto-features" aria-label="Feições da importação">{page.items.map(r=><div key={r.entidade_indice} className={selected===r.entidade_indice?"chosen":""}>
         <input aria-label={`Selecionar feição ${r.entidade_indice}`} type="checkbox" checked={checked.includes(r.entidade_indice)} disabled={busy||!!r.decisao||!readyToReview} onChange={e=>setChecked(prev=>e.target.checked?[...prev,r.entidade_indice]:prev.filter(i=>i!==r.entidade_indice))}/>
         <button type="button" onClick={()=>setSelected(r.entidade_indice)}><strong>#{r.entidade_indice} · {r.camada}</strong><small>{r.valida?"Geometria válida":r.motivo_revisao||"Requer revisão"} · {r.decisao||"Sem decisão"}</small></button></div>)}</div>
       {readyToReview&&<div className="carto-subcard"><h4>Identidades novas em conjunto</h4><p>Use somente para contornos válidos cuja identidade nova já foi conferida. Não cria vínculos de edificações, não classifica ocupação nem publica a versão.</p>
       <button type="button" disabled={busy} onClick={()=>setChecked(page.items.filter(r=>r.valida&&!r.decisao&&!r.lote_id&&!r.edificacao_id).map(r=>r.entidade_indice))}>Selecionar contornos válidos sem identidade nesta página</button>
       <button type="button" disabled={busy||!validReason||!selectedRows().length||selectedRows().some(r=>!r.valida||r.lote_id||r.edificacao_id)} onClick={async()=>{if(!chosenImport)return;if(!await confirm("Você conferiu que cada contorno selecionado representa uma identidade nova, sem duplicar lotes ou edificações existentes?",{title:"Registrar novas identidades revisadas",confirmLabel:"Confirmar identidades"}))return;await perform(async()=>{const result=await supabase.rpc("territorio_admin_registrar_identidades_selecionadas",{p_sha:chosenImport.arquivo_sha256,p_parser:chosenImport.parser_versao,p_itens:selectedRows().map(r=>({entidade_indice:r.entidade_indice,tipo:r.camada==="Lotes_Urbanos"?"LOTE":"EDIFICACAO"})),p_motivo:reason,p_confirmacao:"NOVAS_IDENTIDADES_REVISADAS"});if(result.error)throw new Error(result.error.message);setChecked([])},"Identidades novas registradas. Revise a publicação e vínculos separadamente.");}}>Registrar novas identidades selecionadas</button></div>}
       {readyToReview&&<div className="carto-grid"><button type="button" disabled={busy||!validReason||!selectedRows().length||selectedRows().some(r=>!r.valida||(!r.lote_id&&!r.edificacao_id))} onClick={()=>void send("REVISAR_FEICOES_EM_LOTE",{versao_id:version,confirmacao:"REVISAR_SELECAO",decisoes:selectedRows().map(r=>revPayload(r,"INCLUIR"))},"Seleção revisada e incluída.",`Confirma revisão individual das ${selectedRows().length} feições selecionadas e respectivas identidades? Nenhuma será incluída automaticamente.`)}>Incluir seleção revisada ({selectedRows().length})</button>
       <button type="button" disabled={busy||!validReason||!selectedRows().length} onClick={()=>void send("REVISAR_FEICOES_EM_LOTE",{versao_id:version,confirmacao:"REVISAR_SELECAO",decisoes:selectedRows().map(r=>revPayload(r,"EXCLUIR"))},"Exclusões justificadas e preservadas.","Excluir da versão a seleção conferida? As origens serão preservadas.")}>Excluir seleção revisada</button></div>}
     </div>}
     {selectedRow&&<div className="carto-card"><h3>Entidade #{selectedRow.entidade_indice}: {selectedRow.camada}</h3>
      <p>{selectedRow.valida?"Polígono bruto válido.":"Contorno em revisão; não publicar geometria."} {known?"Identidade já registrada.":"Sem identidade permanente."}</p>
      {known&&<small>Identidade: {selectedRow.lote_id||selectedRow.edificacao_id}</small>}
      {!known&&selectedRow.valida&&<><button type="button" disabled={busy||!validReason} onClick={()=>void send("REGISTRAR_IDENTIDADE",{...basePayload,entidade_indice:selectedRow.entidade_indice,tipo:identityType,decisao:identityType==="LOTE"?"NOVO_LOTE":"NOVA_EDIFICACAO",justificativa:reason},"Identidade permanente registrada.","Confirma que esta feição representa uma identidade realmente nova, não uma versão de identidade existente?")}>Registrar nova identidade</button>
      <details><summary>É a mesma identidade de uma origem anterior?</summary><div className="carto-grid"><label>UUID da identidade<input value={identityTarget} onChange={e=>setIdentityTarget(e.target.value)} disabled={busy}/></label><label>Versão cadastral esperada<input type="number" min="1" value={identityVersion} onChange={e=>setIdentityVersion(e.target.value)} disabled={busy}/></label></div>
      <button type="button" disabled={busy} onClick={()=>void perform(async()=>setIds(await consultar<Pagina<Identidade>>("IDENTIDADES",{tipo:identityType,offset:ids?.offset??0})),"Identidades consultadas.",false)}>Consultar identidades existentes</button>
      {ids&&<><div className="carto-ids">{ids.items.map(i=><button key={i.id} type="button" onClick={()=>{setIdentityTarget(i.id);setIdentityVersion(String(i.version));}}>{i.registry_code||i.id} · v{i.version}</button>)}</div><button type="button" disabled={busy||ids.offset===0} onClick={()=>void perform(async()=>setIds(await consultar<Pagina<Identidade>>("IDENTIDADES",{tipo:identityType,offset:Math.max(0,ids.offset-100)})),"Identidades consultadas.",false)}>Página anterior</button><button type="button" disabled={busy||ids.offset+100>=ids.total} onClick={()=>void perform(async()=>setIds(await consultar<Pagina<Identidade>>("IDENTIDADES",{tipo:identityType,offset:ids.offset+100})),"Identidades consultadas.",false)}>Mais identidades</button></>}
      <button type="button" disabled={busy||!validReason||!identityTarget.trim()||Number(identityVersion)<1} onClick={()=>void send("REGISTRAR_IDENTIDADE",{...basePayload,entidade_indice:selectedRow.entidade_indice,tipo:identityType,decisao:identityType==="LOTE"?"MESMO_LOTE":"MESMA_EDIFICACAO",identidade_id:identityTarget.trim(),versao_esperada:Number(identityVersion),justificativa:reason},"Origem vinculada à identidade existente.","Confirma que se trata da mesma identidade permanente?")}>Registrar como mesma identidade</button></details></>}
      {selectedRow.lote_id&&<div className="carto-subcard"><h4>Qual é o uso do lote?</h4><label>Tipo revisado<select value={useCode} onChange={e=>setUseCode(e.target.value)} disabled={busy}><option value="">Não identificado / revisar</option>{summary.tipos.map(t=><option key={t.code} value={t.code}>{t.label}</option>)}</select></label><button type="button" disabled={busy||!validReason||!selectedRow.lote_version} onClick={()=>void send("CLASSIFICAR_LOTE",{lote_id:selectedRow.lote_id,versao_lote:selectedRow.lote_version,property_type_code:useCode||null,justificativa:reason},"Classificação do lote revisada.")}>Salvar classificação de lote</button></div>}
      {selectedRow.edificacao_id&&details&&<div className="carto-subcard"><h4>Qual lote corresponde à edificação?</h4><p>Vínculo atual: {details.vinculo?.municipal_lot_id||"nenhum"} · versão {details.vinculo?.version??0}. Sugestões não são vínculos.</p>
      {details.candidatos.map(c=><button type="button" key={c.municipal_lot_id} disabled={busy} onClick={()=>{setLotTarget(c.municipal_lot_id);setLotTargetVersion(String(c.lote_version));}}>{c.registry_code||c.municipal_lot_id} · {c.relacao_geometrica}{c.fracao_area_bruta!=null?` · ${(c.fracao_area_bruta*100).toFixed(1)}%`:""}</button>)}
      <div className="carto-grid"><label>UUID do lote revisado<input value={lotTarget} onChange={e=>setLotTarget(e.target.value)} disabled={busy}/></label><label>Versão cadastral do lote<input type="number" min="1" value={lotTargetVersion} onChange={e=>setLotTargetVersion(e.target.value)} disabled={busy}/></label></div>
      <button type="button" disabled={busy||!validReason||!lotTarget.trim()} onClick={()=>void send("REVISAR_VINCULO",{edificacao_id:selectedRow.edificacao_id,operacao_id:crypto.randomUUID(),decisao:details.vinculo?.municipal_lot_id?"TRANSFERIR":"VINCULAR",lote_id:lotTarget,versao_vinculo:details.vinculo?.version??0,versao_edificacao:selectedRow.edificacao_version,versao_lote:Number(lotTargetVersion),justificativa:reason},"Vínculo cartográfico revisado.","Confirma o lote operacional após conferir a situação?")}>{details.vinculo?.municipal_lot_id?"Transferir vínculo":"Vincular ao lote"}</button>
      {details.vinculo?.municipal_lot_id&&<button type="button" disabled={busy||!validReason} onClick={()=>void send("REVISAR_VINCULO",{edificacao_id:selectedRow.edificacao_id,operacao_id:crypto.randomUUID(),decisao:"DESVINCULAR",lote_id:null,versao_vinculo:details.vinculo?.version??0,versao_edificacao:selectedRow.edificacao_version,versao_lote:null,justificativa:reason},"Vínculo removido sem apagar histórico.","Desvincular edificação do lote? A identidade e o histórico permanecem.")}>Desvincular</button>}
      <h4>Para que a edificação é usada? Qual a ocupação observada?</h4><div className="carto-grid"><label>Uso<select value={useCode} onChange={e=>{setUseCode(e.target.value);if(!e.target.value)setOccupancy("NAO_VERIFICADA");}} disabled={busy}><option value="">Não identificado / revisar</option>{summary.tipos.filter(t=>t.permite_edificacao).map(t=><option key={t.code} value={t.code}>{t.label}</option>)}</select></label>
      <label>Ocupação<select value={occupancy} onChange={e=>setOccupancy(e.target.value)} disabled={busy||!useCode}><option value="NAO_VERIFICADA">Não verificada</option><option value="OCUPADA">Ocupada</option><option value="DESOCUPADA">Desocupada</option></select></label></div>
      <button type="button" disabled={busy||!validReason} onClick={()=>void send("REVISAR_USO_EDIFICACAO",{edificacao_id:selectedRow.edificacao_id,operacao_id:crypto.randomUUID(),property_type_code:useCode||null,ocupacao:occupancy,versao_uso:details.uso?.version??0,versao_edificacao:selectedRow.edificacao_version,justificativa:reason},"Uso e ocupação revisados.")}>Revisar uso e ocupação</button><p><small>Elegibilidade potencial ACS: {details.elegibilidade}. Não há cadastro de domicílio por esta decisão.</small></p></div>}
      {readyToReview&&!selectedRow.decisao&&<div className="carto-subcard"><h4>Incluir esta feição na versão?</h4><button type="button" disabled={busy||!validReason||!known||!selectedRow.valida} onClick={()=>void send("REVISAR_FEICAO",{...revPayload(selectedRow,"INCLUIR"),versao_id:version},"Feição incluída após revisão.","Incluir a geometria e identidade explicitamente revisadas?")}>Incluir feição</button>
      <button type="button" disabled={busy||!validReason} onClick={()=>void send("REVISAR_FEICAO",{...revPayload(selectedRow,"EXCLUIR"),versao_id:version},"Exclusão registrada; origem preservada.","Excluir da versão, preservando a origem?")}>Excluir com justificativa</button></div>}
     </div>}
     {chosenVersion&&<div className="carto-card"><h3>Comparar, revisar omissões e decidir versão</h3>
     <div className="carto-compare">{comparison.map(c=><span key={c.tipo+c.mudanca}>{c.tipo} · {c.mudanca}: <strong>{c.total}</strong></span>)}</div>
     {omissions.total>0&&<><h4>Feições da versão base não incluídas ({omissions.total})</h4>{omissions.items.map(o=><div key={o.entidade_base_indice} className="carto-omission"><span>Origem #{o.entidade_base_indice} · {o.lote_id||o.edificacao_id}</span><button type="button" disabled={busy||!draft||o.revisada||!validReason} onClick={()=>void send("REGISTRAR_OMISSAO",{versao_id:version,entidade_base_indice:o.entidade_base_indice,justificativa:reason},"Omissão justificada.")}>{o.revisada?"Revisada":"Justificar omissão"}</button></div>)}
       <button type="button" disabled={busy||omissions.offset===0} onClick={()=>void perform(async()=>setOmissions(await consultar<Pagina<Omissao>>("OMISSOES",{versao_id:version,offset:Math.max(0,omissions.offset-100)})),"Omissões consultadas.",false)}>Anterior</button><button type="button" disabled={busy||omissions.offset+100>=omissions.total} onClick={()=>void perform(async()=>setOmissions(await consultar<Pagina<Omissao>>("OMISSOES",{versao_id:version,offset:omissions.offset+100})),"Omissões consultadas.",false)}>Próxima</button></>}
     {draft&&<button type="button" disabled={busy||!validReason||!readyToReview||chosenVersion.revisadas!==chosenImport?.total} onClick={()=>void send("APROVAR_VERSAO",{versao_id:version,versao_estado:chosenVersion.versao_estado,justificativa:reason,confirmacao:"APROVAR_VERSAO"},"Versão aprovada; ainda não publicada.","Confirma a revisão de todas as feições, omissões e CRS?")}>Aprovar versão revisada</button>}
     {chosenVersion.estado==="APROVADA"&&<button type="button" disabled={busy||!validReason} onClick={()=>void send("PUBLICAR_VERSAO",{versao_id:version,versao_estado:chosenVersion.versao_estado,publicada_esperada:summary.publicada,justificativa:reason,confirmacao:"PUBLICAR_VERSAO"},"Versão publicada no novo contrato.","Publicar a nova referência PostGIS? O mapa anterior ficará arquivado e o mapa legado não será alterado.")}>Publicar versão aprovada</button>}
     {chosenVersion.estado==="ARQUIVADA"&&<button type="button" disabled={busy||!validReason} onClick={()=>void send("RESTAURAR_VERSAO",{versao_id:version,versao_estado:chosenVersion.versao_estado,publicada_esperada:summary.publicada,justificativa:reason,confirmacao:"RESTAURAR_VERSAO"},"Versão anterior restaurada.","Restaurar esta versão arquivada como referência atual do novo contrato? Identidades e histórico serão preservados.")}>Restaurar versão arquivada</button>}
     {(draft||chosenVersion.estado==="APROVADA")&&<button type="button" disabled={busy||!validReason} onClick={()=>void send("CANCELAR_VERSAO",{versao_id:version,versao_estado:chosenVersion.versao_estado,justificativa:reason},"Versão cancelada e preservada no histórico.","Cancelar este rascunho/versão aprovada sem remover sua origem e decisões?")}>Cancelar versão</button>}</div>}
   </>}
   {summary&&mode==="published"&&<div className="carto-card"><h3>Mapa vigente do novo contrato</h3>
    <p>{summary.publicada?`Versão ${summary.publicada} — ${page.total} feições incluídas`:"Nenhuma versão PostGIS publicada. O mapa legado continua disponível."}</p>
    {summary.publicada&&<><CartoPreview rows={page.items} selected={selected} published onSelect={setSelected}/><div className="carto-paging"><button type="button" disabled={busy||offset===0} onClick={()=>setOffset(Math.max(0,offset-100))}>Anterior</button><span>{offset+1}–{Math.min(offset+page.items.length,page.total)} de {page.total}</span><button type="button" disabled={busy||offset+100>=page.total} onClick={()=>setOffset(offset+100)}>Próxima</button></div><div className="carto-features">{page.items.map(r=><button key={r.entidade_indice} type="button" onClick={()=>setSelected(r.entidade_indice)}>#{r.entidade_indice} · {r.lote_id?"Lote":"Edificação"} · {r.lote_id||r.edificacao_id}</button>)}</div></>}
   </div>}
 </section>;
}
