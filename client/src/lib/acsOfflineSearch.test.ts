import {describe,it,expect} from "vitest";
import {assertNextSearch,preparedSearchNext} from "./acsOfflineSearch";
import {latestEsusRevision,safeEsusPrefill} from "./acsOfflineEsus";
import type {OfflineData} from "./acsSecureOffline";
import type {Question} from "./acsEsusBase";
const first={task_id:"first",version:2,task_status:"ABERTA",need_status:"PENDENTE",due_date:"2020-01-01"};
const base=()=>({lease:{tasks:["acs.busca.registrar"]},catalogs:{searchNext:first,searchNextConsumed:false},operations:[]} as unknown as OfflineData);
const adj={p_task:"first",p_expected:2,p_action:"ADIAR_SEM_CONTATO",p_mode:null,p_reason:"Solicitação justificada",p_date:"2099-01-01",p_days:null};
describe("busca obrigatória offline",()=>{
 it("permite somente a próxima tarefa autorizada e versão preparada",()=>{const d=base();expect(preparedSearchNext(d)?.task_id).toBe("first");expect(()=>assertNextSearch(d,adj)).not.toThrow();expect(()=>assertNextSearch(d,{...adj,p_task:"other"})).toThrow();expect(()=>assertNextSearch(d,{...adj,p_expected:1})).toThrow()});
 it("adiamento sem contato exige motivo, modalidade nula e data futura",()=>{const d=base();for(const a of [{...adj,p_mode:"TELEFONE"},{...adj,p_reason:""},{...adj,p_date:"2000-01-01"}])expect(()=>assertNextSearch(d,a)).toThrow()});
 it("bloqueia nova execução até confirmação e nova preparação",()=>{const d=base();d.catalogs.searchNextConsumed=true;expect(preparedSearchNext(d)).toBeNull();expect(()=>assertNextSearch(d,adj)).toThrow()});
});
it("complemento usa última revisão e não reaproveita opções inválidas",()=>{
 const q=(key:string,revision:number,options:string[],parent_key:string|null=null,parent_value:string|null=null):Question=>({key,revision,subject_type:"PESSOA",block:"TESTE",step:1,prompt:key,kind:"SELECT",options,parent_key,parent_value});
 const qs=[q("a",1,["ANTIGO"]),q("a",2,["SIM","NAO"]),q("b",2,["X"],"a","SIM")];
 expect(latestEsusRevision(qs,"PESSOA","TESTE")).toBe(2);expect(safeEsusPrefill(qs.filter(q=>q.revision===2),{a:"ANTIGO",b:"X"})).toEqual({});expect(safeEsusPrefill(qs.filter(q=>q.revision===2),{a:"SIM",b:"X"})).toEqual({a:"SIM",b:"X"});
});
