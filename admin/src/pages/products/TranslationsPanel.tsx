import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, unwrap } from "@/api/client";
import { invalidateCatalog, qk } from "@/api/queries";
import type { Product, Translation, Website } from "@/api/types";
import { useFeedback } from "@/components/feedback";
import { Badge, Button, Card, CardHeader, cx, ErrorBanner, Field, Input, Textarea } from "@/components/ui";
import { parseJsonObject, prettyJson } from "@/lib/json";
import { languageName } from "@/lib/locale";
import { specErrors, toRows, toSpecs } from "@/lib/specs";
import { SpecsEditor } from "./SpecsEditor";

const PREVIEW_CSS =
  "body{font:14px/1.6 system-ui,sans-serif;color:#0f172a;margin:12px}a{color:#4f46e5}h2,h3{margin:.75em 0 .25em}ul,ol{padding-left:1.25em}";

function TranslationForm({
  product,
  locale,
  translation,
  canEdit,
  neededBy,
}: {
  product: Product;
  locale: string;
  translation: Translation | undefined;
  canEdit: boolean;
  neededBy: Website[];
}) {
  const qc = useQueryClient();
  const feedback = useFeedback();
  const [name, setName] = useState(translation?.name ?? "");
  const [slug, setSlug] = useState(translation?.slug ?? "");
  const [shortDescription, setShortDescription] = useState(translation?.short_description ?? "");
  const [description, setDescription] = useState(translation?.description ?? "");
  const [rows, setRows] = useState(() => toRows(translation?.specs ?? []));
  const [attributes, setAttributes] = useState(prettyJson(translation?.attributes));
  const [preview, setPreview] = useState(false);

  const parsedAttributes = parseJsonObject(attributes);
  const rowErrors = specErrors(rows);
  const others = product.translations.filter((t) => t.locale !== locale).map((t) => ({ locale: t.locale, specs: t.specs }));

  const refresh = (updated?: Translation) => {
    qc.setQueryData<Product>(qk.product(product.id), (p) =>
      p
        ? {
            ...p,
            translations: updated
              ? [...p.translations.filter((t) => t.locale !== locale), updated].sort((a, b) => a.locale.localeCompare(b.locale))
              : p.translations.filter((t) => t.locale !== locale),
          }
        : p,
    );
    return invalidateCatalog(qc);
  };

  const save = useMutation({
    mutationFn: () => {
      if ("error" in parsedAttributes) throw new Error(`Attributes: ${parsedAttributes.error}`);
      return unwrap(
        api.PUT("/admin/v1/products/{product_id}/translations/{locale}", {
          params: { path: { product_id: product.id, locale } },
          body: {
            name: name.trim(),
            slug: slug.trim() || null,
            short_description: shortDescription.trim() || null,
            description: description.trim() || null,
            specs: toSpecs(rows),
            attributes: parsedAttributes.value,
          },
        }),
      );
    },
    onSuccess: async (saved) => {
      await refresh(saved);
      feedback.success(`${languageName(locale)} translation saved.`);
    },
  });

  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/admin/v1/products/{product_id}/translations/{locale}", { params: { path: { product_id: product.id, locale } } })),
    onSuccess: async () => {
      await refresh();
      feedback.success(`${languageName(locale)} translation deleted.`);
    },
    onError: feedback.error,
  });

  const confirmRemove = async () => {
    const ok = await feedback.confirm({
      title: `Delete the ${languageName(locale)} translation?`,
      body: "Websites in this language then show the product in their default language (or hide it if it's their default language).",
      confirmLabel: "Delete translation",
      danger: true,
    });
    if (ok) remove.mutate();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-5 p-5">
      {!translation && neededBy.length ? (
        <p className="rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
          Not translated yet. {neededBy.map((w) => w.name).join(", ")} {neededBy.length === 1 ? "uses" : "use"} {languageName(locale)}
          {neededBy.some((w) => w.default_locale === locale) ? " as default language: the product stays hidden there until it has a name in this language." : " and show the default-language text meanwhile."}
        </p>
      ) : null}
      <fieldset disabled={!canEdit} className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Name">
            <Input required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="URL slug" hint={slug ? `…/products/${slug}` : "Generated from the name when empty"}>
            <Input value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase())} pattern="[a-z0-9]+(-[a-z0-9]+)*" maxLength={200} className="font-mono" />
          </Field>
        </div>
        <Field label="Short description" hint="One or two sentences for product cards and search results.">
          <Textarea rows={2} maxLength={500} value={shortDescription} onChange={(e) => setShortDescription(e.target.value)} />
        </Field>
        <div>
          <div className="mb-1 flex items-center justify-between">
            <span className="text-sm font-medium text-slate-700">Description</span>
            <button type="button" className="text-xs font-medium text-indigo-600 hover:underline" onClick={() => setPreview((v) => !v)}>
              {preview ? "Edit HTML" : "Preview"}
            </button>
          </div>
          {preview ? (
            // Unsaved HTML is rendered in a sandboxed frame (no scripts, no same-origin access).
            <iframe
              title="Description preview"
              sandbox=""
              srcDoc={`<!doctype html><meta charset="utf-8"><style>${PREVIEW_CSS}</style>${description || "<p style='color:#94a3b8'>Empty</p>"}`}
              className="h-48 w-full rounded-md bg-white ring-1 ring-slate-300"
            />
          ) : (
            <Textarea rows={6} maxLength={20000} value={description} onChange={(e) => setDescription(e.target.value)} className="font-mono text-xs" placeholder="<p>Solid oak, hand-oiled.</p>" />
          )}
          <p className="mt-1 text-xs text-slate-500">Basic HTML: paragraphs, bold, italic, lists, links, headings. Anything else is removed on save.</p>
        </div>
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">Specifications</span>
          <p className="mb-3 text-xs text-slate-500">Key:value pairs in {languageName(locale)}, shown as a table on the product page, in this order.</p>
          <SpecsEditor rows={rows} onChange={setRows} others={others} disabled={!canEdit} />
        </div>
        <details className="rounded-md ring-1 ring-slate-200">
          <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-700">Advanced: localized attributes (JSON)</summary>
          <div className="px-3 pb-3">
            <Textarea rows={4} value={attributes} onChange={(e) => setAttributes(e.target.value)} className="font-mono text-xs" placeholder='{"care": "Wipe with a damp cloth"}' />
            <p className={cx("mt-1 text-xs", "error" in parsedAttributes ? "text-red-600" : "text-slate-500")}>
              {"error" in parsedAttributes ? parsedAttributes.error : "Machine-readable data for integrations; not displayed on the website."}
            </p>
          </div>
        </details>
      </fieldset>
      <ErrorBanner error={save.error} />
      {canEdit ? (
        <div className="flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
          {translation ? (
            <Button variant="danger" size="sm" onClick={() => void confirmRemove()} busy={remove.isPending}>Delete translation</Button>
          ) : <span />}
          <Button type="submit" variant="primary" busy={save.isPending} disabled={rowErrors.size > 0 || "error" in parsedAttributes}>
            {translation ? "Save" : `Add ${languageName(locale)} translation`}
          </Button>
        </div>
      ) : null}
    </form>
  );
}

