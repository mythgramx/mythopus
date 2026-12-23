import { createPortal } from "react-dom";
import type { CSSProperties, Dispatch, KeyboardEvent, ReactNode, RefObject, SetStateAction } from "react";
import {
  AlertCircle,
  ArrowLeft,
  AtSign,
  Check,
  Command,
  CornerDownLeft,
  FileText,
  FolderClosed,
  Loader2,
  Search,
  SearchX,
  Sparkles,
  X,
} from "lucide-react";
import type {
  PromptContextGroup,
  PromptContextItem,
  PromptContextKind,
} from "../lib/types.ts";
import {
  FileGlyph,
  Highlight,
  Key,
  KIND_HINTS,
  KIND_ICONS,
  PromptContextIcon,
  workspaceLabel,
} from "./promptContextUtils.tsx";

export interface MenuAnchor {
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  placement: "up" | "down";
}

interface PromptContextMenuProps {
  anchorStyle: CSSProperties | undefined;
  placement: "up" | "down";
  categories: PromptContextGroup[];
  activeGroup: PromptContextGroup | null;
  clearFilter: () => void;
  filteredItems: PromptContextItem[];
  fileItems: PromptContextItem[];
  fileLoading: boolean;
  fileError: string | null;
  fileTruncated: boolean;
  fileMode: boolean;
  items: PromptContextItem[];
  index: number;
  search: string;
  loading: boolean;
  error: string | null;
  stage: "category" | "items";
  workspace: string;
  menuRef: RefObject<HTMLDivElement | null>;
  searchRef: RefObject<HTMLInputElement | null>;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  close: (strip?: boolean) => void;
  openCategory: (group: PromptContextGroup) => void;
  pick: (item: PromptContextItem) => void;
  setActiveKind: (kind: PromptContextKind | null) => void;
  setIndex: Dispatch<SetStateAction<number>>;
  setSearch: (value: string) => void;
  setStage: (stage: "category" | "items") => void;
}

