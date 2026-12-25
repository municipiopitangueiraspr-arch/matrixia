import {useAcsGovernance} from "./AcsGovernanceContext";
import {EsusComplementEntry} from "./AcsEsusComplement";
import {AcsContactHub} from "./AcsContactPanel";
import {AcsBuildingInventory} from "./AcsBuildingInventory";
import {AcsFamilyPanel} from "./AcsFamilyPanel";
import {useEffect,useState} from "react";
import {listFieldHouseholds,type FieldHousehold,type FamilyJourneyTarget} from "@/lib/acsFieldDrafts";
export function AcsHouseholdPanel({lot,building,map,onNew,onUpdate,onFamilyJourney,onInventoryConfirmed}:{lot:string;building:string;map:string;onNew?:(lot:string,building:string,map:string)=>void;onUpdate?:(household:string,map:string)=>void;onFamilyJourney?:(t:FamilyJourneyTarget)=>void;onInventoryConfirmed?:()=>void}){
 const can=useAcsGovernance();
 const [selected,setSelected]=useState<string|null>(null);
 const [connected,setConnected]=useState(navigator.onLine);
 useEffect(()=>{const check=()=>setConnected(navigator.onLine);window.addEventListener("online",check);window.addEventListener("offline",check);return()=>{window.removeEventListener("online",check);window.removeEventListener("offline",check);};},[]);
 const [items,setItems]=useState<FieldHousehold[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState("");
 useEffect(()=>{let alive=true;setItems([]);setSelected(null);setLoading(true);setError("");
 if(!connected){setLoading(false);return()=>{alive=false;};}
 listFieldHouseholds(lot,building,map).then(i=>{if(alive)setItems(i)}).catch(e=>{if(alive)setError(e instanceof Error?e.message:"Não foi possível consultar domicílios.")}).finally(()=>{if(alive)setLoading(false)});
 return()=>{alive=false;};},[lot,building,map,connected]);
 return <section aria-label="Domicílios na edificação"><h4>Domicílios vinculados</h4>{!connected?<p>Reconecte para consultar os domicílios.</p>:loading?<p role="status">Consultando...</p>:error?<p role="alert">{error}</p>:<>
 <p>{items.length?items.length+" domicílio(s) ativo(s)":"Nenhum domicílio canônico registrado."}</p>
 <ul>{items.map(h=><li key={h.id}><strong>{h.unit_reference}</strong> · {h.declared_residents} morador(es) declarados {onUpdate&&can("acs.cadastro.atualizar_domicilio")&&<button onClick={()=>onUpdate(h.id,map)}>Atualizar domicílio</button>}<EsusComplementEntry kind="DOMICILIO" id={h.id}/><AcsContactHub subject={{kind:"DOMICILIO",id:h.id,label:h.unit_reference}}/>{onFamilyJourney&&can("acs.cadastro.familia_pessoa","acs.cadastro.movimentar","acs.cadastro.obito","acs.cadastro.consultar","acs.esus.complementar")&&<button aria-expanded={selected===h.id} onClick={()=>setSelected(s=>s===h.id?null:h.id)}>Famílias e pessoas</button>}{selected===h.id&&onFamilyJourney&&<AcsFamilyPanel household={h.id} map={map} onJourney={onFamilyJourney}/>}</li>)}</ul>
 {onNew&&can("acs.cadastro.domicilio")&&<button className="acs-primary" onClick={()=>onNew(lot,building,map)}>Cadastrar outro domicílio</button>}{can("acs.cadastro.domicilio","acs.cadastro.atualizar_domicilio")&&<AcsBuildingInventory lot={lot} building={building} map={map} onConfirmed={onInventoryConfirmed}/>}</>}</section>;
}
