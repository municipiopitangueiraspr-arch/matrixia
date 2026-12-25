import {
  createContext,
  Suspense,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { ModuleLoading } from "../components/ModuleLoading";
import { Mia } from "./Mia";
import "./transition.css";

export const NoticeReady = createContext<(() => void) | undefined>(undefined);

type Props = {
  started: number | null;
  authenticated: boolean;
  done: () => void;
  children: ReactNode;
};

// Measure from the click, not from the end of the network request.
export function LoginTransition({
  started,
  authenticated,
  done,
  children,
}: Props) {
  const [readyFor, setReadyFor] = useState<number | null>(null);
  const [slowFor, setSlowFor] = useState<number | null>(null);
  const active = started !== null;
  const ready = active && readyFor === started;
  useEffect(() => {
    if (started === null) return;
    const elapsed = performance.now() - started;
    const timeout = window.setTimeout(
      () => {
        if (authenticated) done();
        else setSlowFor(started);
      },
      Math.max(0, (authenticated && ready ? 2400 : 3000) - elapsed)
    );
    return () => window.clearTimeout(timeout);
  }, [started, authenticated, ready, done]);

  return (
    <>
      <div
        style={{ display: "contents" }}
        inert={active}
        aria-hidden={active || undefined}
      >
        <NoticeReady.Provider
          value={active && !ready ? () => setReadyFor(started) : undefined}
        >
          <Suspense fallback={<ModuleLoading />}>{children}</Suspense>
        </NoticeReady.Provider>
      </div>
      {active && (
        <section
          className="mia-wait"
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          <Mia />
          <div className="mia-wait-copy">
            <h1>
              {authenticated
                ? "Preparando seu ambiente…"
                : "Verificando seu acesso…"}
            </h1>
            <div className="mia-trail" aria-hidden="true" />
            {slowFor === started && !authenticated && (
              <p>A conexão está demorando um pouco.</p>
            )}
          </div>
        </section>
      )}
    </>
  );
}
