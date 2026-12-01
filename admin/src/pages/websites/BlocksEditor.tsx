/** Structured editor for page blocks (hero, text, features, featured products, call to action). */
import type { ContentBlock, CtaBlock, FeatureListBlock, FeaturedProductsBlock, HeroBlock, TextBlock } from "@/api/types";
import { Button, Field, Input, Select, Textarea } from "@/components/ui";

const LABELS: Record<ContentBlock["type"], string> = {
  hero: "Hero banner",
  text: "Text",
  features: "Feature list",
  featured_products: "Featured products",
  cta: "Call to action",
};

function blank(type: ContentBlock["type"]): ContentBlock {
  switch (type) {
    case "hero":
      return { type, heading: "", subheading: null, image_key: null, cta: null };
    case "text":
      return { type, heading: null, body: "" };
    case "features":
      return { type, heading: null, items: [{ title: "", description: null, icon: null }] };
    case "featured_products":
      return { type, heading: null, limit: 8 };
    case "cta":
      return { type, heading: "", body: null, link: { label: "", href: "/" } };
  }
}

const opt = (value: string) => (value.trim() ? value : null);

function LinkFields({ value, onChange, optional }: { value: { label: string; href: string } | null | undefined; onChange: (v: { label: string; href: string } | null) => void; optional?: boolean }) {
  const link = value ?? { label: "", href: "" };
  const set = (patch: Partial<typeof link>) => {
    const next = { ...link, ...patch };
    onChange(optional && !next.label && !next.href ? null : next);
  };
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label={optional ? "Button label (optional)" : "Button label"}>
        <Input value={link.label} required={!optional || Boolean(link.href)} onChange={(e) => set({ label: e.target.value })} />
      </Field>
      <Field label="Button link" hint="A path like /products or a full URL">
        <Input value={link.href} required={!optional || Boolean(link.label)} onChange={(e) => set({ href: e.target.value })} />
      </Field>
    </div>
  );
}

function BlockFields({ block, onChange }: { block: ContentBlock; onChange: (b: ContentBlock) => void }) {
  switch (block.type) {
    case "hero": {
      const b = block as HeroBlock;
      return (
        <div className="space-y-3">
          <Field label="Heading"><Input required maxLength={200} value={b.heading} onChange={(e) => onChange({ ...b, heading: e.target.value })} /></Field>
          <Field label="Subheading"><Input value={b.subheading ?? ""} onChange={(e) => onChange({ ...b, subheading: opt(e.target.value) })} /></Field>
          <Field label="Image key (optional)" hint="Storage key of an uploaded image, e.g. a product image key">
            <Input value={b.image_key ?? ""} className="font-mono" onChange={(e) => onChange({ ...b, image_key: opt(e.target.value) })} />
          </Field>
          <LinkFields optional value={b.cta} onChange={(cta) => onChange({ ...b, cta })} />
        </div>
      );
    }
    case "text": {
      const b = block as TextBlock;
      return (
        <div className="space-y-3">
          <Field label="Heading (optional)"><Input value={b.heading ?? ""} onChange={(e) => onChange({ ...b, heading: opt(e.target.value) })} /></Field>
          <Field label="Body" hint="Basic HTML is allowed: <p>, <strong>, <em>, <ul>, <a>…">
            <Textarea required rows={5} value={b.body} onChange={(e) => onChange({ ...b, body: e.target.value })} className="font-mono text-xs" />
          </Field>
        </div>
      );
    }
    case "features": {
      const b = block as FeatureListBlock;
      const setItem = (i: number, patch: Partial<FeatureListBlock["items"][number]>) =>
        onChange({ ...b, items: b.items.map((item, j) => (j === i ? { ...item, ...patch } : item)) });
      return (
        <div className="space-y-3">
          <Field label="Heading (optional)"><Input value={b.heading ?? ""} onChange={(e) => onChange({ ...b, heading: opt(e.target.value) })} /></Field>
          {b.items.map((item, i) => (
            <div key={i} className="grid gap-2 rounded-md bg-slate-50 p-3 ring-1 ring-slate-200 sm:grid-cols-[1fr_2fr_auto]">
              <Input required placeholder="Title" value={item.title} onChange={(e) => setItem(i, { title: e.target.value })} aria-label={`Feature ${i + 1} title`} />
              <Input placeholder="Description" value={item.description ?? ""} onChange={(e) => setItem(i, { description: opt(e.target.value) })} aria-label={`Feature ${i + 1} description`} />
              <Button size="sm" variant="ghost" onClick={() => onChange({ ...b, items: b.items.filter((_, j) => j !== i) })} disabled={b.items.length === 1}>Remove</Button>
            </div>
          ))}
          {b.items.length < 12 ? (
            <Button size="sm" onClick={() => onChange({ ...b, items: [...b.items, { title: "", description: null, icon: null }] })}>Add feature</Button>
          ) : null}
        </div>
      );
    }
    case "featured_products": {
      const b = block as FeaturedProductsBlock;
      return (
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr]">
          <Field label="Heading (optional)"><Input value={b.heading ?? ""} onChange={(e) => onChange({ ...b, heading: opt(e.target.value) })} /></Field>
          <Field label="How many" hint="Products marked “featured” on this website">
            <Input type="number" min={1} max={24} value={b.limit ?? 8} onChange={(e) => onChange({ ...b, limit: Number(e.target.value) })} />
          </Field>
        </div>
      );
    }
    case "cta": {
      const b = block as CtaBlock;
      return (
        <div className="space-y-3">
          <Field label="Heading"><Input required maxLength={200} value={b.heading} onChange={(e) => onChange({ ...b, heading: e.target.value })} /></Field>
          <Field label="Text (optional)"><Input value={b.body ?? ""} onChange={(e) => onChange({ ...b, body: opt(e.target.value) })} /></Field>
          <LinkFields value={b.link} onChange={(link) => link && onChange({ ...b, link })} />
        </div>
      );
    }
  }
}

export function BlocksEditor({ blocks, onChange }: { blocks: ContentBlock[]; onChange: (blocks: ContentBlock[]) => void }) {
  const move = (i: number, delta: number) => {
    const next = [...blocks];
    const [item] = next.splice(i, 1);
    next.splice(i + delta, 0, item!);
    onChange(next);
  };
  return (
    <div className="space-y-3">
      {blocks.map((block, i) => (
        <div key={i} className="rounded-lg ring-1 ring-slate-200">
          <div className="flex items-center gap-2 border-b border-slate-100 bg-slate-50 px-3 py-2">
            <span className="text-sm font-medium">{LABELS[block.type]}</span>
            <div className="ml-auto flex gap-1">
              <Button size="sm" variant="ghost" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move block up">▲</Button>
              <Button size="sm" variant="ghost" onClick={() => move(i, 1)} disabled={i === blocks.length - 1} aria-label="Move block down">▼</Button>
              <Button size="sm" variant="ghost" onClick={() => onChange(blocks.filter((_, j) => j !== i))}>Remove</Button>
            </div>
          </div>
          <div className="p-3">
            <BlockFields block={block} onChange={(b) => onChange(blocks.map((x, j) => (j === i ? b : x)))} />
          </div>
        </div>
      ))}
      {blocks.length < 50 ? (
        <Select
          className="w-56"
          value=""
          aria-label="Add a block"
          onChange={(e) => e.target.value && onChange([...blocks, blank(e.target.value as ContentBlock["type"])])}
        >
          <option value="">Add a block…</option>
          {Object.entries(LABELS).map(([type, label]) => (
            <option key={type} value={type}>{label}</option>
          ))}
        </Select>
      ) : null}
    </div>
  );
}
