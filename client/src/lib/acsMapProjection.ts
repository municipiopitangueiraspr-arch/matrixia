import type {Geometry} from "./acsFieldTerritory";
type Bounds={minX:number;maxX:number;minY:number;maxY:number};
type Shape={key:string;geometry:Geometry|null};
/** Project canonical WGS84 vertices once per immutable snapshot; no simplification or inference. */
export function prepareAcsMapProjection(shapes:readonly Shape[],width=930,height=560){
 let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
 const rings=new Map<string,number[][][]>();
 for(const shape of shapes){
   if(shape.geometry?.type!=="Polygon"||!Array.isArray(shape.geometry.coordinates))continue;
   const valid=shape.geometry.coordinates.filter(Array.isArray).map(r=>r.filter(p=>Array.isArray(p)&&p.length>=2&&p.every(Number.isFinite))).filter(r=>r.length>=3);
   if(!valid.length)continue;rings.set(shape.key,valid);
   for(const ring of valid)for(const [x,y] of ring){minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)}
 }
 const bounds:Bounds|null=Number.isFinite(minX)?{minX,maxX,minY,maxY}:null;
 const center=bounds?{x:(minX+maxX)/2,y:(minY+maxY)/2}:{x:0,y:0};
 const cosine=Math.max(.1,Math.cos(center.y*Math.PI/180));
 const scale=bounds?Math.min(width/(Math.max(maxX-minX,.000001)*cosine),height/Math.max(maxY-minY,.000001)):1;
 const project=(x:number,y:number)=>({x:500+(x-center.x)*scale*cosine,y:300-(y-center.y)*scale});
 const paths=new Map<string,string>();
 for(const [key,rs] of rings)paths.set(key,rs.map(r=>r.map(([x,y],i)=>{const p=project(x,y);return (i?"L":"M")+" "+p.x+" "+p.y}).join(" ")+" Z").join(" "));
 return {bounds,paths,project};
}
