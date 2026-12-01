import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { api, unwrap, upload } from "@/api/client";
import { ApiError } from "@/api/errors";
import { qk } from "@/api/queries";
import type { Theme, ThemeTokens, Website } from "@/api/types";
import { useFeedback } from "@/components/feedback";
import { Button, Card, CardHeader, ErrorBanner, Field, Input, Loading, Notice, Select, Thumb } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { useWebsiteContext } from "./WebsiteLayout";

type ColorKey = keyof ThemeTokens["colors"];
const COLORS: { key: ColorKey; label: string }[] = [
  { key: "primary", label: "Primary" },
  { key: "primary_foreground", label: "Text on primary" },
  { key: "secondary", label: "Secondary" },
  { key: "accent", label: "Accent" },
  { key: "background", label: "Background" },
  { key: "foreground", label: "Text" },
  { key: "muted", label: "Muted" },
  { key: "border", label: "Border" },
];

type AssetKind = "logo" | "logo_dark" | "favicon" | "og";
const ASSETS: { kind: AssetKind; label: string; hint: string; url: (t: Theme) => string | null | undefined }[] = [
  { kind: "logo", label: "Logo", hint: "Shown in the header", url: (t) => t.logo_url },
  { kind: "logo_dark", label: "Logo (dark)", hint: "For dark backgrounds", url: (t) => t.logo_dark_url },
  { kind: "favicon", label: "Favicon", hint: "Square, at least 48×48", url: (t) => t.favicon_url },
  { kind: "og", label: "Social image", hint: "Default preview image, 1200×630", url: (t) => t.og_default_image_url },
];

/** <input type=color> needs #rrggbb. */
function fullHex(value: string): string {
  return value.length === 4 ? `#${[...value.slice(1)].map((c) => c + c).join("")}` : value;
}

