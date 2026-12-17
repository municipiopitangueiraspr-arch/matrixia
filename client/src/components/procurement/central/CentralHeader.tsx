import { ArrowLeft, ChevronDown } from "lucide-react";
import type { User } from "@supabase/supabase-js";

function initials(user: User) {
  const name = user.user_metadata?.full_name || user.user_metadata?.name || user.email || "U";
  return name.split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map((part: string) => part[0].toUpperCase()).join("");
}

function avatarUrl(user: User) {
  const metadata = user.user_metadata || {};
  const identity = user.identities?.[0]?.identity_data || {};
  return metadata.avatar_url || metadata.picture || metadata.picture_url || metadata.photoURL || identity.avatar_url || identity.picture || identity.picture_url || identity.photoURL || "";
}

type Props = { user: User; onLogout: () => void; onBack: () => void; contextArea?: string; contextTitle?: string };

export function CentralHeader({ user, onLogout, onBack, contextArea = "Administração e Finanças", contextTitle = "Gestão de Saldos, Pedidos e Entregas" }: Props) {
  const displayName = user.user_metadata?.full_name || user.user_metadata?.name || user.email?.split("@")[0] || "Usuário";
  const image = avatarUrl(user);
  return <header className="app-header"><button className="central-header-back" type="button" onClick={onBack}><ArrowLeft size={15} /> Voltar aos módulos</button><div className="central-header-context"><span>{contextArea}</span><strong>{contextTitle}</strong></div><div className="user-menu"><div className="user-copy"><strong>{displayName}</strong><span>{user.email}</span></div>{image ? <img className="user-avatar" src={image} alt={`Foto de ${displayName}`} loading="eager" referrerPolicy="no-referrer" /> : <div className="user-avatar user-avatar--initials" aria-label={`Avatar de ${displayName}`}>{initials(user)}</div>}<button className="user-menu-button" type="button" aria-label="Sair da conta" onClick={onLogout}><ChevronDown size={17} /></button></div></header>;
}
