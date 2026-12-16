import { useEffect, useRef } from "react";
type PopupOptions = {
  open: boolean;
  onClose: () => void;
  insideRefs?: Array<{ current: Element | null }>;
  closeOnOutside?: boolean;
  closeOnScroll?: boolean;
  closeOnNavigation?: boolean;
  closeOnEscape?: boolean;
  insideSelectors?: string;
};

let activePopup: { id: symbol; close: () => void } | null = null;

/** Coordinates dismissal so only one registered popup remains open at a time. */
export function usePopupLayer({
  open,
  onClose,
  insideRefs = [],
  closeOnOutside = true,
  closeOnScroll = true,
  closeOnNavigation = true,
  closeOnEscape = true,
  insideSelectors = "",
}: PopupOptions) {
  const id = useRef(Symbol("circlo-popup"));
  const closeRef = useRef(onClose);
  const refsRef = useRef(insideRefs);
  closeRef.current = onClose;
  refsRef.current = insideRefs;

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const currentId = id.current;
    const close = () => closeRef.current();
    if (activePopup && activePopup.id !== currentId) activePopup.close();
    activePopup = { id: currentId, close };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    };
    const onPointerDown = (event: PointerEvent) => {
      if (!closeOnOutside) return;
      const target = event.target;
      if (!(target instanceof Node)) return;
      const inside = refsRef.current.some(ref => ref.current?.contains(target)) || (!!insideSelectors && target instanceof Element && !!target.closest(insideSelectors));
      if (!inside) { event.preventDefault(); event.stopPropagation(); close(); }
    };
    const onScroll = (event: Event) => {
      if (!closeOnScroll) return;
      const target = event.target;
      if (target instanceof Node && refsRef.current.some(ref => ref.current?.contains(target))) return;
      close();
    };
    const onNavigation = () => { if (closeOnNavigation) close(); };

    if (closeOnEscape) document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });
    if (closeOnScroll) window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("orientationchange", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    if (closeOnNavigation) window.addEventListener("popstate", onNavigation);

    return () => {
      document.body.style.overflow = previousOverflow;
      if (closeOnEscape) document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown, true);
      if (closeOnScroll) window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("orientationchange", onScroll);
      window.removeEventListener("resize", onScroll);
      if (closeOnNavigation) window.removeEventListener("popstate", onNavigation);
      if (activePopup?.id === currentId) activePopup = null;
    };
  }, [open, closeOnOutside, closeOnScroll, closeOnNavigation, closeOnEscape, insideSelectors]);
}
