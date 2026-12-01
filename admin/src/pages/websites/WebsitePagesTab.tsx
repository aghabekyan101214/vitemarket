import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { api, unwrap } from "@/api/client";
import { ApiError } from "@/api/errors";
import { qk } from "@/api/queries";
import type { Content, ContentBlock, SeoEntry, Website } from "@/api/types";
import { useFeedback } from "@/components/feedback";
import { Badge, Button, Card, CardHeader, cx, ErrorBanner, Field, Input, Loading, Notice, Select, Textarea } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { languageName } from "@/lib/locale";
import { BlocksEditor } from "./BlocksEditor";
import { useWebsiteContext } from "./WebsiteLayout";

type Page = "home" | "products";
const PAGES: { page: Page; label: string; description: string }[] = [
  { page: "home", label: "Home page", description: "Hero, text and featured products shown on the start page." },
  { page: "products", label: "Products page", description: "Title and intro above the product grid." },
];

function useContent(websiteId: string, page: Page, locale: string) {
  return useQuery({
    queryKey: qk.content(websiteId, page, locale),
    queryFn: async (): Promise<Content | null> => {
      try {
        return await unwrap(
          api.GET("/admin/v1/websites/{website_id}/content/{page}/{locale}", {
            params: { path: { website_id: websiteId, page, locale } },
          }),
        );
      } catch (err) {
        if (err instanceof ApiError && err.status === 404) return null; // not written yet
        throw err;
      }
    },
  });
}

function ContentForm({ website, page, locale, content, canEdit }: { website: Website; page: Page; locale: string; content: Content | null; canEdit: boolean }) {
  const qc = useQueryClient();
  const feedback = useFeedback();
  const [title, setTitle] = useState(content?.title ?? "");
  const [subtitle, setSubtitle] = useState(content?.subtitle ?? "");
  const [blocks, setBlocks] = useState<ContentBlock[]>(content?.blocks ?? []);

  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PUT("/admin/v1/websites/{website_id}/content/{page}/{locale}", {
          params: {
            path: { website_id: website.id, page, locale },
            // Optimistic locking: the save fails if someone else saved since we loaded.
            header: { "if-match": content ? `"${content.version}"` : null },
          },
          body: { title, subtitle: subtitle.trim() || null, blocks },
        }),
      ),
    onSuccess: async (saved) => {
      qc.setQueryData(qk.content(website.id, page, locale), saved);
      await Promise.all([qc.invalidateQueries({ queryKey: qk.contentList(website.id) }), qc.invalidateQueries({ queryKey: qk.website(website.id) })]);
      feedback.success(`${languageName(locale)} ${page} page saved.`);
    },
  });

  const conflict = save.error instanceof ApiError && save.error.status === 412;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    save.mutate();
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={!canEdit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title"><Input required maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
          <Field label="Subtitle (optional)"><Input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} /></Field>
        </div>
        {page === "home" ? (
          <div>
            <span className="mb-2 block text-sm font-medium text-slate-700">Blocks</span>
            <BlocksEditor blocks={blocks} onChange={setBlocks} />
          </div>
        ) : null}
      </fieldset>
      {conflict ? (
        <Notice tone="amber">
          Someone else saved this page while you were editing.{" "}
          <button type="button" className="font-medium underline" onClick={() => void qc.invalidateQueries({ queryKey: qk.content(website.id, page, locale) })}>
            Load their version
          </button>{" "}
          (your changes here will be replaced).
        </Notice>
      ) : (
        <ErrorBanner error={save.error} />
      )}
      {canEdit ? (
        <div className="flex items-center justify-end gap-3">
          {content ? <span className="text-xs text-slate-500">Version {content.version} · saved {formatDateTime(content.updated_at)}</span> : <Badge tone="amber">Not created yet</Badge>}
          <Button type="submit" variant="primary" busy={save.isPending}>Save page</Button>
        </div>
      ) : null}
    </form>
  );
}

