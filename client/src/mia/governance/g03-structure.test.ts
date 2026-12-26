import {describe,it,expect,vi} from "vitest";
vi.mock("@/lib/supabase",()=>({supabase:{}}));
import {validatedStructure,unitDraft,descendants,unitValidation,moduleValidation,draftValidation,structureKey,matchesStructure,structureFilter,type UnitRecord,type StructureSnapshot} from "./structureService";
const root:UnitRecord={id:"root",code:"PM",name:"Prefeitura",parent_id:null,is_active:true,unit_type:"MUNICIPIO",description:"",sort_order:0,child_count:1,assignment_count:1,effective_count:1,team_count:0,establishment_count:0};
const leaf:UnitRecord={...root,id:"leaf",name:"Secretaria",code:"SEC",parent_id:"root",unit_type:"SECRETARIA",child_count:0,assignment_count:0,effective_count:0};
const s:StructureSnapshot={version:"v",units:[root,leaf],module_write_supported:true,modules:[
 {id:"compras",label:"Compras",description:"",icon_name:null,status_label:"Disponível",sort_order:1,is_ready:true,technical_ready:true,protected:false,assignment_count:1,effective_count:1},
 {id:"futuro",label:"Futuro",description:"",icon_name:null,status_label:"Indisponível",sort_order:2,is_ready:false,technical_ready:false,protected:false,assignment_count:0,effective_count:0},
 {id:"governance",label:"Governança",description:"",icon_name:null,status_label:"Disponível",sort_order:3,is_ready:true,technical_ready:false,protected:true,assignment_count:1,effective_count:1}
]};
describe("G03 estrutura compartilhada",()=>{
 it("valida retorno íntegro",()=>expect(validatedStructure(s)).toEqual(s));
 it("não assume consulta vazia ou contagem não confirmada",()=>expect(()=>validatedStructure({...s,units:[{...root,effective_count:null}]})).toThrow());
 it("preserva hierarquia e normaliza filtro",()=>{expect(descendants(s.units,"root").size).toBe(2);expect(structureFilter(s.units,x=>x.name,"SECRETÁRIA")).toEqual([leaf]);});
 it("admite editar unidade folha",()=>expect(unitValidation({...unitDraft(leaf),name:"Editada"},s)).toBeNull());
 it("rejeita unidade raiz desativada",()=>expect(unitValidation({...unitDraft(root),is_active:false},s)).toContain("protegido"));
 it("rejeita ciclo e órfã",()=>{expect(unitValidation({...unitDraft(leaf),parent_id:"leaf"},s)).toContain("ciclo");expect(unitValidation({...unitDraft(leaf),parent_id:null},s)).toContain("superior")});
 it("rejeita código duplicado",()=>expect(unitValidation({...unitDraft(leaf),code:"PM"},s)).toContain("Já existe"));
 it("não reativa com vínculos pendentes",()=>expect(unitValidation({...unitDraft(leaf),is_active:true},{...s,units:[root,{...leaf,is_active:false,assignment_count:1}]})).toContain("restaurar"));
 it("protege equipes de mudanças estruturais",()=>expect(unitValidation({...unitDraft(leaf),is_active:false},{...s,units:[root,{...leaf,team_count:1}]})).toContain("equipes"));
 it("módulo tecnicamente indisponível não ativa",()=>expect(moduleValidation({id:"futuro",is_ready:true},s)).toContain("implantação"));
 it("recuperação administrativa protegida",()=>expect(moduleValidation({id:"governance",is_ready:false},s)).toContain("recuperação"));
 it("não grava sem contrato confirmado",()=>expect(moduleValidation({id:"compras",is_ready:false},{...s,module_write_supported:false})).toContain("contrato"));
 it("chave de revisão muda com alvo, versão e motivo",()=>{const d={kind:"organization",unit:unitDraft(leaf)} as const;const key=structureKey(d,"v","Motivo");expect(structureKey(d,"v2","Motivo")).not.toBe(key);expect(structureKey(d,"v","Outro")).not.toBe(key);expect(structureKey({...d,unit:{...d.unit,name:"Outro"}},"v","Motivo")).not.toBe(key)});
 it("confere resultado só pelo estado observável",()=>{expect(matchesStructure({kind:"organization",unit:unitDraft(leaf)},s)).toBe(true);expect(matchesStructure({kind:"availability",module:{id:"compras",is_ready:false}},s)).toBe(false)});
 it("motivo obrigatório, sem efeitos",()=>expect(()=>draftValidation({kind:"availability",module:{id:"compras",is_ready:false}},s,"")).toThrow());
});
