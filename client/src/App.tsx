import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Route, Switch } from "wouter";
import { lazy,Suspense } from "react";
import ErrorBoundary from "./components/ErrorBoundary";
import { ModuleLoading } from "./components/ModuleLoading";
import { DialogProvider } from "./contexts/DialogContext";
import { ThemeProvider } from "./contexts/ThemeContext";
const Home=lazy(()=>import("./pages/Home"));
const AcsOfflineEntry=lazy(()=>import("./components/acs/AcsOfflineEntry").then(m=>({default:m.AcsOfflineEntry})));
const NotFound=lazy(()=>import("./pages/NotFound"));
const JourneyPreview=import.meta.env.DEV?lazy(()=>import("./pages/JourneyPreview")):null;

function Router() {
  return <Switch><Route path="/matrixia/acs-offline" component={AcsOfflineEntry} /><Route path="/matrixia/acs-offline/" component={AcsOfflineEntry} /><Route path="/acs-offline" component={AcsOfflineEntry} /><Route path="/acs-offline/" component={AcsOfflineEntry} /><Route path="/" component={Home} /><Route path="/matrixia" component={Home} /><Route path="/matrixia/" component={Home} /><Route path="/matrixia/governanca" component={Home} /><Route path="/matrixia/compras/:journey" component={Home} /><Route path="/matrixia/compras/:journey/" component={Home} /><Route path="/compras/:journey" component={Home} />{JourneyPreview && <Route path="/preview-atendimento" component={JourneyPreview} />}<Route path="/404" component={NotFound} /><Route component={NotFound} /></Switch>;
}
export default function App(){
 return <ErrorBoundary><ThemeProvider defaultTheme="light"><TooltipProvider><DialogProvider><Toaster/><Suspense fallback={<ModuleLoading/>}><Router/></Suspense></DialogProvider></TooltipProvider></ThemeProvider></ErrorBoundary>;
}
