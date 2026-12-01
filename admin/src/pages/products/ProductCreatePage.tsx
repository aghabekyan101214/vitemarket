import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { api, unwrap } from "@/api/client";
import { invalidateCatalog, useWebsites } from "@/api/queries";
import { useAuth } from "@/auth/AuthProvider";
import { Button, Card, cx, ErrorBanner, Field, Input, LinkButton, Notice, PageHeader, Select } from "@/components/ui";
import { languageName } from "@/lib/locale";

export function ProductCreatePage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [params] = useSearchParams();
  const websites = useWebsites();
  const editable = (websites.data ?? []).filter((w) => can.canEditSite(w.id) || can.writeCatalog);

  const requestedOwner = params.get("owner") ?? "";
  const [scope, setScope] = useState<"shared" | "exclusive">(requestedOwner || !can.writeCatalog ? "exclusive" : "shared");
  const [owner, setOwner] = useState(requestedOwner);
  const [sku, setSku] = useState("");
  const ownerSite = editable.find((w) => w.id === owner);
  const locale = ownerSite?.default_locale ?? "en";
  const [name, setName] = useState("");
  const [nameLocale, setNameLocale] = useState("");
  const effectiveLocale = nameLocale || locale;

  const allLocales = [...new Set((websites.data ?? []).flatMap((w) => w.locales))].sort();
  const localeChoices = scope === "exclusive" && ownerSite ? ownerSite.locales : allLocales.length ? allLocales : ["en"];

  const create = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/admin/v1/products", {
          body: {
            sku,
            owner_website_id: scope === "exclusive" ? owner : null,
            translations: name.trim() ? { [effectiveLocale]: { name: name.trim() } } : {},
          },
        }),
      ),
    onSuccess: async (product) => {
      await invalidateCatalog(qc);
      navigate(`/products/${product.id}`, { replace: true });
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };

  return (
    <>
      <PageHeader eyebrow="Products" title="New product" description="Create the product, then add translations, specifications and images." />
      <Card className="max-w-3xl">
        <form onSubmit={submit} className="space-y-6 p-5">
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-slate-700">Where is this product sold?</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  { value: "shared", title: "Shared catalog", body: "Maintained once, can be added to any website. Images and translations are reused everywhere.", disabled: !can.writeCatalog },
                  { value: "exclusive", title: "One website only", body: "Exists only on the chosen website. Other websites can never show it.", disabled: false },
                ] as const
              ).map((option) => (
                <label
                  key={option.value}
                  className={cx(
                    "flex cursor-pointer gap-3 rounded-lg p-4 ring-1",
                    scope === option.value ? "bg-indigo-50/50 ring-2 ring-indigo-600" : "ring-slate-200 hover:bg-slate-50",
                    option.disabled && "cursor-not-allowed opacity-50",
                  )}
                >
                  <input type="radio" name="scope" value={option.value} checked={scope === option.value} disabled={option.disabled} onChange={() => setScope(option.value)} className="mt-1" />
                  <span>
                    <span className="block text-sm font-medium">{option.title}</span>
                    <span className="block text-sm text-slate-500">{option.body}</span>
                  </span>
                </label>
              ))}
            </div>
            {!can.writeCatalog ? <p className="mt-2 text-xs text-slate-500">Shared catalog products are created by catalog managers.</p> : null}
          </fieldset>

          {scope === "exclusive" ? (
            <Field label="Website" hint="The product is added to this website right away.">
              <Select
                required
                value={owner}
                onChange={(e) => {
                  setOwner(e.target.value);
                  setNameLocale(""); // back to the new website's default language
                }}
              >
                <option value="">Choose a website…</option>
                {editable.map((w) => (
                  <option key={w.id} value={w.id}>{w.name} ({w.key})</option>
                ))}
              </Select>
            </Field>
          ) : null}

          <div className="grid gap-4 sm:grid-cols-[1fr_2fr]">
            <Field label="SKU" hint="Unique article number: letters, digits, . _ -">
              <Input required pattern="[A-Za-z0-9][A-Za-z0-9._\-]{0,63}" value={sku} onChange={(e) => setSku(e.target.value.toUpperCase())} className="font-mono" placeholder="NH-AT-SAUNA-BENCH" />
            </Field>
            <Field label="Name" hint={scope === "exclusive" && ownerSite ? `Visible on ${ownerSite.name} once it has a ${languageName(ownerSite.default_locale)} name.` : "More languages can be added on the next page."}>
              <div className="flex gap-2">
                <Select value={effectiveLocale} onChange={(e) => setNameLocale(e.target.value)} className="w-28" aria-label="Name language">
                  {localeChoices.map((l) => <option key={l} value={l}>{l}</option>)}
                </Select>
                <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={`Name in ${languageName(effectiveLocale)}`} />
              </div>
            </Field>
          </div>

          {scope === "exclusive" && ownerSite && !name.trim() ? (
            <Notice tone="amber">Without a {languageName(ownerSite.default_locale)} name the product starts hidden on {ownerSite.name}.</Notice>
          ) : null}
          <ErrorBanner error={create.error} />
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <LinkButton to={requestedOwner ? `/websites/${requestedOwner}` : "/products"}>Cancel</LinkButton>
            <Button type="submit" variant="primary" busy={create.isPending} disabled={scope === "exclusive" && !owner}>Create product</Button>
          </div>
        </form>
      </Card>
    </>
  );
}