export function TranslationsPanel({ product, websites, canEdit }: { product: Product; websites: Website[]; canEdit: boolean }) {
  const assignedIds = new Set(product.websites.map((w) => w.website_id));
  const relevant = product.owner_website_id ? websites.filter((w) => w.id === product.owner_website_id) : websites;
  const assigned = websites.filter((w) => assignedIds.has(w.id));
  const existing = product.translations.map((t) => t.locale);
  const locales = [...new Set([...relevant.flatMap((w) => w.locales), ...existing])].sort((a, b) => {
    const rank = (l: string) => (existing.includes(l) ? 0 : 1);
    return rank(a) - rank(b) || a.localeCompare(b);
  });
  const [active, setActive] = useState(locales[0] ?? "en");
  const [custom, setCustom] = useState("");
  const tabs = locales.includes(active) ? locales : [...locales, active];
  const translation = product.translations.find((t) => t.locale === active);

  return (
    <Card>
      <CardHeader
        title="Texts & specifications"
        description={
          product.owner_website_id
            ? "Per language. This product only appears on its own website."
            : "Per language. Shared by every website that shows this product."
        }
      />
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-200 px-3 pt-2" role="tablist">
        {tabs.map((locale) => {
          const has = existing.includes(locale);
          const needed = assigned.some((w) => w.locales.includes(locale));
          return (
            <button
              key={locale}
              type="button"
              role="tab"
              aria-selected={active === locale}
              onClick={() => setActive(locale)}
              className={cx(
                "-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm",
                active === locale ? "border-indigo-600 font-medium text-indigo-600" : "border-transparent text-slate-600 hover:text-slate-900",
              )}
            >
              {languageName(locale)}
              <span className="font-mono text-[10px] text-slate-400 uppercase">{locale}</span>
              {!has ? <span className={cx("size-1.5 rounded-full", needed ? "bg-amber-400" : "bg-slate-300")} title={needed ? "Missing, needed by a website" : "Not translated"} /> : null}
            </button>
          );
        })}
        {canEdit ? (
          <form
            className="ml-auto flex items-center gap-1 pb-1"
            onSubmit={(e) => {
              e.preventDefault();
              const locale = custom.trim();
              if (/^[a-z]{2,3}(-[A-Z]{2})?$/.test(locale)) {
                setActive(locale);
                setCustom("");
              }
            }}
          >
            <Input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="other: pt-BR" className="h-8 w-28 text-xs" aria-label="Other language code" />
            <Button size="sm" type="submit" variant="ghost">Open</Button>
          </form>
        ) : null}
      </div>
      {translation ? null : <div className="px-5 pt-4"><Badge tone="gray">New translation</Badge></div>}
      <TranslationForm
        key={`${active}-${translation?.updated_at ?? "new"}`}
        product={product}
        locale={active}
        translation={translation}
        canEdit={canEdit}
        neededBy={assigned.filter((w) => w.locales.includes(active))}
      />
    </Card>
  );
}
