import { useInfiniteQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api, unwrap } from "@/api/client";
import { qk, useUsers, useWebsites } from "@/api/queries";
import { useAuth } from "@/auth/AuthProvider";
import { Button, Card, EmptyState, ErrorBanner, Loading, Notice, PageHeader, Select } from "@/components/ui";
import { formatDateTime } from "@/lib/format";

const PAGE = 50;
const ENTITIES = [
  ["product", "Products"],
  ["product_translation", "Translations"],
  ["product_image", "Images"],
  ["website_product", "Website products"],
  ["website", "Websites"],
  ["domain", "Domains"],
  ["content", "Pages"],
  ["seo", "SEO"],
  ["theme", "Themes"],
  ["admin_user", "Users"],
  ["publish_job", "Publishing"],
] as const;

export function ActivityPage() {
  const { can } = useAuth();
  const websites = useWebsites();
  const users = useUsers(can.isAdmin);
  const [websiteId, setWebsiteId] = useState("");
  const [entity, setEntity] = useState("");
  const filters = { website_id: websiteId || undefined, entity: entity || undefined };
  const log = useInfiniteQuery({
    queryKey: qk.audit(filters),
    enabled: can.isAdmin,
    initialPageParam: undefined as number | undefined,
    queryFn: ({ pageParam }) => unwrap(api.GET("/admin/v1/audit-log", { params: { query: { ...filters, before_id: pageParam, limit: PAGE } } })),
    getNextPageParam: (last) => (last.length === PAGE ? last[last.length - 1]!.id : undefined),
  });
  if (!can.isAdmin) return <Notice tone="amber">Only admins can see the activity log.</Notice>;

  const userEmail = new Map((users.data ?? []).map((u) => [u.id, u.email]));
  const siteName = new Map((websites.data ?? []).map((w) => [w.id, w.name]));
  const entries = log.data?.pages.flat() ?? [];

  return (
    <>
      <PageHeader title="Activity" description="Every change made in the admin, newest first." />
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-slate-200 px-5 py-3">
          <Select value={websiteId} onChange={(e) => setWebsiteId(e.target.value)} className="w-56" aria-label="Website">
            <option value="">All websites</option>
            {websites.data?.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
          </Select>
          <Select value={entity} onChange={(e) => setEntity(e.target.value)} className="w-44" aria-label="Kind">
            <option value="">Everything</option>
            {ENTITIES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </Select>
        </div>
        <ErrorBanner error={log.error} className="m-5" />
        {log.isPending ? (
          <Loading />
        ) : entries.length === 0 ? (
          <EmptyState title="No activity" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {entries.map((e) => (
              <li key={e.id} className="px-5 py-3 text-sm">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <span className="font-mono text-xs font-medium text-indigo-700">{e.action}</span>
                  <span className="text-slate-700">{e.entity} <span className="font-mono text-xs text-slate-400">{e.entity_id}</span></span>
                  {e.website_id ? <span className="text-slate-500">on {siteName.get(e.website_id) ?? e.website_id}</span> : null}
                  <span className="ml-auto text-xs whitespace-nowrap text-slate-500">
                    {e.admin_user_id ? userEmail.get(e.admin_user_id) ?? "unknown user" : "system"} · {formatDateTime(e.created_at)}
                  </span>
                </div>
                {e.diff && Object.keys(e.diff).length ? (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-xs text-slate-500">Changes</summary>
                    <pre className="mt-1 max-h-60 overflow-auto rounded bg-slate-50 p-2 text-xs">{JSON.stringify(e.diff, null, 2)}</pre>
                  </details>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {log.hasNextPage ? (
          <div className="border-t border-slate-200 px-5 py-3 text-center">
            <Button size="sm" onClick={() => void log.fetchNextPage()} busy={log.isFetchingNextPage}>Load older</Button>
          </div>
        ) : null}
      </Card>
    </>
  );
}
