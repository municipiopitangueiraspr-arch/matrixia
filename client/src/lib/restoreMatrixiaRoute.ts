/** Recover only known same-origin Pages routes through the existing 404
 * redirect. Never accept external redirects, tokens, unknown route parameters,
 * arbitrary paths or a restored URL that displaces an Auth callback. */
const supported=/^\/matrixia\/(?:governanca\/?|acs-offline\/?|compras\/(?:saldo|ajuste_saldo|reconciliacao|pedido|enviar_pedido|ajustar_itens|responder_devolucao|aprovacao|entrega|recebimentos|previsao_entrega|consumo|liberacao_reserva|encerramento|estorno|cancelamento|pendencia)\/?)$/;
const knownParams=["pedido","ata","item","estorno","ocorrencia","reserva"];
export function restoredMatrixiaPath(raw:string|null,current:URL):string|null{
 if(!raw||!/^https?:$/.test(current.protocol)||current.search||current.hash||!["/matrixia","/matrixia/"].includes(current.pathname))return null;
 try{
  const target=new URL(raw,current.origin);
  if(target.origin!==current.origin||target.username||target.password||target.hash)return null;
  const pathname=target.pathname.replace(/\/$/,"");
  if(!supported.test(pathname))return null;
  const q=new URLSearchParams();
  if(pathname.startsWith("/matrixia/compras/"))for(const [key,val] of target.searchParams){
   if(!knownParams.includes(key)||q.has(key))return null;
   if(key==="reserva"? !/^[a-f0-9-]{8,80}$/i.test(val):!/^[1-9]\d{0,14}$/.test(val))return null;
   q.set(key,val);
  }else if(target.search)return null;
  return pathname+(q.size?"?"+q.toString():"");
 }catch{return null}
}
export function restoreMatrixiaRoute(){
 try{
  const raw=sessionStorage.getItem("redirect");sessionStorage.removeItem("redirect");
  const restored=restoredMatrixiaPath(raw,new URL(window.location.href));if(restored)window.history.replaceState({}, "",restored);
 }catch{/* storage blocked: remain at the login root */}
}
