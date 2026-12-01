import { useState } from "react";
import { Link, useParams } from "react-router";
import { useProduct, useWebsites } from "@/api/queries";
import { useAuth } from "@/auth/AuthProvider";
import { cx, ErrorBanner, Loading, Notice, ScopeBadge, StatusBadge } from "@/components/ui";
import { pickName } from "@/lib/locale";
import { ImagesPanel } from "./ImagesPanel";
import { SettingsPanel } from "./SettingsPanel";
import { TranslationsPanel } from "./TranslationsPanel";
import { WebsitesPanel } from "./WebsitesPanel";

type Tab = "content" | "images" | "websites" | "settings";

export function ProductEditPage() {
  const { productId = "" } = useParams();
  const { can } = useAuth();
  const product = useProduct(productId);
  const websites = useWebsites();
  const [tab, setTab] = useState<Tab>("content");

  if (product.isPending || websites.isPending) return <Loading />;
  if (product.error || websites.error) return <ErrorBanner error={product.error ?? websites.error} />;

  const p = product.data;
  const sites = websites.data;
  const canEdit = can.canWriteProduct(p.owner_website_id ?? null);
  const names = Object.fromEntries(p.translations.map((t) => [t.locale, t.name]));
  const owner = sites.find((w) => w.id === p.owner_website_id);
  const relevantLocales = [...new Set((owner ? [owner] : sites.filter((w) => p.websites.some((r) => r.website_id === w.id))).flatMap((w) => w.locales))];
  const locales = relevantLocales.length ? relevantLocales : p.translations.map((t) => t.locale);
  const tabs: { id: Tab; label: string }[] = [
    { id: "content", label: `Texts & specs (${p.translations.length})` },
    { id: "images", label: "Images" },
    { id: "websites", label: `Websites (${p.websites.length})` },
    { id: "settings", label: "Settings" },
  ];

  return (
    <>
      <div className="mb-6">
        <div className="mb-1 text-sm text-slate-500">
          {owner ? <Link to={`/websites/${owner.id}`} className="hover:text-indigo-600">{owner.name}</Link> : <Link to="/products" className="hover:text-indigo-600">Products</Link>} /
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{pickName(names, [owner?.default_locale ?? "en", "en"])}</h1>
          <ScopeBadge ownerKey={p.owner_website_key} />
          <StatusBadge status={p.status} />
        </div>
        <div className="mt-1 font-mono text-sm text-slate-500">{p.sku}</div>
      </div>
      {!canEdit ? <div className="mb-4"><Notice>You can view this product. Editing a shared catalog product needs the catalog manager role.</Notice></div> : null}
      <nav className="mb-6 flex gap-1 overflow-x-auto border-b border-slate-200" aria-label="Product sections">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            aria-current={tab === t.id ? "page" : undefined}
            className={cx("-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap", tab === t.id ? "border-indigo-600 text-indigo-600" : "border-transparent text-slate-500 hover:text-slate-700")}
          >
            {t.label}
          </button>
        ))}
      </nav>
      {tab === "content" ? <TranslationsPanel product={p} websites={sites} canEdit={canEdit} /> : null}
      {tab === "images" ? <ImagesPanel product={p} locales={locales} canEdit={canEdit} /> : null}
      {tab === "websites" ? <WebsitesPanel product={p} websites={sites} /> : null}
      {tab === "settings" ? <SettingsPanel key={p.updated_at} product={p} websites={sites} canEdit={canEdit} /> : null}
    </>
  );
}
