// @vitest-environment jsdom
import React,{act} from "react";
import {createRoot} from "react-dom/client";
import {expect,it,vi} from "vitest";
import {QueuePager} from "./QueuePager";
(globalThis as typeof globalThis&{IS_REACT_ACT_ENVIRONMENT:boolean}).IS_REACT_ACT_ENVIRONMENT=true;
it("only proceeds when the scoped server page has a look-ahead row",async()=>{
 const node=document.createElement("div"),root=createRoot(node),move=vi.fn();
 try{await act(async()=>root.render(<QueuePager page={0} count={101} onPage={move}/>));
 const [prev,next]=node.querySelectorAll("button");
 expect(prev.disabled).toBe(true);expect(next.disabled).toBe(false);expect(node.textContent).toContain("100 registros");
 await act(async()=>next.click());expect(move).toHaveBeenCalledWith(1);
 await act(async()=>root.render(<QueuePager page={1} count={4} onPage={move}/>));
 expect(next.disabled).toBe(true);expect(prev.disabled).toBe(false);expect(node.textContent).toContain("4 registros");
 }finally{await act(async()=>root.unmount());}
});
