import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from "react";
import { X } from "lucide-react";
import { api, formatBytes } from "../lib/api.ts";
import type {
  PromptContextFileRef,
  PromptContextGroup,
  PromptContextItem,
  PromptContextKind,
  PromptContextSelection,
} from "../lib/types.ts";
import { PromptContextIcon } from "./promptContextUtils.tsx";
import { PromptContextMenu, type MenuAnchor } from "./PromptContextMenu.tsx";

export { PromptContextIcon } from "./promptContextUtils.tsx";

export interface PromptContextPaletteOptions {
  value: string;
  onChange: (value: string) => void;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  enabled?: boolean;
  /** Workspace whose files the `@` palette lists. */
  workspace?: string;
  /** Controlled attachments; when omitted the hook keeps its own list. */
  items?: PromptContextItem[];
  onItemsChange?: (items: PromptContextItem[]) => void;
}

export interface PromptContextPalette {
  /** Attached items, in the order the user picked them. */
  items: PromptContextItem[];
  selections: PromptContextSelection[];
  remove: (item: PromptContextItem) => void;
  clear: () => void;
  /** Call after a textarea change with the new text and caret. */
  detect: (text: string, caret: number | null) => void;
  /** Call from the textarea's onKeyDown; returns true when the palette handled the key. */
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => boolean;
  /** Menu element to render above the textarea. */
  menu: ReactNode;
}

interface Trigger {
  /** Index of the `/` or `@` that opened the palette. */
  start: number;
  symbol: "/" | "@";
  query: string;
}

function fileRefToItem(file: PromptContextFileRef): PromptContextItem {
  return {
    kind: "file",
    id: file.path,
    name: file.name,
    description: file.relative,
    hint: formatBytes(file.size),
  };
}

/**
 * `/` palette shared by the chat composer and the automation prompt box: pick skills, memory
 * files, sub-agents, knowledge, MCP servers, connectors and custom instructions. Typing `@`
 * opens the same palette in file mode, listing text files from the selected workspace.
 */
