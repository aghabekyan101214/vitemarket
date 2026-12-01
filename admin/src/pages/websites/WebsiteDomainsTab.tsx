import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, unwrap } from "@/api/client";
import { qk, useDomains } from "@/api/queries";
import type { Domain } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { CopyButton } from "@/components/CopyButton";
import { useFeedback } from "@/components/feedback";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBanner, Field, Input, Loading, Notice, StatusBadge, Toggle } from "@/components/ui";
import { formatDateTime, storefrontUrl } from "@/lib/format";
import { useWebsiteContext } from "./WebsiteLayout";

export function WebsiteDomainsTab() {
  const { website, canEdit } = useWebsiteContext();
  const { can } = useAuth();
  const qc = useQueryClient();
  const feedback = useFeedback();
  const domains = useDomains(website.id);
  const [hostname, setHostname] = useState("");
  const [primary, setPrimary] = useState(false);

  const refresh = () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: qk.domains(website.id) }),
      qc.invalidateQueries({ queryKey: qk.website(website.id) }),
      qc.invalidateQueries({ queryKey: qk.websites, exact: true }),
    ]);

  const add = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/admin/v1/websites/{website_id}/domains", {
          params: { path: { website_id: website.id } },
          body: { hostname, is_primary: primary, redirect_to_primary: true },
        }),
      ),
    onSuccess: async (domain) => {
      setHostname("");
      setPrimary(false);
      await refresh();
      feedback.success(`${domain.hostname} added. Create its DNS record, then verify it.`);
    },
  });

  const act = useMutation({
    mutationFn: async ({ domain, action }: { domain: Domain; action: "verify" | "force" | "primary" | "delete" | "disable" | "pending" | "redirect" }) => {
      const path = { domain_id: domain.id };
      switch (action) {
        case "verify":
        case "force":
          return unwrap(api.POST("/admin/v1/domains/{domain_id}/verify", { params: { path, query: { force: action === "force" } } }));
        case "primary":
          return unwrap(api.POST("/admin/v1/domains/{domain_id}/make-primary", { params: { path } }));
        case "delete":
          return unwrap(api.DELETE("/admin/v1/domains/{domain_id}", { params: { path } }));
        case "disable":
        case "pending":
          return unwrap(api.PATCH("/admin/v1/domains/{domain_id}", { params: { path }, body: { status: action === "disable" ? "disabled" : "pending" } }));
        case "redirect":
          return unwrap(api.PATCH("/admin/v1/domains/{domain_id}", { params: { path }, body: { redirect_to_primary: !domain.redirect_to_primary } }));
      }
    },
    onSuccess: async (_data, { domain, action }) => {
      await refresh();
      const messages: Record<string, string> = {
        verify: `${domain.hostname} verified and active.`,
        force: `${domain.hostname} activated.`,
        primary: `${domain.hostname} is now the primary domain.`,
        delete: `${domain.hostname} removed.`,
        disable: `${domain.hostname} disabled.`,
        pending: `${domain.hostname} needs verification again.`,
      };
      if (messages[action]) feedback.success(messages[action]);
    },
    onError: feedback.error,
  });

  const run = async (domain: Domain, action: Parameters<typeof act.mutate>[0]["action"]) => {
    if (action === "delete") {
      const ok = await feedback.confirm({
        title: `Remove ${domain.hostname}?`,
        body: "Visitors on this hostname get a 404 within a minute.",
        confirmLabel: "Remove domain",
        danger: true,
      });
      if (!ok) return;
    }
    if (action === "force") {
      const ok = await feedback.confirm({
        title: `Activate ${domain.hostname} without the DNS check?`,
        body: "Only do this if you control the domain, e.g. for local or staging hosts.",
        confirmLabel: "Activate",
      });
      if (!ok) return;
    }
    act.mutate({ domain, action });
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    add.mutate();
  };

  const list = domains.data ?? [];
  const hasActivePrimary = list.some((d) => d.is_primary && d.status === "active");

  return (
    <div className="space-y-6">
      {website.status !== "active" && !hasActivePrimary ? (
        <Notice tone="amber">
          To put this website online: add its domain, create the DNS TXT record shown below and verify it. Then enable the website in Settings.
        </Notice>
      ) : null}
      <Card>
        <CardHeader title="Domains" description="Hostnames that serve this website. Aliases can redirect to the primary domain." />
        <ErrorBanner error={domains.error} className="m-5" />
        {domains.isPending ? (
          <Loading />
        ) : list.length === 0 ? (
          <EmptyState title="No domains yet">Add the website's domain below, e.g. nordic-home.at.</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {list.map((d) => (
              <li key={d.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center gap-2">
                  {d.status === "active" ? (
                    <a href={storefrontUrl(d.hostname)} target="_blank" rel="noreferrer" className="font-medium hover:text-indigo-600">
                      {d.hostname} ↗
                    </a>
                  ) : (
                    <span className="font-medium">{d.hostname}</span>
                  )}
                  {d.is_primary ? <Badge tone="indigo">Primary</Badge> : null}
                  <StatusBadge status={d.status} />
                  {d.verified_at ? <span className="text-xs text-slate-500">verified {formatDateTime(d.verified_at)}</span> : null}
                  <div className="ml-auto flex flex-wrap items-center gap-1">
                    {!d.is_primary ? (
                      <label className="mr-2 flex items-center gap-2 text-xs text-slate-600">
                        <Toggle label="Redirect to the primary domain" checked={d.redirect_to_primary} disabled={!canEdit} onChange={() => act.mutate({ domain: d, action: "redirect" })} />
                        Redirect to primary
                      </label>
                    ) : null}
                    {can.isAdmin && d.status !== "active" ? (
                      <>
                        <Button size="sm" variant="primary" onClick={() => void run(d, "verify")}>Verify DNS</Button>
                        <Button size="sm" onClick={() => void run(d, "force")}>Force activate</Button>
                      </>
                    ) : null}
                    {canEdit && !d.is_primary ? <Button size="sm" onClick={() => void run(d, "primary")}>Make primary</Button> : null}
                    {canEdit && d.status === "active" ? <Button size="sm" variant="ghost" onClick={() => void run(d, "disable")}>Disable</Button> : null}
                    {canEdit && d.status === "disabled" ? <Button size="sm" variant="ghost" onClick={() => void run(d, "pending")}>Re-enable</Button> : null}
                    {canEdit ? <Button size="sm" variant="danger" onClick={() => void run(d, "delete")}>Remove</Button> : null}
                  </div>
                </div>
                {d.status === "pending" ? (
                  <div className="mt-3 rounded-md bg-slate-50 p-3 text-xs ring-1 ring-slate-200">
                    <div className="mb-2 font-medium text-slate-700">DNS record to create for verification</div>
                    <dl className="grid gap-1 sm:grid-cols-[6rem_1fr]">
                      <dt className="text-slate-500">Type</dt>
                      <dd className="font-mono">{d.verification.record_type}</dd>
                      <dt className="text-slate-500">Name</dt>
                      <dd className="flex items-center gap-1 font-mono break-all">{d.verification.record_name}<CopyButton value={d.verification.record_name} /></dd>
                      <dt className="text-slate-500">Value</dt>
                      <dd className="flex items-center gap-1 font-mono break-all">{d.verification.value}<CopyButton value={d.verification.value} /></dd>
                    </dl>
                    {!can.isAdmin ? <p className="mt-2 text-slate-500">An admin verifies the domain once the record exists.</p> : null}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Card>

      {canEdit ? (
        <Card>
          <CardHeader title="Add a domain" />
          <form onSubmit={submit} className="flex flex-wrap items-end gap-4 p-5">
            <Field label="Hostname" className="min-w-64 flex-1" hint="Without https:// or a path. Internationalized domains are fine.">
              <Input required value={hostname} onChange={(e) => setHostname(e.target.value)} placeholder="www.example.at" />
            </Field>
            <label className="mb-6 flex items-center gap-2 text-sm">
              <input type="checkbox" checked={primary} onChange={(e) => setPrimary(e.target.checked)} />
              Primary domain
            </label>
            <Button type="submit" variant="primary" className="mb-5" busy={add.isPending}>Add domain</Button>
            <ErrorBanner error={add.error} className="w-full" />
          </form>
        </Card>
      ) : null}
    </div>
  );
}
