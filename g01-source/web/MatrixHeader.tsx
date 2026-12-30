import { useId, useRef, useState } from "react";
import { Bell, ChevronDown, LogOut, Settings2, UserRound, ShieldCheck, KeyRound, RefreshCw } from "lucide-react";

import { ProfilePicture, contextKey, contextLabel, type WorkContext } from "./Profile";

// Same mark and header geometry as the original MatrixIA Espaço MIA.
function MatrixLogo() {
  const brand = useId();
  return <span className="mia-logo" aria-label="MatrixIA">
    <svg viewBox="0 0 90 60" aria-hidden="true">
      <defs><linearGradient id={brand}><stop stopColor="#4311d1"/><stop offset=".52" stopColor="#386ee4"/><stop offset="1" stopColor="#38e0c1"/></linearGradient></defs>
      <path fill={`url(#${brand})`} d="M2 43L14 11Q21 -4 33 8L46 24L60 7Q73 -5 79 12L89 43Q92 60 77 57Q73 56 64 41L55 52Q46 62 36 52L24 40L17 53Q-2 65 2 43Z"/>
      <path fill="#133b97" opacity=".35" d="M46 24L33 40L24 30L24 40L36 52Q46 62 55 52L64 41Z"/>
    </svg>Matrix<span>IA</span>
  </span>;
}

export function MatrixHeader({ name, fullName, job, home, manage, exit, openProfile, changePassword, refresh, photo, contexts = [], current, choose, busy = false, preview = false }: {
  name?: string; fullName?:string; job?:string|null; changePassword?:()=>void; refresh?:()=>void; home?: () => void; manage?: () => void; exit?: () => void;
  busy?: boolean; preview?: boolean; openProfile?:()=>void; photo?:string|null; contexts?:WorkContext[]; current?:WorkContext; choose?:(key:string)=>void;
}) {
  const [open, toggle] = useState(false);
  const [settings, setSettings] = useState(false);
  const account = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const close = () => { toggle(false); account.current?.focus(); };
  return <header className="mia-space-header">
    {home
      ? <button type="button" className="mia-brand-button" aria-label="Voltar ao Espaço MIA" disabled={busy} onClick={() => { toggle(false); setSettings(false); home(); }}><MatrixLogo/></button>
      : <div className="mia-brand-button"><MatrixLogo/></div>}
    <div className="mia-space-tools">
      {name && <>
        <button type="button" className="mia-icon-button" aria-label="Comunicados institucionais" title="Comunicados institucionais ainda não disponíveis nesta etapa" disabled><Bell size={23}/></button>
        {current && <span className="mia-current-context" title={contextLabel(current)}>{contextLabel(current)}</span>}
        {(manage || contexts.length > 1) && <div className="mia-account-wrap" onKeyDown={e=>{if(e.key==="Escape")setSettings(false)}}>
          <button type="button" className="mia-icon-button" aria-label="Administração" title="Contexto e administração" aria-expanded={settings} disabled={busy} onClick={()=>{toggle(false);setSettings(!settings)}}><Settings2 size={23}/></button>
          {settings&&<div className="mia-account-menu mia-settings-menu">
            {contexts.length>1&&<><strong>Trocar contexto</strong>{contexts.map(c=><button type="button" className="context-choice" key={contextKey(c)} aria-pressed={current&&contextKey(current)===contextKey(c)} onClick={()=>{choose?.(contextKey(c));setSettings(false)}}>{contextLabel(c)}</button>)}</>}
            {manage&&<button type="button" className="context-choice" onClick={()=>{setSettings(false);manage()}}><ShieldCheck size={18}/> Governança</button>}
          </div>}
        </div>}
        <div className="mia-account-wrap" onKeyDown={e => { if (e.key === "Escape" && open) { e.stopPropagation(); close(); } }}>
          <button ref={account} type="button" className="mia-account-button" aria-label="Minha conta" aria-expanded={open} aria-controls={menuId} disabled={busy} onClick={() => {setSettings(false);toggle(!open)}}><ProfilePicture name={name} photo={photo}/><span className="mia-account-copy"><strong>{name}</strong><small>{job||"Cargo não informado"}</small></span><ChevronDown size={17} aria-hidden="true"/></button>
          {open && <div className="mia-account-menu" id={menuId}>
            <div className="mia-menu-identity"><div className="mia-menu-portrait"><ProfilePicture name={fullName||name} photo={photo}/></div><div><strong>{fullName||name}</strong><small>{job||"Cargo não informado"}</small></div></div>
            {current&&<dl className="mia-menu-context"><div><dt>Secretaria</dt><dd>{current.section||"Prefeitura"}</dd></div>{current.department&&<div><dt>Departamento</dt><dd>{current.department}</dd></div>}<div><dt>Unidade de lotação</dt><dd>{current.unit||"Não informada"}</dd></div></dl>}
            {openProfile && <button type="button" className="context-choice" disabled={busy} onClick={()=>{toggle(false);openProfile()}}><UserRound size={17}/>Meu Perfil</button>}
            {changePassword && <button type="button" className="context-choice" disabled={busy} onClick={()=>{toggle(false);changePassword()}}><KeyRound size={17}/>Alterar senha</button>}
            {refresh && <button type="button" className="context-choice" disabled={busy} onClick={()=>{toggle(false);refresh()}}><RefreshCw size={17}/>Atualizar ambiente</button>}
            {exit && <button type="button" disabled={busy} onClick={() => { toggle(false); exit(); }}><LogOut size={17}/>{preview ? "Voltar ao login" : "Sair da conta"}</button>}
          </div>}
        </div>
      </>}
      {!name && exit && <button type="button" disabled={busy} onClick={exit}><LogOut size={17}/>Sair</button>}
    </div>
  </header>;
}
