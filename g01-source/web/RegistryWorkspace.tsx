import {StatusVisual,operationalTone} from "./StatusVisual";
import {TransactionNotice} from "./TransactionNotice";
import {useEffect,useRef,useState} from "react";
import {Users,Home,UserRound,BriefcaseMedical,ChevronLeft,Search,Plus,ArrowRight,CheckCircle2,AlertCircle,MapPin,RefreshCw} from "lucide-react";
import {api} from "./api";
import {MapModal} from "./MapModal";
import {lookupRows,rowLabel,rowSub,formatDate,type Row,type LookupKind} from "./RegistryLookup";
import {RegistryForm,formTitles,relations,type Editor} from "./RegistryForms";
import "./registry-workspace.css";
export type RegistryTab="people"|"households"|"families"|"professionals";
const names:Record<RegistryTab,string>={people:"Cidadãos",households:"Domicílios",families:"Famílias",professionals:"Profissionais"};
const kinds:Record<RegistryTab,LookupKind>={people:"person",households:"household",families:"family",professionals:"person"};
const tabs=[{id:"people" as const,icon:UserRound},{id:"households" as const,icon:Home},{id:"families" as const,icon:Users},{id:"professionals" as const,icon:BriefcaseMedical}];
type Locator={intent:string;operation:string};
const locatorKey=(actor:string)=>"matrixia-s02-receipt:"+actor;
function loadLocator(actor:string):Locator|null{try{const raw=sessionStorage.getItem(locatorKey(actor));if(!raw)return null;const f=JSON.parse(raw);return typeof f.intent==="string"&&typeof f.operation==="string"?f:null}catch{return null}}
const civil=(v:unknown)=>v?formatDate(String(v)):"Não informado";
function Badge({ok,text}:{ok:boolean;text:string}){return <StatusVisual tone={ok?"success":text==="Família encerrada"?"neutral":"attention"} className={"s02-badge "+(ok?"yes":"no")}>{text}</StatusVisual>}
function Detail({tab,d,open,busy}:{tab:RegistryTab;d:Row;open:(e:Editor)=>void;busy:boolean}){
 const items=(pairs:[string,any][])=> <dl className="s02-data">{pairs.map(([name,v])=><div key={name}><dt>{name}</dt><dd>{v||"Não informado"}</dd></div>)}</dl>;
 if(tab==="people")return <><div className="s02-detail-head"><div><h2>{d.full_name}</h2>{d.preferred_name&&<p>Nome social ou de preferência: {d.preferred_name}</p>}</div><Badge ok={d.identity_state==="documented"} text={d.identity_state==="documented"?"Documento informado":"Identidade pendente"}/></div>
 {items([["Nascimento",civil(d.birth_date)],["Documentos",(d.documents??[]).map((a:Row)=>a.kind+" "+a.masked).join(" · ")||"Não apresentados"],["Nome da mãe",d.mother_name],["Nome do pai",d.father_name],["Telefone",d.phone],["E-mail",d.email]])}
 <div className="s02-detail-section"><h3>Família</h3><p>{d.membership?[d.membership.display_name,relations[d.membership.relationship_code]].filter(Boolean).join(" · "):"Sem vínculo familiar atual. Organize o cadastro pela jornada de famílias."}</p></div>
 <div className="s02-detail-actions"><button className="primary" disabled={busy} onClick={()=>open({kind:"person-edit",row:d})}>Atualizar cadastro</button><button disabled={busy} onClick={()=>open({kind:"document",row:d})}>Revisar documento</button></div></>;
 if(tab==="households")return <><div className="s02-detail-head"><div><h2>{d.unit_reference}</h2><p>{[d.address_line,d.no_number?"Sem número":d.address_number,d.neighborhood].filter(Boolean).join(" · ")||"Endereço pendente"}</p></div><Badge ok={!!d.lot_id} text={d.lot_id?"Vinculado ao mapa":"Localização pendente"}/></div>{items([["CEP",d.postal_code],["Complemento",d.address_complement],["Ponto de referência",d.reference_point],["Moradores informados",d.declared_residents??"Não informado"]])}<div className="s02-detail-section"><h3>Famílias residentes ({d.families?.length??0})</h3>{(d.families??[]).map((f:Row)=><p key={f.id}>{f.display_name}</p>)}{!d.families?.length&&<p>Sem família vinculada.</p>}</div><div className="s02-detail-actions"><button className="primary" disabled={busy} onClick={()=>open({kind:"house-edit",row:d})}>Atualizar domicílio</button></div></>;
 if(tab==="families")return <><div className="s02-detail-head"><div><h2>{d.display_name??"Família"}</h2><p>{d.members?.length??0} integrante(s)</p></div><Badge ok={!d.closed_at} text={d.closed_at?"Família encerrada":"Família ativa"}/></div>
 <div className="s02-detail-section"><h3>Residência atual</h3><p>{d.residence?[d.residence.unit_reference,d.residence.address_line,d.residence.address_number,d.residence.neighborhood].filter(Boolean).join(" · "):"Domicílio ainda não vinculado"}</p>{!d.closed_at&&<button disabled={busy} onClick={()=>open({kind:"family-move",row:d})}>{d.residence?"Mudar residência":"Vincular domicílio"}</button>}</div>
 <div className="s02-detail-section"><div className="s02-section-heading"><h3>Integrantes</h3>{!d.closed_at&&<button disabled={busy} onClick={()=>open({kind:"member-add",row:d})}><Plus size={15}/> Incluir</button>}</div>
 {(d.members??[]).map((m:Row)=><div className="s02-member-row" key={m.id}><div><strong>{m.full_name}</strong><small>{relations[m.relationship_code]??"Parentesco pendente"}</small></div>{!d.closed_at&&<div><button disabled={busy} onClick={()=>open({kind:"member-transfer",row:d,member:m})}>Transferir</button><button disabled={busy} onClick={()=>open({kind:"member-remove",row:d,member:m})}>Registrar saída</button></div>}</div>)}
 {!d.closed_at&&(d.members??[]).length>1&&<button disabled={busy} onClick={()=>open({kind:"responsible",row:d})}>Alterar responsável familiar</button>}</div>
 <details className="s02-history"><summary>Histórico de vínculos e residências</summary>{(d.history??[]).map((h:Row)=><p key={h.id}>{h.full_name} · {relations[h.relationship_code]??"Integrante"} — {civil(h.valid_from)} até {civil(h.valid_until)}<br/><small>{h.close_reason}</small></p>)}{(d.residences??[]).map((h:Row)=><p key={h.id}>{h.unit_reference} · {h.address_line??""} — {civil(h.valid_from)} até {civil(h.valid_until)}<br/><small>{h.close_reason}</small></p>)}{!d.history?.length&&!d.residences?.length&&<p>Nenhuma alteração registrada.</p>}</details></>;
 return <><div className="s02-detail-head"><div><h2>{d.full_name}</h2><p>Registro de profissional a partir do mesmo cadastro de pessoa.</p></div><Badge ok={!!d.professional} text={d.professional?"Profissional cadastrado":"Ainda não registrado"}/></div>
 {!d.professional?<div className="s02-detail-actions"><button className="primary" disabled={busy} onClick={()=>open({kind:"professional-register",row:d})}>Registrar profissional</button></div>:<>
 <div className="s02-detail-section"><h3>Conta institucional</h3><p>{d.account?d.account.name+" · "+d.account.login:"Não vinculada"}.</p><p className="s02-muted">A associação de conta e pessoa não concede permissões clínicas por si só.</p><button disabled={busy} onClick={()=>open({kind:"professional-account",row:d})}>{d.account?"Revisar vínculo da conta":"Vincular conta"}</button></div>
 <div className="s02-detail-section"><div className="s02-section-heading"><h3>Lotações profissionais</h3><button disabled={busy} onClick={()=>open({kind:"posting-create",row:d})}><Plus size={15}/> Nova lotação</button></div>
 {(d.postings??[]).map((p:Row)=><div className="s02-member-row" key={p.id}><div><strong>{p.unit_name} · CBO {p.cbo_code}</strong><small>{p.team_name??"Sem equipe"} {p.microarea_name&&" · "+p.microarea_name} {p.hours_week&&" · "+p.hours_week+"h/semana"}</small><small>Início: {civil(p.valid_from)} {p.valid_until&&" · Encerramento: "+civil(p.valid_until)}</small>{p.end_reason&&<small>{p.end_reason}</small>}</div>{!p.valid_until&&<button disabled={busy} onClick={()=>open({kind:"posting-close",row:d,member:p})}>Encerrar vínculo</button>}</div>)}
 {!d.postings?.length&&<p>Nenhuma lotação profissional cadastrada.</p>}</div></>}</>;
}
export function RegistryWorkspace({start="people",actor,back,openMap}:{start?:RegistryTab;actor:string;back:()=>void;openMap?:()=>void}){
 const [tab,setTab]=useState<RegistryTab>(start),[ctx,setCtx]=useState<Row|null>(null),[loading,setLoading]=useState(true),[searching,setSearching]=useState(false),[busy,setBusy]=useState(false),[query,setQuery]=useState(""),[mode,setMode]=useState("name"),[results,setResults]=useState<Row[]>([]),[searched,setSearched]=useState(false),[detail,setDetail]=useState<Row|null>(null),[editor,setEditor]=useState<Editor|null>(null),[error,setError]=useState(""),[success,setSuccess]=useState(""),[pending,setPending]=useState<Locator|null>(()=>loadLocator(actor)),[receiptAbsent,setReceiptAbsent]=useState(false);
 const alive=useRef(true),seq=useRef(0),lock=useRef(false),resultsRef=useRef<HTMLDivElement>(null);
 async function context(){setLoading(true);try{const r=await api("registry_context");if(alive.current)setCtx(r)}catch(e){if(alive.current){setCtx(null);setError((e as Error).message)}}finally{if(alive.current)setLoading(false)}}
 useEffect(()=>{alive.current=true;void context();return()=>{alive.current=false;++seq.current}},[]);
 function switchTab(t:RegistryTab){++seq.current;setTab(t);setQuery("");setMode("name");setResults([]);setSearched(false);setDetail(null);setEditor(null);setSearching(false);setError("");setSuccess("")}
 async function search(){const n=++seq.current;setSearching(true);setError("");setResults([]);setDetail(null);try{const r=await lookupRows(kinds[tab],query,mode);if(alive.current&&seq.current===n){setResults(r);setSearched(true)}}catch(e){if(alive.current&&seq.current===n)setError((e as Error).message)}finally{if(alive.current&&seq.current===n)setSearching(false)}}
 async function loadDetail(id:string,t=tab){
  const n=++seq.current;setSearching(true);setDetail(null);
  try{let r:Row;if(t==="people"||t==="professionals"){r=await api("registry_person_detail",{person:id});if(t==="professionals"&&r.professional)r={...r,...await api("registry_professional_detail",{person:id}),professional:true};}
   else r=await api("registry_"+(t==="families"?"family":"household")+"_detail",{[t==="families"?"family":"household"]:id});
   if(alive.current&&n===seq.current)setDetail(r);
  }catch(e){if(alive.current&&n===seq.current)setError((e as Error).message)}finally{if(alive.current&&n===seq.current)setSearching(false)}
 }
 function open(e:Editor){if(pending)return;setError("");setSuccess("");setEditor(e)}
 function clearLocator(){sessionStorage.removeItem(locatorKey(actor));setPending(null);setReceiptAbsent(false)}
 async function confirmed(result:Row,op:string){
  clearLocator();if(!alive.current)return;setEditor(null);setError("");setSuccess(result.closed?"Tentativa encerrada sem gravação.":"Cadastro confirmado pelo servidor.");
  if(result.closed)return;
  await context();
  if(!alive.current)return;
  const dest=op.startsWith("registry_person_")||op==="registry_identifier_change"? "people":op.startsWith("registry_household_")?"households":op.startsWith("registry_family_")||op.startsWith("registry_member_")||op==="registry_responsible_change"?"families":"professionals";
  // Posting receipts contain a posting ID, never mistake it for the canonical person.
  let selectedId:string|undefined=op.startsWith("registry_posting_")?detail?.id:result.id;
  if(dest!==tab){setTab(dest);setQuery("");setResults([]);setSearched(false);setDetail(null);}
  if(selectedId&&typeof selectedId==="string")await loadDetail(selectedId,dest);
 }
 async function save(op:string,body:Row){
  if(lock.current||pending||!op)return;
  const locator={intent:crypto.randomUUID(),operation:op};
  try{sessionStorage.setItem(locatorKey(actor),JSON.stringify(locator));}catch{setError("Não foi possível guardar a identificação da tentativa. O cadastro não foi enviado.");return;}
  lock.current=true;setBusy(true);setPending(locator);setError("");setSuccess("");setReceiptAbsent(false);
  try{const r=await api(op,{...body,intent:locator.intent});if(!r?.ok)throw Error("O servidor não confirmou a gravação.");await confirmed(r,op);}
  catch(e){if(!alive.current)return;const status=(e as {status?:number}).status;if(status===400||status===401||status===403){clearLocator();setError((e as Error).message);return;}
   // Keep only the locator, never store sensitive form data in browser storage.
   try{const receipt=await api("registry_receipt",{intent:locator.intent});if(receipt?.operation===op&&receipt.result){await confirmed(receipt.result,op);return;}setReceiptAbsent(!receipt);}catch{}
   setError("Não foi possível confirmar a gravação. Confira a tentativa antes de enviar outro cadastro.");
  }finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 async function checkReceipt(close=false){
  if(!pending||lock.current)return;if(close&&!confirm("Confirma encerrar a tentativa sem repetir a gravação? O servidor preservará qualquer cadastro já confirmado."))return;
  lock.current=true;setBusy(true);setError("");
  try{const r=await api(close?"registry_close_intent":"registry_receipt",close?{...pending,confirmed:true}:{intent:pending.intent});if(r?.operation===pending.operation&&r.result)await confirmed(r.result,pending.operation);else{setReceiptAbsent(true);setError("Ainda não existe recibo confirmado. Você pode conferir novamente ou encerrar esta tentativa de forma segura.");}}
  catch(e){setError((e as Error).message)}finally{lock.current=false;if(alive.current)setBusy(false)}
 }
 function pendingPanel(){return pending&&(busy?<p className="s02-info" role="status">Confirmando gravação…</p>:<div className="s02-pending" role="status"><AlertCircle size={18}/><div><strong>Gravação a conferir</strong><p>Antes de iniciar outra atividade, confirme a tentativa anterior.</p><button type="button" onClick={()=>void checkReceipt()} disabled={busy}>Conferir gravação</button>{receiptAbsent&&<button type="button" onClick={()=>void checkReceipt(true)} disabled={busy}>Encerrar tentativa</button>}</div></div>)}
 const create=tab==="people"?"person-create":tab==="households"?"house-create":tab==="families"?"family-create":null;
 return <section className="s02" aria-label="Cadastro único da Saúde">
 <button className="quiet-back" onClick={back}><ChevronLeft size={17}/> Espaço MIA</button>
 <div className="s02-heading"><div><span className="s02-eyebrow"><UserRound size={17}/> Secretaria de Saúde</span><h1>Cadastro único da Saúde</h1><p className="s02-heading-copy">Uma identidade, um território e vínculos preservados ao longo do tempo.</p></div><button type="button" disabled={busy||loading} onClick={()=>{setError("");void context()}}><RefreshCw size={17}/> Atualizar</button></div>
 {!editor&&pendingPanel()}{!editor&&error&&<TransactionNotice kind="error" text={error} className="s02-error"/>}{success&&<TransactionNotice kind="success" text={success} onClose={()=>setSuccess(old=>old===success?"":old)} className="s02-success"/>}
 {loading&&!ctx?<p role="status">Consultando a base municipal…</p>:!ctx?<div className="s02-empty"><strong>Cadastro indisponível neste contexto.</strong><p>Confira o vínculo e atualize a consulta.</p></div>:<>
 <nav className="s02-tabs" aria-label="Cadastro único">{tabs.map(t=><button key={t.id} aria-pressed={tab===t.id} onClick={()=>switchTab(t.id)} disabled={busy||!!pending}><t.icon size={19}/> {names[t.id]}</button>)}</nav>
 <section className="s02-surface">
 <header className="s02-list-header"><div><h2>{names[tab]}</h2><p>{tab==="people"?"Localize a pessoa antes de criar outro cadastro.":tab==="households"?"Cadastre o domicílio a partir da edificação e lote do mapa.":tab==="families"?"Organize vínculos e mudanças sem duplicar cidadãos.":"Localize a pessoa e registre sua atuação na Saúde."}</p></div>
 {create&&<button className="primary" disabled={busy||!!pending||tab==="households"&&!ctx.territory_ready} onClick={()=>open({kind:create})}><Plus size={18}/> {tab==="people"?"Novo cidadão":tab==="households"?"Novo domicílio":"Nova família"}</button>}</header>
 {tab==="households"&&!ctx.territory_ready&&<div className="s02-info"><MapPin size={18}/><span>Para cadastrar domicílios, publique e compartilhe as camadas de lotes e edificações com a Saúde.</span>{openMap&&<button onClick={openMap}>Abrir mapa</button>}</div>}
 <form className="s02-search-row s02-main-search" onSubmit={e=>{e.preventDefault();if(query.trim())void search()}}>
 {(tab==="people"||tab==="professionals")&&<select aria-label="Pesquisar por" value={mode} onChange={e=>setMode(e.target.value)}><option value="name">Nome</option><option value="CPF">CPF</option><option value="CNS">CNS</option></select>}
 <input type="search" aria-label="Pesquisar cadastro" placeholder={tab==="households"?"Endereço ou identificação do domicílio":tab==="families"?"Nome da família ou responsável":"Nome ou documento do cidadão"} value={query} onChange={e=>setQuery(e.target.value)}/><button type="submit" disabled={searching||busy||!query.trim()}><Search size={17}/> Pesquisar</button></form>
 {searching&&<p className="s02-muted" role="status">Consultando cadastro…</p>}
 {searched&&!results.length&&!detail&&<div className="s02-empty"><Search size={28}/><strong>Nenhum cadastro encontrado.</strong><p>Confira os dados ou inicie um cadastro novo quando necessário.</p></div>}
 <div className={"s02-workspace"+(detail?" with-detail":"")}>
 {results.length>0&&<div ref={resultsRef} className="s02-results" aria-label="Resultados da pesquisa">{results.map(r=><button key={r.id} aria-pressed={detail?.id===r.id} disabled={busy} onClick={()=>void loadDetail(r.id)}><span><strong>{rowLabel(kinds[tab],r)}</strong><small>{rowSub(kinds[tab],r)}</small></span><ArrowRight size={16}/></button>)}</div>}
 {detail&&<aside className="s02-detail" aria-label="Ficha do cadastro">{results.length>0&&<button type="button" className="s02-results-back" disabled={busy||!!pending} onClick={()=>{setDetail(null);requestAnimationFrame(()=>resultsRef.current?.querySelector<HTMLElement>("button")?.focus())}}><ChevronLeft size={17}/> Voltar aos resultados</button>}<Detail tab={tab} d={detail} open={open} busy={busy||!!pending}/></aside>}
 {!searched&&!detail&&<div className="s02-empty"><Search size={30}/><strong>Comece procurando um cadastro.</strong><p>{tab==="professionals"?"Se o profissional ainda não é cidadão cadastrado, registre a pessoa primeiro.":"O sistema procura antes de criar para evitar duplicidades."}</p>{tab==="professionals"&&<button onClick={()=>switchTab("people")}>Ir para cidadãos</button>}</div>}
 </div></section></>}
 {editor&&ctx&&<MapModal key={editor.kind+":"+(editor.row?.id??"")} title={formTitles[editor.kind]} wide={["person-create","person-edit","house-create","house-edit","responsible"].includes(editor.kind)} busy={busy} close={()=>{setEditor(null);setError("")}}>
 {pendingPanel()}{error&&<TransactionNotice kind="error" text={error} className="s02-error"/>}
 <RegistryForm editor={editor} context={ctx} busy={busy||!!pending} submit={save} openMap={openMap?()=>{if(confirm("Abrir o mapa agora? Os dados ainda não salvos deste formulário serão descartados."))openMap()}:undefined}/>
 </MapModal>}
 </section>
}
