import { Toaster } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/NotFound";
import { Route, Switch } from "wouter";
import ErrorBoundary from "./components/ErrorBoundary";
import { DialogProvider } from "./contexts/DialogContext";
import { ThemeProvider } from "./contexts/ThemeContext";
import Home from "./pages/Home";
import JourneyPreview from "./pages/JourneyPreview";
import AssistantChatWidget from "./components/AssistantChatWidget";

function Router() {
  return <Switch><Route path="/" component={Home} /><Route path="/matrixia" component={Home} /><Route path="/matrixia/" component={Home} /><Route path="/matrixia/governanca" component={Home} />{import.meta.env.DEV && <Route path="/preview-atendimento" component={JourneyPreview} />}<Route path="/404" component={NotFound} /><Route component={NotFound} /></Switch>;
}

export default function App() {
  return <ErrorBoundary><ThemeProvider defaultTheme="light"><TooltipProvider><DialogProvider><Toaster /><Router /><AssistantChatWidget /></DialogProvider></TooltipProvider></ThemeProvider></ErrorBoundary>;
}
