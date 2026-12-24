// RPCs return at most 101 scoped rows: 100 visible and one look-ahead.
export const ACS_PAGE_SIZE=100;
export function QueuePager({page,count,onPage,busy=false}:{page:number;count:number;onPage:(page:number)=>void;busy?:boolean}){
 return <nav aria-label="Paginação da lista"><button disabled={busy||page===0} onClick={()=>onPage(page-1)}>Anterior</button><span role="status"> Página {page+1} · {Math.min(count,ACS_PAGE_SIZE)} registros </span><button disabled={busy||count<=ACS_PAGE_SIZE} onClick={()=>onPage(page+1)}>Próxima</button></nav>;
}
