import type { Feature } from "./dxf.ts";
export type Item=Feature & {source:string; valid?:boolean; fingerprint:string};
function minRotation(a:string[]) {
  const n=a.length;if(!n)return a;let i=0,j=1,k=0;
  while(i<n&&j<n&&k<n){const x=a[(i+k)%n],y=a[(j+k)%n];if(x===y){k++;continue;}if(x>y){i+=k+1;if(i===j)i++;}else{j+=k+1;if(i===j)j++;}k=0;}
  const start=Math.min(i,j);return a.slice(start).concat(a.slice(0,start));
}
export function geometryKey(f:Feature){
  const points:string[]=[];for(let i=0;i<f.xy.length;i+=2)points.push(JSON.stringify([f.xy[i],f.xy[i+1]]));
  if(f.closed)while(points.length>1&&points[0]===points.at(-1))points.pop();
  const reverse=[...points].reverse();
  const a=JSON.stringify(f.closed?minRotation(points):points),b=JSON.stringify(f.closed?minRotation(reverse):reverse);
  return JSON.stringify([f.kind,f.closed,a<b?a:b,f.text??null,f.block??null]);
}
export function delta(old:Item[],next:Item[]){
  const groups=(items:Item[])=>{const m=new Map<string,Item[]>();for(const f of items){const a=m.get(f.fingerprint)??[];a.push(f);m.set(f.fingerprint,a);}return m;};
  const a=groups(old),b=groups(next),same:{old:Item;next:Item}[]=[],added:Item[]=[],absent:Item[]=[],ambiguous:{old:Item[];next:Item[]}[]=[];
  for(const k of new Set([...a.keys(),...b.keys()])){
    const x=a.get(k)??[],y=b.get(k)??[];
    if(x.length>1||y.length>1)ambiguous.push({old:x,next:y});
    else if(x.length&&y.length)same.push({old:x[0],next:y[0]});
    else if(y.length)added.push(y[0]);else absent.push(x[0]);
  }
  const removedByRef=new Map(absent.filter(x=>x.ref).map(x=>[x.ref,x]));
  const changed=added.filter(x=>x.ref&&removedByRef.has(x.ref)).map(x=>({old:removedByRef.get(x.ref)!,next:x}));
  const changedOld=new Set(changed.map(x=>x.old.source)),changedNew=new Set(changed.map(x=>x.next.source));
  return {same,added:added.filter(x=>!changedNew.has(x.source)),absent:absent.filter(x=>!changedOld.has(x.source)),ambiguous,changed};
}
export function summarize(d:ReturnType<typeof delta>){return {unchanged:d.same.length,added:d.added.length,absent:d.absent.length,changed:d.changed.length,ambiguous:d.ambiguous.length};}
