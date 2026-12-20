import { useCallback, useEffect, useRef, useState } from "react";

interface UseResizablePanelOptions {
  storageKey: string;
  defaultWidth: number;
  minWidth: number;
  maxWidth: number;
}

export function useResizablePanel({
  storageKey,
  defaultWidth,
  minWidth,
  maxWidth,
}: UseResizablePanelOptions) {
  const [width, setWidth] = useState<number>(() => {
    try {
      const raw = Number(window.localStorage.getItem(storageKey));
      if (Number.isFinite(raw) && raw >= minWidth && raw <= maxWidth) return raw;
    } catch {
      // ignore storage failures
    }
    return defaultWidth;
  });

  const [resizing, setResizing] = useState(false);
  const latestWidthRef = useRef(width);

  useEffect(() => {
    latestWidthRef.current = width;
  }, [width]);

  useEffect(() => {
    if (!resizing) return;

    const onMove = (e: MouseEvent) => {
      const next = Math.min(maxWidth, Math.max(minWidth, window.innerWidth - e.clientX));
      latestWidthRef.current = next;
      setWidth(next);
    };

    const onUp = () => {
      setResizing(false);
      try {
        window.localStorage.setItem(storageKey, String(latestWidthRef.current));
      } catch {
        // ignore storage failures
      }
    };

    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [resizing, minWidth, maxWidth, storageKey]);

  const startResize = useCallback(() => {
    setResizing(true);
  }, []);

  return { width, resizing, startResize };
}
