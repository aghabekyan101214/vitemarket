/** Mirrors the backend role matrix (modules/auth/principal.py) to hide actions that would 403. */
import type { Me } from "@/api/types";

export interface Permissions {
  isAdmin: boolean;
  writeCatalog: boolean;
  canEditSite(websiteId: string): boolean;
  canWriteProduct(ownerWebsiteId: string | null): boolean;
}

export function permissionsFor(me: Me): Permissions {
  const isAdmin = me.role === "admin";
  const writeCatalog = isAdmin || me.role === "catalog_manager";
  const canEditSite = (websiteId: string) =>
    isAdmin || (me.role === "site_editor" && me.website_ids.includes(websiteId));
  return {
    isAdmin,
    writeCatalog,
    canEditSite,
    canWriteProduct: (owner) => writeCatalog || (owner !== null && canEditSite(owner)),
  };
}
