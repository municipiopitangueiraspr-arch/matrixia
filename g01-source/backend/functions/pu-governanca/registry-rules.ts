// Adapted from the previous validated ACS identity and household rules.
// Validate format/check digits locally, never claim a registry-office lookup.
export function normalizedDocument(kind:"CPF"|"CNS",raw:unknown):string|null{
 if(raw===null||raw===undefined||raw==="")return null;
 if(typeof raw!=="string"||raw.length>40||!/^[0-9 .-]+$/.test(raw))throw Error("Documento inválido.");
 const s=raw.replace(/\D/g,"");
 if(kind==="CPF"){
  if(!/^\d{11}$/.test(s)||/^(\d)\1{10}$/.test(s))throw Error("CPF inválido.");
  const check=(n:number)=>{let sum=0;for(let i=0;i<n;i++)sum+=Number(s[i])*(n+1-i);const d=(sum*10)%11;return d===10?0:d;};
  if(check(9)!==Number(s[9])||check(10)!==Number(s[10]))throw Error("CPF inválido.");
 }else{
  if(!/^[12789]\d{14}$/.test(s)||[...s].reduce((a,v,i)=>a+Number(v)*(15-i),0)%11!==0)throw Error("CNS inválido.");
 }
 return s;
}
export const RELATIONS=["RESPONSIBLE","SPOUSE","CHILD","PARENT","MEMBER","OTHER"] as const;
export const HOUSEHOLD_OPTIONS={
 property_type:["CASA","APARTAMENTO","QUARTO","OUTRO","NAO_INFORMADO"],
 occupancy_status:["PROPRIO","ALUGADO","CEDIDO","OCUPADO","OUTRO","NAO_INFORMADO"],
 construction_material:["ALVENARIA","MADEIRA","MISTA","OUTRO","NAO_INFORMADO"],
 water_supply:["REDE_PUBLICA","POCO_NASCENTE","CISTERNA","CARRO_PIPA","OUTRA","NAO_INFORMADO"],
 water_treatment:["FILTRADA","FERVIDA","CLORADA","SEM_TRATAMENTO","OUTRO","NAO_INFORMADO"],
 sewage_disposal:["REDE_COLETORA","FOSSA_SEPTICA","FOSSA_RUDIMENTAR","CEU_ABERTO","OUTRO","NAO_INFORMADO"],
 toilet_available:["SIM","NAO","NAO_INFORMADO"],
 electricity_access:["REDE_PUBLICA","OUTRA_FONTE","SEM_ENERGIA","NAO_INFORMADO"],
 garbage_disposal:["COLETA_PUBLICA","QUEIMADO_ENTERRADO","CEU_ABERTO","OUTRO","NAO_INFORMADO"]
} as const;
export function stableJson(value:unknown):string{
 if(value===null||typeof value!=="object")return JSON.stringify(value)??"null";
 if(Array.isArray(value))return "["+value.map(stableJson).join(",")+"]";
 const object=value as Record<string,unknown>;return "{"+Object.keys(object).sort().filter(k=>object[k]!==undefined).map(k=>JSON.stringify(k)+":"+stableJson(object[k])).join(",")+"}";
}
export function validCivilDate(value:unknown,today:string):boolean{
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value>today||value<"0001-01-01")return false;
 const d=new Date(value+"T00:00:00Z");return !Number.isNaN(d.getTime())&&d.toISOString().slice(0,10)===value;
}
