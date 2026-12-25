import {describe,it,expect} from "vitest";
import {restoredMatrixiaPath} from "./restoreMatrixiaRoute";
const root=new URL("https://example.invalid/matrixia/");
describe("Pages route restoration",()=>{
 it("preserves recognized same-origin route and validated identifiers without redirecting elsewhere",()=>{
  expect(restoredMatrixiaPath("https://example.invalid/matrixia/compras/pedido?pedido=154",root)).toBe("/matrixia/compras/pedido?pedido=154");
  expect(restoredMatrixiaPath("/matrixia/governanca",root)).toBe("/matrixia/governanca");
  expect(restoredMatrixiaPath("/matrixia/acs-offline/",root)).toBe("/matrixia/acs-offline");
 });
 it("does not overwrite explicit auth callbacks or accept unknown paths/tokens/other origins",()=>{
  for(const path of ["https://evil.invalid/matrixia/governanca","/other","/matrixia/compras/delete","/matrixia/compras/pedido?pedido=-1","/matrixia/compras/pedido?token=secret","/matrixia/governanca#access_token=x","/matrixia/compras/pedido?pedido=1&pedido=2"])expect(restoredMatrixiaPath(path,root)).toBeNull();
  expect(restoredMatrixiaPath("/matrixia/governanca",new URL("https://example.invalid/matrixia/?code=auth"))).toBeNull();
 });
});
