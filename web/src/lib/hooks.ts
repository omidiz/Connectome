import { useEffect, useState } from "react";

export interface Loaded<T> {
  data?: T;
  error?: string;
}

/** Run a loader when its key changes and ignore answers that arrive too late. */
export function useLoad<T>(key: string | null, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<Loaded<T> & { key: string | null }>({ key: null });
  useEffect(() => {
    if (key === null) return;
    let live = true;
    load().then(
      (data) => live && setState({ key, data }),
      (e: Error) => live && setState({ key, error: e.message }),
    );
    return () => {
      live = false;
    };
    // The key stands for everything the loader depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state.key === key ? state : {};
}

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title === "Connectome Atlas" ? title : `${title} | Connectome Atlas`;
  }, [title]);
}
