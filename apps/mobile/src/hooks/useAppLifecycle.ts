import { useEffect, useRef, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";

export function useAppLifecycle() {
  const [state, setState] = useState<AppStateStatus>(AppState.currentState);
  const lastBackground = useRef<number | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "background" || next === "inactive") lastBackground.current = Date.now();
      setState(next);
    });
    return () => sub.remove();
  }, []);

  return { state, lastBackgroundAt: lastBackground.current };
}