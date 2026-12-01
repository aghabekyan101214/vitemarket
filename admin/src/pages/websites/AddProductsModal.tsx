import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { api, unwrap } from "@/api/client";
import { invalidateCatalog, useProducts } from "@/api/queries";
import type { Website } from "@/api/types";
import { useFeedback } from "@/components/feedback";
import { Modal } from "@/components/Modal";
import { Button, EmptyState, ErrorBanner, Input, LocaleChip, ScopeBadge, Spinner, Thumb } from "@/components/ui";
import { languageName, pickName } from "@/lib/locale";

/** Pick shared catalog products to show on a website. */
export function AddProductsModal({ website, open, onClose }: { website: Website; open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const feedback = useFeedback();
  const [q, setQ] = useState("");
  const query = useDeferredValue(q);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const products = useProducts({ assignable_to: website.id, q: query || undefined, status: "active", page_size: 100 }, open);
  const items = products.data?.items ?? [];

  const add = useMutation({
    mutationFn: async () => {
      const chosen = items.filter((p) => selected.has(p.id));
      // Products without the default language can only be added hidden (the API enforces it).
      const visible = chosen.filter((p) => p.names[website.default_locale]).map((p) => p.id);
      const hidden = chosen.filter((p) => !p.names[website.default_locale]).map((p) => p.id);
      for (const [ids, isVisible] of [[visible, true], [hidden, false]] as const) {
        if (ids.length) {
          await unwrap(
            api.POST("/admin/v1/websites/{website_id}/products/bulk-assign", {
              params: { path: { website_id: website.id } },
              body: { product_ids: ids, is_visible: isVisible },
            }),
          );
        }
      }
      return { visible: visible.length, hidden: hidden.length };
    },
    onSuccess: async ({ visible, hidden }) => {
      await invalidateCatalog(qc);
      feedback.success(
        hidden
          ? `Added ${visible + hidden} products (${hidden} hidden until translated into ${languageName(website.default_locale)}).`
          : `Added ${visible} products.`,
      );
      setSelected(new Set());
      onClose();
    },
  });

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={`Add shared products to ${website.name}`}
      description="Shared products are reused across websites: their images and translations are maintained once in the catalog."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!selected.size} busy={add.isPending} onClick={() => add.mutate()}>
            Add {selected.size || ""} {selected.size === 1 ? "product" : "products"}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <Input type="search" placeholder="Search by name or SKU" value={q} onChange={(e) => setQ(e.target.value)} autoFocus />
        <ErrorBanner error={products.error ?? add.error} />
        {products.isPending ? (
          <div className="flex justify-center py-8"><Spinner /></div>
        ) : items.length === 0 ? (
          <EmptyState title={query ? "No matching products" : "Every shared product is already on this website"} />
        ) : (
          <ul className="divide-y divide-slate-100 rounded-md ring-1 ring-slate-200">
            {items.map((p) => {
              const translated = Boolean(p.names[website.default_locale]);
              return (
                <li key={p.id}>
                  <label className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-slate-50">
                    <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} />
                    <Thumb src={p.image_url} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{pickName(p.names, website.locales)}</div>
                      <div className="truncate font-mono text-xs text-slate-500">{p.sku}</div>
                      {!translated ? (
                        <div className="text-xs text-amber-700">
                          Added hidden: no {languageName(website.default_locale)} translation yet
                        </div>
                      ) : null}
                    </div>
                    <div className="hidden gap-1 sm:flex">
                      {website.locales.map((l) => (
                        <LocaleChip key={l} locale={l} missing={!p.names[l]} />
                      ))}
                    </div>
                    <ScopeBadge ownerKey={p.owner_website_key} />
                  </label>
                </li>
              );
            })}
          </ul>
        )}
        {products.data && products.data.total > items.length ? (
          <p className="text-xs text-slate-500">Showing {items.length} of {products.data.total}. Search to narrow down.</p>
        ) : null}
      </div>
    </Modal>
  );
}
