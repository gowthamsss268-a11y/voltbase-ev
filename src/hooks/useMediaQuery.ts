import { useEffect, useState } from 'react';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia(query).matches;
  });

  useEffect(() => {
    const media = window.matchMedia(query);
    setMatches(media.matches);
    const listener = (e: MediaQueryListEvent) => setMatches(e.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, [query]);

  return matches;
}

/**
 * Matches mobile (0–767px) and tablet (768–1023px) viewports while keeping
 * desktop (>= 1024px) completely untouched.
 */
export function useIsMobileViewport(): boolean {
  return useMediaQuery('(max-width: 1023px)');
}
