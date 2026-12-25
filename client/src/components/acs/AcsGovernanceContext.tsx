import {createContext,useContext,type ReactNode} from "react";
import type {AcsGovernanceTaskId} from "@/lib/acsGovernanceCatalog";

// Unprovided context is for isolated legacy components/tests. The ACS entry
// point always supplies validated server grants, including an empty set on failure.
const Context=createContext<readonly string[]|null>(null);
export function AcsGovernanceProvider({tasks,children}:{tasks:readonly string[];children:ReactNode}){
 return <Context.Provider value={tasks}>{children}</Context.Provider>;
}
export function useAcsGovernance(){
 const tasks=useContext(Context);
 return (...ids:AcsGovernanceTaskId[])=>tasks===null||ids.some(id=>tasks.includes(id));
}
