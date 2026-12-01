import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import { api, unwrap } from "@/api/client";
import { invalidateCatalog, qk } from "@/api/queries";
import type { Product, Website } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { useFeedback } from "@/components/feedback";
import { Button, Card, CardHeader, cx, ErrorBanner, Field, Input, Select, StatusBadge, Textarea } from "@/components/ui";
import { parseJsonObject, prettyJson } from "@/lib/json";

/** SKU, language-neutral attributes, status, scope and deletion. */
export function SettingsPanel({ product, websites, canEdit }: { product: Product; websites: Website[]; canEdit: boolean }) {
  const { can } = useAuth();
  const qc = useQueryClient();
  const feedback = useFeedback();
  const navigate = useNavigate();
  const [sku, setSku] = useState(product.sku);
  const [attributes, setAttributes] = useState(prettyJson(product.attributes));
  const [owner, setOwner] = useState("");
  const parsed = parseJsonObject(attributes);

  const patch = useMutation({
    mutationFn: (body: { sku?: string; attributes?: Record<string, unknown>; status?: "active" | "archived"; owner_website_id?: string | null }) =>
      unwrap(api.PATCH("/admin/v1/products/{product_id}", { params: { path: { product_id: product.id } }, body })),
    onSuccess: async (updated) => {
      qc.setQueryData(qk.product(product.id), updated);
      await invalidateCatalog(qc);
    },
  });

  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/admin/v1/products/{product_id}", { params: { path: { product_id: product.id } } })),
    onSuccess: async () => {
      qc.removeQueries({ queryKey: qk.product(product.id) });
      await invalidateCatalog(qc);
      feedback.success(`${product.sku} deleted.`);
      navigate(product.owner_website_id ? `/websites/${product.owner_website_id}` : "/products", { replace: true });
    },
    onError: feedback.error,
  });

  const saveBasics = () => {
    if ("error" in parsed) return;
    patch.mutate({ sku, attributes: parsed.value }, { onSuccess: () => feedback.success("Saved.") });
  };

  const toggleArchive = async () => {
    const archiving = product.status === "active";
    if (archiving) {
      const ok = await feedback.confirm({
        title: `Archive ${product.sku}?`,
        body: "The product is hidden on every website but nothing is deleted. You can restore it any time.",
        confirmLabel: "Archive",
      });
      if (!ok) return;
    }
    patch.mutate({ status: archiving ? "archived" : "active" }, { onSuccess: () => feedback.success(archiving ? "Archived." : "Restored.") });
  };

  const changeScope = async (target: string | null) => {
    const site = websites.find((w) => w.id === target);
    const ok = await feedback.confirm(
      target
        ? {
            title: `Make ${product.sku} exclusive to ${site?.name}?`,
            body: "Only that website will be able to show it. It must not be on any other website.",
            confirmLabel: "Make exclusive",
          }
        : {
            title: `Move ${product.sku} to the shared catalog?`,
            body: "Every website can then add this product. It stays on its current website.",
            confirmLabel: "Make shared",
          },
    );
    if (ok) patch.mutate({ owner_website_id: target }, { onSuccess: () => feedback.success("Scope changed.") });
  };

  const confirmDelete = async () => {
    const ok = await feedback.confirm({
      title: `Delete ${product.sku} permanently?`,
      body: product.owner_website_id
        ? "Removes the product, its translations and images from its website. This can't be undone."
        : "Removes the product, its translations and images. It must not be on any website (remove it there or archive it instead). This can't be undone.",
      confirmLabel: "Delete product",
      danger: true,
    });
    if (ok) remove.mutate();
  };

  const dirty = sku !== product.sku || attributes !== prettyJson(product.attributes);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Product data" description="Language-neutral fields shared by every translation." />
        <div className="space-y-4 p-5">
          <fieldset disabled={!canEdit} className="space-y-4">
            <Field label="SKU">
              <Input value={sku} onChange={(e) => setSku(e.target.value.toUpperCase())} className="font-mono" />
            </Field>
            <Field label="Attributes (JSON)" hint={"error" in parsed ? undefined : "Machine-readable data, e.g. {\"weight_kg\": 12}. Not displayed; use specifications for that."} error={"error" in parsed ? parsed.error : undefined}>
              <Textarea rows={5} value={attributes} onChange={(e) => setAttributes(e.target.value)} className={cx("font-mono text-xs", "error" in parsed && "ring-red-300")} />
            </Field>
          </fieldset>
          <ErrorBanner error={patch.error} />
          {canEdit ? (
            <div className="flex justify-end">
              <Button variant="primary" onClick={saveBasics} disabled={!dirty || "error" in parsed} busy={patch.isPending}>Save</Button>
            </div>
          ) : null}
        </div>
      </Card>

      <Card>
        <CardHeader title="Status" description={<span className="flex items-center gap-2">Currently <StatusBadge status={product.status} /></span>} />
        <div className="flex flex-wrap items-center justify-between gap-3 p-5 text-sm text-slate-600">
          <p className="max-w-lg">{product.status === "active" ? "Archiving hides the product on every website without deleting anything." : "Archived: hidden everywhere. Restore it to show it again where it's assigned."}</p>
          {canEdit ? <Button onClick={() => void toggleArchive()} busy={patch.isPending}>{product.status === "active" ? "Archive" : "Restore"}</Button> : null}
        </div>
      </Card>

      {can.writeCatalog ? (
        <Card>
          <CardHeader title="Scope" description={product.owner_website_id ? `Exclusive to ${product.owner_website_key}.` : "Shared catalog product."} />
          <div className="flex flex-wrap items-center gap-3 p-5">
            {product.owner_website_id ? (
              <Button onClick={() => void changeScope(null)}>Move to the shared catalog</Button>
            ) : (
              <>
                <Select value={owner} onChange={(e) => setOwner(e.target.value)} className="w-64" aria-label="Website">
                  <option value="">Make exclusive to…</option>
                  {websites.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                </Select>
                <Button onClick={() => void changeScope(owner)} disabled={!owner}>Make exclusive</Button>
              </>
            )}
          </div>
        </Card>
      ) : null}

      {canEdit ? (
        <Card className="ring-red-200">
          <CardHeader title="Delete product" description="Permanently removes the product, its translations and images." actions={<Button variant="danger" onClick={() => void confirmDelete()} busy={remove.isPending}>Delete…</Button>} />
        </Card>
      ) : null}
    </div>
  );
}
