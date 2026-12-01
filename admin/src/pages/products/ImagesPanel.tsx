import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { api, unwrap, upload } from "@/api/client";
import { invalidateCatalog, qk, useImages } from "@/api/queries";
import type { Product, ProductImage } from "@/api/types";
import { useFeedback } from "@/components/feedback";
import { Modal } from "@/components/Modal";
import { Badge, Button, Card, CardHeader, EmptyState, ErrorBanner, Field, Input, Loading } from "@/components/ui";
import { formatBytes } from "@/lib/format";
import { languageName } from "@/lib/locale";

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif";

function AltModal({ image, locales, onClose }: { image: ProductImage; locales: string[]; onClose: () => void }) {
  const qc = useQueryClient();
  const feedback = useFeedback();
  const current = image.alt as Record<string, string>;
  const [alt, setAlt] = useState<Record<string, string>>(() => Object.fromEntries([...new Set([...locales, ...Object.keys(current)])].map((l) => [l, current[l] ?? ""])));
  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PATCH("/admin/v1/images/{image_id}", {
          params: { path: { image_id: image.id } },
          body: { alt: Object.fromEntries(Object.entries(alt).map(([l, v]) => [l, v.trim()]).filter(([, v]) => v)) },
        }),
      ),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: qk.images(image.product_id) });
      feedback.success("Alt text saved.");
      onClose();
    },
  });
  return (
    <Modal
      open
      onClose={onClose}
      title="Image description (alt text)"
      description="Read by screen readers and search engines, per language. The image itself is shared by all languages and websites."
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" busy={save.isPending} onClick={() => save.mutate()}>Save</Button>
        </>
      }
    >
      <div className="space-y-3">
        <img src={image.url} alt="" className="mx-auto max-h-48 rounded-md object-contain" />
        {Object.keys(alt).map((locale) => (
          <Field key={locale} label={`${languageName(locale)} (${locale})`}>
            <Input value={alt[locale]} maxLength={300} onChange={(e) => setAlt((a) => ({ ...a, [locale]: e.target.value }))} />
          </Field>
        ))}
        <ErrorBanner error={save.error} />
      </div>
    </Modal>
  );
}