function SeoForm({ website, page, locale, entry, canEdit }: { website: Website; page: Page; locale: string; entry: SeoEntry | undefined; canEdit: boolean }) {
  const qc = useQueryClient();
  const feedback = useFeedback();
  const [fields, setFields] = useState({
    title: entry?.title ?? "",
    description: entry?.description ?? "",
    og_title: entry?.og_title ?? "",
    og_description: entry?.og_description ?? "",
    canonical_url: entry?.canonical_url ?? "",
    robots: entry?.robots ?? "index,follow",
  });
  const set = (key: keyof typeof fields) => (e: { target: { value: string } }) => setFields((f) => ({ ...f, [key]: e.target.value }));
  const nul = (v: string) => v.trim() || null;

  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PUT("/admin/v1/websites/{website_id}/seo/{page}/{locale}", {
          params: { path: { website_id: website.id, page, locale } },
          body: {
            title: nul(fields.title),
            description: nul(fields.description),
            og_title: nul(fields.og_title),
            og_description: nul(fields.og_description),
            canonical_url: nul(fields.canonical_url),
            robots: fields.robots || "index,follow",
            og_image_key: entry?.og_image_key ?? null,
            structured_data: entry?.structured_data ?? null,
          },
        }),
      ),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["websites", website.id, "seo"] });
      feedback.success("SEO saved.");
    },
  });

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
      className="space-y-4"
    >
      <fieldset disabled={!canEdit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Meta title" hint={`${fields.title.length}/60 recommended`}><Input value={fields.title} onChange={set("title")} /></Field>
        <Field label="Robots"><Select value={fields.robots} onChange={set("robots")}>
          {["index,follow", "noindex,follow", "noindex,nofollow"].map((r) => <option key={r}>{r}</option>)}
        </Select></Field>
        <Field label="Meta description" hint={`${fields.description.length}/160 recommended`} className="sm:col-span-2">
          <Textarea rows={2} value={fields.description} onChange={set("description")} />
        </Field>
        <Field label="Social title (optional)"><Input value={fields.og_title} onChange={set("og_title")} /></Field>
        <Field label="Canonical URL (optional)"><Input type="url" value={fields.canonical_url} onChange={set("canonical_url")} /></Field>
        <Field label="Social description (optional)" className="sm:col-span-2"><Textarea rows={2} value={fields.og_description} onChange={set("og_description")} /></Field>
      </fieldset>
      <ErrorBanner error={save.error} />
      {canEdit ? (
        <div className="flex justify-end"><Button type="submit" busy={save.isPending}>Save SEO</Button></div>
      ) : null}
    </form>
  );
}

export function WebsitePagesTab() {
  const { website, canEdit } = useWebsiteContext();
  const [page, setPage] = useState<Page>("home");
  const [locale, setLocale] = useState(website.default_locale);
  const content = useContent(website.id, page, locale);
  const seo = useQuery({
    queryKey: ["websites", website.id, "seo", locale],
    queryFn: () => unwrap(api.GET("/admin/v1/websites/{website_id}/seo", { params: { path: { website_id: website.id }, query: { locale } } })),
  });
  const list = useQuery({
    queryKey: qk.contentList(website.id),
    queryFn: () => unwrap(api.GET("/admin/v1/websites/{website_id}/content", { params: { path: { website_id: website.id } } })),
  });
  const exists = (p: Page, l: string) => list.data?.some((c) => c.page === p && c.locale === l);
  const seoEntry = seo.data?.find((s) => s.page === page && s.locale === locale && !s.product_id);

  return (
    <div className="grid gap-6 lg:grid-cols-[14rem_1fr]">
      <nav className="space-y-4" aria-label="Pages and languages">
        <div className="space-y-1">
          {PAGES.map((p) => (
            <button key={p.page} type="button" onClick={() => setPage(p.page)} className={cx("block w-full rounded-md px-3 py-2 text-left text-sm", page === p.page ? "bg-white font-medium shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60")}>
              {p.label}
            </button>
          ))}
        </div>
        <div>
          <div className="px-3 pb-1 text-xs font-semibold tracking-wide text-slate-500 uppercase">Language</div>
          {website.locales.map((l) => (
            <button key={l} type="button" onClick={() => setLocale(l)} className={cx("flex w-full items-center justify-between rounded-md px-3 py-1.5 text-left text-sm", locale === l ? "bg-white font-medium shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/60")}>
              <span>{languageName(l)} <span className="font-mono text-xs text-slate-400">{l}</span></span>
              {list.data && !exists(page, l) ? <span className="size-2 rounded-full bg-amber-400" title="Not written yet" /> : null}
            </button>
          ))}
        </div>
      </nav>
      <div className="min-w-0 space-y-6">
        <Card>
          <CardHeader title={`${PAGES.find((p) => p.page === page)!.label} · ${languageName(locale)}`} description={PAGES.find((p) => p.page === page)!.description} />
          <div className="p-5">
            <ErrorBanner error={content.error} />
            {content.isPending ? <Loading /> : content.isSuccess ? (
              <ContentForm key={`${page}-${locale}-${content.data?.version ?? 0}`} website={website} page={page} locale={locale} content={content.data} canEdit={canEdit} />
            ) : null}
          </div>
        </Card>
        <Card>
          <CardHeader title="Search & social" description="Overrides for the title and description search engines and social networks show. Empty fields use the page title." />
          <div className="p-5">
            <ErrorBanner error={seo.error} />
            {seo.isPending ? <Loading /> : seo.isSuccess ? (
              <SeoForm key={`${page}-${locale}-${seoEntry?.updated_at ?? "new"}`} website={website} page={page} locale={locale} entry={seoEntry} canEdit={canEdit} />
            ) : null}
          </div>
        </Card>
      </div>
    </div>
  );
}
