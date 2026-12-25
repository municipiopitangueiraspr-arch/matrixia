import {describe,expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import type {User} from "@supabase/supabase-js";
import {Mia,MiaAvatar,MiaLogo} from "../Mia";
import {miaGreeting,MiaCompact} from "./MiaSpace";
const user:User={id:"synthetic",email:"person@example.invalid",user_metadata:{full_name:"Alex Teste"},app_metadata:{},aud:"authenticated",created_at:"2026-01-01"};
describe("Espaço MIA shared identity",()=>{
 it("greets by municipal São Paulo time, never repeats a full name",()=>{
  expect(miaGreeting(user,new Date("2026-12-25T13:00:00Z"))).toBe("Bom dia, Alex!");
  expect(miaGreeting(user,new Date("2026-12-25T18:00:00Z"))).toBe("Boa tarde, Alex!");
  expect(miaGreeting(user,new Date("2026-12-25T23:00:00Z"))).toBe("Boa noite, Alex!");
  expect(miaGreeting({...user,user_metadata:{}},new Date("2026-12-25T13:00:00Z"))).toBe("Bom dia!");
 });
 it("reuses original login art and each concurrent SVG has unique defs",()=>{
  const markup=renderToStaticMarkup(<><Mia/><MiaLogo inline/><MiaAvatar caption={false}/><MiaCompact onHome={()=>{}}/></>);
  const ids=[...markup.matchAll(/\sid="([^"]+)"/g)].map(x=>x[1]);
  expect(ids.length).toBeGreaterThan(10);expect(new Set(ids).size).toBe(ids.length);
  expect(markup.match(/Olá, eu sou a MIA\./g)).toHaveLength(1);
  expect(markup).toContain("Voltar ao Espaço MIA");
 });
});
