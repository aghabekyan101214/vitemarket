import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, unwrap } from "@/api/client";
import { qk, useUsers, useWebsites } from "@/api/queries";
import type { Role, User, Website } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { useFeedback } from "@/components/feedback";
import { Modal } from "@/components/Modal";
import { Badge, Button, Card, ErrorBanner, Field, Input, Loading, Notice, PageHeader } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { flag } from "@/lib/locale";

const ROLES: { value: Role; label: string; description: string }[] = [
  { value: "admin", label: "Admin", description: "Everything, including websites, domains and users." },
  { value: "catalog_manager", label: "Catalog manager", description: "Shared catalog and all product assignments; reads every website." },
  { value: "site_editor", label: "Site editor", description: "Only the granted websites: their products (incl. exclusive ones), pages, theme and domains." },
];
const roleLabel = (role: Role) => ROLES.find((r) => r.value === role)?.label ?? role;

function SitePicker({ websites, value, onChange }: { websites: Website[]; value: string[]; onChange: (ids: string[]) => void }) {
  return (
    <div className="grid max-h-56 gap-1 overflow-y-auto rounded-md p-2 ring-1 ring-slate-200 sm:grid-cols-2">
      {websites.map((w) => (
        <label key={w.id} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
          <input type="checkbox" checked={value.includes(w.id)} onChange={(e) => onChange(e.target.checked ? [...value, w.id] : value.filter((id) => id !== w.id))} />
          <span aria-hidden="true">{flag(w.country_code)}</span> {w.name}
        </label>
      ))}
    </div>
  );
}

function UserModal({ user, websites, onClose }: { user: User | null; websites: Website[]; onClose: () => void }) {
  const qc = useQueryClient();
  const feedback = useFeedback();
  const [email, setEmail] = useState(user?.email ?? "");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>(user?.role ?? "site_editor");
  const [sites, setSites] = useState<string[]>(user?.website_ids ?? []);
  const [active, setActive] = useState(user?.is_active ?? true);

  const save = useMutation({
    mutationFn: async () => {
      if (!user) {
        return unwrap(api.POST("/admin/v1/users", { body: { email, password, role, website_ids: role === "site_editor" ? sites : [] } }));
      }
      await unwrap(
        api.PATCH("/admin/v1/users/{user_id}", {
          params: { path: { user_id: user.id } },
          body: { role, is_active: active, ...(password ? { password } : {}) },
        }),
      );
      return unwrap(api.PUT("/admin/v1/users/{user_id}/websites", { params: { path: { user_id: user.id } }, body: { website_ids: role === "site_editor" ? sites : [] } }));
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.users });
      feedback.success(user ? "User updated." : "User created.");
      onClose();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={user ? `Edit ${user.email}` : "New user"}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="user-form" busy={save.isPending}>{user ? "Save" : "Create user"}</Button>
        </>
      }
    >
      <form id="user-form" onSubmit={submit} className="space-y-4">
        <Field label="Email">
          <Input type="email" required value={email} disabled={Boolean(user)} onChange={(e) => setEmail(e.target.value)} autoComplete="off" />
        </Field>
        <Field label={user ? "New password (optional)" : "Password"} hint="At least 12 characters.">
          <Input type="password" minLength={12} required={!user} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
        </Field>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium text-slate-700">Role</legend>
          {ROLES.map((r) => (
            <label key={r.value} className="flex gap-2 text-sm">
              <input type="radio" name="role" value={r.value} checked={role === r.value} onChange={() => setRole(r.value)} className="mt-1" />
              <span><span className="font-medium">{r.label}</span> <span className="text-slate-500">· {r.description}</span></span>
            </label>
          ))}
        </fieldset>
        {role === "site_editor" ? (
          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">Websites</span>
            <SitePicker websites={websites} value={sites} onChange={setSites} />
          </div>
        ) : null}
        {user ? (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            Active (unchecked: the user can't sign in)
          </label>
        ) : null}
        <ErrorBanner error={save.error} />
      </form>
    </Modal>
  );
}

export function UsersPage() {
  const { me, can } = useAuth();
  const users = useUsers(can.isAdmin);
  const websites = useWebsites();
  const [editing, setEditing] = useState<User | null | "new">(null);
  if (!can.isAdmin) return <Notice tone="amber">Only admins manage users.</Notice>;
  const byId = new Map((websites.data ?? []).map((w) => [w.id, w]));

  return (
    <>
      <PageHeader title="Users" description="Who can sign in to the admin, and what they may change." actions={<Button variant="primary" onClick={() => setEditing("new")}>New user</Button>} />
      <Card>
        <ErrorBanner error={users.error} className="m-5" />
        {users.isPending ? (
          <Loading />
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2">User</th>
                  <th className="px-4 py-2">Role</th>
                  <th className="px-4 py-2">Websites</th>
                  <th className="px-4 py-2">Last sign-in</th>
                  <th className="px-4 py-2"><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.data?.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2">
                      <div className="font-medium">{u.email}</div>
                      <div className="flex gap-1">
                        {!u.is_active ? <Badge tone="red">Deactivated</Badge> : null}
                        {u.locked_until && Date.parse(u.locked_until) > Date.now() ? <Badge tone="amber">Locked until {formatDateTime(u.locked_until)}</Badge> : null}
                        {u.id === me.id ? <Badge tone="indigo">You</Badge> : null}
                      </div>
                    </td>
                    <td className="px-4 py-2">{roleLabel(u.role)}</td>
                    <td className="px-4 py-2">
                      {u.role === "site_editor" ? (
                        <div className="flex max-w-sm flex-wrap gap-1">
                          {u.website_ids.length ? u.website_ids.map((id) => <Badge key={id}>{byId.get(id)?.key ?? id.slice(0, 8)}</Badge>) : <span className="text-xs text-amber-700">None</span>}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-500">All</span>
                      )}
                    </td>
                    <td className="px-4 py-2 whitespace-nowrap text-slate-500">{formatDateTime(u.last_login_at)}</td>
                    <td className="px-4 py-2 text-right">
                      <Button size="sm" onClick={() => setEditing(u)}>Edit</Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {editing ? <UserModal user={editing === "new" ? null : editing} websites={websites.data ?? []} onClose={() => setEditing(null)} /> : null}
    </>
  );
}
