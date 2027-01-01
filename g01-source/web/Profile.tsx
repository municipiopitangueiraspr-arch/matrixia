import {TransactionNotice} from "./TransactionNotice";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { BriefcaseBusiness, Camera, Check, ChevronLeft, Layers, UserRound } from "lucide-react";
import { profileApi } from "./profileApi";

export type WorkContext = {id: string; role: string; sec: string|null; section: string|null; dept: string; department: string|null; unit: string|null; journeys: string[]; configured: boolean};
export type PersonalProfile = {name: string; job: string|null; preferred: string|null; phone: string|null; photo: string|null; contexts: WorkContext[]};
export const roleNames: Record<string,string> = {admin:"Administrador do sistema",prefeito:"Prefeito",secretario:"Secretário",operacional:"Servidor operacional",servidor:"Servidor comum"};
export const contextKey = (c:WorkContext) => JSON.stringify([c.id,c.dept]);
export const contextLabel = (c:WorkContext) => [roleNames[c.role] || c.role,c.section,c.department,c.unit].filter(Boolean).join(" · ");
export const safePhoto = (photo:unknown): photo is string => typeof photo === "string" && photo.length <= 90000 && /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(photo);
export function ProfilePicture({name,photo}:{name:string;photo?:string|null}) {
  const [failed, fail] = useState(false);
  useEffect(()=>fail(false),[photo]);
  const initials=name.trim().split(/\s+/).slice(0,2).map(p=>p[0]?.toUpperCase()).join("")||"U";
  return safePhoto(photo)&&!failed ? <img className="profile-picture" src={photo} alt={`Foto de ${name}`} onError={()=>fail(true)}/> : <span className="profile-initials" aria-hidden="true">{initials}</span>;
}

async function preparePhoto(file:File):Promise<string> {
  if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>8*1024*1024) throw Error("Escolha uma foto JPG, PNG ou WebP de até 8 MB.");
  const url=URL.createObjectURL(file);
  try {
    const image=new Image();
    await new Promise<void>((resolve,reject)=>{image.onload=()=>resolve();image.onerror=()=>reject(Error("Não foi possível abrir a foto."));image.src=url});
    const side=Math.min(image.naturalWidth,image.naturalHeight);
    if(!side||image.naturalWidth*image.naturalHeight>40_000_000) throw Error("Escolha uma foto de dimensões menores.");
    const canvas=document.createElement("canvas");canvas.width=canvas.height=256;
    const ctx=canvas.getContext("2d");if(!ctx)throw Error("Não foi possível preparar a foto.");
    ctx.fillStyle="#fff";ctx.fillRect(0,0,256,256);
    ctx.drawImage(image,(image.naturalWidth-side)/2,(image.naturalHeight-side)/2,side,side,0,0,256,256);
    for(const quality of [.86,.72,.55,.4]){const result=canvas.toDataURL("image/jpeg",quality);if(safePhoto(result))return result;}
    throw Error("Escolha uma foto menor.");
  } finally {URL.revokeObjectURL(url)}
}
export function ProfileView({profile,save,back,readonly=false}:{profile:PersonalProfile;save?:(edit:{preferred:string|null;phone:string|null;photo:string|null})=>Promise<PersonalProfile>;back:()=>void;readonly?:boolean}) {
  const [preferred,name]=useState(profile.preferred??""),[phone,tel]=useState(profile.phone??""),[photo,picture]=useState<string|null>(profile.photo),[busy,setBusy]=useState(false),[message,say]=useState(""),[error,setError]=useState(false);
  const imageVersion=useRef(0);
  const setMessage=(s:string,bad=false)=>{say(s);setError(bad)};
  async function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();if(!save||busy)return;
    const p=phone.trim();if(p&&(!/^[0-9+() .-]{8,24}$/.test(p)||p.replace(/\D/g,"").length<8||p.replace(/\D/g,"").length>15)){setMessage("Confira o telefone informado.",true);return}
    setBusy(true);setMessage("");
    try{const r=await save({preferred:preferred.trim()||null,phone:p||null,photo:photo||null});name(r.preferred??"");tel(r.phone??"");picture(r.photo);setMessage("Perfil atualizado com sucesso.")}
    catch(e){setMessage(e instanceof Error?e.message:"Não foi possível salvar.",true)}finally{setBusy(false)}
  }
  return <section className="profile-page">
    <button className="quiet-back" onClick={back}><ChevronLeft/>Espaço MIA</button>
    <div className="profile-heading"><span className="eyebrow">Minha identidade digital</span><h1>Meu Perfil</h1><p>Personalize a forma como você aparece no MatrixIA.</p></div>
    <div className="profile-grid">
      <section className="card profile-person">
        <div className="profile-portrait"><ProfilePicture name={preferred||profile.name} photo={photo}/></div>
        <h2>{preferred||profile.name}</h2><p>{profile.job||"Cargo ainda não cadastrado"}</p>
        {!readonly&&<><label className="profile-file"><Camera size={18}/> Alterar foto<input aria-label="Alterar foto" type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={async e=>{const f=e.target.files?.[0];e.target.value="";if(!f)return;const seq=++imageVersion.current;setBusy(true);setMessage("");try{const value=await preparePhoto(f);if(seq===imageVersion.current)picture(value)}catch(e){if(seq===imageVersion.current)setMessage((e as Error).message,true)}finally{if(seq===imageVersion.current)setBusy(false)}}}/></label>
        {photo&&<button type="button" className="subtle" disabled={busy} onClick={()=>{++imageVersion.current;picture(null)}}>Remover foto</button>}</>}
        <p className="muted"><BriefcaseBusiness size={15}/> Identidade vinculada à prefeitura</p>
      </section>
      <section className="card">
        <h2>Meus dados</h2>
        <p className="muted">O nome cadastral e o cargo são informações institucionais.</p>
        <form onSubmit={submit}>
          <label>Nome cadastral<input value={profile.name} readOnly/></label>
          <label>Como prefere ser chamado?<input name="preferred" maxLength={80} value={preferred} onChange={e=>name(e.target.value)} disabled={readonly||busy}/></label>
          <label>Telefone<input name="phone" type="tel" maxLength={24} value={phone} onChange={e=>tel(e.target.value)} disabled={readonly||busy} placeholder="(00) 00000-0000"/></label>
          <label>Cargo principal<input value={profile.job??"Não cadastrado"} readOnly/></label>
          {message&&<TransactionNotice kind={error?"error":"success"} className={error?"profile-error":"profile-success"} text={message} onClose={()=>say(old=>old===message?"":old)}/>}
          {!readonly&&<button className="primary" disabled={busy}><Check size={18}/>{busy?"Aguarde…":"Salvar meu perfil"}</button>}
        </form>
      </section>
    </div>
    <section className="card profile-contexts"><h2><Layers size={20}/> Minhas lotações e jornadas</h2><p className="muted">A Governança define seu cargo, papéis, lotações e permissões.</p>
      {!profile.contexts.length&&<p>Nenhuma lotação cadastrada.</p>}
      {profile.contexts.map(c=><article key={contextKey(c)} className="context-row"><div><strong>{contextLabel(c)}</strong><p>{c.journeys.length?c.journeys.join(" · "):"Nenhuma jornada atribuída"}</p></div></article>)}
    </section>
  </section>
}

