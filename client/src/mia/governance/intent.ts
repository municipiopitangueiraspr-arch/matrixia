export type GovAction="search"|"create"|"assign"|"effective"|"tasks"|"audit"|"listAccess"|"activation"|"credentials"|"requests"|"scopes"|"organization"|"availability"|"transfer"|"directoryAccess"|"weeklyAudit";
export type GovIntent={action:GovAction;name:string;email:string;roleHint:string;unitHint:string;visitOnly:boolean;readOnly?:boolean;accountOnly?:boolean;moduleHint?:string;desiredActive?:boolean;operationHint?:string;sourceHint?:string;destinationHint?:string};
export const DEFAULT_INTENT:GovIntent={action:"search",name:"",email:"",roleHint:"",unitHint:"",visitOnly:false};
const norm=(s:string)=>s.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase().trim();
const READ=/\b(?:consult\w*|verifi(?:c|qu)\w*|localiz\w*|list\w*|chec\w*|conf(?:er|ir)\w*|existe|possui|ver|ve|veja|busc\w*|pesquis\w*|consta)\b/;
const CREATE=/\b(?:cri(?:ar|e|a|amos)|cadastr(?:ar|e|a|amos)|convid(?:ar|e|a|amos)|adicion(?:ar|e|a)|inclu(?:ir|a|i))\b/;
const ASSIGN=/\b(?:liber\w*|conced\w*|atribu\w*|habilit\w*)\b/;
const STAFF=/\b(?:usuari[oa]s?|usari[oa]s?|convites?|servidor(?:a|as|es)?|contas?|governanca|permiss(?:ao|oes)|acessos?|alguem)\b/;
const HEALTH_STAFF=/\b(?:agentes? (?:comunitari[oa]s? (?:de )?)?(?:de )?saude|agentes? comunitari[oa]s?|profissiona(?:l|is) (?:da|de) saude|acs)\b/;
const CARE_OBJECT=/\b(?:pacientes?|cidada(?:o|os|s)?|familia(?:s)?|domicilios?|moradores?|prontuarios?|consultas? medicas?)\b/;
export const isCareRegistration=(text:string)=>CARE_OBJECT.test(norm(text));
const EXISTENCE=/\b(?:ja\s+(?:tem|possui|esta|consta)|(?:tem|possui)\s+(?:um\s+)?cadastro|esta cadastrad[oa]s?|consta (?:no|na) cadastro|cadastro\s+(?:existe|consta))\b/;
const NAMED=String.raw`[\p{Lu}][\p{Ll}\p{M}'-]+(?:\s+(?:(?:da|de|do|dos|das)\s+)?[\p{Lu}][\p{Ll}\p{M}'-]+){0,3}`;
const invalidName=/^(?:usuari[oa]s?|usari[oa]s?|servidor|cadastro|conta|modulo|governanca|acs|ubs|saude|visitas?|acesso|permissoes|agente|profissional|paciente|familia|novo|nova|para|qual|quais|quem|o|a|ja|agora|nao|so)$/;
function personHint(text:string):string{
 // Capture grammatical target and subject, not arbitrary capitalized words.
 // Name is only a search hint; no resolution or selection occurs here.
 const patterns=[
  String.raw`(?:[Tt]ransfira|[Tt]ransferir|[Tt]ransfere)\s+(?:[aAoO]\s+)?(${NAMED})(?=\s+(?:da|do|de)\s)`,
  String.raw`(?:^|[\s,;:])(?:[aAoO]\s+)?(${NAMED})(?=\s+(?:vai|ser[aá]|j[aá]|[ée]|tem|possui|consta|est[aá]|come[cç]a|trabalha|consegue|pode|continua|segue)(?![\p{L}]))`,
  String.raw`(?:(?:^|\s)(?:[àÀ]|ao|para|da|do|de|a|o)\s+(?:[aAoO]\s+)?)(${NAMED})(?=\s*(?:[.,;!?]|$|\b(?:j[aá]|tem|possui|vai|consegue|pode|continua|segue|como|na|no|e|acessar)\b))`,
  String.raw`(?:\b(?:tem|possui|liber[ae]|consulta|verifica)\s+(?:[aAoO]\s+)?)(${NAMED})(?=\s*(?:[.,;!?]|$))`,
 ];
 for(const p of patterns){const m=text.match(new RegExp(p,"u"));if(m?.[1]&&!invalidName.test(norm(m[1])))return m[1].trim();}
 // For lowercase speech transcripts, accept only a single word in a tightly
 // bounded subject or destination slot, never a role/unit or first homonym.
 const low=text.match(/\b(?:[aAoO]\s+)?([\p{L}'-]{2,40})(?=\s+(?:j[aá]\s+(?:tem|possui|est[aá]|consta)|consegue\s+acessar|pode\s+fazer|tem\s+cadastro)\b)/u)?.[1]||text.match(/(?:(?:^|\s)(?:para|ao|[àÀ])\s+(?:[aAoO]\s+)?)([\p{L}'-]{2,40})(?=\s*[.!?]?$)/u)?.[1]||"";
 return low&&!invalidName.test(norm(low))?low:"";
}
const futureDecision=(n:string)=>/\b(?:so|apenas|somente)\b.{0,100}\b(?:depois|apos|quando|se)\b.{0,75}\b(?:aval|sinal|ok|consent\w*|autoriz\w*|confirm\w*|aprov\w*|permit\w*)\b|\b(?:depois|apos|quando|se)\b.{0,80}\b(?:meu aval|minha autorizacao|minha confirmacao|minha aprovacao|minha permissao|meu consentimento|meu sinal|meu ok|eu (?:consent\w*|autoriz\w*|aprov\w*|confirm\w*|permit\w*|der))\b|\b(?:esper\w*|aguard\w*|segur\w*|suspend\w*)\b.{0,80}\b(?:aval|sinal|ok|consent\w*|confirm\w*|autoriz\w*|aprov\w*|permiss\w*|permi[tt]\w*)\b/.test(n);
const partialInviteConsent=(n:string)=>/\b(?:autoriz\w*|confirm\w*|convid\w*|convite|criacao|cri(?:ar|e|a)|cadastr(?:ar|e|a)|envi\w*)\b/.test(n)&&!(/\b(?:confira|confere|consulte|consulta|verifique|verifica|veja)\b/.test(n)&&/\b(?:so|somente|apenas)\b/.test(n))&&/\b(?:convite|convid\w*|contas?|cadastro|criacao|usuari[oa]s?|servidor(?:a|as|es)?)\b/.test(n)&&(/\b(?:so|apenas|somente|unicamente|exclusivamente)\b.{0,50}\b(?:convite|convid\w*|contas?|cadastro|criacao|usuari[oa]s?|servidor(?:a|as|es)?)\b/.test(n)||/\b(?:sem|nao)\b.{0,50}\b(?:atribui\w*|conced\w*|liber\w*|vincul\w*|acessos?|permissoes|modulos?|jornadas?)\b/.test(n));
const negativeWrite=(n:string)=>/\b(?:nao\s+(?:esta autorizad[oa]|estamos autorizados|foi autorizad[oa]|ha autorizacao|quero|queremos|preciso|precisamos|vou|vamos|iremos|irei|devo|devemos|podemos|posso|pretendo|pretendemos|desejo|gostaria|e (?:pra|para)|se deve|crie|criar|cadastre|cadastrar|adicione|adicionar|inclua|libere|liberar|conceda|conceder|atribua|atribuir|convide|convidar|autoriz\w*|confirm\w*|faca|envi\w*)|cancele|deixa quieto|desist\w*)\b/.test(n);
const capabilityQuestion=(n:string)=>/\bo que .* (?:consegue|pode) (?:fazer|acessar)\b|\bquais (?:acessos|permissoes)\b|\bacesso efetivo\b|\bver permiss\w*\b/.test(n);
// Separate local decisions from global intent. A negated write is never
// converted into a positive write just because another clause is affirmative.
const WRITE_VERB=/\b(?:cri\w*|cadastr\w*|convid\w*|mand\w*|envi\w*|reenvi\w*|atribu\w*|liber\w*|conced\w*|habilit\w*|desabilit\w*|ativ\w*|reativ\w*|desativ\w*|inativ\w*|suspend\w*|revog\w*|remov\w*|retir\w*|alter\w*|muda\w*|transf\w*|deleg\w*|distribu\w*|aprov\w*|recus\w*|inclu\w*|adicion\w*|recuper\w*|ajust\w*|editar|edite)\b/;
const isNegated=(clause:string)=>/(?:^|\b)(?:nao|sem|nunca|nem)\b/.test(clause);
const isRead=(clause:string)=>READ.test(clause)||EXISTENCE.test(clause)||capabilityQuestion(clause)||/\b(?:quais|quem|quantos|quantas|tem algum|ha algum|(?:esta|continua|segue) (?:suspens[oa]|ativ[oa]|valid[oa]|disponivel))\b/.test(clause);
function splitClauses(n:string){
 return n.split(/\s*(?:[;,!?]|\.(?![a-z0-9])|\bmas\b|\bporem\b|\be\s+(?=(?:nao|nem|depois|so|somente|apenas|consult\w*|verifi\w*|confir\w*|veja)\b)|\b(?:so|apenas|somente)\s+(?=(?:consult\w*|verifi\w*|confir\w*|chec\w*|veja|pesquis\w*|busc\w*)\b)|\s+(?=sem\s+))/).map(x=>x.trim()).filter(Boolean);
}
function decisions(n:string){
 const clauses=splitClauses(n);
 const reads=clauses.filter(c=>!isNegated(c)&&isRead(c)&&!/^\s*(?:antes de|depois de|apos|quando|se eu)\b/.test(c));
 const negatives=clauses.filter(c=>isNegated(c)&&WRITE_VERB.test(c));
 const positiveWrites=clauses.filter(c=>!isNegated(c)&&WRITE_VERB.test(c)&&!/^\s*(?:antes de|depois de|apos|quando|se eu)\b/.test(c)&&!isRead(c));
 return {clauses,reads,negatives,positiveWrites,readOnly:reads.length>0&&(negatives.length>0||/\b(?:so|apenas|somente)\s+(?:consult\w*|verifi\w*|confir\w*|chec\w*|veja|pesquis\w*|busc\w*)\b/.test(n)||/\b(?:depois|em seguida)\b.*\b(?:pergunt\w*|me pergunte)\b/.test(n))};
}
function originalClauses(text:string,clauses:string[]):string[]{
 let folded="",offset=0;const starts:number[]=[],ends:number[]=[];
 for(const ch of text){const f=ch.normalize("NFD").replace(/\p{Diacritic}/gu,"").toLowerCase();
  for(let j=0;j<f.length;j++){starts.push(offset);ends.push(offset+ch.length);}folded+=f;offset+=ch.length;
 }
 let cursor=0;const out:string[]=[];
 for(const clause of clauses){const i=folded.indexOf(clause,cursor);if(i<0)continue;
  out.push(text.slice(starts[i],ends[i+clause.length-1]));cursor=i+clause.length;
 }return out;
}
const emailsIn=(text:string)=>text.match(/[^\s@,;]+@[^\s@,;]+\.[^\s@,;.?!]+/gu)||[];
function uniqueHint(values:string[]):string{
 const u=new Map(values.filter(Boolean).map(v=>[norm(v),v]));
 return u.size===1?[...u.values()][0]:"";
}
const terminalWithdrawal=(n:string)=>/\b(?:pensando melhor|na verdade|melhor)\s*[,;:]?\s*(?:nao(?: precisa mais| quero mais| faca mais)?|deixa quieto|cancele?|cancela)\s*[.!?]*$|(?:^|[.,;!?]\s*)(?:nao precisa mais|nao quero mais|esquece|esqueca|deixa pra la|deixa para la|nao faca mais)\s*[.!?]*$/.test(n);
const moduleHint=(n:string)=>/\b(?:acs|census)\b/.test(n)?'census':/\bcompras\b/.test(n)?'compras':/\bbiblioteca\b/.test(n)?'biblioteca':/\bsaude\b/.test(n)?'Saúde':/\beducacao\b/.test(n)?'Educação':'';
function classifyExtended(n:string,reading:boolean):Partial<GovIntent>|null{
 const account=/\b(?:contas?|usuari[oa]s?|servidor(?:a|as|es)?|cadastros?)\b/.test(n);
 const activate=/\b(?:ativ\w*|reativ\w*|desativ\w*|suspend\w*|suspens\w*|inativ\w*|bloque\w*|desbloque\w*|desabilit\w*)\b/.test(n);
 const unavailable=/\b(?:desativ\w*|inativ\w*|suspend\w*|suspens\w*|desabilit\w*|bloque\w*)\b/.test(n)&&!/\bdesbloque\w*\b/.test(n);
 const modify=WRITE_VERB.test(n)&&!reading;
 if(/\btransf\w*\b/.test(n)&&/\b(?:educacao|saude|secretaria|unidade|servidor|departamento|vinculo)\b/.test(n))return {action:'transfer',readOnly:reading,sourceHint:n.match(/\b(?:da|do|de)\s+([a-z ]+?)(?=\s+para\b)/)?.[1],destinationHint:n.match(/\bpara\s+(?:a |o )?([a-z ]+?)(?=[.!?,;]|$)/)?.[1]};
 if((/\b(?:quem|quais (?:usuarios|servidores))\b.*\b(?:tem|possui)\b.*\bacesso\b/.test(n)||/\b(?:usuarios|servidores|pessoas)\s+(?:com|que (?:tem|possuem))\s+acesso\b/.test(n))&&!/\bacs\b/.test(n))return {action:'directoryAccess',readOnly:true,moduleHint:moduleHint(n)};
 if(/\b(?:o que|quais)\b.*\b(?:alterei|mudei|modifiquei|fiz)\b|\bauditoria\b.*\b(?:semana|periodo|hoje)\b/.test(n))return {action:'weeklyAudit',readOnly:true};
 if(!/\b(?:cri(?:ar|e|a)|cadastr(?:ar|e|a))\b.*\b(?:conta|usuari[oa]|servidor)\b/.test(n)&&/\b(?:credenciais?|senha provisoria|recuper\w* (?:o )?acesso|perdeu (?:o )?acesso|validade (?:do|de) convite|expiracao (?:do|de) convite|reenvi\w*|reemit\w*|convite\b.*\b(?:expir\w*|valid\w*|pendente))\b/.test(n))return {action:'credentials',readOnly:reading};
 if(/\b(?:solicitaco(?:es|ao)|solicitacao|pedidos?)\b.*\b(?:acesso|liberacao|pendentes?|aguardando)\b|\b(?:aguardando|esperando)\b.*\b(?:liberacao|acesso)\b/.test(n))return {action:'requests',readOnly:reading};
 if(/\b(?:escopos?|areas? de atuacao|areas? de acesso)\b/.test(n)&&/\b(?:atribui\w*|permiss\w*|unidade|servidor(?:a|as|es)?|vinculo|acesso|microarea)\b/.test(n))return {action:'scopes',readOnly:reading};
 if(/\b(?:deleg\w*|distribu\w*)\b/.test(n)&&/\b(?:tarefas?|jornadas?|permiss\w*|modulos?)\b/.test(n))return {action:'tasks',readOnly:reading,moduleHint:moduleHint(n)};
 if(/\b(?:estrutura organizacional|secretarias?|departamentos?|unidades? administrativ[ao]s?)\b/.test(n)&&(activate||modify||reading))return {action:'organization',readOnly:reading,desiredActive:activate?!unavailable:undefined};
 if(/\bmodulos?\b/.test(n)&&/\b(?:disponib\w*|disponive\w*|ativ\w*|desativ\w*|habilit\w*|desabilit\w*|inativ\w*)\b/.test(n))return {action:'availability',readOnly:reading,desiredActive:activate||/\b(?:habilit\w*|desabilit\w*)\b/.test(n)?!unavailable:undefined,moduleHint:moduleHint(n)};
 if(account&&activate)return {action:'activation',readOnly:reading,desiredActive:!unavailable};
 return null;
}
export type GovResolution={kind:"route";intent:GovIntent}|{kind:"clarify";name:string}|{kind:"hold"}|{kind:"none"};
export function resolveGovernanceRequest(text:string,context?:{inGovernance?:boolean}):GovResolution{
 if(text.length>500||/\b(?:cpf|cns)\s*(?::|=)?\s*\d{3}|\b(?:senha|password|token)\s*[:=]\s*\S+/iu.test(text))return {kind:"none"};
 const n=norm(text);
 let name=personHint(text),emailHint=uniqueHint(emailsIn(text));
 const decision=decisions(n);
 if(decision.readOnly){const originals=originalClauses(text,decision.reads);name=uniqueHint(originals.map(personHint));emailHint=uniqueHint(originals.flatMap(emailsIn));}
 const modalQuestion=/\?\s*$/.test(text)&&/\b(?:posso|pode|podemos|consegue|conseguimos|tem como)\b/.test(n)&&!/^\s*(?:pode (?:cri|cadastr|convid|liber|atribui|ativ|desativ|transf|deleg)\w*|quero|preciso)\b/.test(n);
 const conditional=futureDecision(n)||/\b(?:ainda nao decid\w*|nao sei se|estou em duvida|nao tenho certeza|talvez eu|vou pensar)\b/.test(n)||/\bantes de\b.*\b(?:me pergunte|pergunte|pergunta|consult[eao])\b/.test(n);
 const relayed=/\b(?:disse|falou|segundo|conforme)\b.*\b(?:autoriz\w*|pode|permit\w*)\b/.test(n);
 if((conditional||relayed)&&!decision.readOnly)return {kind:"hold"};
 if(terminalWithdrawal(n))return {kind:"hold"};
 const care=CARE_OBJECT.test(n);
 // Explicit patients, families and dwellings never become staff accounts
 // just because a staff role or the word 'cadastro' appears elsewhere.
 if(care)return {kind:"none"};
 const healthStaff=HEALTH_STAFF.test(n),staff=STAFF.test(n);
 const read=READ.test(n),create=CREATE.test(n),assign=ASSIGN.test(n),cap=capabilityQuestion(n);
 const accountRead=(read||EXISTENCE.test(n))&&/\b(?:cadastro|conta|usuari[oa]s?|servidor(?:a|as|es)?)\b/.test(n);
 const ambiguousRegistration=/\b(?:cadastro|cadastrad[oa]s?)\b/.test(n)&&!!name&&!staff&&!assign&&!healthStaff&&(read||EXISTENCE.test(n)||/\?\s*$/.test(text));
 const explicitContext=context?.inGovernance||/\bgovernanca\b/.test(n);
 const readClauses=decision.reads.join(" ");
 // A later "só consulta" does not erase the object of an affirmative
 // preceding question. If the read names only an attribute, borrow the noun
 // from the previous clause, never its negated command.
 const queriedContext=decision.readOnly?readClauses
   +(/\b(?:disponib\w*|disponive\w*|validade|expiracao)\b/.test(readClauses)&&!/\b(?:modulos?|convites?)\b/.test(readClauses)?(/\bmodulos?\b/.test(n)?" modulo":/\bconvites?\b/.test(n)?" convite":""):"")
   +(/\b(?:esta|continua|segue)\s+(?:ativ[oa]|suspens[oa])\b/.test(n)&&!/\b(?:contas?|usuari[oa]s?)\b/.test(readClauses)?" conta":""):n;
 const extended=classifyExtended(queriedContext,modalQuestion||decision.readOnly||decision.reads.length>0&&decision.positiveWrites.length===0);
 const accountOnly=partialInviteConsent(n)&&!modalQuestion&&decision.positiveWrites.length>0&&!/^\s*(?:autoriz\w*|confirm\w*)\b/.test(n)&&!decision.readOnly;
 const gov=!!extended||accountOnly||explicitContext&&decision.readOnly||decision.readOnly&&!!emailHint||staff||assign&&/\bvisitas?\b/.test(n)&&(/\b(?:cadastro|acs)\b/.test(n)||context?.inGovernance===true)||healthStaff&&(create||assign||/\bvai (?:ser|comecar como)\b/.test(n))||assign&&!!name||cap||accountRead||ambiguousRegistration;
 if(partialInviteConsent(n)&&!accountOnly&&!decision.readOnly&&/\b(?:autoriz\w*|confirm\w*|convid\w*|convite|criacao|crie|cadastre|envie)\b/.test(n))return {kind:"hold"};
 if(/\b(?:deixa para depois|deixe para depois|deixa pra depois|cancele|cancela|desisti|deixa quieto)\b/.test(n))return {kind:"hold"};
 if(!gov)return {kind:"none"};
 if(!decision.readOnly&&!accountOnly&&(negativeWrite(n)||decision.negatives.length)&&decision.positiveWrites.length===0)return {kind:"hold"};
 if(conditional||relayed){if(!decision.readOnly)return {kind:"hold"};}
 if(accountOnly){const email=emailHint;return {kind:"route",intent:{...DEFAULT_INTENT,name,email,action:"create",accountOnly:true}};}
 if(extended&&(!decision.readOnly||["credentials","requests","scopes","organization","availability","activation","directoryAccess","weeklyAudit","tasks"].includes(extended.action||"")))return {kind:"route",intent:{...DEFAULT_INTENT,...extended,name,email:emailHint}};

 // Consultation and explicit exclusion of a write can coexist. A future
 // condition or negative order must otherwise stop before legacy routing.
 const safeRead=decision.readOnly||(read||EXISTENCE.test(n))&&/\b(?:so|apenas|somente)\b.*\b(?:conf\w*|consult\w*|verifi\w*|veja|ve)\b/.test(n)&&/\b(?:sem|nao)\s+(?:criar|cadastrar|convidar|liberar|conceder|atribuir|adicionar)\b/.test(n);
 if(negativeWrite(n)&&!safeRead&&!(/\b(?:liber\w*|conced\w*)\b.*\bvisitas?\b/.test(n)&&/\bnao mexa\b/.test(n))||/\b(?:nao agora|amanha eu|por enquanto nao)\b/.test(n))return {kind:"hold"};
 if(ambiguousRegistration&&!explicitContext&&!safeRead)return {kind:"clarify",name};
 if(!read&&!create&&!assign&&!cap&&!EXISTENCE.test(n)&&!ambiguousRegistration&&!/\b(?:auditoria|permiss\w*|acesso)\b/.test(n))return {kind:"none"};
 let action:GovAction="search";
 if(/\bauditoria\b|\bhistorico de permiss/.test(n))action="audit";
 else if(/\bquem (?:tem|possui) acesso\b/.test(n))action="listAccess";
 else if(cap)action="effective";
 else if(assign&&!safeRead)action="assign";
 else if(create&&!read&&!EXISTENCE.test(n)&&!safeRead)action="create";
 else if(/\b(?:permiss\w* por jornada|revo\w* .*visita)\b/.test(n))action="tasks";
 const email=emailHint;
 const unitHint=text.match(/\b(UBS\s+[\p{L}\p{N} -]+?)(?=\s+(?:e|com|s[oó]|para|v[eê])\b|[.,;]|$)/iu)?.[1]?.trim()||"";
 return {kind:"route",intent:{action,name,email,...(safeRead?{readOnly:true}:{}),roleHint:/\bacs\b/.test(n)||/\bagentes? comunitari[oa]s?\b/.test(n)?"ACS":"",unitHint,visitOnly:!safeRead&&/\b(?:so|apenas|somente)\s+(?:fara\s+|as\s+)?visitas\b|\bliber\w*\s+(?:as\s+)?visitas\b/.test(n)}};
}
export function governanceIntent(text:string):GovIntent|null{
 const r=resolveGovernanceRequest(text);if(r.kind==="route")return r.intent;
 // Historical direct callers used this API for affirmative consultation.
 // The Hall must use resolveGovernanceRequest and clarify generic records.
 if(r.kind==="clarify"&&/^(?:consult\w*|verifi\w*|conf\w*|localiz\w*)\b/i.test(norm(text))){const scoped=resolveGovernanceRequest(text,{inGovernance:true});return scoped.kind==="route"?scoped.intent:null;}
 return null;
}
export const govIntentFromId=(id:string):GovIntent|null=>{
 const action=({"gov.users":"search","gov.invite":"create","gov.assign":"assign","gov.tasks":"tasks","gov.effective":"effective","gov.audit":"audit","gov.state":"activation","gov.credentials":"credentials","gov.review-invites":"requests","gov.units":"organization","gov.modules":"availability","gov.delegate":"tasks","gov.scopes":"scopes","gov.transfer":"transfer","gov.directory":"directoryAccess","gov.weekly-audit":"weeklyAudit"} as Record<string,GovAction>)[id];
 return action?{...DEFAULT_INTENT,action}:null;
};
export type GovCommand={kind:"pause"|"cancel"|"resume"|"review"|"wait"|"correct"|"partialInvite"|"unknown";name?:string};
export function governanceCommand(text:string):GovCommand{
 const n=norm(text);
 if(n.length>300||!n)return {kind:"unknown"};
 if(terminalWithdrawal(n))return {kind:"cancel"};
 if(/^nao[,;]\s*(?:continue|retome|prossiga)\b/.test(n)||/^nao quero deixar de continuar\b/.test(n))return {kind:"resume"};
 if(/^nao sei se quero continuar\b/.test(n))return {kind:"pause"};
 if(/^nao continue\b/.test(n))return {kind:"cancel"};
 if(/^(?:cancela|cancele?|cancelar|desisti|deixa quieto)\b/.test(n)||/\b(?:pensando melhor|na verdade|melhor)\s*[,;:]?\s*(?:cancela|cancelar|desisti|deixa quieto)\b/.test(n))return {kind:"cancel"};
 // The existing service cannot split the invitation from its initial allocation.
 // Detect constrained consent before generic authorization; do not infer joint consent.
 if(decisions(n).negatives.some(c=>/\b(?:convid\w*|convite|envi\w*|mand\w*|cri\w*|cadastr\w*)\b/.test(c))&&!decisions(n).positiveWrites.length)return {kind:"wait"};
 if(partialInviteConsent(n))return {kind:"partialInvite"};
 if(/\bnao\s+(?:autoriz\w*|confirm\w*|concord\w*|aceit\w*|permit\w*)\b/.test(n))return {kind:"wait"};
 if(futureDecision(n)||/\bantes de\b.*\bme pergunte\b/.test(n)||/\b(?:ainda nao decid\w*|nao sei se|estou em duvida|nao tenho certeza|vou pensar)\b/.test(n))return {kind:"wait"};
 // Preserve decision provenance; text is never a write authorization. The
 // only path to a write is the current, explicit review button.
 if(/\b(?:segundo|conforme|disse|falou|autorizou|acho|acredito|talvez|amanha|depois|quando|se eu|se estiver)\b/.test(n)&&/\b(?:autoriz\w*|confirm\w*|pode|liber\w*|faca)\b/.test(n))return {kind:"wait"};
 if(/\bdeix[ae] (?:para|pra) depois\b/.test(n))return {kind:"pause"};
 if(/\b(?:por enquanto|por ora|agora|neste momento)\b/.test(n)&&/\bnao\b.*\b(?:fac\w*|inici\w*|grav\w*|continu\w*|confirm\w*)\b/.test(n)||/^(?:paus\w*|aguard\w*|esper\w*|segur\w*)\b/.test(n))return {kind:"pause"};
 if(/^(?:cancela|cancele?|cancelar|desist\w*|deix\w* (?:quieto|pra la)|esquec\w*|nao quero mais)\b/.test(n))return {kind:"cancel"};
 const correction=text.match(/(?:na verdade|corrigindo|em vez disso|n[aã]o [ée] [^,;]+[,;]\s*[ée])\s*[,;:]?\s*(?:[ée]\s+)?(?:[aAoO]\s+)?([\p{L}][\p{L}\s'-]{1,80})[.!]?$/iu);
 if(correction)return {kind:"correct",name:correction[1].trim()};
 if(negativeWrite(n)&&!READ.test(n))return {kind:"wait"};
 if(/^(?:retom\w*|continu\w*|prossig\w*|pode continuar|pode retomar)\b/.test(n))return {kind:"resume"};
 if(/\b(?:autoriz\w*|confirm\w*|pode sim|pode gravar)\b/.test(n))return {kind:"review"};
 return {kind:"unknown"};
}
