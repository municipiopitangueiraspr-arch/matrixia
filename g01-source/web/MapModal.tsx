import {useEffect,useRef,type ReactNode} from "react";
import {X} from "lucide-react";
export function MapModal({title,children,close,busy=false,wide=false}:{title:string;children:ReactNode;close:()=>void;busy?:boolean;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null);
 useEffect(()=>{const el=ref.current;if(!el)return;const previous=document.activeElement as HTMLElement|null;if(typeof el.showModal==="function"&&!el.open)el.showModal();else el.setAttribute("open","");
   return()=>{if(typeof el.close==="function"&&el.open)el.close();previous?.focus?.();};},[]);
 return <dialog ref={ref} className={"m03-dialog"+(wide?" m03-dialog-wide":"")} aria-label={title} onCancel={e=>{e.preventDefault();if(!busy)close();}}>
   <div className="m03-dialog-header"><h2>{title}</h2><button type="button" aria-label="Fechar painel" disabled={busy} onClick={close}><X size={20}/></button></div>
   <div className="m03-dialog-body">{children}</div>
 </dialog>;
}