export function ImagesPanel({ product, locales, canEdit }: { product: Product; locales: string[]; canEdit: boolean }) {
  const qc = useQueryClient();
  const feedback = useFeedback();
  const images = useImages(product.id);
  const input = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState<ProductImage | null>(null);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const key = qk.images(product.id);

  const refresh = () => Promise.all([qc.invalidateQueries({ queryKey: key }), invalidateCatalog(qc)]);

  const add = useMutation({
    mutationFn: async (files: File[]) => {
      const failures: string[] = [];
      setProgress({ done: 0, total: files.length });
      for (const [i, file] of files.entries()) {
        const form = new FormData();
        form.set("file", file);
        try {
          await upload<ProductImage>(`/admin/v1/products/${product.id}/images`, form);
        } catch (err) {
          failures.push(`${file.name}: ${err instanceof Error ? err.message : String(err)}`);
        }
        setProgress({ done: i + 1, total: files.length });
      }
      return { uploaded: files.length - failures.length, failures };
    },
    onSettled: () => {
      setProgress(null);
      void refresh();
    },
    onSuccess: ({ uploaded, failures }) => {
      if (uploaded) feedback.success(`${uploaded} image${uploaded === 1 ? "" : "s"} uploaded.`);
      failures.forEach((f) => feedback.error(new Error(f)));
    },
  });

  const reorder = useMutation({
    mutationFn: (ids: string[]) => unwrap(api.PUT("/admin/v1/products/{product_id}/images/order", { params: { path: { product_id: product.id } }, body: { image_ids: ids } })),
    onMutate: (ids) => {
      const previous = qc.getQueryData<ProductImage[]>(key);
      qc.setQueryData<ProductImage[]>(key, (rows) => (rows ? ids.map((id) => rows.find((r) => r.id === id)!).filter(Boolean) : rows));
      return { previous };
    },
    onError: (error, _ids, context) => {
      qc.setQueryData(key, context?.previous);
      feedback.error(error);
    },
    onSettled: () => void refresh(),
  });

  const remove = useMutation({
    mutationFn: (id: string) => unwrap(api.DELETE("/admin/v1/images/{image_id}", { params: { path: { image_id: id } } })),
    onSuccess: async () => {
      await refresh();
      feedback.success("Image deleted.");
    },
    onError: feedback.error,
  });

  const list = images.data ?? [];
  const move = (index: number, delta: number) => {
    const ids = list.map((i) => i.id);
    [ids[index], ids[index + delta]] = [ids[index + delta]!, ids[index]!];
    reorder.mutate(ids);
  };
  const confirmRemove = async (image: ProductImage) => {
    const ok = await feedback.confirm({
      title: "Delete this image?",
      body: `It disappears from every website showing ${product.sku}.`,
      confirmLabel: "Delete image",
      danger: true,
    });
    if (ok) remove.mutate(image.id);
  };

  return (
    <Card>
      <CardHeader
        title="Images"
        description={product.owner_website_id ? "Shown on this product's website." : "Uploaded once and reused on every website that shows this product."}
        actions={
          canEdit ? (
            <>
              <input
                ref={input}
                type="file"
                accept={ACCEPT}
                multiple
                className="hidden"
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  if (files.length) add.mutate(files);
                  e.target.value = "";
                }}
              />
              <Button variant="primary" onClick={() => input.current?.click()} busy={add.isPending}>
                {progress ? `Uploading ${progress.done}/${progress.total}…` : "Upload images"}
              </Button>
            </>
          ) : null
        }
      />
      <ErrorBanner error={images.error} className="m-5" />
      {images.isPending ? (
        <Loading />
      ) : list.length === 0 ? (
        <EmptyState title="No images yet" action={canEdit ? <Button onClick={() => input.current?.click()}>Upload images</Button> : null}>
          JPEG, PNG, WebP or AVIF. The first image is the main image.
        </EmptyState>
      ) : (
        <ul className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-3 lg:grid-cols-4">
          {list.map((image, i) => {
            const alt = image.alt as Record<string, string>;
            const missingAlt = locales.filter((l) => !alt[l]);
            return (
              <li key={image.id} className="overflow-hidden rounded-lg ring-1 ring-slate-200">
                <div className="relative aspect-square bg-slate-100">
                  <img src={image.url} alt={alt[locales[0] ?? "en"] ?? ""} loading="lazy" className="size-full object-cover" />
                  {i === 0 ? <span className="absolute top-2 left-2"><Badge tone="indigo">Main</Badge></span> : null}
                </div>
                <div className="space-y-2 p-2">
                  <div className="text-xs text-slate-500">
                    {image.width}×{image.height} · {formatBytes(image.size_bytes)}
                  </div>
                  <button type="button" onClick={() => setEditing(image)} disabled={!canEdit} className="block w-full truncate text-left text-xs hover:text-indigo-600 disabled:hover:text-inherit">
                    {missingAlt.length ? <span className="text-amber-700">Alt text missing: {missingAlt.join(", ")}</span> : <span className="text-slate-700">Alt: {alt[locales[0] ?? "en"]}</span>}
                  </button>
                  {canEdit ? (
                    <div className="flex gap-1">
                      <Button size="sm" variant="ghost" onClick={() => move(i, -1)} disabled={i === 0 || reorder.isPending} aria-label="Move left">◀</Button>
                      <Button size="sm" variant="ghost" onClick={() => move(i, 1)} disabled={i === list.length - 1 || reorder.isPending} aria-label="Move right">▶</Button>
                      <Button size="sm" variant="ghost" className="ml-auto text-red-600" onClick={() => void confirmRemove(image)}>Delete</Button>
                    </div>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {editing ? <AltModal image={editing} locales={locales} onClose={() => setEditing(null)} /> : null}
    </Card>
  );
}
