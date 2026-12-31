export type QueuePage={page:number;page_size:number;total:number;shown:number;pages:number};
export function QueuePager({value,busy,onPage}:{value?:QueuePage|null;busy:boolean;onPage:(page:number)=>void}){
 if(!value)return null;
 const first=value.shown?(value.page-1)*value.page_size+1:0,last=value.shown?first+value.shown-1:0;
 return <div className="ubs-actions" aria-label="Paginação da fila" style={{justifyContent:"space-between",gap:8,flexWrap:"wrap",marginTop:12}}>
  <span role="status" aria-live="polite" className="ubs-foot" style={{margin:0}}>{value.shown?first+"–"+last:"0"} de {value.total} · Página {value.page}/{value.pages}</span>
  <div className="ubs-actions"><button type="button" disabled={busy||value.page<=1} onClick={()=>onPage(value.page-1)}>Anterior</button><button type="button" disabled={busy||value.page>=value.pages} onClick={()=>onPage(value.page+1)}>Próxima</button></div>
 </div>;
}
