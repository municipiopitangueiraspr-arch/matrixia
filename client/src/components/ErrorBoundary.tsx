import { AlertTriangle, RotateCcw } from "lucide-react";
import { Component, type ReactNode } from "react";
interface Props { children: ReactNode; fallback?: ReactNode; onBack?:()=>void }
interface State { hasError:boolean }
class ErrorBoundary extends Component<Props,State>{
 state:State={hasError:false};
 static getDerivedStateFromError():State{return {hasError:true};}
 render(){
  if(!this.state.hasError)return this.props.children;
  if(this.props.fallback!==undefined)return this.props.fallback;
  return <section className="matrixia-module-loading matrixia-module-error" role="alert">
   <AlertTriangle size={30} aria-hidden="true"/>
   <h2>Não foi possível abrir esta área.</h2>
   <p>Confira sua conexão e tente novamente. Se o problema continuar, procure a equipe responsável.</p>
   <div><button type="button" onClick={()=>window.location.reload()}><RotateCcw size={16}/> Recarregar aplicativo</button>{this.props.onBack&&<button type="button" onClick={()=>{this.setState({hasError:false});this.props.onBack?.()}}>Voltar à mesa</button>}</div>
  </section>;
 }
}
export default ErrorBoundary;
