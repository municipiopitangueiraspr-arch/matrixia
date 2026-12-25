import {describe,it,expect} from "vitest";
import {boundedPreparation} from "./acsOfflineBounded";
describe("preparação offline limitada",()=>{
 it("preserva ordem e limita concorrência a cinco requisições",async()=>{
 let active=0,peak=0;const seen:number[]=[];
 const rows=await boundedPreparation(Array.from({length:32},(_,i)=>i),async i=>{active++;peak=Math.max(peak,active);await new Promise(r=>setTimeout(r,1+i%4));seen.push(i);active--;return i*2});
 expect(peak).toBe(5);expect(seen.length).toBe(32);expect(rows).toEqual(Array.from({length:32},(_,i)=>i*2));
 });
 it("cancelamento não inicia novas consultas e não devolve snapshot parcial",async()=>{
 const c=new AbortController();let started=0,release!:()=>void;const gate=new Promise<void>(r=>{release=r});
 const task=boundedPreparation(Array.from({length:80},(_,i)=>i),async i=>{started++;await gate;return i},c.signal);
 expect(started).toBe(5);c.abort();release();await expect(task).rejects.toThrow("cancelada");expect(started).toBe(5);
 });
 it("falha interrompe agendamento e limites são explícitos",async()=>{
 let started=0;await expect(boundedPreparation([1,2,3,4,5,6,7],async i=>{started++;if(i===1)throw Error("fixture");return i})).rejects.toThrow("fixture");
 expect(started).toBeLessThan(7);
 await expect(boundedPreparation([1],async i=>i,undefined,7)).rejects.toThrow("Limite");
 await expect(boundedPreparation(new Array(10001).fill(0),async i=>i)).rejects.toThrow("Limite");
 });
});
