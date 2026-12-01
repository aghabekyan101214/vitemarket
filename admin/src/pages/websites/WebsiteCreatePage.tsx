import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { api, unwrap } from "@/api/client";
import { qk } from "@/api/queries";
import { useAuth } from "@/auth/AuthProvider";
import { LocalesInput } from "@/components/LocalesInput";
import { Button, Card, ErrorBanner, Field, Input, LinkButton, Notice, PageHeader } from "@/components/ui";
import { countryName, flag, slugify } from "@/lib/locale";

export function WebsiteCreatePage() {
  const { can } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [keyTouched, setKeyTouched] = useState(false);
  const [country, setCountry] = useState("");
  const [locales, setLocales] = useState<string[]>([]);
  const [defaultLocale, setDefaultLocale] = useState("");
  const [autoPublish, setAutoPublish] = useState(true);

  const create = useMutation({
    mutationFn: () =>
      unwrap(
        api.POST("/admin/v1/websites", {
          body: { key, name, country_code: country, default_locale: defaultLocale, locales, auto_publish: autoPublish },
        }),
      ),
    onSuccess: async (website) => {
      await qc.invalidateQueries({ queryKey: qk.websites });
      navigate(`/websites/${website.id}/domains`);
    },
  });

  if (!can.isAdmin) return <Notice tone="amber">Only admins can create websites.</Notice>;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    create.mutate();
  };
  const validCountry = /^[A-Za-z]{2}$/.test(country);

  return (
    <>
      <PageHeader
        eyebrow="Websites"
        title="New website"
        description="One website per country (or market). It starts as a draft: add and verify its domain, assign products, then enable it."
      />
      <Card className="max-w-3xl">
        <form onSubmit={submit} className="space-y-5 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Name" hint="Shown in the site header and titles.">
              <Input
                required
                value={name}
                placeholder="Nordic Home Österreich"
                onChange={(e) => {
                  setName(e.target.value);
                  if (!keyTouched) setKey(slugify(e.target.value));
                }}
              />
            </Field>
            <Field label="Key" hint="Permanent identifier: lowercase letters, digits and dashes. Can't be changed later.">
              <Input
                required
                pattern="[a-z0-9](?:[a-z0-9\-]{0,48}[a-z0-9])?"
                value={key}
                placeholder="nordic-home-at"
                onChange={(e) => {
                  setKey(e.target.value);
                  setKeyTouched(true);
                }}
                className="font-mono"
              />
            </Field>
            <Field label="Country" hint={validCountry ? `${flag(country)} ${countryName(country)}` : "ISO 3166 code, e.g. AT, DE, AM"}>
              <Input required maxLength={2} value={country} onChange={(e) => setCountry(e.target.value.toUpperCase())} className="w-24 font-mono uppercase" />
            </Field>
            <Field label="Publishing" hint="Off: changes wait until someone presses Publish.">
              <label className="flex h-9 items-center gap-2 text-sm">
                <input type="checkbox" checked={autoPublish} onChange={(e) => setAutoPublish(e.target.checked)} />
                Publish changes automatically
              </label>
            </Field>
          </div>
          <div>
            <span className="mb-1 block text-sm font-medium text-slate-700">Languages</span>
            <LocalesInput
              locales={locales}
              defaultLocale={defaultLocale}
              onChange={(next, def) => {
                setLocales(next);
                setDefaultLocale(def);
              }}
            />
          </div>
          <ErrorBanner error={create.error} />
          <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
            <LinkButton to="/">Cancel</LinkButton>
            <Button type="submit" variant="primary" busy={create.isPending} disabled={!locales.length || !validCountry}>
              Create website
            </Button>
          </div>
        </form>
      </Card>
    </>
  );
}