export function usePromptContextPalette({
  value,
  onChange,
  textareaRef,
  enabled = true,
  workspace = "",
  items: controlledItems,
  onItemsChange,
}: PromptContextPaletteOptions): PromptContextPalette {
  const [ownItems, setOwnItems] = useState<PromptContextItem[]>([]);
  const items = controlledItems ?? ownItems;
  const setItems = useCallback(
    (next: PromptContextItem[] | ((current: PromptContextItem[]) => PromptContextItem[])) => {
      const value = typeof next === "function" ? next(controlledItems ?? ownItems) : next;
      if (controlledItems === undefined) setOwnItems(value);
      onItemsChange?.(value);
    },
    [controlledItems, onItemsChange, ownItems],
  );
  const [trigger, setTrigger] = useState<Trigger | null>(null);
  const [groups, setGroups] = useState<PromptContextGroup[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<"category" | "items">("category");
  const [activeKind, setActiveKind] = useState<PromptContextKind | null>(null);
  const [index, setIndex] = useState(0);
  const [search, setSearch] = useState("");
  const [fileItems, setFileItems] = useState<PromptContextItem[]>([]);
  const [fileLoading, setFileLoading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileTruncated, setFileTruncated] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [anchor, setAnchor] = useState<MenuAnchor | null>(null);

  const load = useCallback(async () => {
    if (groups || loading) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.promptContext();
      setGroups(res.groups);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [groups, loading]);

  const fileMode = trigger?.symbol === "@";

  /** Remove only the `/query` or `@query` token, keeping any text typed after the caret. */
  const stripTrigger = useCallback((text: string, t: Trigger): string => {
    const before = text.slice(0, t.start).replace(/\s+$/, "");
    const after = text.slice(t.start + 1 + t.query.length);
    return `${before}${after}`;
  }, []);

  const close = useCallback(
    (strip = false) => {
      if (strip && trigger) {
        onChange(stripTrigger(value, trigger));
      }
      setTrigger(null);
      setStage("category");
      setActiveKind(null);
      setSearch("");
      setIndex(0);
      setFileItems([]);
      setFileError(null);
      setFileTruncated(false);
      if (strip) textareaRef.current?.focus();
    },
    [onChange, stripTrigger, textareaRef, trigger, value],
  );

  const open = Boolean(trigger) || stage === "items";

  useEffect(() => {
    if (!open || fileMode) return;
    void load();
  }, [open, fileMode, load]);

  // Search the workspace for `@` references. Debounced so typing does not walk the tree per key.
  useEffect(() => {
    if (!open || !fileMode) return;
    let cancelled = false;
    setFileLoading(true);
    setFileError(null);
    const timer = window.setTimeout(() => {
      api
        .promptContextFiles(workspace, search, 60)
        .then((res) => {
          if (cancelled) return;
          setFileItems(res.files.map(fileRefToItem));
          setFileTruncated(res.truncated);
          setIndex(0);
        })
        .catch((err) => {
          if (!cancelled) setFileError((err as Error).message);
        })
        .finally(() => {
          if (!cancelled) setFileLoading(false);
        });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, fileMode, search, workspace]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target)) return;
      if (textareaRef.current === target) return;
      close();
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, [close, open, textareaRef]);

  useEffect(() => {
    if (stage === "items") searchRef.current?.focus();
  }, [stage, activeKind]);

  const detect = useCallback(
    (text: string, caret: number | null) => {
      if (!enabled) return;
      const position = caret ?? text.length;
      const before = text.slice(0, position);
      // `@` is a file path, so its query may contain `/`; the `/` palette stops at the next slash.
      const fileMatch = /(^|\s)@([^\s]*)$/.exec(before);
      const slashMatch = fileMatch ? null : /(^|\s)\/([^\s/]*)$/.exec(before);
      const match = fileMatch ?? slashMatch;
      if (!match) {
        if (trigger) close();
        return;
      }
      const symbol: "/" | "@" = fileMatch ? "@" : "/";
      const query = match[2];
      setTrigger({ start: position - query.length - 1, symbol, query });
      setStage("category");
      setActiveKind(null);
      setSearch(query);
      setIndex(0);
    },
    [close, enabled, trigger],
  );

  const pick = useCallback(
    (item: PromptContextItem) => {
      if (trigger) onChange(stripTrigger(value, trigger));
      setItems((prev) =>
        prev.some((entry) => entry.kind === item.kind && entry.id === item.id) ? prev : [...prev, item],
      );
      setTrigger(null);
      setStage("category");
      setActiveKind(null);
      setSearch("");
      setIndex(0);
      window.setTimeout(() => textareaRef.current?.focus(), 0);
    },
    [onChange, setItems, stripTrigger, textareaRef, trigger, value],
  );

  const remove = useCallback(
    (item: PromptContextItem) => {
      setItems((prev) => prev.filter((entry) => !(entry.kind === item.kind && entry.id === item.id)));
    },
    [setItems],
  );

  const clear = useCallback(() => setItems([]), [setItems]);

  /** Clear the palette filter and keep only the bare trigger (`/` or `@`) in the composer. */
  const clearFilter = useCallback(() => {
    if (trigger) {
      const next = value.slice(0, trigger.start + 1) + value.slice(trigger.start + 1 + trigger.query.length);
      onChange(next);
      setTrigger({ ...trigger, query: "" });
    }
    setSearch("");
    setIndex(0);
    textareaRef.current?.focus();
  }, [onChange, textareaRef, trigger, value]);

  const query = trigger?.query ?? "";
  const categories = useMemo(() => {
    const list = (groups ?? []).filter((group) => group.items.length > 0);
    if (!search.trim()) return list;
    const needle = search.trim().toLowerCase();
    return list.filter((group) => group.label.toLowerCase().includes(needle));
  }, [groups, search]);

  const activeGroup = groups?.find((group) => group.kind === activeKind) ?? null;
  const filteredItems = useMemo(() => {
    const list = activeGroup?.items ?? [];
    const needle = search.trim().toLowerCase();
    if (!needle) return list;
    return list.filter(
      (item) =>
        item.name.toLowerCase().includes(needle) ||
        item.description.toLowerCase().includes(needle) ||
        (item.hint ?? "").toLowerCase().includes(needle),
    );
  }, [activeGroup, search]);

  useEffect(() => {
    setIndex((current) => Math.min(current, Math.max(0, categories.length - 1)));
  }, [categories.length]);

  const openCategory = useCallback(
    (group: PromptContextGroup) => {
      if (trigger) onChange(stripTrigger(value, trigger));
      setTrigger(null);
      setActiveKind(group.kind);
      setStage("items");
      setSearch("");
      setIndex(0);
    },
    [onChange, stripTrigger, trigger, value],
  );

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLTextAreaElement>) => {
      if (!trigger) return false;
      if (trigger.symbol === "@") {
        const total = fileItems.length;
        if (event.key === "ArrowDown" || event.key === "ArrowUp") {
          if (!total) return true;
          event.preventDefault();
          setIndex((current) => {
            const next = event.key === "ArrowDown" ? current + 1 : current - 1;
            return (next + total) % total;
          });
          return true;
        }
        if (event.key === "Enter" || event.key === "Tab") {
          if (!total) return true;
          event.preventDefault();
          const item = fileItems[Math.min(index, total - 1)];
          if (item) pick(item);
          return true;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          close(true);
          return true;
        }
        if (event.key === "Backspace" && !trigger.query) {
          setTrigger(null);
          setFileItems([]);
          return false;
        }
        return false;
      }
      if (stage === "items") return false;
      const total = categories.length;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        if (!total) return true;
        event.preventDefault();
        setIndex((current) => {
          const next = event.key === "ArrowDown" ? current + 1 : current - 1;
          return (next + total) % total;
        });
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        if (!total) return true;
        event.preventDefault();
        const group = categories[Math.min(index, total - 1)];
        if (group) openCategory(group);
        return true;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        close(true);
        return true;
      }
      if (event.key === "Backspace" && !query) {
        setTrigger(null);
        return false;
      }
      return false;
    },
    [categories, close, fileItems, index, openCategory, pick, query, stage, trigger],
  );

  // Float the palette above the composer without clipping it in a scrolling ancestor.
  useLayoutEffect(() => {
    if (!open) {
      setAnchor(null);
      return;
    }
    const update = () => {
      const field = textareaRef.current;
      const holder = field?.closest<HTMLElement>(".prompt") ?? field;
      if (!holder) return;
      const rect = holder.getBoundingClientRect();
      const margin = 12;
      const gap = 8;
      const width = Math.min(Math.max(rect.width, 360), window.innerWidth - margin * 2);
      const left = Math.min(Math.max(rect.left, margin), window.innerWidth - width - margin);
      const above = rect.top - margin - gap;
      const below = window.innerHeight - rect.bottom - margin - gap;
      const placement: "up" | "down" = above >= 460 || above >= below ? "up" : "down";
      const space = placement === "up" ? above : below;
      setAnchor({
        left,
        width,
        maxHeight: Math.max(180, Math.min(520, space)),
        placement,
        ...(placement === "up"
          ? { bottom: window.innerHeight - rect.top + gap }
          : { top: rect.bottom + gap }),
      });
    };
    update();
    const field = textareaRef.current;
    const holder = field?.closest<HTMLElement>(".prompt") ?? field;
    const observer = holder ? new ResizeObserver(update) : null;
    if (holder && observer) observer.observe(holder);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open, textareaRef]);

  const menuStyle = useMemo<CSSProperties | undefined>(
    () =>
      anchor
        ? {
            left: anchor.left,
            width: anchor.width,
            maxHeight: anchor.maxHeight,
            ...(anchor.placement === "up" ? { bottom: anchor.bottom } : { top: anchor.top }),
          }
        : undefined,
    [anchor],
  );

  const menu = open ? (
    <PromptContextMenu
      anchorStyle={menuStyle}
      placement={anchor?.placement ?? "up"}
      categories={categories}
      clearFilter={clearFilter}
      close={close}
      error={error}
      fileError={fileError}
      fileItems={fileItems}
      fileLoading={fileLoading}
      fileMode={fileMode}
      fileTruncated={fileTruncated}
      filteredItems={filteredItems}
      index={index}
      items={items}
      loading={loading}
      menuRef={menuRef}
      openCategory={openCategory}
      pick={pick}
      search={search}
      searchRef={searchRef}
      setActiveKind={setActiveKind}
      setIndex={setIndex}
      setSearch={setSearch}
      setStage={setStage}
      stage={stage}
      textareaRef={textareaRef}
      workspace={workspace}
      activeGroup={activeGroup}
    />
  ) : null;

  return {
    items,
    selections: items.map((item) => ({ kind: item.kind, id: item.id })),
    remove,
    clear,
    detect,
    onKeyDown,
    menu,
  };
}

