import {
  createContext,
  useCallback,
  useLayoutEffect,
  Suspense,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { ModuleLoading } from "../components/ModuleLoading";
import { Mia } from "./Mia";
import "./transition.css";

export const NoticeReady = createContext<(() => void) | undefined>(undefined);

function ScreenMounted({ notify }: { notify: () => void }) {
  useLayoutEffect(() => {
    notify();
  }, [notify]);
  return null;
}
type Props = {
  destination?: "pending" | "hall" | "screen";
  started: number | null;
  authenticated: boolean;
  done: () => void;
  children: ReactNode;
};

// Measure from the click, not from the end of the network request.
export function LoginTransition({
  destination = "hall",
  started,
  authenticated,
  done,
  children,
}: Props) {
  const [readyFor, setReadyFor] = useState<number | null>(null);
  const [slowFor, setSlowFor] = useState<number | null>(null);
  const active = started !== null;
  const ready =
    active &&
    authenticated &&
    destination !== "pending" &&
    readyFor === started;
  const markReady = useCallback(() => setReadyFor(started), [started]);
  useEffect(() => {
    if (started === null || ready) return;
    const slow = window.setTimeout(
      () => setSlowFor(started),
      Math.max(0, 12000 - (performance.now() - started))
    );
    return () => window.clearTimeout(slow);
  }, [started, ready]);
  useEffect(() => {
    if (!ready || started === null) return;
    const timer = window.setTimeout(
      done,
      Math.max(0, 2400 - (performance.now() - started))
    );
    return () => window.clearTimeout(timer);
  }, [started, ready, done]);

  return (
    <>
      <div
        style={{ display: "contents" }}
        inert={active}
        aria-hidden={active || undefined}
      >
        <NoticeReady.Provider
          value={
            active && authenticated && destination === "hall"
              ? markReady
              : undefined
          }
        >
          <Suspense fallback={<ModuleLoading />}>
            {children}
            {active && authenticated && destination === "screen" && (
              <ScreenMounted notify={markReady} />
            )}
          </Suspense>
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
            {slowFor === started && !ready && (
              <div>
                <p>A conexão está demorando um pouco.</p>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => window.location.reload()}
                >
                  Recarregar página
                </button>
              </div>
            )}
          </div>
        </section>
      )}
    </>
  );
}
