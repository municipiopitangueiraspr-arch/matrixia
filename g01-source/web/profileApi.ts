import { client } from "./api";
import type { PersonalProfile } from "./Profile";

// Use the already published G01 RPC. The server determines own identity
// from the authenticated session; target is supplied only in admin workflows.
export async function profileApi(target?:string,edit?:Record<string,unknown>):Promise<PersonalProfile> {
  if(!client)throw Error("Serviço de perfil indisponível.");
  const {data,error}=await client.rpc("mia_profile_g01",{p_target:target??null,p_edit:edit??null});
  if(error||!data||typeof data.name!=="string"||!Array.isArray(data.contexts))throw Error("Não foi possível confirmar o perfil. Confira seu vínculo ou tente novamente.");
  return data as PersonalProfile;
}
