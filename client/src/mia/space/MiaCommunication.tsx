import {useState} from "react";
import {noticeImageUrl,type MiaNotice,type MiaNotices} from "./contextualData";
function NoticeImage({notice}:{notice:MiaNotice}){
 const [error,setError]=useState(false);
 const src=noticeImageUrl(notice.image_path);
 if(error||!src)return <p className="mia-context-image-fallback" role="status">Imagem indisponível. {notice.image_alt}</p>;
 return <img src={src} alt={notice.image_alt} loading="lazy" decoding="async" referrerPolicy="no-referrer" style={{maxWidth:"100%",maxHeight:360,objectFit:"contain"}} onError={()=>setError(true)}/>;
}
export function MiaCommunication({notices,onRefresh}:{notices:MiaNotices;onRefresh:()=>void}){
 return <section aria-label="Comunicados institucionais" className="mia-communication">
 <h2>Comunicados institucionais</h2>
 {notices.status==="loading"?<p role="status">Consultando comunicados…</p>:notices.status==="offline"?<p>Reconecte-se para consultar os comunicados vigentes.</p>:notices.status==="unavailable"?<p role="alert">Não foi possível consultar os comunicados agora.</p>:notices.status==="unsupported"?<p>Comunicados indisponíveis neste contexto.</p>:notices.rows.length===0?<p>Nenhum comunicado vigente.</p>:<div className="mia-communication-list">{notices.rows.map(n=><article key={n.id} className="mia-communication-item"><h3>{n.title}</h3>{n.body&&<p style={{whiteSpace:"pre-wrap"}}>{n.body}</p>}<NoticeImage key={n.image_path} notice={n}/></article>)}</div>}
 {notices.status!=="loading"&&notices.status!=="offline"&&<button type="button" onClick={onRefresh}>Atualizar comunicados</button>}
 </section>
}
