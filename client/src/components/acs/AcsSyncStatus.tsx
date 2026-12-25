import {legacyAcsStoragePresent} from "@/lib/acsOfflineStore";
import {AcsOfflineWorkspace} from "./AcsOfflineEntry";
export function AcsSyncStatus({userId,onWork,onMap}:{userId:string;onWork:()=>void;onMap:()=>void}){
 return <>{legacyAcsStoragePresent()&&<p role="alert" className="acs-inline-message">Este dispositivo tem registros locais da versão anterior, que não foram incorporados automaticamente ao cofre protegido. Não copie nem apague esses registros; procure a gestão para revisão segura.</p>}<AcsOfflineWorkspace userId={userId} onBack={onWork}/><button onClick={onMap}>Abrir mapa conectado</button></>;
}
