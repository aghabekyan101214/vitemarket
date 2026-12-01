import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, unwrap } from "@/api/client";
import { qk, usePublishJobs } from "@/api/queries";
import type { Website } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { useFeedback } from "@/components/feedback";
import { LocalesInput } from "@/components/LocalesInput";
import { Button, Card, CardHeader, EmptyState, ErrorBanner, Field, Input, Loading, Notice, StatusBadge } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { countryName, flag } from "@/lib/locale";
import { useWebsiteContext } from "./WebsiteLayout";

function GeneralSettings({ website }: { website: Website }) {
  const qc = useQueryClient();
  const feedback = useFeedback();
  const [name, setName] = useState(website.name);
  const [country, setCountry] = useState(website.country_code);
  const [locales, setLocales] = useState(website.locales);
  const [defaultLocale, setDefaultLocale] = useState(website.default_locale);
  const [autoPublish, setAutoPublish] = useState(website.auto_publish);

  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PATCH("/admin/v1/websites/{website_id}", {
          params: { path: { website_id: website.id } },
          body: { name, country_code: country, locales, default_locale: defaultLocale, auto_publish: autoPublish },
        }),
      ),
    onSuccess: async (updated) => {
      qc.setQueryData(qk.website(website.id), updated);
      await qc.invalidateQueries({ queryKey: qk.websites });
      feedback.success("Settings saved.");
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };
  const removed = website.locales.filter((l) => !locales.includes(l));

  return (
    <Card>
      <CardHeader title="General" description={`Key ${website.key} · created ${formatDateTime(website.created_at)}`} />
      <form onSubmit={submit} className="space-y-5 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name">
            <Input required value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Country" hint={`${flag(country)} ${countryName(country)}`}>
            <Input required maxLength={2} value={country} onChange={(e) => setCountry(e.target.value.toUpperCase())} className="w-24 font-mono uppercase" />
          </Field>
        </div>
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">Languages</span>
          <LocalesInput
            locales={locales}
            defaultLocale={defaultLocale}
            onChange={(next, def) => {
              setLocales(next);
              setDefaultLocale(def);
            }}
          />
        </div>
        {removed.length ? (
          <Notice tone="amber">
            Removing {removed.join(", ")} takes those language versions of the website offline. Product translations are kept.
          </Notice>
        ) : null}
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={autoPublish} onChange={(e) => setAutoPublish(e.target.checked)} />
          Publish changes automatically
          <span className="text-slate-500">(off: edits wait until someone presses “Publish now”)</span>
        </label>
        <ErrorBanner error={save.error} />
        <div className="flex justify-end">
          <Button type="submit" variant="primary" busy={save.isPending} disabled={!locales.length}>
            Save settings
          </Button>
        </div>
      </form>
    </Card>
  );
}

function StatusCard({ website }: { website: Website }) {
  const qc = useQueryClient();
  const feedback = useFeedback();
  const toggle = useMutation({
    mutationFn: (enable: boolean) =>
      unwrap(
        enable
          ? api.POST("/admin/v1/websites/{website_id}/enable", { params: { path: { website_id: website.id } } })
          : api.POST("/admin/v1/websites/{website_id}/disable", { params: { path: { website_id: website.id } } }),
      ),
    onSuccess: async (updated) => {
      qc.setQueryData(qk.website(website.id), updated);
      await qc.invalidateQueries({ queryKey: qk.websites });
      feedback.success(updated.status === "active" ? `${website.name} is online.` : `${website.name} is offline.`);
    },
    onError: feedback.error,
  });

  const disable = async () => {
    const ok = await feedback.confirm({
      title: `Take ${website.name} offline?`,
      body: "Every domain of this website starts returning 404 within a minute. Content and products are kept.",
      confirmLabel: "Take offline",
      danger: true,
    });
    if (ok) toggle.mutate(false);
  };

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-2">
            Status <StatusBadge status={website.status} />
          </span>
        }
        description={
          website.status === "active"
            ? "The website is public on its active domains."
            : "The website is not public. Enabling needs an active primary domain."
        }
        actions={
          website.status === "active" ? (
            <Button variant="danger" onClick={() => void disable()} busy={toggle.isPending}>Take offline</Button>
          ) : (
            <Button variant="primary" onClick={() => toggle.mutate(true)} busy={toggle.isPending}>Put online</Button>
          )
        }
      />
    </Card>
  );
}

function PublishJobs({ website, canEdit }: { website: Website; canEdit: boolean }) {
  const qc = useQueryClient();
  const feedback = useFeedback();
  const jobs = usePublishJobs(website.id);
  const retry = useMutation({
    mutationFn: (jobId: string) => unwrap(api.POST("/admin/v1/publish-jobs/{job_id}/retry", { params: { path: { job_id: jobId } } })),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.jobs(website.id) });
      feedback.success("Retry scheduled.");
    },
    onError: feedback.error,
  });

  return (
    <Card>
      <CardHeader
        title="Publishing"
        description={`Content version ${website.content_version}, published ${website.published_version}${website.published_at ? ` on ${formatDateTime(website.published_at)}` : ""}.`}
        actions={<Button size="sm" onClick={() => void jobs.refetch()} busy={jobs.isFetching}>Refresh</Button>}
      />
      <ErrorBanner error={jobs.error} className="m-5" />
      {jobs.isPending ? (
        <Loading />
      ) : !jobs.data?.length ? (
        <EmptyState title="Nothing published yet" />
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
              <tr>
                <th className="px-4 py-2">Requested</th>
                <th className="px-4 py-2">Status</th>
                <th className="px-4 py-2">Scope</th>
                <th className="px-4 py-2">Version</th>
                <th className="px-4 py-2">Finished</th>
                <th className="px-4 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {jobs.data.map((job) => (
                <tr key={job.id}>
                  <td className="px-4 py-2 whitespace-nowrap">{formatDateTime(job.created_at)}</td>
                  <td className="px-4 py-2">
                    <StatusBadge status={job.status} />
                    {job.attempts > 1 ? <span className="ml-1 text-xs text-slate-500">{job.attempts} attempts</span> : null}
                    {job.last_error ? <div className="mt-1 max-w-md truncate text-xs text-red-600" title={job.last_error}>{job.last_error}</div> : null}
                  </td>
                  <td className="px-4 py-2 text-slate-600">
                    {job.full_site ? "Whole site" : `${job.tags.length} cache tags${job.paths.length ? `, ${job.paths.length} paths` : ""}`}
                  </td>
                  <td className="px-4 py-2 tabular-nums">{job.content_version}</td>
                  <td className="px-4 py-2 whitespace-nowrap">{formatDateTime(job.finished_at)}</td>
                  <td className="px-4 py-2 text-right">
                    {canEdit && job.status === "failed" ? (
                      <Button size="sm" onClick={() => retry.mutate(job.id)} busy={retry.isPending && retry.variables === job.id}>Retry</Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

export function WebsiteSettingsTab() {
  const { website, canEdit } = useWebsiteContext();
  const { can } = useAuth();
  return (
    <div className="space-y-6">
      {can.isAdmin ? (
        <>
          <StatusCard website={website} />
          <GeneralSettings key={website.updated_at} website={website} />
        </>
      ) : (
        <Notice>Website settings and status are managed by admins.</Notice>
      )}
      <PublishJobs website={website} canEdit={canEdit} />
    </div>
  );
}
