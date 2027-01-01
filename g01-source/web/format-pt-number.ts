/** Display decimal strings from PostgreSQL without treating their decimal dot as a Brazilian grouping separator. */
export function formatPtNumber(value:unknown):string {
 if(value===null||value===undefined||value==="")return "—";
 const text=String(value);const m=/^(-?)(\d+)(?:\.(\d+))?$/.exec(text);
 if(!m)return text;
 const whole=m[2].replace(/\B(?=(\d{3})+(?!\d))/g,".");const fraction=(m[3]??"").replace(/0+$/,"");
 return m[1]+whole+(fraction?","+fraction:"");
}
