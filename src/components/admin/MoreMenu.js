import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Ellipsis } from "lucide-react";

const GAP = 4;
const EDGE = 8;

// Where the menu sits: under the button, right edges aligned, flipped above it when
// there is no room below. Fixed to the viewport so a scrolling table never clips it
// or grows a scrollbar for it.
function placeMenu(button, menu) {
  const box = button.getBoundingClientRect();
  const height = menu?.offsetHeight || 0;
  // The visible area, without the page scrollbar: what fixed positioning measures from.
  const viewWidth = document.documentElement.clientWidth || window.innerWidth;
  const viewHeight = document.documentElement.clientHeight || window.innerHeight;
  const roomBelow = viewHeight - box.bottom - GAP - EDGE;
  const above = height > 0 && roomBelow < height && box.top - GAP - EDGE >= height;
  return {
    top: above ? box.top - GAP - height : box.bottom + GAP,
    right: Math.max(EDGE, viewWidth - box.right),
    above,
  };
}

// "⋯" button with a small action menu. Arrow keys move, Esc closes.
// Each item: { label, onSelect, danger?, icon? } where icon is a lucide component.
export default function MoreMenu({ label, items }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const containerRef = useRef(null);
  const buttonRef = useRef(null);
  const menuRef = useRef(null);
  const itemRefs = useRef([]);
  const menuId = useId();

  // Measure before paint, then follow the button while the page or table scrolls.
  useLayoutEffect(() => {
    if (!open) return undefined;
    const place = () => setPosition(placeMenu(buttonRef.current, menuRef.current));
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    itemRefs.current[0]?.focus({ preventScroll: true });
    const onPointer = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener("mousedown", onPointer);
    return () => document.removeEventListener("mousedown", onPointer);
  }, [open]);

  const toggle = () => {
    if (!open) setPosition(placeMenu(buttonRef.current, null));
    setOpen((value) => !value);
  };

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const onMenuKey = (event) => {
    const index = itemRefs.current.indexOf(document.activeElement);
    if (event.key === "Escape") {
      event.preventDefault();
      close();
    } else if (event.key === "ArrowDown") {
      event.preventDefault();
      itemRefs.current[(index + 1) % items.length]?.focus();
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      itemRefs.current[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === "Tab") {
      setOpen(false);
    }
  };

  return (
    <div className="adm-more" ref={containerRef}>
      <button
        type="button"
        ref={buttonRef}
        className="adm-btn adm-btn--ghost adm-btn--small adm-btn--icon"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        title="More actions"
        onClick={toggle}
      >
        <Ellipsis />
      </button>
      {open ? (
        <div
          ref={menuRef}
          className={`adm-more__menu${position?.above ? " adm-more__menu--above" : ""}`}
          role="menu"
          id={menuId}
          onKeyDown={onMenuKey}
          style={position ? { top: position.top, right: position.right } : undefined}
        >
          {items.map(({ icon: Icon, ...item }, index) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              ref={(element) => {
                itemRefs.current[index] = element;
              }}
              className={`adm-more__item${item.danger ? " adm-more__item--danger" : ""}`}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
            >
              {Icon ? <Icon /> : null}
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
