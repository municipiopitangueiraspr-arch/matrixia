import {expect,it} from "vitest";
import {prepareAcsMapProjection} from "./acsMapProjection";
it("preserva vértices e anéis de polígonos; não fabrica geometria ausente",()=>{
 const ring=[[0,0],[0,4],[4,4],[4,0],[0,0]],hole=[[1,1],[2,1],[2,2],[1,2],[1,1]];
 const p=prepareAcsMapProjection([{key:"outer",geometry:{type:"Polygon",coordinates:[ring,hole]}},{key:"missing",geometry:null}]);
 expect(p.bounds).toEqual({minX:0,maxX:4,minY:0,maxY:4});
 const d=p.paths.get("outer")!;expect(d.match(/M /g)).toHaveLength(2);expect(d.match(/L /g)).toHaveLength(8);expect(d.match(/ Z/g)).toHaveLength(2);expect(p.paths.has("missing")).toBe(false);
 const point=p.project(2,2);expect(point).toEqual({x:500,y:300});
});
