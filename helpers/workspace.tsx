// Research notebooks, project memory and saved prompts. Kept on this device (localStorage), like the chats.
import { useSyncExternalStore } from "react";
import { makeId } from "./makeId";

export type NotebookSource = { url: string; title: string; snippet?: string };
export type NotebookEntry = {
  id: string;
  kind: "answer" | "note";
  title: string;
  text: string;
  sources?: NotebookSource[];
  createdAt: number;
};
export type Notebook = {
  id: string;
  name: string;
  createdAt: number;
  entries: NotebookEntry[];
  /** When on, Smith can read this notebook in every chat. */
  useInChat: boolean;
};
export type SavedPrompt = { id: string; title: string; text: string; createdAt: number };
export type Project = {
  id: string;
  name: string;
  stack: string;
  structure: string;
  goals: string;
  notes: string;
  updatedAt: number;
};

type State = {
  notebooks: Notebook[];
  prompts: SavedPrompt[];
  projects: Project[];
  activeProjectId: string | null;
};

const KEY = "smith:workspace:v1";
const EMPTY: State = { notebooks: [], prompts: [], projects: [], activeProjectId: null };

function load(): State {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<State>;
      return {
        notebooks: Array.isArray(p.notebooks) ? p.notebooks : [],
        prompts: Array.isArray(p.prompts) ? p.prompts : [],
        projects: Array.isArray(p.projects) ? p.projects : [],
        activeProjectId: typeof p.activeProjectId === "string" ? p.activeProjectId : null,
      };
    }
  } catch {
    // storage unavailable or damaged: start empty
  }
  return EMPTY;
}

let state: State = typeof localStorage === "undefined" ? EMPTY : load();
const listeners = new Set<() => void>();

function commit(next: State) {
  state = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // storage full or blocked: the change still works until the page closes
  }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useWorkspace = (): State => useSyncExternalStore(subscribe, () => state, () => EMPTY);

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export const workspace = {
  // Notebooks
  addNotebook(name: string): string {
    const id = makeId();
    commit({ ...state, notebooks: [{ id, name: clip(name.trim() || "Untitled notebook", 60), createdAt: Date.now(), entries: [], useInChat: true }, ...state.notebooks] });
    return id;
  },
  renameNotebook(id: string, name: string) {
    commit({ ...state, notebooks: state.notebooks.map((n) => (n.id === id ? { ...n, name: clip(name.trim() || n.name, 60) } : n)) });
  },
  setNotebookUse(id: string, useInChat: boolean) {
    commit({ ...state, notebooks: state.notebooks.map((n) => (n.id === id ? { ...n, useInChat } : n)) });
  },
  deleteNotebook(id: string) {
    commit({ ...state, notebooks: state.notebooks.filter((n) => n.id !== id) });
  },
  addEntry(notebookId: string, entry: Omit<NotebookEntry, "id" | "createdAt">) {
    const full: NotebookEntry = { ...entry, id: makeId(), createdAt: Date.now(), title: clip(entry.title.trim() || "Untitled", 90), text: entry.text.slice(0, 12000) };
    commit({ ...state, notebooks: state.notebooks.map((n) => (n.id === notebookId ? { ...n, entries: [full, ...n.entries].slice(0, 200) } : n)) });
  },
  deleteEntry(notebookId: string, entryId: string) {
    commit({ ...state, notebooks: state.notebooks.map((n) => (n.id === notebookId ? { ...n, entries: n.entries.filter((e) => e.id !== entryId) } : n)) });
  },

  // Saved prompts
  addPrompt(title: string, text: string) {
    if (!text.trim()) return;
    commit({ ...state, prompts: [{ id: makeId(), title: clip(title.trim() || text.trim(), 60), text: text.trim().slice(0, 4000), createdAt: Date.now() }, ...state.prompts].slice(0, 100) });
  },
  deletePrompt(id: string) {
    commit({ ...state, prompts: state.prompts.filter((p) => p.id !== id) });
  },

  // Projects
  addProject(name: string): string {
    const id = makeId();
    const p: Project = { id, name: clip(name.trim() || "My project", 60), stack: "", structure: "", goals: "", notes: "", updatedAt: Date.now() };
    commit({ ...state, projects: [p, ...state.projects], activeProjectId: state.activeProjectId ?? id });
    return id;
  },
  updateProject(id: string, patch: Partial<Omit<Project, "id">>) {
    commit({ ...state, projects: state.projects.map((p) => (p.id === id ? { ...p, ...patch, updatedAt: Date.now() } : p)) });
  },
  deleteProject(id: string) {
    commit({ ...state, projects: state.projects.filter((p) => p.id !== id), activeProjectId: state.activeProjectId === id ? null : state.activeProjectId });
  },
  setActiveProject(id: string | null) {
    commit({ ...state, activeProjectId: id });
  },
};

/** What is sent with each message: the active project and the notebooks switched on for Smith. */
export function workspaceContext(): { project?: string; notebooks?: string } {
  const out: { project?: string; notebooks?: string } = {};
  const project = state.projects.find((p) => p.id === state.activeProjectId);
  if (project) {
    const lines = [
      `Project: ${project.name}`,
      project.stack.trim() && `Tech stack: ${project.stack.trim()}`,
      project.structure.trim() && `Folder structure:\n${project.structure.trim()}`,
      project.goals.trim() && `Goals: ${project.goals.trim()}`,
      project.notes.trim() && `Notes: ${project.notes.trim()}`,
    ].filter(Boolean) as string[];
    if (lines.length > 1) out.project = lines.join("\n").slice(0, 3400);
  }
  const books = state.notebooks.filter((n) => n.useInChat && n.entries.length > 0);
  if (books.length > 0) {
    let text = "";
    const budget = 11500;
    for (const b of books) {
      let block = `### Notebook: ${b.name}\n`;
      for (const e of b.entries.slice(0, 25)) {
        const src = e.sources?.slice(0, 4).map((s) => s.url).join(", ");
        block += `- (${e.kind}) ${e.title}: ${clip(e.text.replace(/\s+/g, " "), 700)}${src ? ` [sources: ${src}]` : ""}\n`;
      }
      if (text.length + block.length > budget) break;
      text += `${block}\n`;
    }
    if (text.trim()) out.notebooks = text.trim();
  }
  return out;
}

/** A notebook as Markdown, for copying or sharing. */
export function notebookToMarkdown(n: Notebook): string {
  const parts = [`# ${n.name}`];
  for (const e of n.entries) {
    parts.push(`\n## ${e.title}\n\n${e.text}`);
    if (e.sources?.length) parts.push("\nSources:\n" + e.sources.map((s) => `- [${s.title}](${s.url})`).join("\n"));
  }
  return parts.join("\n");
}
