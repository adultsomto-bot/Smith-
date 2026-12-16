import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { helperAdd, helperList, helperRemove } from "../endpoints/admin/helpers_POST.schema";
import { toast } from "../helpers/toast";
import { Button } from "./Button";
import { AdminCard, EmptyNote } from "./AdminUi";

/** Trusted helpers can read feedback and answer the inbox, nothing else. They must already have a Smith account. */
export const AdminHelpers = () => {
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const q = useQuery({ queryKey: ["admin", "helpers"], queryFn: helperList });
  const done = (list: string[]) => qc.setQueryData(["admin", "helpers"], list);
  const add = useMutation({
    mutationFn: () => helperAdd(email),
    onSuccess: (l) => { done(l); setEmail(""); toast.success("Helper added"); },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Couldn't add"),
  });
  const del = useMutation({ mutationFn: helperRemove, onSuccess: (l) => { done(l); toast.success("Helper removed"); } });
  return (
    <AdminCard title="Helpers" subtitle="They sign in at /admin with their own account and see only Feedback and Inbox">
      <div style={{ display: "grid", gap: 10 }}>
        <form onSubmit={(e) => { e.preventDefault(); if (email.trim()) add.mutate(); }} style={{ display: "flex", gap: 8 }}>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="helper@email.com" aria-label="Helper email"
            style={{ flex: 1, minWidth: 0, padding: "10px 12px", borderRadius: 10, border: "1px solid rgba(127,127,127,.35)", background: "transparent", color: "inherit", font: "inherit" }} />
          <Button type="submit" size="sm" disabled={add.isPending || !email.trim()}>Add</Button>
        </form>
        {(q.data ?? []).length === 0 ? <EmptyNote>No helpers yet.</EmptyNote> : (q.data ?? []).map((e) => (
          <div key={e} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
            <span style={{ overflowWrap: "anywhere" }}>{e}</span>
            <Button variant="ghost" size="sm" onClick={() => del.mutate(e)}>Remove</Button>
          </div>
        ))}
      </div>
    </AdminCard>
  );
};
