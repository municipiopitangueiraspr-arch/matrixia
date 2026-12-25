import { LoaderCircle } from "lucide-react";
export function ModuleLoading({compact=false,label="Carregando área de trabalho…"}:{compact?:boolean;label?:string}){
 return <div role="status" aria-live="polite" className={compact?"matrixia-module-loading compact":"matrixia-module-loading"}><LoaderCircle size={24} className="spin" aria-hidden="true"/><strong>{label}</strong><span>Aguarde um momento.</span></div>;
}
