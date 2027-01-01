import type {MapFeature} from "./MapDrawing";
export type PendingLot={lot_id:string;source_reference:string};
export type Area={id:string;display_name:string};
export const areaPalette=["#2463a6","#278054","#8b4baf","#b55b1a","#13888b","#b33f71","#627171"];
export function balancedAreas(lots:PendingLot[],features:MapFeature[],areas:Area[]){
  if(areas.length<2||lots.length<areas.length||lots.length>2000)return [];
  const bySource=new Map(features.map(f=>[f.source,f]));
  const points=lots.map(l=>{
    const f=bySource.get(l.source_reference);
    if(!f?.closed||f.valid===false||!f.xy.length)return null;
    let minx=Infinity,maxx=-Infinity,miny=Infinity,maxy=-Infinity;
    for(let i=0;i<f.xy.length;i+=2){minx=Math.min(minx,f.xy[i]);maxx=Math.max(maxx,f.xy[i]);miny=Math.min(miny,f.xy[i+1]);maxy=Math.max(maxy,f.xy[i+1]);}
    if(!Number.isFinite(minx+maxx+miny+maxy))return null;
    return {lot:l,feature:f,x:(minx+maxx)/2,y:(miny+maxy)/2};
  });
  if(points.some(p=>!p)||new Set(lots.map(l=>l.lot_id)).size!==lots.length)return [];
  const valid=points.filter((p):p is NonNullable<typeof p>=>!!p);
  const spread=(axis:"x"|"y")=>Math.max(...valid.map(p=>p[axis]))-Math.min(...valid.map(p=>p[axis]));
  const axis=spread("x")>=spread("y")?"x":"y",other=axis==="x"?"y":"x";
  valid.sort((a,b)=>a[axis]-b[axis]||a[other]-b[other]||a.lot.source_reference.localeCompare(b.lot.source_reference));
  let next=0;const floor=Math.floor(valid.length/areas.length),extra=valid.length%areas.length;
  return [...areas].sort((a,b)=>a.display_name.localeCompare(b.display_name,"pt-BR",{numeric:true})||a.id.localeCompare(b.id)).map((area,index)=>{
    const entries=valid.slice(next,next+(floor+(index<extra?1:0)));next+=entries.length;
    return {area,color:areaPalette[index%areaPalette.length],entries};
  });
}
