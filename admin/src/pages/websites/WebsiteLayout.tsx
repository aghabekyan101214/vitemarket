import { useMutation, useQueryClient } from "@tanstack/react-query";
import { NavLink, Outlet, useOutletContext, useParams } from "react-router";
import { api, unwrap } from "@/api/client";
import { qk, useWebsite } from "@/api/queries";
import type { Website } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { useFeedback } from "@/components/feedback";
import { Badge, Button, cx, ErrorBanner, Loading, LocaleChip, StatusBadge } from "@/components/ui";
import { storefrontUrl } from "@/lib/format";
import { countryName, flag } from "@/lib/locale";

export interface WebsiteContext {
  website: Website;
  canEdit: boolean;
}

export function useWebsiteContext(): WebsiteContext {
  return useOutletContext<WebsiteContext>();
}

const TABS = [
  { to: "", label: "Products", end: true },
  { to: "domains", label: "Domains" },
  { to: "pages", label: "Pages" },
  { to: "theme", label: "Theme" },
  { to: "settings", label: "Settings" },
];

export function WebsiteLayout() {
  const { websiteId = "" } = useParams();
  const { can } = useAuth();
  const feedback = useFeedback();
  const qc = useQueryClient();
  const query = useWebsite(websiteId);

  const publish = useMutation({
    mutationFn: () => unwrap(api.POST("/admin/v1/websites/{website_id}/publish", { params: { path: { website_id: websiteId } } })),
    onSuccess: async () => {
      feedback.success("Publishing started: the site is regenerated in a few seconds.");
      await Promise.all([qc.invalidateQueries({ queryKey: qk.website(websiteId) }), qc.invalidateQueries({ queryKey: qk.jobs(websiteId) })]);
    },
    onError: feedback.error,
  });

  if (query.isPending) return <Loading />;
  if (query.error) return <ErrorBanner error={query.error} />;
  const website = query.data;
  const canEdit = can.canEditSite(website.id);

  return (
    <>
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="text-4xl leading-none" aria-hidden="true">{flag(website.country_code)}</span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{website.name}</h1>
              <StatusBadge status={website.status} />
              {website.has_unpublished_changes ? <Badge tone="amber">Unpublished changes</Badge> : null}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-500">
              <span>{countryName(website.country_code)}</span>
              <span className="font-mono">{website.key}</span>
              <span className="flex gap-1">
                {website.locales.map((l) => (
                  <LocaleChip key={l} locale={l} isDefault={l === website.default_locale} />
                ))}
              </span>
              {website.primary_host ? (
                <a href={storefrontUrl(website.primary_host)} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">
                  {website.primary_host} ↗
                </a>
              ) : null}
            </div>
          </div>
        </div>
        {canEdit ? (
          <Button
            variant={website.has_unpublished_changes ? "primary" : "secondary"}
            onClick={() => publish.mutate()}
            busy={publish.isPending}
            title="Regenerate every page of this website now"
          >
            Publish now
          </Button>
        ) : null}
      </div>
      <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Website sections">
        {TABS.map((tab) => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) =>
              cx(
                "-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap",
                isActive ? "border-indigo-600 text-indigo-600" : "border-transparent text-slate-500 hover:border-slate-300 hover:text-slate-700",
              )
            }
          >
            {tab.label}
          </NavLink>
        ))}
      </nav>
      <Outlet context={{ website, canEdit } satisfies WebsiteContext} />
    </>
  );
}
