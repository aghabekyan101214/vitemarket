import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router";
import { api, unwrap } from "@/api/client";
import { invalidateCatalog } from "@/api/queries";
import type { Product, Website } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { useFeedback } from "@/components/feedback";
import { Badge, Button, Card, CardHeader, EmptyState, Select, Toggle } from "@/components/ui";
import { flag, languageName } from "@/lib/locale";

/** Which websites show the product, with per-website visibility. */
export function WebsitesPanel({ product, websites }: { product: Product; websites: Website[] }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const feedback = useFeedback();
  const [adding, setAdding] = useState("");
  const byId = new Map(websites.map((w) => [w.id, w]));
  const assigned = new Set(product.websites.map((w) => w.website_id));
  const hasLocale = (locale: string) => product.translations.some((t) => t.locale === locale);
  const exclusive = Boolean(product.owner_website_id);
  const addable = exclusive ? [] : websites.filter((w) => !assigned.has(w.id) && can.canEditSite(w.id));

  const put = useMutation({
    mutationFn: ({ websiteId, body }: { websiteId: string; body: { is_visible?: boolean; is_featured?: boolean } }) =>
      unwrap(api.PUT("/admin/v1/websites/{website_id}/products/{product_id}", { params: { path: { website_id: websiteId, product_id: product.id } }, body })),
    onSuccess: () => invalidateCatalog(qc),
    onError: feedback.error,
  });
  const remove = useMutation({
    mutationFn: (websiteId: string) =>
      unwrap(api.DELETE("/admin/v1/websites/{website_id}/products/{product_id}", { params: { path: { website_id: websiteId, product_id: product.id } } })),
    onSuccess: () => invalidateCatalog(qc),
    onError: feedback.error,
  });

  const add = async () => {
    const website = byId.get(adding);
    if (!website) return;
    const visible = hasLocale(website.default_locale);
    try {
      await put.mutateAsync({ websiteId: website.id, body: { is_visible: visible } });
    } catch {
      return; // onError already showed the problem
    }
    feedback.success(visible ? `Now on ${website.name}.` : `Added to ${website.name} hidden: translate it into ${languageName(website.default_locale)} to show it.`);
    setAdding("");
  };

  const confirmRemove = async (website: Website | undefined, websiteId: string) => {
    const ok = await feedback.confirm({
      title: `Remove from ${website?.name ?? "this website"}?`,
      body: "The product stays in the shared catalog and on the other websites.",
      confirmLabel: "Remove",
      danger: true,
    });
    if (ok) remove.mutate(websiteId);
  };

  return (
    <Card>
      <CardHeader
        title="Websites"
        description={exclusive ? `Exclusive: only ${product.owner_website_key} can show this product.` : `On ${product.websites.length} of ${websites.length} websites.`}
      />
      {product.websites.length === 0 ? (
        <EmptyState title="Not on any website yet">Add it to a website below.</EmptyState>
      ) : (
        <ul className="divide-y divide-slate-100">
          {product.websites.map((ref) => {
            const website = byId.get(ref.website_id);
            const canEdit = can.canEditSite(ref.website_id);
            const translated = website ? hasLocale(website.default_locale) : true;
            const missing = website?.locales.filter((l) => !hasLocale(l)) ?? [];
            return (
              <li key={ref.website_id} className="flex flex-wrap items-center gap-3 px-5 py-3">
                <span className="text-xl" aria-hidden="true">{website ? flag(website.country_code) : "🏳️"}</span>
                <div className="min-w-0 flex-1">
                  <Link to={`/websites/${ref.website_id}`} className="text-sm font-medium hover:text-indigo-600">{website?.name ?? ref.website_key}</Link>
                  <div className="text-xs text-slate-500">
                    {missing.length ? <span className="text-amber-700">Missing: {missing.map(languageName).join(", ")}</span> : "All languages translated"}
                  </div>
                </div>
                {product.owner_website_id === ref.website_id ? <Badge tone="violet">Owner</Badge> : null}
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <Toggle
                    label={ref.is_visible ? "Visible" : "Hidden"}
                    checked={ref.is_visible}
                    disabled={!canEdit || (!ref.is_visible && !translated)}
                    onChange={(v) => put.mutate({ websiteId: ref.website_id, body: { is_visible: v } })}
                  />
                  {ref.is_visible ? "Visible" : "Hidden"}
                </label>
                <label className="flex items-center gap-2 text-xs text-slate-600">
                  <Toggle label="Featured" checked={ref.is_featured} disabled={!canEdit} onChange={(v) => put.mutate({ websiteId: ref.website_id, body: { is_featured: v } })} />
                  Featured
                </label>
                {canEdit && product.owner_website_id !== ref.website_id ? (
                  <Button size="sm" variant="ghost" onClick={() => void confirmRemove(website, ref.website_id)}>Remove</Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {addable.length ? (
        <div className="flex flex-wrap items-center gap-2 border-t border-slate-100 px-5 py-3">
          <Select value={adding} onChange={(e) => setAdding(e.target.value)} className="w-64" aria-label="Website to add to">
            <option value="">Add to website…</option>
            {addable.map((w) => (
              <option key={w.id} value={w.id}>{flag(w.country_code)} {w.name}</option>
            ))}
          </Select>
          <Button onClick={() => void add()} disabled={!adding} busy={put.isPending}>Add</Button>
        </div>
      ) : null}
    </Card>
  );
}
