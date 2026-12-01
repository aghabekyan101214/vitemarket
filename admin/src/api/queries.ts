/** Query keys and read hooks. Mutations live next to the UI that triggers them. */
import { useQuery, type QueryClient } from "@tanstack/react-query";
import { api, unwrap } from "./client";
import type { Website } from "./types";

export interface ProductFilters {
  q?: string;
  status?: "active" | "archived";
  website_id?: string;
  scope?: "shared" | "exclusive";
  owner_website_id?: string;
  assignable_to?: string;
  page?: number;
  page_size?: number;
}

export const qk = {
  me: ["me"] as const,
  websites: ["websites"] as const,
  website: (id: string) => ["websites", id] as const,
  domains: (id: string) => ["websites", id, "domains"] as const,
  assignments: (id: string) => ["websites", id, "products"] as const,
  jobs: (id: string) => ["websites", id, "jobs"] as const,
  theme: (id: string) => ["websites", id, "theme"] as const,
  contentList: (id: string) => ["websites", id, "content"] as const,
  content: (id: string, page: string, locale: string) => ["websites", id, "content", page, locale] as const,
  products: ["products"] as const,
  productList: (filters: ProductFilters) => ["products", "list", filters] as const,
  product: (id: string) => ["products", id] as const,
  images: (id: string) => ["products", id, "images"] as const,
  users: ["users"] as const,
  audit: (filters: object) => ["audit", filters] as const,
};

/** After a catalog change: product lists, product pages and website stats/assignments. */
export function invalidateCatalog(qc: QueryClient): Promise<unknown> {
  return Promise.all([
    qc.invalidateQueries({ queryKey: qk.products }),
    qc.invalidateQueries({ queryKey: qk.websites }),
  ]);
}

/** Auto-publishing sites catch up within seconds: poll until the "unpublished" badge clears. */
function publishing(website: Website): boolean {
  return website.auto_publish && website.has_unpublished_changes;
}

export function useWebsites() {
  return useQuery({
    queryKey: qk.websites,
    queryFn: () => unwrap(api.GET("/admin/v1/websites")),
    refetchInterval: (query) => (query.state.data?.some(publishing) ? 5_000 : false),
  });
}

export function useWebsite(id: string) {
  return useQuery({
    queryKey: qk.website(id),
    queryFn: () => unwrap(api.GET("/admin/v1/websites/{website_id}", { params: { path: { website_id: id } } })),
    refetchInterval: (query) => (query.state.data && publishing(query.state.data) ? 5_000 : false),
  });
}

export function useDomains(id: string) {
  return useQuery({
    queryKey: qk.domains(id),
    queryFn: () =>
      unwrap(api.GET("/admin/v1/websites/{website_id}/domains", { params: { path: { website_id: id } } })),
  });
}

export function useAssignments(id: string) {
  return useQuery({
    queryKey: qk.assignments(id),
    queryFn: () =>
      unwrap(api.GET("/admin/v1/websites/{website_id}/products", { params: { path: { website_id: id } } })),
  });
}

export function usePublishJobs(id: string) {
  return useQuery({
    queryKey: qk.jobs(id),
    queryFn: () =>
      unwrap(
        api.GET("/admin/v1/websites/{website_id}/publish-jobs", {
          params: { path: { website_id: id }, query: { limit: 10 } },
        }),
      ),
  });
}

export function useProducts(filters: ProductFilters, enabled = true) {
  return useQuery({
    queryKey: qk.productList(filters),
    queryFn: () => unwrap(api.GET("/admin/v1/products", { params: { query: filters } })),
    enabled,
    placeholderData: (previous) => previous,
  });
}

export function useProduct(id: string) {
  return useQuery({
    queryKey: qk.product(id),
    queryFn: () => unwrap(api.GET("/admin/v1/products/{product_id}", { params: { path: { product_id: id } } })),
  });
}

export function useImages(id: string) {
  return useQuery({
    queryKey: qk.images(id),
    queryFn: () =>
      unwrap(api.GET("/admin/v1/products/{product_id}/images", { params: { path: { product_id: id } } })),
  });
}

export function useUsers(enabled = true) {
  return useQuery({ queryKey: qk.users, queryFn: () => unwrap(api.GET("/admin/v1/users")), enabled });
}