export function PromptContextMenu({
  activeGroup,
  anchorStyle,
  placement,
  categories,
  clearFilter,
  close,
  error,
  fileError,
  fileItems,
  fileLoading,
  fileMode,
  fileTruncated,
  filteredItems,
  index,
  items,
  loading,
  menuRef,
  openCategory,
  pick,
  search,
  searchRef,
  setActiveKind,
  setIndex,
  setSearch,
  setStage,
  stage,
  textareaRef,
  workspace,
}: PromptContextMenuProps) {
  const scope = workspaceLabel(workspace);
  const style = anchorStyle ?? { left: 12, right: 12, bottom: 12 };
  let body: ReactNode = null;
  let label = "Attach context";

  const searchKeyDown = (event: KeyboardEvent<HTMLInputElement>, total: number, onPick: () => void) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!total) return;
      setIndex((current) => {
        const next = event.key === "ArrowDown" ? current + 1 : current - 1;
        return (next + total) % total;
      });
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (total) onPick();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    }
  };

  const footer = (action: string) => (
    <div className="pc-foot">
      <span className="pc-hint">
        <Key>↑</Key>
        <Key>↓</Key>
        move
      </span>
      <span className="pc-hint">
        <Key>↵</Key>
        {action}
      </span>
      <span className="pc-hint">
        <Key>esc</Key>
        close
      </span>
    </div>
  );

  if (fileMode) {
    label = "Reference a file";
    body = (
      <>
        <div className="pc-head">
          <span className="pc-head-mark" aria-hidden="true">
            <AtSign size={15} />
          </span>
          <span className="pc-head-copy">
            <span className="pc-title">Reference a file</span>
            <span className="pc-scope" title={workspace || undefined}>
              <FolderClosed size={11} aria-hidden="true" />
              {workspace ? scope : "No workspace selected"}
            </span>
          </span>
          <span className="pc-badge">{fileLoading ? "…" : fileItems.length}</span>
          <button type="button" className="pc-icon-btn" onClick={() => close(true)} title="Close" aria-label="Close">
            <X size={14} />
          </button>
        </div>

        <div className="pc-search-row">
          <Search size={14} className="pc-search-icon" aria-hidden="true" />
          <input
            ref={searchRef}
            value={search}
            placeholder={workspace ? `Search ${scope}…` : "Search files…"}
            aria-label="Search workspace files"
            onChange={(event) => {
              setSearch(event.target.value);
              setIndex(0);
            }}
            onKeyDown={(event) => {
              searchKeyDown(event, fileItems.length, () => {
                const item = fileItems[Math.min(index, Math.max(0, fileItems.length - 1))];
                if (item) pick(item);
              });
              if (event.key === "Backspace" && !search) {
                close(true);
                textareaRef.current?.focus();
              }
            }}
          />
          {search && (
            <button
              type="button"
              className="pc-search-clear"
              onClick={clearFilter}
              title="Clear search"
              aria-label="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="pc-list" role="listbox" aria-label="Workspace files" aria-busy={fileLoading}>
          {fileItems.map((item, itemIndex) => {
            const attached = items.some((entry) => entry.kind === item.kind && entry.id === item.id);
            const active = itemIndex === index;
            return (
              <button
                key={`file:${item.id}`}
                type="button"
                role="option"
                aria-selected={active}
                className={`pc-item${active ? " active" : ""}`}
                onMouseEnter={() => setIndex(itemIndex)}
                onClick={() => pick(item)}
                title={item.id}
              >
                <span className="pc-item-icon pc-item-icon-file">
                  <FileGlyph name={item.name} size={17} />
                </span>
                <span className="pc-item-copy">
                  <span className="pc-item-title">
                    <Highlight text={item.name} query={search} />
                  </span>
                  <span className="pc-item-sub">
                    <Highlight text={item.description} query={search} />
                  </span>
                </span>
                <span className="pc-item-side">
                  <span className="pc-item-size">{item.hint}</span>
                  {attached ? (
                    <Check size={12} className="pc-check" aria-label="Already attached" />
                  ) : active ? (
                    <CornerDownLeft size={12} className="pc-enter" aria-hidden="true" />
                  ) : null}
                </span>
              </button>
            );
          })}

          {!fileItems.length && fileLoading && (
            <div className="pc-state">
              <Loader2 size={18} className="pc-spin" />
              <strong>Reading workspace…</strong>
              <span>Looking for files you can reference.</span>
            </div>
          )}

          {!fileItems.length && !fileLoading && fileError && (
            <div className="pc-state">
              <AlertCircle size={18} />
              <strong>Couldn’t read the workspace</strong>
              <span>{fileError}</span>
            </div>
          )}

          {!fileItems.length && !fileLoading && !fileError && !workspace.trim() && (
            <div className="pc-state">
              <FolderClosed size={18} />
              <strong>Choose a workspace first</strong>
              <span>The picker lists files from the workspace selected for this chat.</span>
            </div>
          )}

          {!fileItems.length && !fileLoading && !fileError && workspace.trim() && search.trim() && (
            <div className="pc-state">
              <SearchX size={18} />
              <strong>No files match “{search.trim()}”</strong>
              <span>Try a shorter name or a folder path.</span>
              <button type="button" className="pc-state-action" onClick={clearFilter}>
                Clear search
              </button>
            </div>
          )}

          {!fileItems.length && !fileLoading && !fileError && workspace.trim() && !search.trim() && (
            <div className="pc-state">
              <FileText size={18} />
              <strong>No files in this workspace</strong>
              <span>Add a file to the workspace, then type @ here again.</span>
            </div>
          )}
        </div>

        {fileTruncated && fileItems.length > 0 && (
          <div className="pc-note">
            {search.trim()
              ? "Closest matches only. Keep typing to narrow the list."
              : `Showing the first ${fileItems.length} files. Type a name to narrow the list.`}
          </div>
        )}

        {footer("reference")}
      </>
    );
  } else if (loading && !categories.length && !error) {
    body = (
      <div className="pc-state pc-state-frame">
        <Loader2 size={18} className="pc-spin" />
        <strong>Loading context…</strong>
      </div>
    );
  } else if (error) {
    body = (
      <div className="pc-state pc-state-frame">
        <AlertCircle size={18} />
        <strong>Couldn’t load context</strong>
        <span>{error}</span>
      </div>
    );
  } else if (stage === "items" && activeGroup) {
    label = `Attach ${activeGroup.label}`;
    const GroupIcon = KIND_ICONS[activeGroup.kind] ?? Sparkles;
    body = (
      <>
        <div className="pc-head">
          <button
            type="button"
            className="pc-icon-btn"
            onClick={() => {
              setStage("category");
              setActiveKind(null);
              setSearch("");
              textareaRef.current?.focus();
            }}
            title="Back"
            aria-label="Back to context kinds"
          >
            <ArrowLeft size={14} />
          </button>
          <span className="pc-head-mark" aria-hidden="true">
            <GroupIcon size={15} />
          </span>
          <span className="pc-head-copy">
            <span className="pc-title">{activeGroup.label}</span>
            <span className="pc-scope">{activeGroup.items.length} available</span>
          </span>
          <button type="button" className="pc-icon-btn" onClick={() => close(true)} title="Close" aria-label="Close">
            <X size={14} />
          </button>
        </div>

        <div className="pc-search-row">
          <Search size={14} className="pc-search-icon" aria-hidden="true" />
          <input
            ref={searchRef}
            value={search}
            placeholder={`Search ${activeGroup.label.toLowerCase()}…`}
            aria-label={`Search ${activeGroup.label.toLowerCase()}`}
            onChange={(event) => {
              setSearch(event.target.value);
              setIndex(0);
            }}
            onKeyDown={(event) => {
              searchKeyDown(event, filteredItems.length, () => {
                const item = filteredItems[Math.min(index, Math.max(0, filteredItems.length - 1))];
                if (item) pick(item);
              });
              if (event.key === "Backspace" && !search) {
                setStage("category");
                setActiveKind(null);
              }
            }}
          />
          {search && (
            <button
              type="button"
              className="pc-search-clear"
              onClick={clearFilter}
              title="Clear search"
              aria-label="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="pc-list" role="listbox" aria-label={activeGroup.label}>
          {filteredItems.map((item, itemIndex) => {
            const attached = items.some((entry) => entry.kind === item.kind && entry.id === item.id);
            const active = itemIndex === index;
            return (
              <button
                key={`${item.kind}:${item.id}`}
                type="button"
                role="option"
                aria-selected={active}
                className={`pc-item${active ? " active" : ""}`}
                onMouseEnter={() => setIndex(itemIndex)}
                onClick={() => pick(item)}
              >
                <span className="pc-item-icon">
                  <PromptContextIcon item={item} />
                </span>
                <span className="pc-item-copy">
                  <span className="pc-item-title">
                    <Highlight text={item.name} query={search} />
                  </span>
                  <span className="pc-item-sub">{item.description || item.hint || KIND_HINTS[item.kind]}</span>
                </span>
                <span className="pc-item-side">
                  {attached ? (
                    <Check size={12} className="pc-check" aria-label="Already attached" />
                  ) : active ? (
                    <CornerDownLeft size={12} className="pc-enter" aria-hidden="true" />
                  ) : null}
                </span>
              </button>
            );
          })}
          {!filteredItems.length && (
            <div className="pc-state">
              <SearchX size={18} />
              <strong>Nothing matches “{search.trim()}”</strong>
              <span>Try another name, or go back to the kind list.</span>
            </div>
          )}
        </div>

        {footer("attach")}
      </>
    );
  } else {
    body = (
      <>
        <div className="pc-head">
          <span className="pc-head-mark" aria-hidden="true">
            <Command size={15} />
          </span>
          <span className="pc-head-copy">
            <span className="pc-title">Attach context</span>
            <span className="pc-scope">Carried with this message only</span>
          </span>
          {categories.length > 0 && <span className="pc-badge">{categories.length}</span>}
          <button type="button" className="pc-icon-btn" onClick={() => close(true)} title="Close" aria-label="Close">
            <X size={14} />
          </button>
        </div>

        <div className="pc-search-row">
          <Search size={14} className="pc-search-icon" aria-hidden="true" />
          <input
            ref={searchRef}
            value={search}
            placeholder="Filter context kinds…"
            aria-label="Filter context kinds"
            onChange={(event) => {
              setSearch(event.target.value);
              setIndex(0);
            }}
            onKeyDown={(event) => {
              searchKeyDown(event, categories.length, () => {
                const group = categories[Math.min(index, Math.max(0, categories.length - 1))];
                if (group) openCategory(group);
              });
            }}
          />
          {search && (
            <button
              type="button"
              className="pc-search-clear"
              onClick={clearFilter}
              title="Clear search"
              aria-label="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>

        <div className="pc-list" role="listbox" aria-label="Context kinds">
          {categories.map((group, groupIndex) => {
            const Icon = KIND_ICONS[group.kind] ?? Sparkles;
            const active = groupIndex === index;
            return (
              <button
                key={group.kind}
                type="button"
                role="option"
                aria-selected={active}
                className={`pc-item${active ? " active" : ""}`}
                onMouseEnter={() => setIndex(groupIndex)}
                onClick={() => openCategory(group)}
              >
                <span className="pc-item-icon">
                  <Icon size={15} />
                </span>
                <span className="pc-item-copy">
                  <span className="pc-item-title">{group.label}</span>
                  <span className="pc-item-sub">{KIND_HINTS[group.kind]}</span>
                </span>
                <span className="pc-item-side">
                  <span className="pc-item-size">{group.items.length}</span>
                  {active && <CornerDownLeft size={12} className="pc-enter" aria-hidden="true" />}
                </span>
              </button>
            );
          })}
          {!categories.length && (
            <div className="pc-state">
              {search.trim() ? <SearchX size={18} /> : <Sparkles size={18} />}
              <strong>{search.trim() ? `No kinds match “${search.trim()}”` : "Nothing to attach yet"}</strong>
              <span>
                {search.trim()
                  ? "Clear the filter to see every kind."
                  : "Create a skill, memory file, sub-agent, knowledge entry, MCP server or custom instruction first."}
              </span>
              {search.trim() && (
                <button type="button" className="pc-state-action" onClick={clearFilter}>
                  Clear filter
                </button>
              )}
            </div>
          )}
        </div>

        {footer("open")}
      </>
    );
  }

  return createPortal(
    <div
      className={`pc-menu pc-menu-${fileMode ? "files" : "context"} pc-menu-${placement}`}
      role="dialog"
      aria-label={label}
      ref={menuRef}
      style={style}
    >
      {body}
    </div>,
    document.body,
  );
}
