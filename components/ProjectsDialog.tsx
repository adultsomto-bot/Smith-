import { useEffect, useState } from "react";
import { FolderGit2, Plus, Trash2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "./Dialog";
import { Button } from "./Button";
import { Input } from "./Input";
import { Textarea } from "./Textarea";
import { useWorkspace, workspace } from "../helpers/workspace";
import styles from "./ProjectsDialog.module.css";

interface ProjectsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Project memory: the stack, folder layout and goals Smith should keep in mind across chats. */
export const ProjectsDialog = ({ open, onOpenChange }: ProjectsDialogProps) => {
  const { projects, activeProjectId } = useWorkspace();
  const [editId, setEditId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (open) setEditId((id) => id ?? activeProjectId ?? projects[0]?.id ?? null);
    else setConfirmDelete(false);
  }, [open, activeProjectId, projects]);

  const project = projects.find((p) => p.id === editId) ?? null;
  const active = project && project.id === activeProjectId;

  const create = () => {
    const id = workspace.addProject(newName);
    setNewName("");
    setEditId(id);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={styles.content}>
        <div className={styles.head}>
          <DialogTitle className={styles.title}>Projects</DialogTitle>
          <DialogDescription className={styles.desc}>
            Tell Smith about what you are building once. The project you switch on is remembered in every chat, so you do not have to explain your tech stack again. Kept on this device.
          </DialogDescription>
        </div>

        <div className={styles.body}>
          <div className={styles.createRow}>
            <Input value={newName} maxLength={60} placeholder="New project name" aria-label="New project name" onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && create()} />
            <Button shape="pill" onClick={create}>
              <Plus /> Add
            </Button>
          </div>

          {projects.length > 0 && (
            <div className={styles.chips} role="tablist" aria-label="Your projects">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={p.id === editId}
                  className={`${styles.chip} ${p.id === editId ? styles.chipOn : ""}`}
                  onClick={() => {
                    setEditId(p.id);
                    setConfirmDelete(false);
                  }}
                >
                  {p.id === activeProjectId && <span className={styles.dot} aria-label="In use" />}
                  {p.name}
                </button>
              ))}
            </div>
          )}

          {!project && (
            <p className={styles.empty}>
              <FolderGit2 size={22} />
              No projects yet. Add one, then fill in the stack, folder structure and goals.
            </p>
          )}

          {project && (
            <div className={styles.form}>
              <div className={styles.useRow}>
                <span>
                  <strong>{active ? "Smith is using this project" : "Not in use"}</strong>
                  <span className={styles.hint}>Only one project is active at a time.</span>
                </span>
                <Button size="sm" shape="pill" variant={active ? "outline" : "primary"} onClick={() => workspace.setActiveProject(active ? null : project.id)}>
                  {active ? "Turn off" : "Use this project"}
                </Button>
              </div>
              <label className={styles.field}>
                <span className={styles.label}>Name</span>
                <Input value={project.name} maxLength={60} onChange={(e) => workspace.updateProject(project.id, { name: e.target.value })} />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Tech stack</span>
                <Textarea rows={2} maxLength={500} value={project.stack} placeholder="e.g. React 18, TypeScript, Vite, Cloudflare Workers, Postgres" onChange={(e) => workspace.updateProject(project.id, { stack: e.target.value })} />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Folder structure</span>
                <Textarea rows={5} maxLength={1200} value={project.structure} placeholder={"e.g.\ncomponents/  UI pieces\nhelpers/  shared logic\nendpoints/  server routes"} onChange={(e) => workspace.updateProject(project.id, { structure: e.target.value })} className={styles.mono} />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Goals</span>
                <Textarea rows={3} maxLength={800} value={project.goals} placeholder="What you are trying to achieve, and what done looks like" onChange={(e) => workspace.updateProject(project.id, { goals: e.target.value })} />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Notes and rules</span>
                <Textarea rows={3} maxLength={800} value={project.notes} placeholder="Conventions, things to avoid, decisions already made" onChange={(e) => workspace.updateProject(project.id, { notes: e.target.value })} />
              </label>
              <div className={styles.footer}>
                {confirmDelete ? (
                  <Button size="sm" shape="pill" variant="destructive" onClick={() => { workspace.deleteProject(project.id); setEditId(null); setConfirmDelete(false); }}>
                    Yes, delete project
                  </Button>
                ) : (
                  <Button size="sm" shape="pill" variant="ghost" onClick={() => setConfirmDelete(true)}>
                    <Trash2 /> Delete project
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
};
