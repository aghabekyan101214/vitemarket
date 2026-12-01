const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export function formatDateTime(value: string | null | undefined): string {
  return value ? dateTime.format(new Date(value)) : "—";
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const STOREFRONT_TEMPLATE = import.meta.env.VITE_STOREFRONT_URL_TEMPLATE || "https://{host}";

/** Public URL of a website host, e.g. for "Open site" links. */
export function storefrontUrl(host: string, path = ""): string {
  return STOREFRONT_TEMPLATE.replace("{host}", host) + path;
}
