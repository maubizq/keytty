import { Children, isValidElement, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

function extractOptions(options, children) {
  if (Array.isArray(options)) return options;
  const list = [];
  Children.forEach(children, (child) => {
    if (!isValidElement(child)) return;
    if (child.type === "option") {
      list.push({
        value: child.props.value ?? "",
        label: child.props.children ?? String(child.props.value ?? ""),
        disabled: !!child.props.disabled,
      });
    } else if (child.props?.children) {
      list.push(...extractOptions(null, child.props.children));
    }
  });
  return list;
}

export default function KeyttySelect({
  id,
  value,
  onChange,
  options,
  children,
  placeholder = "",
  disabled = false,
  className = "",
  ariaLabel,
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ top: 0, left: 0, width: 180 });
  const triggerRef = useRef(null);
  const menuRef = useRef(null);

  const items = useMemo(() => extractOptions(options, children), [options, children]);
  const stringVal = value ?? "";
  const selected = items.find((opt) => String(opt.value) === String(stringVal));

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onMouseDown = (e) => {
      if (menuRef.current?.contains(e.target) || triggerRef.current?.contains(e.target)) {
        return;
      }
      close();
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  const toggleOpen = () => {
    if (disabled) return;
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect();
      const estimatedHeight = Math.min(items.length * 34 + 12, 240);
      const openUp = rect.bottom + estimatedHeight + 10 > window.innerHeight && rect.top > estimatedHeight;
      const menuWidth = Math.round(Math.max(rect.width, 140));
      setPos({
        top: Math.round(openUp ? rect.top - estimatedHeight - 4 : rect.bottom + 4),
        left: Math.round(Math.max(8, Math.min(rect.left, window.innerWidth - menuWidth - 8))),
        width: menuWidth,
      });
    }
    setOpen((prev) => !prev);
  };

  const handleSelect = (opt) => {
    if (opt.disabled) return;
    setOpen(false);
    onChange?.(opt.value);
  };

  return (
    <div className={`keytty-select${open ? " is-open" : ""}${disabled ? " is-disabled" : ""} ${className}`.trim()}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className="keytty-select-trigger"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={toggleOpen}
      >
        <span className={`keytty-select-value${!selected ? " is-placeholder" : ""}`}>
          {selected ? selected.label : placeholder || "—"}
        </span>
        <ChevronDown size={14} className="keytty-select-chevron" />
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            className="keytty-select-menu"
            role="listbox"
            style={{ top: `${pos.top}px`, left: `${pos.left}px`, minWidth: `${pos.width}px` }}
            onClick={(e) => e.stopPropagation()}
          >
            {items.map((opt) => {
              const isSelected = String(opt.value) === String(stringVal);
              return (
                <button
                  key={String(opt.value)}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  disabled={opt.disabled}
                  className={`keytty-select-option${isSelected ? " is-selected" : ""}`}
                  onClick={() => handleSelect(opt)}
                >
                  <span className="keytty-select-option-label">{opt.label}</span>
                  {isSelected && <Check size={13} className="keytty-select-check" />}
                </button>
              );
            })}
          </div>,
          document.body,
        )}
    </div>
  );
}
