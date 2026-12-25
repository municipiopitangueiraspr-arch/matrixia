// Navigation is a projection of the current server context, never a grant.
// The ACS RPCs still revalidate every individual operation and microarea.
export type AcsEntryPolicy={fieldOnly:boolean;acsModule:boolean;contextValid:boolean};
export function acsEntryPolicy(value:unknown,knownFieldProfile=false):AcsEntryPolicy{
 const x=Array.isArray(value)&&value.length===1?value[0]:value;
 if(!x||typeof x!=="object")return {fieldOnly:false,acsModule:false,contextValid:false};
 const c=x as Record<string,unknown>;
 if(!Array.isArray(c.assignments)||typeof c.status!=="string")return {fieldOnly:false,acsModule:false,contextValid:false};
 const assignments=c.assignments.filter(a=>a&&typeof a==="object") as Record<string,unknown>[];
 if(assignments.length!==c.assignments.length)return {fieldOnly:false,acsModule:false,contextValid:false};
 const valid=c.status==="ready"||c.status==="pending-assignment";
 const fieldOnly=valid&&(assignments.length>0?assignments.every(a=>a.role_id==="ACS"):knownFieldProfile)&&c.is_administrator!==true;
 const acsModule=c.status==="ready"&&assignments.some(a=>a.role_id==="ACS"&&Array.isArray(a.module_ids)&&a.module_ids.includes("census"));
 return {fieldOnly,acsModule,contextValid:valid};
}
