/** Only a verified context without assignments enters this state. It never
 * grants a capability; retry revalidates the existing authenticated session. */
export function isAwaitingAssignments(context:unknown,uid:string):boolean {
 if(!context||typeof context!=="object")return false;
 const c=context as {status?:unknown;user?:{auth_user_id?:unknown;first_access_pending?:unknown};assignments?:unknown[];module_ids?:unknown[];is_administrator?:unknown};
 return c.status==="pending-assignment"&&c.user?.auth_user_id===uid&&c.user.first_access_pending===false
  &&c.is_administrator!==true&&Array.isArray(c.assignments)&&c.assignments.length===0&&Array.isArray(c.module_ids)&&c.module_ids.length===0;
}
export function GovernancePendingAssignment({onRefresh,onLogout}:{onRefresh:()=>void;onLogout:()=>void}){
 return <main className="app-shell"><section className="acs-entry-card"><h1>Aguardando liberação de módulos</h1><p>Seu cadastro está pronto. Um administrador precisa liberar as atividades que você poderá executar.</p><button type="button" onClick={onRefresh}>Verificar meu acesso</button><button type="button" onClick={onLogout}>Sair</button></section></main>;
}
