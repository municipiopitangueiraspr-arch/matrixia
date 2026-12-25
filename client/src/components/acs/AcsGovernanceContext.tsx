import {createContext,useContext,type ReactNode} from "react";
import type {AcsGovernanceTaskId} from "@/lib/acsGovernanceCatalog";

// Missing authorization context must deny actions. The ACS entry point
// supplies validated server grants; isolated fixtures must do so explicitly.
const Context=createContext<readonly string[]|null>(null);
export function AcsGovernanceProvider({tasks,children}:{tasks:readonly string[];children:ReactNode}){
 return <Context.Provider value={tasks}>{children}</Context.Provider>;
}
export function useAcsGovernance(){
 const tasks=useContext(Context);
 return (...ids:AcsGovernanceTaskId[])=>tasks!==null&&ids.some(id=>tasks.includes(id));
}