type Dept={code:string;name:string;sec:string};
export function AdminProfile({subject,departments}:{subject:string;departments:Dept[]}) {
  const [profile,set]=useState<PersonalProfile|null>(null),[message,say]=useState(""),[loading,busy]=useState(true),[job,setJob]=useState(""),[placement,select]=useState(""),[dept,pick]=useState("");
  const generation=useRef(0);
  async function load(){const gen=++generation.current;busy(true);say("");try{const p=await profileApi(subject);if(gen!==generation.current)return;set(p);setJob(p.job??"")}catch(e){if(gen===generation.current)say((e as Error).message)}finally{if(gen===generation.current)busy(false)}}
  useEffect(()=>{set(null);select("");pick("");void load();return()=>{generation.current++}},[subject]);
  async function update(edit:Record<string,unknown>){const gen=++generation.current;busy(true);say("");try{const p=await profileApi(subject,edit);if(gen===generation.current){set(p);setJob(p.job??"");say("Dados institucionais atualizados.")}}catch(e){if(gen===generation.current)say((e as Error).message)}finally{if(gen===generation.current)busy(false)}}
  const placements=Array.from(new Map((profile?.contexts??[]).filter(c=>c.sec).map(c=>[c.id,c])).values());
  const selected=placements.find(c=>c.id===placement);
  const options=departments.filter(d=>d.sec===selected?.sec&&!profile?.contexts.some(c=>c.id===placement&&c.dept===d.code&&c.configured));
  return <section className="card profile-admin"><h2><UserRound size={20}/> Identidade funcional</h2>
    {message&&<TransactionNotice kind="success" text={message} onClose={()=>say(old=>old===message?"":old)}/>}{!profile?<><p>{loading?"Consultando…":"Não foi possível consultar este perfil."}</p>{!loading&&<button onClick={()=>void load()}>Tentar novamente</button>}</>:<>
      <form onSubmit={e=>{e.preventDefault();void update({job:job.trim()||null})}}><label>Cargo principal<input value={job} maxLength={100} onChange={e=>setJob(e.target.value)} disabled={loading}/></label><button disabled={loading}>Salvar cargo</button></form>
      <h3>Lotações por departamento</h3>
      {profile.contexts.map(c=><div className="context-row" key={contextKey(c)}><span>{contextLabel(c)}<em>{c.journeys.length?c.journeys.join(" · "):"Sem jornadas atribuídas"}</em></span>{c.configured&&c.dept&&!c.journeys.length&&<button disabled={loading} onClick={()=>{if(confirm("Retirar a lotação deste departamento?"))void update({placement:c.id,dept:c.dept,remove:"yes"})}}>Retirar</button>}</div>)}
      {placements.length>0&&<form onSubmit={e=>{e.preventDefault();if(selected&&options.some(x=>x.code===dept)){void update({placement,dept,journeys:[]});pick("")}}}><label>Vínculo da secretaria<select required value={placement} onChange={e=>{select(e.target.value);pick("")}} disabled={loading}><option value="">Escolha</option>{placements.map(c=><option key={c.id} value={c.id}>{c.section} · {roleNames[c.role]}</option>)}</select></label><label>Departamento<select required value={dept} onChange={e=>pick(e.target.value)} disabled={!selected||loading}><option value="">Escolha</option>{options.map(d=><option key={d.code} value={d.code}>{d.name}</option>)}</select></label><button disabled={!selected||!dept||loading}>Adicionar lotação</button></form>}
      <p className="muted">Jornadas aparecerão aqui quando forem cadastradas no catálogo do sistema.</p>
      </>}
  </section>
}
