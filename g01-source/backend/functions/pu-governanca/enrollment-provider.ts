import {password,PublicError,verifiedEnrollmentIdentity,type Enrollment,type ProviderIdentity} from "./service.ts";
type Response={data:{user:ProviderIdentity|null};error:null|{status?:number;code?:string}};
type Provider={getUserById:(id:string)=>Promise<Response>;createUser:(body:{id:string;email:string;password:string;email_confirm:boolean;app_metadata:Record<string,unknown>})=>Promise<Response>};
export async function ensureEnrollmentIdentity(provider:Provider,r:Enrollment,provided:unknown,resuming:boolean){
 if(!r.provider_subject||!r.requested_role||r.completed_at)throw new PublicError("Reserva sem comprovação ou já concluída.");
 let lookup=await provider.getUserById(r.provider_subject),providerCreated=false;
 if(lookup.error){
  // Do not treat a timeout, auth error, or unexpected 404 as an absent account.
  if(lookup.error.status!==404||lookup.error.code!=="user_not_found")throw new PublicError("Não foi possível verificar a identidade. A reserva foi preservada.");
  if(resuming&&!provided)return {needsPassword:true} as const;
  const result=await provider.createUser({id:r.provider_subject,email:r.login+"@usuarios.matrixia.invalid",password:password(provided),email_confirm:true,app_metadata:{matrixia_enrollment:r.intent}});
  if(result.error||!result.data.user)throw new PublicError("A criação não foi confirmada. Confira a reserva antes de repetir.");
  verifiedEnrollmentIdentity(r,result.data.user);
  providerCreated=true;
  lookup=await provider.getUserById(r.provider_subject);
 }
 if(lookup.error||!lookup.data.user)throw new PublicError("O provedor não confirmou a identidade. A reserva permanece para conferência.");
 verifiedEnrollmentIdentity(r,lookup.data.user);
 return {user:lookup.data.user,providerCreated} as const;
}
