import { useEffect, useState } from 'react';
import { signUrlAsync } from '../lib/storage';

/** Resolves a private-bucket storage path to a signed URL for rendering. */
export function useMediaUrl(path: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(() =>
    path && (path.startsWith('http://') || path.startsWith('https://')) ? path : null,
  );

  useEffect(() => {
    let alive = true;
    if (!path) {
      setUrl(null);
      return;
    }
    if (path.startsWith('http://') || path.startsWith('https://')) {
      setUrl(path);
      return;
    }
    setUrl(null);
    void signUrlAsync(path).then((u) => {
      if (alive) setUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [path]);

  return url;
}
