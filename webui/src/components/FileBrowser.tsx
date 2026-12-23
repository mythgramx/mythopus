import { useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, File, Folder, Loader2, RefreshCw, X } from "lucide-react";
import { api, formatBytes } from "../lib/api.ts";
import { highlightCode } from "../lib/highlight.ts";
import type { WorkspaceFile } from "../lib/types.ts";

interface Props {
  root: string;
}

interface Entry {
  name: string;
  path: string;
  type: "file" | "directory";
  size: number;
}

function TreeRow({
  root,
  path,
  name,
  type,
  size,
  depth,
  active,
  onOpenFile,
}: {
  root: string;
  path: string;
  name: string;
  type: "file" | "directory";
  size: number;
  depth: number;
  active: boolean;
  onOpenFile: (path: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [children, setChildren] = useState<Entry[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = async () => {
    if (type === "file") {
      onOpenFile(path);
      return;
    }
    const next = !open;
    setOpen(next);
    if (!next || children) return;
    setLoading(true);
    try {
      const listing = await api.workspaceList(path, root);
      setChildren(listing.entries);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="tree-branch">
      <button
        type="button"
        className={`tree-row${type === "directory" ? " dir" : ""}${active ? " active" : ""}`}
        style={{ paddingLeft: 8 + depth * 13 }}
        onClick={() => void toggle()}
        title={path}
      >
        <span className="tree-caret" aria-hidden="true">
          {type === "directory" ? open ? <ChevronDown size={13} /> : <ChevronRight size={13} /> : null}
        </span>
        {type === "directory" ? <Folder size={14} className="tree-icon" /> : <File size={14} className="tree-icon" />}
        <span className="tree-name">{name}</span>
        {type === "file" && <span className="tree-size">{formatBytes(size)}</span>}
        {loading && <Loader2 size={12} className="spin" />}
      </button>
      {error && <div className="tree-error">{error}</div>}
      {open && children?.map((child) => (
        <TreeRow
          key={child.path}
          root={root}
          path={child.path}
          name={child.name}
          type={child.type}
          size={child.size}
          depth={depth + 1}
          active={false}
          onOpenFile={onOpenFile}
        />
      ))}
    </div>
  );
}

function FileViewer({ file, loading, onClose }: { file: WorkspaceFile | null; loading: boolean; onClose: () => void }) {
  const highlighted = useMemo(
    () => (file && !file.binary ? highlightCode(file.content, file.path) : null),
    [file],
  );

  return (
    <div className="file-viewer">
      <div className="panel-toolbar">
        {file ? (
          <>
            <span className="panel-toolbar-label" title={file.path}>{file.name}</span>
            {highlighted?.language && <span className="file-lang">{highlighted.language}</span>}
            {file.truncated && <span className="file-lang">truncated</span>}
            <span className="tree-size">{formatBytes(file.size)}</span>
          </>
        ) : (
          <span className="panel-toolbar-label">{loading ? "Loading…" : "No file selected"}</span>
        )}
        {file && (
          <button className="icon-btn" onClick={onClose} title="Close file">
            <X size={14} />
          </button>
        )}
      </div>
      {loading ? (
        <div className="asset-loading"><Loader2 size={16} className="spin" /> Loading file…</div>
      ) : !file ? (
        <div className="asset-empty file-viewer-empty">Select a file to preview its contents.</div>
      ) : file.binary ? (
        <div className="asset-empty file-viewer-empty">Binary file — download it to inspect.</div>
      ) : (
        <pre className="file-content">
          <code
            className={`hljs${highlighted?.language ? ` language-${highlighted.language}` : ""}`}
            dangerouslySetInnerHTML={{ __html: highlighted?.html ?? "" }}
          />
        </pre>
      )}
    </div>
  );
}

export function FileBrowser({ root }: Props) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [file, setFile] = useState<WorkspaceFile | null>(null);
  const [fileLoading, setFileLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setFile(null);
    api
      .workspaceList(root, root)
      .then((listing) => !cancelled && setEntries(listing.entries))
      .catch((err) => !cancelled && setError((err as Error).message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [root, reloadKey]);

  const openFile = async (path: string) => {
    setFileLoading(true);
    setError(null);
    try {
      setFile(await api.workspaceFile(path, root));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setFileLoading(false);
    }
  };

  return (
    <div className="file-browser">
      <div className="panel-toolbar">
        <span className="panel-toolbar-label" title={root}>{root}</span>
        <button className="icon-btn" onClick={() => setReloadKey((value) => value + 1)} title="Refresh files">
          <RefreshCw size={14} />
        </button>
      </div>
      {loading ? (
        <div className="asset-loading"><Loader2 size={16} className="spin" /> Loading files…</div>
      ) : (
        <div className="file-browser-split">
          <div className="file-tree">
            {entries.length === 0 && <div className="asset-empty">This folder is empty.</div>}
            {entries.map((entry) => (
              <TreeRow
                key={entry.path}
                root={root}
                path={entry.path}
                name={entry.name}
                type={entry.type}
                size={entry.size}
                depth={0}
                active={file?.path === entry.path}
                onOpenFile={(path) => void openFile(path)}
              />
            ))}
          </div>
          <FileViewer file={file} loading={fileLoading} onClose={() => setFile(null)} />
        </div>
      )}
      {error && <div className="error-box asset-error">{error}</div>}
    </div>
  );
}
