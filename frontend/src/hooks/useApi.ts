import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, type GetResult } from '../services/api';

export interface ApiState<T> {
  data: T | null;
  loading: boolean;
  error: ApiError | null;
  fromCache: boolean;
  reload: () => void;
  setData: (d: T) => void;
}

/** Loads data from the API with loading / error / offline-cache states. */
export function useApi<T>(loader: () => Promise<GetResult<T>>, deps: unknown[] = []): ApiState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<ApiError | null>(null);
  const [fromCache, setFromCache] = useState(false);
  const [tick, setTick] = useState(0);
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(null);
    loaderRef
      .current()
      .then((r) => {
        if (!alive) return;
        setData(r.data);
        setFromCache(r.fromCache);
      })
      .catch((e) => {
        if (!alive) return;
        setError(e instanceof ApiError ? e : new ApiError(-1, String(e)));
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, loading, error, fromCache, reload, setData };
}
