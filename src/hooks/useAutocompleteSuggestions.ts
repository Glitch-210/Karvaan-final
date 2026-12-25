import { useCallback, useEffect, useRef, useState } from 'react';
import {
  defaultGeocodingService,
  GeocodingSuggestion,
} from '../services/geocodingService';

export interface AutocompleteHookOptions {
  biasLat?: number;
  biasLng?: number;
  limit?: number;
}

export interface UseAutocompleteSuggestionsReturn {
  suggestions: GeocodingSuggestion[];
  isLoading: boolean;
  error: Error | null;
  retry: () => void;
  reset: () => void;
}

/**
 * Fetches debounced (300ms) place suggestions via GeocodingService (Photon default)
 * with minimum 3-character threshold, rate-limit protection, and query caching.
 */
export function useAutocompleteSuggestions(
  inputString: string,
  options: AutocompleteHookOptions = {},
  enabled = true
): UseAutocompleteSuggestionsReturn {
  const [suggestions, setSuggestions] = useState<GeocodingSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const lastFetchedKeyRef = useRef<string | null>(null);
  const trimmed = inputString.trim();
  const limit = options.limit ?? 6;
  const biasLat = options.biasLat;
  const biasLng = options.biasLng;

  useEffect(() => {
    if (!enabled || trimmed.length < 3) {
      lastFetchedKeyRef.current = null;
      setSuggestions((prev) => (prev.length > 0 ? [] : prev));
      setError(null);
      setIsLoading(false);
      return;
    }

    const requestKey = `${trimmed}::${biasLat ?? ''}::${biasLng ?? ''}::${limit}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) {
      return;
    }

    let cancelled = false;
    const controller = new AbortController();

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;
      setIsLoading(true);
      setError(null);

      defaultGeocodingService
        .autocomplete({
          query: trimmed,
          biasLat,
          biasLng,
          limit,
          signal: controller.signal,
        })
        .then((results) => {
          if (cancelled) return;
          setSuggestions(results);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled || (err as Error)?.name === 'AbortError') return;
          setSuggestions([]);
          setIsLoading(false);
          setError(err instanceof Error ? err : new Error(String(err)));
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      controller.abort();
      setIsLoading(false);
    };
  }, [enabled, trimmed, biasLat, biasLng, limit, retryCount]);

  const retry = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setRetryCount((c) => c + 1);
  }, []);

  const reset = useCallback(() => {
    lastFetchedKeyRef.current = null;
    setError(null);
    setSuggestions([]);
    setIsLoading(false);
  }, []);

  return {
    suggestions,
    isLoading,
    error,
    retry,
    reset,
  };
}
