import { useEffect, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Gauge, KeyRound, MoreHorizontal, Search, ShieldCheck, ShieldOff, Trash2, UserCheck, UserX, Wand2 } from "lucide-react";
import {
  adminExportUsers,
  adminUserAction,
  adminUsers,
  type AdminUserRow,
  type UserAction,
  type UserFilter,
  type UserSort,
} from "../endpoints/admin_POST.schema";
import { fmtDate, nf, timeAgo } from "../helpers/adminFormat";
import { useDebounce } from "../helpers/useDebounce";
import { toast } from "../helpers/toast";
import { Button } from "./Button";
import { Input } from "./Input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "./Dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "./DropdownMenu";
import { AdminCard, Avatar, Chip, EmptyNote, ErrorNote, LoadingBlock } from "./AdminUi";
import styles from "./AdminUsers.module.css";

const FILTERS: { id: UserFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "new", label: "New this week" },
  { id: "admin", label: "Admins" },
  { id: "suspended", label: "Suspended" },
];

const SORTS: { id: UserSort; label: string }[] = [
  { id: "newest", label: "Newest" },
  { id: "active", label: "Recently active" },
  { id: "today", label: "Most today" },
  { id: "messages", label: "Most messages" },
  { id: "name", label: "Name" },
];

function makeTempPassword(): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint32Array(10);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (n) => alphabet[n % alphabet.length]).join("");
}

