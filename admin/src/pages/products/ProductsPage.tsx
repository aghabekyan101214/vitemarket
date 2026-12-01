import { useDeferredValue, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useProducts, useWebsites, type ProductFilters } from "@/api/queries";
import { useAuth } from "@/auth/AuthProvider";
import { Badge, Button, Card, EmptyState, ErrorBanner, Input, LinkButton, Loading, PageHeader, ScopeBadge, Select, StatusBadge, Thumb } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { pickName } from "@/lib/locale";

const PAGE_SIZE = 25;

export function ProductsPage() {
  const { me, can } = useAuth();
  const websites = useWebsites();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const deferredQ = useDeferredValue(q);

  const scope = (params.get("scope") ?? "") as "" | "shared" | "exclusive";
  const websiteId = params.get("website") ?? "";
  const status = (params.get("status") ?? "") as "" | "active" | "archived";
  const page = Number(params.get("page") ?? "1") || 1;

  const update = (patch: Record<string, string>) =>
    setParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        for (const [key, value] of Object.entries(patch)) {
          if (value) next.set(key, value);
          else next.delete(key);
        }
        if (!("page" in patch)) next.delete("page");
        return next;
      },
      { replace: true },
    );

  useEffect(() => {
    if ((params.get("q") ?? "") !== deferredQ) update({ q: deferredQ });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deferredQ]);

  // "Website" + "exclusive" means: exclusive products owned by that website.
  const filters: ProductFilters = {
    q: deferredQ || undefined,
    scope: scope || undefined,
    status: status || undefined,
    ...(websiteId && scope === "exclusive" ? { owner_website_id: websiteId } : websiteId ? { website_id: websiteId } : {}),
    page,
    page_size: PAGE_SIZE,
  };
  const products = useProducts(filters);
  const data = products.data;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const canCreate = can.writeCatalog || (me.role === "site_editor" && me.website_ids.length > 0);
  const preferred = ["en", ...(websites.data?.map((w) => w.default_locale) ?? [])];

  return (
    <>
      <PageHeader
        title="Products"
        description="Shared products are maintained once and reused on any website (images included). Exclusive products belong to a single website."
        actions={canCreate ? <LinkButton to="/products/new" variant="primary">New product</LinkButton> : null}
      />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-200 px-5 py-3">
          <Input type="search" placeholder="Search name or SKU" value={q} onChange={(e) => setQ(e.target.value)} className="max-w-xs" aria-label="Search" />
          <Select value={scope} onChange={(e) => update({ scope: e.target.value })} className="w-40" aria-label="Scope">
            <option value="">Shared & exclusive</option>
            <option value="shared">Shared only</option>
            <option value="exclusive">Exclusive only</option>
          </Select>
          <Select value={websiteId} onChange={(e) => update({ website: e.target.value })} className="w-52" aria-label="Website">
            <option value="">All websites</option>
            {websites.data?.map((w) => (
              <option key={w.id} value={w.id}>{scope === "exclusive" ? `Exclusive to ${w.name}` : `On ${w.name}`}</option>
            ))}
          </Select>
          <Select value={status} onChange={(e) => update({ status: e.target.value })} className="w-36" aria-label="Status">
            <option value="">Any status</option>
            <option value="active">Active</option>
            <option value="archived">Archived</option>
          </Select>
          {data ? <span className="ml-auto text-sm text-slate-500">{data.total} products</span> : null}
        </div>
        <ErrorBanner error={products.error} className="m-5" />
        {products.isPending ? (
          <Loading />
        ) : !data?.items.length ? (
          <EmptyState title="No products found" action={canCreate ? <LinkButton to="/products/new">Create a product</LinkButton> : null}>
            {q || scope || websiteId || status ? "Try other filters." : "Create the first product of the catalog."}
          </EmptyState>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
                <tr>
                  <th className="px-4 py-2">Product</th>
                  <th className="px-4 py-2">Scope</th>
                  <th className="px-4 py-2">On websites</th>
                  <th className="px-4 py-2">Languages</th>
                  <th className="px-4 py-2">Status</th>
                  <th className="px-4 py-2">Updated</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.items.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-2">
                      <Link to={`/products/${p.id}`} className="flex items-center gap-3">
                        <Thumb src={p.image_url} />
                        <div className="min-w-0">
                          <div className="truncate font-medium hover:text-indigo-600">{pickName(p.names, preferred)}</div>
                          <div className="font-mono text-xs text-slate-500">{p.sku}</div>
                        </div>
                      </Link>
                    </td>
                    <td className="px-4 py-2"><ScopeBadge ownerKey={p.owner_website_key} /></td>
                    <td className="px-4 py-2">
                      <div className="flex max-w-xs flex-wrap gap-1">
                        {p.website_keys.length ? p.website_keys.map((k) => <Badge key={k}>{k}</Badge>) : <span className="text-xs text-slate-400">Not on any website</span>}
                      </div>
                    </td>
                    <td className="px-4 py-2 font-mono text-xs text-slate-600 uppercase">{Object.keys(p.names).sort().join(" ")}</td>
                    <td className="px-4 py-2"><StatusBadge status={p.status} /></td>
                    <td className="px-4 py-2 whitespace-nowrap text-slate-500">{formatDateTime(p.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pages > 1 ? (
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-sm">
            <span className="text-slate-500">Page {page} of {pages}</span>
            <div className="flex gap-2">
              <Button size="sm" disabled={page <= 1} onClick={() => update({ page: String(page - 1) })}>Previous</Button>
              <Button size="sm" disabled={page >= pages} onClick={() => update({ page: String(page + 1) })}>Next</Button>
            </div>
          </div>
        ) : null}
      </Card>
    </>
  );
}