/** Chips for the items attached to the next message. */
export function PromptContextChips({
  items,
  onRemove,
  disabled,
}: {
  items: PromptContextItem[];
  onRemove: (item: PromptContextItem) => void;
  disabled?: boolean;
}) {
  if (!items.length) return null;
  return (
    <div className="pc-chips" aria-label="Attached context">
      {items.map((item) => (
        <span key={`${item.kind}:${item.id}`} className="pc-chip" title={item.description || item.name}>
          <PromptContextIcon item={item} size={13} />
          <span className="pc-chip-name">{item.name}</span>
          <span className="pc-chip-kind">{item.kind}</span>
          {!disabled && (
            <button type="button" onClick={() => onRemove(item)} title="Remove" aria-label={`Remove ${item.name}`}>
              <X size={11} />
            </button>
          )}
        </span>
      ))}
    </div>
  );
}

/** A plain textarea with the `/` palette and chips, used by the automation editor. */
export function PromptContextTextarea({
  value,
  onChange,
  items,
  onItemsChange,
  placeholder,
  rows,
  className,
  disabled,
  enabled = true,
  workspace,
}: {
  value: string;
  onChange: (value: string) => void;
  items: PromptContextItem[];
  onItemsChange: (items: PromptContextItem[]) => void;
  placeholder?: string;
  rows?: number;
  className?: string;
  disabled?: boolean;
  enabled?: boolean;
  workspace?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const palette = usePromptContextPalette({
    value,
    onChange,
    textareaRef: ref,
    enabled: enabled && !disabled,
    workspace,
    items,
    onItemsChange,
  });
  return (
    <div className="pc-anchor">
      <PromptContextChips items={items} onRemove={palette.remove} disabled={disabled} />
      <textarea
        ref={ref}
        className={className}
        value={value}
        rows={rows}
        placeholder={placeholder}
        disabled={disabled}
        onChange={(event) => {
          onChange(event.target.value);
          palette.detect(event.target.value, event.target.selectionStart);
        }}
        onKeyDown={(event) => {
          palette.onKeyDown(event);
        }}
      />
      {palette.menu}
    </div>
  );
}
