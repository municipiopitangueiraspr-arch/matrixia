import {AcsFamilyResponsibility} from "./AcsFamilyResponsibility";
import {useAcsGovernance} from "./AcsGovernanceContext";
import {EsusComplementEntry} from "./AcsEsusComplement";
import {AcsSearchPanel} from "./AcsSearchPanel";
import {DemandEntry} from "./HealthDemandPanel";
import {AcsFollowupPanel} from "./AcsFollowupPanel";
import {AcsContactHub} from "./AcsContactPanel";
import {AcsFamilyMovePanel} from "./AcsFamilyMovePanel";
import {AcsMovementPanel} from "./AcsMovementPanel";
import {useEffect,useState} from "react";
import {listFieldFamilies,type FieldFamily,type FamilyJourneyTarget} from "@/lib/acsFieldDrafts";
export function AcsFamilyPanel({household,map,onJourney,onlyFamily,onTrackDemand}:{household:string;map:string;onlyFamily?:string;onJourney:(t:FamilyJourneyTarget)=>void;onTrackDemand?:(id:string)=>void}){
 const can=useAcsGovernance();
 const [families,setFamilies]=useState<FieldFamily[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(""),[moving,setMoving]=useState<{family:string;member:string}|null>(null),[refresh,setRefresh]=useState(0),[familyMove,setFamilyMove]=useState<string|null>(null),[followPerson,setFollowPerson]=useState<string|null>(null),[searchPerson,setSearchPerson]=useState<string|null>(null),[responsibility,setResponsibility]=useState<string|null>(null);
 useEffect(()=>{let alive=true;setFamilies([]);setError("");setLoading(true);
 listFieldFamilies(household).then(x=>{if(alive)setFamilies(onlyFamily?x.filter(f=>f.id===onlyFamily):x)}).catch(e=>{if(alive)setError(e instanceof Error?e.message:"Não foi possível consultar famílias.");}).finally(()=>{if(alive)setLoading(false)});
 return()=>{alive=false;};},[household,refresh,onlyFamily]);
 const open=(flow:"FAMILIA"|"PESSOA",family:string|null=null,member:string|null=null)=>onJourney({household,map,flow,family,member});
 return <section aria-label="Famílias do domicílio"><h4>Famílias</h4>
 {loading?<p role="status">Consultando...</p>:error?<p role="alert">{error}</p>:<>
 {!families.length&&<p>Nenhuma família cadastrada.</p>}
 {families.map(f=><article key={f.id} className="acs-journey-card"><strong>{f.reference}</strong><p>{f.members.length} de {f.declared_members} integrante(s) vinculados · {f.members.some(m=>m.responsible)?"Responsável definido":"Responsável pendente"}</p>
 {f.pending_reviews>0&&<p>{f.pending_reviews} revisão(ões) de identidade aguardando análise.</p>}
 {can("acs.cadastro.familia_pessoa")&&<button onClick={()=>open("FAMILIA",f.id)}>Atualizar família</button>}{can("acs.cadastro.familia_pessoa")&&f.members.some(m=>!m.responsible)&&<button onClick={()=>setResponsibility(f.id)}>Alterar responsável familiar</button>}{responsibility===f.id&&<AcsFamilyResponsibility family={f} onDone={()=>{setResponsibility(null);setRefresh(r=>r+1)}} onClose={()=>setResponsibility(null)}/>}<EsusComplementEntry kind="FAMILIA" id={f.id}/><AcsContactHub subject={{kind:"FAMILIA",id:f.id,label:f.reference}} people={f.members.map(m=>({id:m.person_id,label:m.name}))}/>{can("acs.cadastro.movimentar")&&<button onClick={()=>setFamilyMove(f.id)}>Registrar mudança da família inteira</button>}{familyMove===f.id&&<AcsFamilyMovePanel family={f.id} onDone={()=>{setFamilyMove(null);setRefresh(r=>r+1)}} onCancel={()=>setFamilyMove(null)}/>}
 <ul>{f.members.map(m=><li key={m.id}>{m.name}{m.responsible?" · Responsável":""}{can("acs.cadastro.familia_pessoa")&&<button onClick={()=>open("PESSOA",f.id,m.id)}>Atualizar integrante</button>}<EsusComplementEntry kind="PESSOA" id={m.person_id}/><AcsContactHub subject={{kind:"PESSOA",id:m.person_id,label:m.name}} onTrackDemand={onTrackDemand}/><DemandEntry person={m.person_id} name={m.name} familyCandidates={f.members.map(x=>({id:x.person_id,label:x.name}))} onTrackDemand={onTrackDemand}/>{can("acs.busca.registrar","acs.busca.consultar")&&<button onClick={()=>setSearchPerson(v=>v===m.person_id?null:m.person_id)}>Buscas ativas</button>}{searchPerson===m.person_id&&<AcsSearchPanel person={m.person_id}/>}{can("acs.acompanhamento.registrar","acs.acompanhamento.consultar")&&<button onClick={()=>setFollowPerson(v=>v===m.person_id?null:m.person_id)}>Acompanhamentos</button>}{followPerson===m.person_id&&<AcsFollowupPanel person={m.person_id} name={m.name} onTrackDemand={onTrackDemand}/>}{can("acs.cadastro.movimentar","acs.cadastro.obito")&&<button onClick={()=>setMoving({family:f.id,member:m.id})}>{can("acs.cadastro.movimentar")?can("acs.cadastro.obito")?"Registrar mudança ou óbito":"Registrar mudança":"Comunicar óbito"}</button>}{moving?.family===f.id&&moving?.member===m.id&&<AcsMovementPanel member={m} members={f.members} onCancel={()=>setMoving(null)} onDone={()=>{setMoving(null);setRefresh(r=>r+1)}}/>}</li>)}</ul>
 {can("acs.cadastro.familia_pessoa")&&<button onClick={()=>open("PESSOA",f.id)}>Incluir integrante</button>}</article>)}
 {!onlyFamily&&can("acs.cadastro.familia_pessoa")&&<button className="acs-primary" onClick={()=>open("FAMILIA")}>Cadastrar outra família</button>}</>}
 </section>;
}
