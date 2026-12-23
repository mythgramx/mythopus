import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown } from "lucide-react";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

interface AppSelectProps {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  className?: string;
  id?: string;
  disabled?: boolean;
  placeholder?: string;
  title?: string;
}

/** Application select: a button trigger plus a portal listbox, never the native dropdown. */
export function AppSelect({
  value,
  options,
  onChange,
  ariaLabel,
  className,
  id,
  disabled = false,
  placeholder = "Select…",
  title,
}: AppSelectProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>();
  const [placement, setPlacement] = useState<"up" | "down">("down");
  const rawId = useId();
  const listId = `${id ?? "select"}-list-${rawId.replace(/:/g, "")}`;
  const selected = options.find((option) => option.value === value);
  const display = selected?.label ?? (value || placeholder);

  const selectedIndex = options.findIndex((option) => option.value === value);
  const firstEnabled = options.findIndex((option) => !option.disabled);

  const openMenu = (startAt?: number) => {
    if (disabled) return;
    const fallback = selectedIndex >= 0 ? selectedIndex : firstEnabled;
    setActive(startAt ?? fallback);
    setOpen(true);
    triggerRef.current?.focus();
  };

  const closeMenu = () => setOpen(false);

  const choose = (option: SelectOption) => {
    if (option.disabled) return;
    if (option.value !== value) onChange(option.value);
    closeMenu();
    triggerRef.current?.focus();
  };

  const move = (direction: 1 | -1) => {
    if (!options.length) return;
    setActive((current) => {
      let next = current;
      for (let step = 0; step < options.length; step += 1) {
        next = (next + direction + options.length) % options.length;
        if (!options[next].disabled) return next;
      }
      return current;
    });
  };

  const jump = (position: "first" | "last") => {
    if (position === "first") {
      const index = options.findIndex((option) => !option.disabled);
      if (index >= 0) setActive(index);
      return;
    }
    for (let index = options.length - 1; index >= 0; index -= 1) {
      if (!options[index].disabled) {
        setActive(index);
        return;
      }
    }
  };

  const findTypeahead = (key: string, start: number): number => {
    const needle = key.toLowerCase();
    if (!needle) return -1;
    for (let step = 0; step < options.length; step += 1) {
      const index = (start + step + options.length) % options.length;
      const option = options[index];
      if (!option.disabled && option.label.toLowerCase().startsWith(needle)) return index;
    }
    return -1;
  };

  const onTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        openMenu();
        return;
      }
      if (event.key === "Home" || event.key === "End") {
        event.preventDefault();
        if (event.key === "Home") {
          openMenu(firstEnabled);
        } else {
          const last = options.map((option) => !option.disabled).lastIndexOf(true);
          openMenu(last);
        }
        return;
      }
    } else {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        move(1);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        move(-1);
        return;
      }
      if (event.key === "Home") {
        event.preventDefault();
        jump("first");
        return;
      }
      if (event.key === "End") {
        event.preventDefault();
        jump("last");
        return;
      }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        const option = active >= 0 ? options[active] : undefined;
        if (option) choose(option);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        closeMenu();
        return;
      }
      if (event.key === "Tab") {
        closeMenu();
        return;
      }
    }
    if (event.key.length === 1 && !event.metaKey && !event.ctrlKey && !event.altKey) {
      const match = findTypeahead(event.key, open ? active + 1 : 0);
      if (match < 0) return;
      if (open) setActive(match);
      else openMenu(match);
    }
  };

  useLayoutEffect(() => {
    if (!open) return;
    const update = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;
      if (rect.bottom < 0 || rect.top > window.innerHeight) {
        setOpen(false);
        return;
      }
      const rootScale = Number.parseFloat(
        getComputedStyle(document.documentElement).getPropertyValue("--ui-scale"),
      );
      const scale = Number.isFinite(rootScale) && rootScale > 0 ? rootScale : 1;
      const margin = 12;
      const gap = 6;
      const maxWidth = Math.max(160, window.innerWidth - margin * 2);
      const width = Math.min(Math.max(rect.width, 180), Math.min(360, maxWidth));
      const below = window.innerHeight - rect.bottom - gap - margin;
      const above = rect.top - gap - margin;
      const down = below >= 180 || below >= above;
      const maxHeight = Math.min(320, Math.max(120, down ? below : above));
      const left = Math.min(Math.max(rect.left, margin), window.innerWidth - width - margin);
      // The menu lives outside .app, so undo the app zoom for position values and re-apply it with zoom.
      setPlacement(down ? "down" : "up");
      setMenuStyle(
        down
          ? {
              zoom: scale,
              left: left / scale,
              width: width / scale,
              maxHeight: maxHeight / scale,
              top: (rect.bottom + gap) / scale,
            }
          : {
              zoom: scale,
              left: left / scale,
              width: width / scale,
              maxHeight: maxHeight / scale,
              bottom: (window.innerHeight - rect.top + gap) / scale,
            },
      );
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      closeMenu();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [open]);


  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={`select-trigger${className ? ` ${className}` : ""}`}
        disabled={disabled}
        title={title}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-activedescendant={open && active >= 0 ? `${listId}-${active}` : undefined}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={onTriggerKeyDown}
      >
        <span className="select-value">{display}</span>
        <ChevronDown size={13} className="select-caret" aria-hidden="true" />
      </button>
      {open &&
        menuStyle &&
        createPortal(
          <div
            ref={menuRef}
            id={listId}
            className={`select-menu select-menu-${placement}`}
            style={menuStyle}
            role="listbox"
            aria-label={ariaLabel ?? title ?? "Options"}
          >
            {options.map((option, index) => {
              const isSelected = option.value === value;
              const isActive = index === active;
              return (
                <div
                  key={`${option.value}:${index}`}
                  id={`${listId}-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  aria-disabled={option.disabled || undefined}
                  className={`select-option${isActive ? " active" : ""}${isSelected ? " selected" : ""}${option.disabled ? " disabled" : ""}`}
                  onMouseEnter={() => {
                    if (!option.disabled) setActive(index);
                  }}
                  onClick={() => choose(option)}
                >
                  <span className="select-option-label">{option.label}</span>
                  {isSelected && <Check size={13} className="select-check" aria-hidden="true" />}
                </div>
              );
            })}
            {!options.length && <div className="select-empty">No options</div>}
          </div>,
          document.body,
        )}
    </>
  );
}
