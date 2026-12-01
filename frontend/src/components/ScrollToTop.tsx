import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router';

// Each destination opens at its top, like a native tab bar. Without this the
// new page inherits the old scroll offset: on a shorter page the browser clamps
// it, the content jumps and iOS re-shows its toolbar, moving the fixed TabBar
// with it. A layout effect so the page is never painted at the stale offset.
export function ScrollToTop() {
  const { pathname } = useLocation();
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}
