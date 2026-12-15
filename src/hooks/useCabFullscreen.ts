import { useEffect, useState } from 'react';

type SafariDocument = Document & {
  webkitFullscreenElement?: Element;
  webkitExitFullscreen?: () => void;
};
type SafariRoot = HTMLElement & { webkitRequestFullscreen?: () => void };

export function useCabFullscreen() {
  const [expanded, setExpanded] = useState(false);
  const doc: SafariDocument = document;
  useEffect(() => {
    const sync = () => setExpanded(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpanded(false);
    };
    doc.addEventListener('fullscreenchange', sync);
    doc.addEventListener('webkitfullscreenchange', sync);
    doc.addEventListener('keydown', onKey);
    return () => {
      doc.removeEventListener('fullscreenchange', sync);
      doc.removeEventListener('webkitfullscreenchange', sync);
      doc.removeEventListener('keydown', onKey);
    };
  }, [doc]);

  const toggle = async () => {
    if (expanded) {
      if (doc.fullscreenElement) await doc.exitFullscreen().catch(() => {});
      else if (doc.webkitFullscreenElement) doc.webkitExitFullscreen?.();
      setExpanded(Boolean(doc.fullscreenElement || doc.webkitFullscreenElement));
      return;
    }
    // Keep cab view available in browsers which reserve their own address bar.
    setExpanded(true);
    const root: SafariRoot = doc.documentElement;
    try {
      if (root.requestFullscreen) await root.requestFullscreen();
      else root.webkitRequestFullscreen?.();
    } catch { /* The cab still occupies the visible viewport. */ }
  };
  return { expanded, toggle };
}
