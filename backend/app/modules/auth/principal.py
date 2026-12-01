"""The authenticated admin and what they may do.

Role matrix (PLAN.md §5):

| capability                        | admin | catalog_manager | site_editor        |
|-----------------------------------|-------|-----------------|--------------------|
| read websites / site data         | all   | all             | granted sites      |
| edit site content/SEO/theme/
  domains/assignments/publish       | all   | -               | granted sites      |
| create/enable/disable websites,
  verify domains                    | yes   | -               | -                  |
| shared products: translations,
  images, scope (write)             | yes   | yes             | -                  |
| exclusive products of a site
  (write)                           | yes   | yes             | granted sites      |
| products (read)                   | yes   | yes             | shared + exclusive
                                    |       |                 | of granted sites   |
| users, audit log                  | yes   | -               | -                  |
"""

import uuid
from dataclasses import dataclass

from app.core.errors import Forbidden
from app.modules.auth.models import AdminRole


@dataclass(frozen=True, slots=True)
class Principal:
    id: uuid.UUID
    email: str
    role: AdminRole
    website_ids: frozenset[uuid.UUID]  # grants (only meaningful for site_editor)

    @property
    def is_admin(self) -> bool:
        return self.role is AdminRole.ADMIN

    @property
    def readable_site_ids(self) -> frozenset[uuid.UUID] | None:
        """None = every site."""
        return self.website_ids if self.role is AdminRole.SITE_EDITOR else None

    def can_read_site(self, website_id: uuid.UUID) -> bool:
        return self.role is not AdminRole.SITE_EDITOR or website_id in self.website_ids

    def can_edit_site(self, website_id: uuid.UUID) -> bool:
        if self.role is AdminRole.ADMIN:
            return True
        return self.role is AdminRole.SITE_EDITOR and website_id in self.website_ids

    @property
    def can_write_catalog(self) -> bool:
        return self.role in (AdminRole.ADMIN, AdminRole.CATALOG_MANAGER)

    def can_read_product(self, owner_website_id: uuid.UUID | None) -> bool:
        """Shared products are readable by everyone (to assign them); exclusive products
        only by those who can read the owning website."""
        return owner_website_id is None or self.can_read_site(owner_website_id)

    def can_write_product(self, owner_website_id: uuid.UUID | None) -> bool:
        """Shared products: catalog roles. Exclusive products: also the owner's editors."""
        if self.can_write_catalog:
            return True
        return owner_website_id is not None and self.can_edit_site(owner_website_id)

    # --- guards (raise 403) -----------------------------------------------------------

    def require_admin(self) -> None:
        if not self.is_admin:
            raise Forbidden("Requires the admin role", code="role_required")

    def require_catalog_write(self) -> None:
        if not self.can_write_catalog:
            raise Forbidden("Requires the admin or catalog_manager role", code="role_required")

    def require_product_read(self, owner_website_id: uuid.UUID | None) -> None:
        if not self.can_read_product(owner_website_id):
            raise Forbidden("No access to this product", code="site_access_denied")

    def require_product_write(self, owner_website_id: uuid.UUID | None) -> None:
        if owner_website_id is None:
            self.require_catalog_write()
        elif not self.can_write_product(owner_website_id):
            raise Forbidden(
                "Not allowed to edit this website's products", code="site_access_denied"
            )

    def require_site_read(self, website_id: uuid.UUID) -> None:
        if not self.can_read_site(website_id):
            raise Forbidden("No access to this website", code="site_access_denied")

    def require_site_edit(self, website_id: uuid.UUID) -> None:
        if not self.can_edit_site(website_id):
            raise Forbidden("Not allowed to edit this website", code="site_access_denied")
