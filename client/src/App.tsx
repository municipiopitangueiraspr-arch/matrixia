import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Route, Switch, useLocation } from "wouter";
import { lazy,Suspense,useEffect,useState } from "react";
import ErrorBoundary from "./components/ErrorBoundary";
import { ModuleLoading } from "./components/ModuleLoading";
import { DialogProvider } from "./contexts/DialogContext";
import { ThemeProvider } from "./contexts/ThemeContext";
const Home=lazy(()=>import("./pages/Home"));
const AcsOfflineEntry=lazy(()=>import("./components/acs/AcsOfflineEntry").then(m=>({default:m.AcsOfflineEntry})));
const NotFound=lazy(()=>import("./pages/NotFound"));
const JourneyPreview=import.meta.env.DEV?lazy(()=>import("./pages/JourneyPreview")):null;
const AssistantChatWidget=lazy(()=>import("./components/AssistantChatWidget"));

function Router() {
  return <Switch><Route path="/matrixia/acs-offline" component={AcsOfflineEntry} /><Route path="/matrixia/acs-offline/" component={AcsOfflineEntry} /><Route path="/acs-offline" component={AcsOfflineEntry} /><Route path="/acs-offline/" component={AcsOfflineEntry} /><Route path="/" component={Home} /><Route path="/matrixia" component={Home} /><Route path="/matrixia/" component={Home} /><Route path="/matrixia/governanca" component={Home} />{JourneyPreview && <Route path="/preview-atendimento" component={JourneyPreview} />}<Route path="/404" component={NotFound} /><Route component={NotFound} /></Switch>;
}
function AppAssistant(){
 const [path]=useLocation();
 const [online,setOnline]=useState(navigator.onLine);
 useEffect(()=>{const update=()=>setOnline(navigator.onLine);window.addEventListener("online",update);window.addEventListener("offline",update);return()=>{window.removeEventListener("online",update);window.removeEventListener("offline",update)}},[]);
 if(!online||/^(?:\/matrixia)?\/acs-offline\/?$/.test(path))return null;
 // Optional assistant must never prevent authentication or navigation.
 return <ErrorBoundary fallback={null}><Suspense fallback={null}><AssistantChatWidget/></Suspense></ErrorBoundary>;
}
export default function App(){
 return <ErrorBoundary><ThemeProvider defaultTheme="light"><TooltipProvider><DialogProvider><Toaster/><Suspense fallback={<ModuleLoading/>}><Router/></Suspense><AppAssistant/></DialogProvider></TooltipProvider></ThemeProvider></ErrorBoundary>;
}