export const AdminUsers = ({ meId }: { meId: number }) => {
  const qc = useQueryClient();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<UserFilter>("all");
  const [sort, setSort] = useState<UserSort>("newest");
  const [page, setPage] = useState(1);
  const debounced = useDebounce(search, 300);

  const [passwordFor, setPasswordFor] = useState<AdminUserRow | null>(null);
  const [tempPassword, setTempPassword] = useState("");
  const [deleting, setDeleting] = useState<AdminUserRow | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [limitFor, setLimitFor] = useState<AdminUserRow | null>(null);
  const [limitText, setLimitText] = useState("");
  const [exporting, setExporting] = useState(false);

  useEffect(() => setPage(1), [debounced, filter, sort]);

  const query = useQuery({
    queryKey: ["admin", "users", debounced, filter, sort, page],
    queryFn: () => adminUsers({ search: debounced, filter, sort, page }),
    placeholderData: keepPreviousData,
  });

  const act = useMutation({
    mutationFn: (v: { user: AdminUserRow; action: UserAction; password?: string; limit?: number | null }) =>
      adminUserAction(v.user.id, v.action, v.password, v.limit),
    onSuccess: (_data, v) => {
      setActionError(null);
      void qc.invalidateQueries({ queryKey: ["admin"] });
      const name = v.user.displayName;
      toast.success(
        v.action === "suspend"
          ? `${name} was suspended`
          : v.action === "unsuspend"
            ? `${name} can use Smith again`
            : v.action === "delete"
              ? `${name} was deleted`
              : v.action === "set_limit"
                ? v.limit == null
                  ? `${name} is back on the normal daily limit`
                  : v.limit === 0
                    ? `${name} has no daily limit`
                    : `${name} can send ${v.limit} messages a day`
              : v.action === "set_password"
                ? `Temporary password set for ${name}`
                : v.action === "make_admin"
                  ? `${name} is now an admin`
                  : `${name} is no longer an admin`,
      );
    },
    onError: (err) => setActionError(err instanceof Error ? err.message : "That didn't work. Please try again."),
  });

  const data = query.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  const downloadCsv = async () => {
    setExporting(true);
    try {
      const { csv, count } = await adminExportUsers();
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      const a = document.createElement("a");
      a.href = url;
      a.download = "smith-users.csv";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast.success(`Downloaded ${nf.format(count)} ${count === 1 ? "user" : "users"}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't prepare the file. Please try again.");
    } finally {
      setExporting(false);
    }
  };

  const openPasswordDialog = (user: AdminUserRow) => {
    setTempPassword(makeTempPassword());
    setActionError(null);
    setPasswordFor(user);
  };

  return (
    <div className={styles.stack}>
      <AdminCard
        title="Users"
        action={
          <Button variant="outline" size="sm" shape="pill" disabled={exporting} onClick={() => void downloadCsv()}>
            <Download size={14} /> {exporting ? "Preparing…" : "Download CSV"}
          </Button>
        }
        subtitle={data ? `${nf.format(data.total)} ${data.total === 1 ? "person" : "people"} ${search || filter !== "all" ? "match" : "have accounts"}` : "Everyone who signed up for Smith"}
      >
        <div className={styles.search}>
          <Search size={16} className={styles.searchIcon} />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name or email"
            aria-label="Search users"
            className={styles.searchInput}
          />
        </div>
        <div className={styles.chips} role="group" aria-label="Filter users">
          {FILTERS.map((f) => (
            <Chip key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>
              {f.label}
            </Chip>
          ))}
        </div>
        <div className={styles.chips} role="group" aria-label="Sort users">
          <span className={styles.sortLabel}>Sort</span>
          {SORTS.map((s) => (
            <Chip key={s.id} active={sort === s.id} onClick={() => setSort(s.id)}>
              {s.label}
            </Chip>
          ))}
        </div>

        {actionError && <ErrorNote message={actionError} />}
        {query.isError && !data && <ErrorNote message={query.error instanceof Error && query.error.message ? `Couldn't load users: ${query.error.message}` : "Couldn't load users."} onRetry={() => void query.refetch()} />}
        {!data && !query.isError && <LoadingBlock label="Loading users…" />}

        {data && data.users.length === 0 && (
          <EmptyNote>{search || filter !== "all" ? "No users match that." : "Nobody has signed up yet."}</EmptyNote>
        )}

        {data && data.users.length > 0 && (
          <ul className={`${styles.list} ${query.isFetching ? styles.fetching : ""}`}>
            {data.users.map((u) => {
              const isSelf = u.id === meId;
              const suspended = !!u.suspendedAt;
              return (
                <li key={u.id} className={styles.row}>
                  <Avatar name={u.displayName} size={42} />
                  <div className={styles.body}>
                    <div className={styles.nameRow}>
                      <strong className={styles.name}>{u.displayName}</strong>
                      {u.role === "admin" && <span className={styles.badgeAdmin}>Admin</span>}
                      {suspended && <span className={styles.badgeOff}>Suspended</span>}
                      {isSelf && <span className={styles.badgeYou}>You</span>}
                    </div>
                    <span className={styles.email}>{u.email}</span>
                    <span className={styles.meta}>
                      Joined {u.createdAt ? fmtDate(u.createdAt) : "–"} · last seen {timeAgo(u.lastSeenAt)} ·{" "}
                      {nf.format(u.messageCount)} messages · {nf.format(u.openCount)} visits
                    </span>
                    <span className={styles.meta}>
                      Today {nf.format(u.messagesToday)} · last 7 days {nf.format(u.messages7)} ·{" "}
                      {u.dailyLimit === null ? "normal daily limit" : u.dailyLimit === 0 ? "no daily limit" : `limit ${u.dailyLimit} a day`}
                    </span>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon-md" shape="pill" aria-label={`Actions for ${u.displayName}`}>
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem
                        onSelect={() => {
                          setLimitText(u.dailyLimit === null ? "" : String(u.dailyLimit));
                          setLimitFor(u);
                        }}
                      >
                        <Gauge size={15} /> Set daily limit
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={() => openPasswordDialog(u)}>
                        <KeyRound size={15} /> Set temporary password
                      </DropdownMenuItem>
                      {u.role === "admin" ? (
                        <DropdownMenuItem disabled={isSelf} onSelect={() => act.mutate({ user: u, action: "remove_admin" })}>
                          <ShieldOff size={15} /> Remove admin
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem onSelect={() => act.mutate({ user: u, action: "make_admin" })}>
                          <ShieldCheck size={15} /> Make admin
                        </DropdownMenuItem>
                      )}
                      {suspended ? (
                        <DropdownMenuItem onSelect={() => act.mutate({ user: u, action: "unsuspend" })}>
                          <UserCheck size={15} /> Let back in
                        </DropdownMenuItem>
                      ) : (
                        <DropdownMenuItem disabled={isSelf} onSelect={() => act.mutate({ user: u, action: "suspend" })}>
                          <UserX size={15} /> Suspend
                        </DropdownMenuItem>
                      )}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem disabled={isSelf} className={styles.danger} onSelect={() => setDeleting(u)}>
                        <Trash2 size={15} /> Delete account
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </li>
              );
            })}
          </ul>
        )}

        {data && totalPages > 1 && (
          <div className={styles.pager}>
            <Button variant="outline" size="sm" shape="pill" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <span className={styles.pageInfo}>
              Page {page} of {totalPages}
            </span>
            <Button variant="outline" size="sm" shape="pill" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              Next
            </Button>
          </div>
        )}
      </AdminCard>

      <Dialog open={passwordFor !== null} onOpenChange={(open) => !open && setPasswordFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Set a temporary password</DialogTitle>
            <DialogDescription>
              For {passwordFor?.displayName} ({passwordFor?.email}). They are signed out everywhere and can log in with
              this password. Send it to them yourself.
            </DialogDescription>
          </DialogHeader>
          <div className={styles.passwordRow}>
            <Input
              value={tempPassword}
              onChange={(e) => setTempPassword(e.target.value)}
              aria-label="Temporary password"
              autoComplete="off"
              className={styles.mono}
            />
            <Button variant="outline" size="icon-md" aria-label="Generate a password" onClick={() => setTempPassword(makeTempPassword())}>
              <Wand2 />
            </Button>
          </div>
          {tempPassword.length > 0 && tempPassword.length < 8 && <p className={styles.hint}>Use at least 8 characters.</p>}
          <DialogFooter>
            <Button variant="ghost" onClick={() => setPasswordFor(null)}>
              Cancel
            </Button>
            <Button
              disabled={tempPassword.length < 8 || act.isPending}
              onClick={() => {
                if (!passwordFor) return;
                act.mutate({ user: passwordFor, action: "set_password", password: tempPassword });
                setPasswordFor(null);
              }}
            >
              Set password
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={limitFor !== null} onOpenChange={(open) => !open && setLimitFor(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Daily message limit</DialogTitle>
            <DialogDescription>
              For {limitFor?.displayName}. Type how many messages they can send each day (0 means no limit). Leave it empty to use the normal limit for everyone. They have sent {limitFor?.messagesToday ?? 0} today.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={limitText}
            inputMode="numeric"
            placeholder="Normal limit"
            aria-label="Daily message limit"
            onChange={(e) => setLimitText(e.target.value.replace(/[^0-9]/g, "").slice(0, 5))}
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setLimitFor(null)}>
              Cancel
            </Button>
            <Button
              disabled={act.isPending}
              onClick={() => {
                if (!limitFor) return;
                const n = limitText.trim() === "" ? null : Math.min(10000, Number(limitText));
                act.mutate({ user: limitFor, action: "set_limit", limit: n });
                setLimitFor(null);
              }}
            >
              Save limit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={deleting !== null} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete this account?</DialogTitle>
            <DialogDescription>
              {deleting?.displayName} ({deleting?.email}) will be removed and signed out. Their usage totals stay in your
              dashboard numbers. This can't be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={act.isPending}
              onClick={() => {
                if (deleting) act.mutate({ user: deleting, action: "delete" });
                setDeleting(null);
              }}
            >
              Delete account
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

