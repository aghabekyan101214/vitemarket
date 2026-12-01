import { Link } from "react-router";
import { useProducts, useWebsites } from "@/api/queries";
import type { Website } from "@/api/types";
import { useAuth } from "@/auth/AuthProvider";
import { Badge, Card, EmptyState, ErrorBanner, LinkButton, Loading, LocaleChip, PageHeader, StatusBadge } from "@/components/ui";
import { storefrontUrl } from "@/lib/format";
import { countryName, flag } from "@/lib/locale";

function Stat({ label, value, to }: { label: string; value: number | string; to?: string }) {
  const body = (
    <>
      <div className="text-lg font-semibold text-slate-900 tabular-nums">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </>
  );
  return to ? (
    <Link to={to} className="rounded-md px-2 py-1 hover:bg-slate-50">
      {body}
    </Link>
  ) : (
    <div className="px-2 py-1">{body}</div>
  );
}

function WebsiteCard({ website }: { website: Website }) {
  const s = website.stats;
  return (
    <Card className="flex flex-col">
      <div className="flex items-start gap-3 px-5 pt-5">
        <span className="text-3xl leading-none" aria-hidden="true">{flag(website.country_code)}</span>
        <div className="min-w-0 flex-1">
          <Link to={`/websites/${website.id}`} className="block truncate font-semibold text-slate-900 hover:text-indigo-600">
            {website.name}
          </Link>
          <div className="truncate text-xs text-slate-500">
            {countryName(website.country_code)} · <span className="font-mono">{website.key}</span>
          </div>
        </div>
        <StatusBadge status={website.status} />
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5 px-5">
        {website.locales.map((l) => (
          <LocaleChip key={l} locale={l} isDefault={l === website.default_locale} />
        ))}
        {website.has_unpublished_changes ? <Badge tone="amber">Unpublished changes</Badge> : null}
      </div>
      <div className="mt-1 truncate px-5 text-sm">
        {website.primary_host ? (
          <a href={storefrontUrl(website.primary_host)} target="_blank" rel="noreferrer" className="text-indigo-600 hover:underline">
            {website.primary_host} ↗
          </a>
        ) : (
          <span className="text-amber-700">No primary domain yet</span>
        )}
      </div>
      <div className="mt-auto grid grid-cols-3 gap-1 border-t border-slate-100 px-3 py-3">
        <Stat label="visible products" value={s ? `${s.visible_products}/${s.products}` : "–"} to={`/websites/${website.id}`} />
        <Stat label="exclusive" value={s?.exclusive_products ?? "–"} to={`/websites/${website.id}`} />
        <Stat label="active domains" value={s ? `${s.active_domains}/${s.domains}` : "–"} to={`/websites/${website.id}/domains`} />
      </div>
    </Card>
  );
}

export function DashboardPage() {
  const { can } = useAuth();
  const websites = useWebsites();
  const shared = useProducts({ scope: "shared", page_size: 1 });
  const exclusive = useProducts({ scope: "exclusive", page_size: 1 });

  const list = websites.data ?? [];
  const countries = new Set(list.map((w) => w.country_code)).size;

  return (
    <>
      <PageHeader
        title="Websites"
        description="Every country website with its domains, languages and products. Shared products come from one catalog; exclusive products exist on one website only."
        actions={can.isAdmin ? <LinkButton to="/websites/new" variant="primary">New website</LinkButton> : null}
      />
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          { label: "Websites", value: list.length },
          { label: "Countries", value: countries },
          { label: "Shared products", value: shared.data?.total ?? "–", to: "/products?scope=shared" },
          { label: "Exclusive products", value: exclusive.data?.total ?? "–", to: "/products?scope=exclusive" },
        ].map((tile) => (
          <Card key={tile.label} className="px-4 py-3">
            {tile.to ? (
              <Link to={tile.to} className="block">
                <div className="text-2xl font-semibold tabular-nums">{tile.value}</div>
                <div className="text-sm text-slate-500">{tile.label}</div>
              </Link>
            ) : (
              <>
                <div className="text-2xl font-semibold tabular-nums">{tile.value}</div>
                <div className="text-sm text-slate-500">{tile.label}</div>
              </>
            )}
          </Card>
        ))}
      </div>
      <ErrorBanner error={websites.error} className="mb-4" />
      {websites.isPending ? (
        <Loading />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            title="No websites yet"
            action={can.isAdmin ? <LinkButton to="/websites/new" variant="primary">Create the first website</LinkButton> : null}
          >
            {can.isAdmin ? "Create a website per country, add its domain and assign products." : "No website has been shared with you yet."}
          </EmptyState>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((w) => (
            <WebsiteCard key={w.id} website={w} />
          ))}
        </div>
      )}
    </>
  );
}