function TokensForm({ website, theme, canEdit }: { website: Website; theme: Theme; canEdit: boolean }) {
  const qc = useQueryClient();
  const feedback = useFeedback();
  const [tokens, setTokens] = useState<ThemeTokens>(theme.tokens);

  const save = useMutation({
    mutationFn: () =>
      unwrap(
        api.PUT("/admin/v1/websites/{website_id}/theme", {
          params: { path: { website_id: website.id }, header: { "if-match": `"${theme.version}"` } },
          body: { tokens },
        }),
      ),
    onSuccess: (saved) => {
      qc.setQueryData(qk.theme(website.id), saved);
      void qc.invalidateQueries({ queryKey: qk.website(website.id) });
      feedback.success("Theme saved.");
    },
  });
  const conflict = save.error instanceof ApiError && save.error.status === 412;
  const setColor = (key: ColorKey, value: string) => setTokens((t) => ({ ...t, colors: { ...t.colors, [key]: value } }));
  const setFont = (which: "heading" | "body", family: string) =>
    setTokens((t) => ({ ...t, fonts: { ...t.fonts, [which]: { ...t.fonts[which], family } } }));

  return (
    <Card>
      <CardHeader title="Look & feel" description={`Version ${theme.version} · saved ${formatDateTime(theme.updated_at)}`} />
      <form
        className="space-y-6 p-5"
        onSubmit={(e) => {
          e.preventDefault();
          save.mutate();
        }}
      >
        <fieldset disabled={!canEdit} className="space-y-6">
          <div>
            <h3 className="mb-3 text-sm font-medium text-slate-700">Colors</h3>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {COLORS.map(({ key, label }) => (
                <label key={key} className="flex items-center gap-2 rounded-md p-2 ring-1 ring-slate-200">
                  <input type="color" value={fullHex(tokens.colors[key])} onChange={(e) => setColor(key, e.target.value)} className="size-8 cursor-pointer rounded border-0 bg-transparent p-0" />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-medium">{label}</span>
                    <span className="block font-mono text-xs text-slate-500">{tokens.colors[key]}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Heading font" hint="Google Fonts family name"><Input value={tokens.fonts.heading.family} onChange={(e) => setFont("heading", e.target.value)} /></Field>
            <Field label="Body font"><Input value={tokens.fonts.body.family} onChange={(e) => setFont("body", e.target.value)} /></Field>
            <Field label="Corner radius">
              <Select value={tokens.radius ?? "md"} onChange={(e) => setTokens((t) => ({ ...t, radius: e.target.value as ThemeTokens["radius"] }))}>
                {["none", "sm", "md", "lg", "full"].map((v) => <option key={v}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Header">
              <Select value={tokens.header_style ?? "minimal"} onChange={(e) => setTokens((t) => ({ ...t, header_style: e.target.value as ThemeTokens["header_style"] }))}>
                {["minimal", "centered", "split"].map((v) => <option key={v}>{v}</option>)}
              </Select>
            </Field>
            <Field label="Product cards">
              <Select value={tokens.product_card_style ?? "plain"} onChange={(e) => setTokens((t) => ({ ...t, product_card_style: e.target.value as ThemeTokens["product_card_style"] }))}>
                {["plain", "bordered", "elevated"].map((v) => <option key={v}>{v}</option>)}
              </Select>
            </Field>
          </div>
          <div className="rounded-lg border p-5" style={{ background: tokens.colors.background, color: tokens.colors.foreground, borderColor: tokens.colors.border }}>
            <div className="text-lg font-semibold" style={{ fontFamily: tokens.fonts.heading.family }}>{website.name}</div>
            <p className="mt-1 text-sm" style={{ color: tokens.colors.muted, fontFamily: tokens.fonts.body.family }}>Preview of the colors and fonts.</p>
            <span className="mt-3 inline-block rounded px-3 py-1.5 text-sm font-medium" style={{ background: tokens.colors.primary, color: tokens.colors.primary_foreground }}>Primary button</span>
            <span className="mt-3 ml-2 inline-block rounded px-3 py-1.5 text-sm font-medium" style={{ background: tokens.colors.accent, color: tokens.colors.primary_foreground }}>Accent</span>
          </div>
        </fieldset>
        {conflict ? (
          <Notice tone="amber">
            Someone else changed the theme meanwhile.{" "}
            <button type="button" className="font-medium underline" onClick={() => void qc.invalidateQueries({ queryKey: qk.theme(website.id) })}>Load the latest version</button>.
          </Notice>
        ) : (
          <ErrorBanner error={save.error} />
        )}
        {canEdit ? <div className="flex justify-end"><Button type="submit" variant="primary" busy={save.isPending}>Save theme</Button></div> : null}
      </form>
    </Card>
  );
}

function AssetSlot({ website, theme, asset, canEdit }: { website: Website; theme: Theme; asset: (typeof ASSETS)[number]; canEdit: boolean }) {
  const qc = useQueryClient();
  const feedback = useFeedback();
  const input = useRef<HTMLInputElement>(null);
  const done = (saved: Theme) => {
    qc.setQueryData(qk.theme(website.id), saved);
    void qc.invalidateQueries({ queryKey: qk.website(website.id) });
  };
  const put = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.set("kind", asset.kind);
      form.set("file", file);
      return upload<Theme>(`/admin/v1/websites/${website.id}/theme/assets`, form);
    },
    onSuccess: (saved) => {
      done(saved);
      feedback.success(`${asset.label} uploaded.`);
    },
    onError: feedback.error,
  });
  const remove = useMutation({
    mutationFn: () => unwrap(api.DELETE("/admin/v1/websites/{website_id}/theme/assets/{kind}", { params: { path: { website_id: website.id, kind: asset.kind } } })),
    onSuccess: done,
    onError: feedback.error,
  });
  const url = asset.url(theme);

  return (
    <div className="flex items-center gap-3 rounded-md p-3 ring-1 ring-slate-200">
      <Thumb src={url} size="lg" alt={asset.label} />
      <div className="min-w-0 flex-1">
        <div className="text-sm font-medium">{asset.label}</div>
        <div className="text-xs text-slate-500">{asset.hint}</div>
        {canEdit ? (
          <div className="mt-2 flex gap-2">
            <input
              ref={input}
              type="file"
              accept="image/png,image/jpeg,image/webp,image/avif"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) put.mutate(file);
                e.target.value = "";
              }}
            />
            <Button size="sm" onClick={() => input.current?.click()} busy={put.isPending}>{url ? "Replace" : "Upload"}</Button>
            {url ? <Button size="sm" variant="ghost" onClick={() => remove.mutate()} busy={remove.isPending}>Remove</Button> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function WebsiteThemeTab() {
  const { website, canEdit } = useWebsiteContext();
  const theme = useQuery({
    queryKey: qk.theme(website.id),
    queryFn: () => unwrap(api.GET("/admin/v1/websites/{website_id}/theme", { params: { path: { website_id: website.id } } })),
  });
  if (theme.isPending) return <Loading />;
  if (theme.error) return <ErrorBanner error={theme.error} />;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Logo & images" description="PNG, JPEG, WebP or AVIF. Shared by every language of this website." />
        <div className="grid gap-3 p-5 sm:grid-cols-2">
          {ASSETS.map((a) => <AssetSlot key={a.kind} website={website} theme={theme.data} asset={a} canEdit={canEdit} />)}
        </div>
      </Card>
      <TokensForm key={theme.data.version} website={website} theme={theme.data} canEdit={canEdit} />
    </div>
  );
}
