import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Link } from "react-router";
import { api, unwrap } from "@/api/client";
import { qk, useAssignments } from "@/api/queries";
import type { Assignment } from "@/api/types";
import { useFeedback } from "@/components/feedback";
import { Badge, Button, Card, CardHeader, cx, EmptyState, ErrorBanner, Input, LinkButton, Loading, LocaleChip, Thumb, Toggle } from "@/components/ui";
import { languageName } from "@/lib/locale";
import { AddProductsModal } from "./AddProductsModal";
import { useWebsiteContext } from "./WebsiteLayout";

type Filter = "all" | "shared" | "exclusive";

export function WebsiteProductsTab() {
  const { website, canEdit } = useWebsiteContext();
  const qc = useQueryClient();
  const feedback = useFeedback();
  const assignments = useAssignments(website.id);
  const [filter, setFilter] = useState<Filter>("all");
  const [search, setSearch] = useState("");
  const [picking, setPicking] = useState(false);
  const key = qk.assignments(website.id);

  const refresh = () =>
    Promise.all([qc.invalidateQueries({ queryKey: key }), qc.invalidateQueries({ queryKey: qk.website(website.id) }), qc.invalidateQueries({ queryKey: qk.websites, exact: true })]);

  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: { is_visible?: boolean; is_featured?: boolean } }) =>
      unwrap(
        api.PUT("/admin/v1/websites/{website_id}/products/{product_id}", {
          params: { path: { website_id: website.id, product_id: id } },
          body,
        }),
      ),
    onSuccess: (row) => {
      qc.setQueryData<Assignment[]>(key, (rows) => rows?.map((r) => (r.product_id === row.product_id ? row : r)));
      void refresh();
    },
    onError: feedback.error,
  });

  const reorder = useMutation({
    mutationFn: (ids: string[]) =>
      unwrap(
        api.PUT("/admin/v1/websites/{website_id}/products/order", {
          params: { path: { website_id: website.id } },
          body: { product_ids: ids },
        }),
      ),
    onMutate: (ids) => {
      const previous = qc.getQueryData<Assignment[]>(key);
      qc.setQueryData<Assignment[]>(key, (rows) =>
        rows ? ids.map((id) => rows.find((r) => r.product_id === id)).filter((r): r is Assignment => Boolean(r)) : rows,
      );
      return { previous };
    },
    onError: (error, _ids, context) => {
      qc.setQueryData(key, context?.previous);
      feedback.error(error);
    },
    onSettled: () => void refresh(),
  });

  const remove = useMutation({
    mutationFn: (id: string) =>
      unwrap(
        api.DELETE("/admin/v1/websites/{website_id}/products/{product_id}", {
          params: { path: { website_id: website.id, product_id: id } },
        }),
      ),
    onSuccess: async () => {
      await Promise.all([refresh(), qc.invalidateQueries({ queryKey: qk.products })]);
      feedback.success("Removed from this website. The product stays in the catalog.");
    },
    onError: feedback.error,
  });

  const rows = useMemo(() => assignments.data ?? [], [assignments.data]);
  const visibleRows = rows.filter(
    (r) =>
      (filter === "all" || (filter === "exclusive") === r.is_exclusive) &&
      (!search || `${r.name ?? ""} ${r.sku}`.toLowerCase().includes(search.toLowerCase())),
  );
  const canReorder = canEdit && filter === "all" && !search;
  const counts = {
    all: rows.length,
    shared: rows.filter((r) => !r.is_exclusive).length,
    exclusive: rows.filter((r) => r.is_exclusive).length,
  };

  const move = (index: number, delta: number) => {
    const ids = rows.map((r) => r.product_id);
    const target = index + delta;
    if (target < 0 || target >= ids.length) return;
    [ids[index], ids[target]] = [ids[target]!, ids[index]!];
    reorder.mutate(ids);
  };

  const confirmRemove = async (row: Assignment) => {
    const ok = await feedback.confirm({
      title: `Remove "${row.name ?? row.sku}" from ${website.name}?`,
      body: "The product disappears from this website only. It stays in the shared catalog and on other websites.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (ok) remove.mutate(row.product_id);
  };

  return (
    <Card>
      <CardHeader
        title="Products on this website"
        description={`${counts.shared} shared from the catalog · ${counts.exclusive} exclusive to ${website.name}`}
        actions={
          canEdit ? (
            <>
              <Button onClick={() => setPicking(true)}>Add shared products</Button>
              <LinkButton to={`/products/new?owner=${website.id}`} variant="primary">
                New exclusive product
              </LinkButton>
            </>
          ) : null
        }
      />
      <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-3">
        <div className="inline-flex rounded-md bg-slate-100 p-0.5" role="group" aria-label="Filter by scope">
          {(["all", "shared", "exclusive"] as const).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className={cx("rounded px-3 py-1 text-xs font-medium capitalize", filter === f ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900")}
            >
              {f} <span className="text-slate-400">{counts[f]}</span>
            </button>
          ))}
        </div>
        <Input type="search" placeholder="Filter by name or SKU" value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs" />
        {canEdit && !canReorder && rows.length > 1 ? <span className="text-xs text-slate-500">Clear filters to change the order.</span> : null}
      </div>
      <ErrorBanner error={assignments.error} className="m-5" />
      {assignments.isPending ? (
        <Loading />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No products yet"
          action={canEdit ? <Button variant="primary" onClick={() => setPicking(true)}>Add shared products</Button> : null}
        >
          Add products from the shared catalog, or create products that exist on this website only.
        </EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-medium tracking-wide text-slate-500 uppercase">
              <tr>
                {canReorder ? <th className="w-16 px-3 py-2"><span className="sr-only">Order</span></th> : null}
                <th className="px-3 py-2">Product</th>
                <th className="px-3 py-2">Type</th>
                <th className="px-3 py-2">Languages</th>
                <th className="px-3 py-2 text-center">Visible</th>
                <th className="px-3 py-2 text-center">Featured</th>
                <th className="px-3 py-2"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.map((row) => {
                const index = rows.indexOf(row);
                return (
                  <tr key={row.product_id} className={cx(!row.is_visible && "bg-slate-50/60")}>
                    {canReorder ? (
                      <td className="px-3 py-2">
                        <div className="flex flex-col items-center">
                          <button type="button" className="rounded px-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30" onClick={() => move(index, -1)} disabled={index === 0 || reorder.isPending} aria-label={`Move ${row.sku} up`}>▲</button>
                          <button type="button" className="rounded px-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30" onClick={() => move(index, 1)} disabled={index === rows.length - 1 || reorder.isPending} aria-label={`Move ${row.sku} down`}>▼</button>
                        </div>
                      </td>
                    ) : null}
                    <td className="px-3 py-2">
                      <Link to={`/products/${row.product_id}`} className="flex items-center gap-3">
                        <Thumb src={row.image_url} />
                        <div className="min-w-0">
                          <div className={cx("truncate font-medium hover:text-indigo-600", !row.name && "text-amber-700 italic")}>
                            {row.name ?? `No ${languageName(website.default_locale)} name`}
                          </div>
                          <div className="font-mono text-xs text-slate-500">{row.sku}</div>
                        </div>
                      </Link>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        {row.is_exclusive ? <Badge tone="violet">Exclusive</Badge> : <Badge tone="sky">Shared</Badge>}
                        {row.status === "archived" ? <Badge title="Archived products are hidden everywhere">Archived</Badge> : null}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex gap-1">
                        {website.locales.map((l) => (
                          <LocaleChip key={l} locale={l} missing={row.missing_locales.includes(l)} isDefault={l === website.default_locale} />
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <Toggle
                        label={row.is_visible ? "Visible: click to hide" : row.has_default_translation ? "Hidden: click to show" : `Translate into ${languageName(website.default_locale)} to show it`}
                        checked={row.is_visible}
                        disabled={!canEdit || (!row.is_visible && !row.has_default_translation)}
                        onChange={(v) => update.mutate({ id: row.product_id, body: { is_visible: v } })}
                      />
                    </td>
                    <td className="px-3 py-2 text-center">
                      <Toggle
                        label={row.is_featured ? "Featured on the home page" : "Feature on the home page"}
                        checked={row.is_featured}
                        disabled={!canEdit}
                        onChange={(v) => update.mutate({ id: row.product_id, body: { is_featured: v } })}
                      />
                    </td>
                    <td className="px-3 py-2 text-right">
                      {canEdit && !row.is_exclusive ? (
                        <Button size="sm" variant="ghost" onClick={() => void confirmRemove(row)}>
                          Remove
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {canEdit ? <AddProductsModal website={website} open={picking} onClose={() => setPicking(false)} /> : null}
    </Card>
  );
}
