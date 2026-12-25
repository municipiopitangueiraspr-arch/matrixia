import {supabase} from "@/lib/supabase";
import {DraftError} from "@/lib/acsFieldDrafts";
export type SubjectType="DOMICILIO"|"FAMILIA"|"PESSOA";
export type Question={subject_type:SubjectType;block:string;revision:number;step:number;key:string;prompt:string;kind:"TEXT"|"INTEGER"|"DATE"|"SELECT";options:string[]|null;parent_key:string|null;parent_value:string|null;required_for_reference?:boolean};
export type Answers=Record<string,string|null>;
export type Block={block:string;version:number;revision:number;answers:Answers;updated_at:string};
export type Preparation={contract_revision:number;status:string;transmission_enabled:false;items:Array<{instrument:string;local_status:string;records:number;incomplete_header:number}>;historical_contacts_without_snapshot:number;historical_registrations_without_snapshot:number;missing_reference?:{households_missing_postal_code:number;people_missing_document:number;people_sex_needs_mapping:number;people_mother_unconfirmed:number;presential_contacts_missing_time:number;presential_contacts_without_reference:number;legacy_complements:number;current_complements_with_missing_fields:number}};
async function call<T>(name:string,args:Record<string,unknown>={}):Promise<T>{const {data,error}=await supabase.rpc(name,args);if(error)throw new DraftError(error.message,error.code);return data as T;}
export const readComplement=(kind:SubjectType,id:string)=>call<{questions:Question[];blocks:Block[]}>("health_acs_esus_read",{p_subject_type:kind,p_subject:id});
export const saveComplement=(op:string,kind:SubjectType,id:string,block:string,expected:number|null,answers:Answers,reason:string,catalogRevision=2)=>call<{id:string;version:number}>("health_acs_esus_save",{p_operation:op,p_subject_type:kind,p_subject:id,p_block:block,p_revision:catalogRevision,p_expected:expected,p_answers:answers,p_reason:reason});
export const preparationSummary=()=>call<Preparation>("health_acs_esus_preparation_summary");
export function visibleQuestions(questions:Question[],answers:Answers){return questions.filter(q=>!q.parent_key||answers[q.parent_key]===q.parent_value);}
export function visibleAnswers(questions:Question[],answers:Answers):Answers{return Object.fromEntries(visibleQuestions(questions,answers).map(q=>[q.key,answers[q.key]??null]));}

export function prefillComplement(questions:Question[],prior:Answers):Answers {
 const result:Answers={};
 for(const q of questions){if(!Object.hasOwn(prior,q.key))continue;const v=prior[q.key];
 if(v!==null&&q.kind==="SELECT"&&!q.options?.includes(v))continue;
 if(!q.parent_key||result[q.parent_key]===q.parent_value)result[q.key]=v;
 }return result;
}
