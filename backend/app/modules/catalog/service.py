"""Admin operations on the catalog and per-site product assignments.

Two kinds of products (`Product.owner_website_id`):

* **Shared** (no owner): one catalog entry reused by any number of websites. An edit is
  published to *every* website the product is assigned to.
* **Exclusive** (owner set): belongs to one website. It is assigned there when created (or
  when its scope changes), it can't be assigned to any other website and it can't be
  unassigned from its owner (hide or delete it instead). Editors of the owner website may
  manage it; shared products need a catalog role.
"""

import uuid
from collections.abc import Collection, Iterable, Mapping, Sequence
from typing import Any

from sqlalchemy import exists, func, or_, select
from sqlalchemy.dialects.postgresql import distinct_on
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.errors import Conflict, NotFound, ValidationFailed
from app.core.media import public_url
from app.core.slugs import slugify
from app.modules.audit.service import diff, snapshot
from app.modules.auth.principal import Principal
from app.modules.catalog.models import (
    Product,
    ProductImage,
    ProductStatus,
    ProductTranslation,
    WebsiteProduct,
)
from app.modules.catalog.schemas import (
    AssignmentIn,
    AssignmentOut,
    BulkAssignOut,
    ProductAssignmentRef,
    ProductCreate,
    ProductListItem,
    ProductOut,
    ProductScope,
    ProductUpdate,
    TranslationIn,
    TranslationOut,
)
from app.modules.context import MutationContext
from app.modules.media import service as media
from app.modules.publishing import impact
from app.modules.websites.models import Website
from app.modules.websites.resolution import SiteRef

PRODUCT_FIELDS = ("sku", "status", "attributes", "owner_website_id")
TRANSLATION_FIELDS = ("name", "slug", "short_description", "description", "specs", "attributes")
ASSIGNMENT_FIELDS = ("position", "is_visible", "is_featured")
POSITION_STEP = 10

# ======================================================================================
# Shared helpers
# ======================================================================================


async def get_product(session: AsyncSession, product_id: uuid.UUID) -> Product:
    product = await session.get(Product, product_id)
    if product is None:
        raise NotFound("Product not found", code="product_not_found")
    return product


async def _get_website(session: AsyncSession, website_id: uuid.UUID) -> Website:
    website = await session.get(Website, website_id)
    if website is None:
        raise NotFound("Website not found", code="website_not_found")
    return website


async def _translations(session: AsyncSession, product_id: uuid.UUID) -> list[ProductTranslation]:
    rows = await session.scalars(
        select(ProductTranslation)
        .where(ProductTranslation.product_id == product_id)
        .order_by(ProductTranslation.locale)
    )
    return list(rows)


async def product_slugs(session: AsyncSession, product_id: uuid.UUID) -> dict[str, str]:
    rows = await session.execute(
        select(ProductTranslation.locale, ProductTranslation.slug).where(
            ProductTranslation.product_id == product_id
        )
    )
    return {loc: slug for loc, slug in rows}


async def _assigned_sites(
    session: AsyncSession, product_id: uuid.UUID
) -> list[tuple[SiteRef, WebsiteProduct]]:
    rows = await session.execute(
        select(Website, WebsiteProduct)
        .join(WebsiteProduct, WebsiteProduct.website_id == Website.id)
        .where(WebsiteProduct.product_id == product_id)
    )
    return [(SiteRef.of(w), wp) for w, wp in rows]


async def _primary_image_urls(
    session: AsyncSession, settings: Settings, product_ids: Collection[uuid.UUID]
) -> dict[uuid.UUID, str | None]:
    if not product_ids:
        return {}
    rows = await session.execute(
        select(ProductImage.product_id, ProductImage.storage_key)
        .where(ProductImage.product_id.in_(list(product_ids)))
        .ext(distinct_on(ProductImage.product_id))
        .order_by(ProductImage.product_id, ProductImage.position, ProductImage.id)
    )
    return {pid: public_url(settings, key) for pid, key in rows}


async def _website_keys(
    session: AsyncSession, website_ids: Collection[uuid.UUID | None]
) -> dict[uuid.UUID, str]:
    ids = [wid for wid in website_ids if wid is not None]
    if not ids:
        return {}
    rows = await session.execute(select(Website.id, Website.key).where(Website.id.in_(ids)))
    return {wid: key for wid, key in rows}


async def mark_product_changed(
    ctx: MutationContext,
    product_id: uuid.UUID,
    slug_versions: Iterable[Mapping[str, str]],
) -> None:
    """Queue regeneration on every site that uses the product (old and new slugs)."""
    slug_versions = list(slug_versions)
    for site, link in await _assigned_sites(ctx.session, product_id):
        change = impact.Change()
        for slugs in slug_versions:
            change.merge(impact.product(site, product_id, slugs, featured=link.is_featured))
        ctx.changed(site.id, change)


async def _check_slug_free(
    session: AsyncSession, product_id: uuid.UUID, locale: str, slug: str
) -> None:
    owner = await session.scalar(
        select(ProductTranslation.product_id).where(
            ProductTranslation.locale == locale,
            ProductTranslation.slug == slug,
            ProductTranslation.product_id != product_id,
        )
    )
    if owner is not None:
        raise Conflict(
            f"Slug {slug!r} is already used by another product in {locale!r}",
            code="slug_taken",
            extra={"locale": locale, "slug": slug},
        )


async def _check_sku_free(session: AsyncSession, sku: str, product_id: uuid.UUID | None) -> None:
    stmt = select(Product.id).where(func.lower(Product.sku) == sku.lower())
    if product_id is not None:
        stmt = stmt.where(Product.id != product_id)
    if await session.scalar(stmt) is not None:
        raise Conflict(f"SKU {sku!r} already exists", code="sku_taken")


def _check_assignable(website: Website, owners: Mapping[uuid.UUID, uuid.UUID | None]) -> None:
    """Exclusive products can only ever be assigned to their own website."""
    foreign = [str(pid) for pid, owner in owners.items() if owner not in (None, website.id)]
    if foreign:
        raise Conflict(
            "Exclusive products of another website can't be assigned here",
            code="product_exclusive",
            extra={"product_ids": foreign},
        )


async def _has_translation(session: AsyncSession, product_id: uuid.UUID, locale: str) -> bool:
    return await session.get(ProductTranslation, (product_id, locale)) is not None


# ======================================================================================
# Products
# ======================================================================================


async def list_products(
    session: AsyncSession,
    settings: Settings,
    principal: Principal,
    *,
    q: str | None,
    status: str | None,
    website_id: uuid.UUID | None,
    scope: ProductScope | None = None,
    owner_website_id: uuid.UUID | None = None,
    assignable_to: uuid.UUID | None = None,
    page: int,
    page_size: int,
) -> tuple[list[ProductListItem], int]:
    """Catalog search. `website_id`: assigned to that site. `assignable_to`: could be added
    to that site (shared, or exclusive to it) and isn't yet."""
    stmt = select(Product, func.count().over().label("total"))
    if (readable := principal.readable_site_ids) is not None:
        # Other websites' exclusive products are not the caller's business.
        stmt = stmt.where(
            or_(Product.owner_website_id.is_(None), Product.owner_website_id.in_(list(readable)))
        )
    if q:
        pattern = f"%{q.strip().replace('%', r'\%').replace('_', r'\_')}%"
        stmt = stmt.where(
            or_(
                Product.sku.ilike(pattern),
                exists().where(
                    ProductTranslation.product_id == Product.id,
                    ProductTranslation.name.ilike(pattern),
                ),
            )
        )
    if status:
        stmt = stmt.where(Product.status == ProductStatus(status))
    if website_id:
        stmt = stmt.where(
            exists().where(
                WebsiteProduct.product_id == Product.id, WebsiteProduct.website_id == website_id
            )
        )
    if scope == "shared":
        stmt = stmt.where(Product.owner_website_id.is_(None))
    elif scope == "exclusive":
        stmt = stmt.where(Product.owner_website_id.is_not(None))
    if owner_website_id:
        stmt = stmt.where(Product.owner_website_id == owner_website_id)
    if assignable_to:
        stmt = stmt.where(
            or_(Product.owner_website_id.is_(None), Product.owner_website_id == assignable_to),
            ~exists().where(
                WebsiteProduct.product_id == Product.id,
                WebsiteProduct.website_id == assignable_to,
            ),
        )
    rows = (
        await session.execute(
            stmt.order_by(Product.sku).limit(page_size).offset((page - 1) * page_size)
        )
    ).all()
    products = [r[0] for r in rows]
    total = rows[0].total if rows else 0
    ids = [p.id for p in products]
    names: dict[uuid.UUID, dict[str, str]] = {pid: {} for pid in ids}
    sites: dict[uuid.UUID, list[str]] = {pid: [] for pid in ids}
    if ids:
        for pid, loc, name in await session.execute(
            select(
                ProductTranslation.product_id, ProductTranslation.locale, ProductTranslation.name
            )
            .where(ProductTranslation.product_id.in_(ids))
            .order_by(ProductTranslation.locale)
        ):
            names[pid][loc] = name
        links = (
            select(WebsiteProduct.product_id, Website.key)
            .join(Website, Website.id == WebsiteProduct.website_id)
            .where(WebsiteProduct.product_id.in_(ids))
            .order_by(Website.key)
        )
        if readable is not None:
            links = links.where(Website.id.in_(list(readable)))
        for pid, key in await session.execute(links):
            sites[pid].append(key)
    owner_keys = await _website_keys(session, {p.owner_website_id for p in products})
    images = await _primary_image_urls(session, settings, ids)
    items = [
        ProductListItem(
            id=p.id,
            sku=p.sku,
            status=p.status.value,
            names=names[p.id],
            owner_website_id=p.owner_website_id,
            owner_website_key=owner_keys.get(p.owner_website_id) if p.owner_website_id else None,
            image_url=images.get(p.id),
            website_keys=sites[p.id],
            updated_at=p.updated_at,
        )
        for p in products
    ]
    return items, total


async def product_out(session: AsyncSession, product: Product) -> ProductOut:
    translations = await _translations(session, product.id)
    links = await session.execute(
        select(WebsiteProduct, Website.key)
        .join(Website, Website.id == WebsiteProduct.website_id)
        .where(WebsiteProduct.product_id == product.id)
        .order_by(Website.key)
    )
    owner_keys = await _website_keys(session, [product.owner_website_id])
    return ProductOut(
        id=product.id,
        sku=product.sku,
        status=product.status.value,
        attributes=product.attributes,
        owner_website_id=product.owner_website_id,
        owner_website_key=(
            owner_keys.get(product.owner_website_id) if product.owner_website_id else None
        ),
        created_at=product.created_at,
        updated_at=product.updated_at,
        translations=[TranslationOut.model_validate(t) for t in translations],
        websites=[
            ProductAssignmentRef(
                website_id=wp.website_id,
                website_key=key,
                position=wp.position,
                is_visible=wp.is_visible,
                is_featured=wp.is_featured,
            )
            for wp, key in links
        ],
    )


def _translation_values(data: TranslationIn) -> dict[str, Any]:
    values = data.model_dump()
    values["slug"] = data.slug or slugify(data.name)
    return values


async def _assign_to_owner(ctx: MutationContext, website: Website, product: Product) -> None:
    """Exclusive products always live on their website: visible once they have a
    translation in its default locale, hidden until then."""
    if await ctx.session.get(WebsiteProduct, (website.id, product.id)) is not None:
        return
    visible = await _has_translation(ctx.session, product.id, website.default_locale)
    link = WebsiteProduct(
        website_id=website.id,
        product_id=product.id,
        position=await _next_position(ctx.session, website.id),
        is_visible=visible,
        is_featured=False,
    )
    ctx.session.add(link)
    await ctx.session.flush()
    ctx.audit(
        "assignment.create",
        "website_product",
        f"{website.id}:{product.id}",
        website_id=website.id,
        diff=diff(None, snapshot(link, ASSIGNMENT_FIELDS)),
    )
    ctx.changed(
        website.id,
        impact.product(
            SiteRef.of(website),
            product.id,
            await product_slugs(ctx.session, product.id),
            featured=False,
        ),
    )


async def create_product(ctx: MutationContext, data: ProductCreate) -> Product:
    ctx.principal.require_product_write(data.owner_website_id)
    owner = (
        await _get_website(ctx.session, data.owner_website_id) if data.owner_website_id else None
    )
    await _check_sku_free(ctx.session, data.sku, None)
    product = Product(
        sku=data.sku, attributes=data.attributes, owner_website_id=data.owner_website_id
    )
    ctx.session.add(product)
    await ctx.session.flush()
    for locale, tr in data.translations.items():
        values = _translation_values(tr)
        await _check_slug_free(ctx.session, product.id, locale, values["slug"])
        ctx.session.add(ProductTranslation(product_id=product.id, locale=locale, **values))
    await ctx.session.flush()
    await ctx.session.refresh(product)
    ctx.audit(
        "product.create",
        "product",
        product.id,
        website_id=data.owner_website_id,
        diff=diff(
            None, {**snapshot(product, PRODUCT_FIELDS), "locales": sorted(data.translations)}
        ),
    )
    if owner is not None:
        await _assign_to_owner(ctx, owner, product)
    return product  # a shared product isn't on any site yet → nothing to publish


async def _change_scope(ctx: MutationContext, product: Product, owner_id: uuid.UUID | None) -> None:
    """Shared ↔ exclusive. Becoming exclusive requires that no other website uses it."""
    ctx.principal.require_catalog_write()
    if owner_id is None:
        product.owner_website_id = None  # its current assignments simply stay
        return
    website = await _get_website(ctx.session, owner_id)
    elsewhere = await ctx.session.scalars(
        select(Website.key)
        .join(WebsiteProduct, WebsiteProduct.website_id == Website.id)
        .where(WebsiteProduct.product_id == product.id, WebsiteProduct.website_id != owner_id)
        .order_by(Website.key)
    )
    if keys := list(elsewhere):
        raise Conflict(
            "The product is used by other websites; remove it there first",
            code="product_assigned_elsewhere",
            extra={"websites": keys},
        )
    product.owner_website_id = owner_id
    await ctx.session.flush()
    await _assign_to_owner(ctx, website, product)


async def update_product(ctx: MutationContext, product: Product, data: ProductUpdate) -> Product:
    ctx.principal.require_product_write(product.owner_website_id)
    # Serialize against concurrent assignments while the scope may change.
    await ctx.session.refresh(product, with_for_update=True)
    before = snapshot(product, PRODUCT_FIELDS)
    values = data.model_dump(exclude_unset=True)
    scope_set = "owner_website_id" in values
    new_owner = values.pop("owner_website_id", None)
    for key, value in values.items():
        if value is None:
            raise ValidationFailed(f"`{key}` cannot be null")
    if "sku" in values and values["sku"] != product.sku:
        await _check_sku_free(ctx.session, values["sku"], product.id)
    if "status" in values:
        values["status"] = ProductStatus(values["status"])
    for key, value in values.items():
        setattr(product, key, value)
    if scope_set and new_owner != product.owner_website_id:
        await _change_scope(ctx, product, new_owner)
    product.updated_at = func.now()
    await ctx.session.flush()
    await ctx.session.refresh(product)
    changes = diff(before, snapshot(product, PRODUCT_FIELDS))
    if changes:
        ctx.audit("product.update", "product", product.id, diff=changes)
        await mark_product_changed(ctx, product.id, [await product_slugs(ctx.session, product.id)])
    return product


async def archive_product(ctx: MutationContext, product: Product) -> Product:
    return await update_product(ctx, product, ProductUpdate(status="archived"))


async def delete_product(ctx: MutationContext, product: Product) -> None:
    """Deletes the product with its translations, images and SEO overrides. Refused while
    a website other than its owner still uses it (remove it there, or archive instead)."""
    ctx.principal.require_product_write(product.owner_website_id)
    await ctx.session.refresh(product, with_for_update=True)
    links = await _assigned_sites(ctx.session, product.id)
    blocking = sorted(site.key for site, _ in links if site.id != product.owner_website_id)
    if blocking:
        raise Conflict(
            "The product is used by these websites; remove it there first",
            code="product_in_use",
            extra={"websites": blocking},
        )
    slugs = await product_slugs(ctx.session, product.id)
    for site, link in links:  # at most the owner's own assignment
        ctx.changed(site.id, impact.product(site, product.id, slugs, featured=link.is_featured))
        await ctx.session.delete(link)
    image_keys = await ctx.session.scalars(
        select(ProductImage.storage_key).where(ProductImage.product_id == product.id)
    )
    # Cached pages may still show the images: the GC sweep deletes them later.
    await media.retire(ctx.session, list(image_keys), ctx.settings)
    ctx.audit(
        "product.delete",
        "product",
        product.id,
        website_id=product.owner_website_id,
        diff=diff({**snapshot(product, PRODUCT_FIELDS), "slugs": slugs}, None),
    )
    await ctx.session.flush()
    await ctx.session.delete(product)  # translations, images, SEO rows: ON DELETE CASCADE
    await ctx.session.flush()


# ======================================================================================
# Translations
# ======================================================================================


async def list_translations(session: AsyncSession, product: Product) -> list[ProductTranslation]:
    return await _translations(session, product.id)


async def put_translation(
    ctx: MutationContext, product: Product, locale: str, data: TranslationIn
) -> tuple[ProductTranslation, bool]:
    ctx.principal.require_product_write(product.owner_website_id)
    values = _translation_values(data)
    await _check_slug_free(ctx.session, product.id, locale, values["slug"])
    slugs_before = await product_slugs(ctx.session, product.id)
    tr = await ctx.session.get(ProductTranslation, (product.id, locale))
    created = tr is None
    before = None if tr is None else snapshot(tr, TRANSLATION_FIELDS)
    if tr is None:
        tr = ProductTranslation(product_id=product.id, locale=locale)
        ctx.session.add(tr)
    for key, value in values.items():
        setattr(tr, key, value)
    if not created:
        tr.updated_at = func.now()
    await ctx.session.flush()
    await ctx.session.refresh(tr)
    changes = diff(before, snapshot(tr, TRANSLATION_FIELDS))
    if changes:
        ctx.audit(
            "translation.create" if created else "translation.update",
            "product_translation",
            f"{product.id}:{locale}",
            diff=changes,
        )
        await mark_product_changed(
            ctx, product.id, [slugs_before, await product_slugs(ctx.session, product.id)]
        )
    return tr, created


async def delete_translation(ctx: MutationContext, product: Product, locale: str) -> None:
    """Refused while a website shows the product with `locale` as its default locale
    (the product would become untranslated there)."""
    ctx.principal.require_product_write(product.owner_website_id)
    tr = await ctx.session.get(ProductTranslation, (product.id, locale))
    if tr is None:
        raise NotFound(f"No {locale!r} translation", code="translation_not_found")
    blocking = await ctx.session.scalars(
        select(Website.key)
        .join(WebsiteProduct, WebsiteProduct.website_id == Website.id)
        .where(
            WebsiteProduct.product_id == product.id,
            WebsiteProduct.is_visible.is_(True),
            Website.default_locale == locale,
        )
        .order_by(Website.key)
    )
    if keys := list(blocking):
        raise Conflict(
            f"The product is visible on websites whose default locale is {locale!r}",
            code="translation_required",
            extra={"websites": keys},
        )
    slugs_before = await product_slugs(ctx.session, product.id)
    ctx.audit(
        "translation.delete",
        "product_translation",
        f"{product.id}:{locale}",
        diff=diff(snapshot(tr, TRANSLATION_FIELDS), None),
    )
    await ctx.session.delete(tr)
    await ctx.session.flush()
    await mark_product_changed(ctx, product.id, [slugs_before])


# ======================================================================================
# Site assignments
# ======================================================================================


async def list_assignments(
    session: AsyncSession, settings: Settings, website: Website
) -> list[AssignmentOut]:
    rows = (
        await session.execute(
            select(WebsiteProduct, Product, ProductTranslation.name)
            .join(Product, Product.id == WebsiteProduct.product_id)
            .outerjoin(
                ProductTranslation,
                (ProductTranslation.product_id == Product.id)
                & (ProductTranslation.locale == website.default_locale),
            )
            .where(WebsiteProduct.website_id == website.id)
            .order_by(WebsiteProduct.position, WebsiteProduct.product_id)
        )
    ).all()
    ids = [p.id for _, p, _ in rows]
    translated: dict[uuid.UUID, set[str]] = {pid: set() for pid in ids}
    if ids:
        for pid, loc in await session.execute(
            select(ProductTranslation.product_id, ProductTranslation.locale).where(
                ProductTranslation.product_id.in_(ids)
            )
        ):
            translated[pid].add(loc)
    images = await _primary_image_urls(session, settings, ids)
    return [
        AssignmentOut(
            product_id=p.id,
            sku=p.sku,
            status=p.status.value,
            name=name,
            has_default_translation=name is not None,
            is_exclusive=p.owner_website_id == website.id,
            missing_locales=[loc for loc in website.locales if loc not in translated[p.id]],
            image_url=images.get(p.id),
            position=wp.position,
            is_visible=wp.is_visible,
            is_featured=wp.is_featured,
        )
        for wp, p, name in rows
    ]


async def _require_default_translation(
    session: AsyncSession, website: Website, product_ids: Sequence[uuid.UUID]
) -> None:
    translated = set(
        await session.scalars(
            select(ProductTranslation.product_id).where(
                ProductTranslation.product_id.in_(list(product_ids)),
                ProductTranslation.locale == website.default_locale,
            )
        )
    )
    missing = [pid for pid in product_ids if pid not in translated]
    if missing:
        raise ValidationFailed(
            f"Products need a {website.default_locale!r} translation to be visible on this site",
            code="default_translation_missing",
            extra={"product_ids": [str(pid) for pid in missing]},
        )


async def _next_position(session: AsyncSession, website_id: uuid.UUID) -> int:
    current = await session.scalar(
        select(func.max(WebsiteProduct.position)).where(WebsiteProduct.website_id == website_id)
    )
    return (current or 0) + POSITION_STEP


async def put_assignment(
    ctx: MutationContext, website: Website, product: Product, data: AssignmentIn
) -> tuple[WebsiteProduct, bool]:
    ctx.principal.require_site_edit(website.id)
    # Share lock: the product's scope can't change until this assignment commits.
    await ctx.session.refresh(product, with_for_update={"read": True})
    _check_assignable(website, {product.id: product.owner_website_id})
    link = await ctx.session.get(WebsiteProduct, (website.id, product.id))
    created = link is None
    before = None if link is None else snapshot(link, ASSIGNMENT_FIELDS)
    was_featured = bool(link and link.is_featured)
    if link is None:
        link = WebsiteProduct(
            website_id=website.id,
            product_id=product.id,
            position=await _next_position(ctx.session, website.id),
            is_visible=True,
            is_featured=False,
        )
        ctx.session.add(link)
    for key, value in data.model_dump(exclude_unset=True).items():
        if value is None:
            raise ValidationFailed(f"`{key}` cannot be null")
        setattr(link, key, value)
    if link.is_visible:
        await _require_default_translation(ctx.session, website, [product.id])
    await ctx.session.flush()
    await ctx.session.refresh(link)
    changes = diff(before, snapshot(link, ASSIGNMENT_FIELDS))
    if changes:
        ctx.audit(
            "assignment.create" if created else "assignment.update",
            "website_product",
            f"{website.id}:{product.id}",
            website_id=website.id,
            diff=changes,
        )
        ctx.changed(
            website.id,
            impact.product(
                SiteRef.of(website),
                product.id,
                await product_slugs(ctx.session, product.id),
                featured=was_featured or link.is_featured,
            ),
        )
    return link, created


async def delete_assignment(ctx: MutationContext, website: Website, product: Product) -> None:
    ctx.principal.require_site_edit(website.id)
    link = await ctx.session.get(WebsiteProduct, (website.id, product.id))
    if link is None:
        raise NotFound("Product is not assigned to this website", code="product_not_assigned")
    if product.owner_website_id == website.id:
        raise Conflict(
            "Exclusive products stay on their website: hide or delete the product instead",
            code="exclusive_product_assignment",
        )
    ctx.audit(
        "assignment.delete",
        "website_product",
        f"{website.id}:{product.id}",
        website_id=website.id,
        diff=diff(snapshot(link, ASSIGNMENT_FIELDS), None),
    )
    ctx.changed(
        website.id,
        impact.product(
            SiteRef.of(website),
            product.id,
            await product_slugs(ctx.session, product.id),
            featured=link.is_featured,
        ),
    )
    await ctx.session.delete(link)
    await ctx.session.flush()


async def reorder(ctx: MutationContext, website: Website, product_ids: Sequence[uuid.UUID]) -> None:
    """Set positions 10, 20, … in the given order. Products not listed keep their current
    positions, so send the complete list for a full reorder."""
    ctx.principal.require_site_edit(website.id)
    if len(set(product_ids)) != len(product_ids):
        raise ValidationFailed("product_ids must be unique")
    links = {
        link.product_id: link
        for link in await ctx.session.scalars(
            select(WebsiteProduct).where(
                WebsiteProduct.website_id == website.id,
                WebsiteProduct.product_id.in_(list(product_ids)),
            )
        )
    }
    missing = [str(pid) for pid in product_ids if pid not in links]
    if missing:
        raise ValidationFailed(
            "Some products are not assigned to this website",
            code="product_not_assigned",
            extra={"product_ids": missing},
        )
    for index, pid in enumerate(product_ids, start=1):
        links[pid].position = index * POSITION_STEP
    await ctx.session.flush()
    ctx.audit(
        "assignment.reorder",
        "website",
        website.id,
        website_id=website.id,
        diff={"order": [None, [str(pid) for pid in product_ids]]},
    )
    site = SiteRef.of(website)
    ctx.changed(
        website.id, impact.listing(site, site.locales).merge(impact.home(site, site.locales))
    )


async def bulk_assign(
    ctx: MutationContext, website: Website, product_ids: Sequence[uuid.UUID], *, is_visible: bool
) -> BulkAssignOut:
    ctx.principal.require_site_edit(website.id)
    unique_ids = list(dict.fromkeys(product_ids))
    owners: dict[uuid.UUID, uuid.UUID | None] = {
        pid: owner
        for pid, owner in await ctx.session.execute(
            select(Product.id, Product.owner_website_id)
            .where(Product.id.in_(unique_ids))
            .with_for_update(read=True)
        )
    }
    if unknown := [str(pid) for pid in unique_ids if pid not in owners]:
        raise NotFound("Unknown products", code="product_not_found", extra={"product_ids": unknown})
    _check_assignable(website, owners)
    already = set(
        await ctx.session.scalars(
            select(WebsiteProduct.product_id).where(
                WebsiteProduct.website_id == website.id,
                WebsiteProduct.product_id.in_(unique_ids),
            )
        )
    )
    new_ids = [pid for pid in unique_ids if pid not in already]
    if new_ids:
        if is_visible:
            await _require_default_translation(ctx.session, website, new_ids)
        position = await _next_position(ctx.session, website.id)
        ctx.session.add_all(
            WebsiteProduct(
                website_id=website.id,
                product_id=pid,
                position=position + i * POSITION_STEP,
                is_visible=is_visible,
            )
            for i, pid in enumerate(new_ids)
        )
        await ctx.session.flush()
        ctx.audit(
            "assignment.bulk_create",
            "website",
            website.id,
            website_id=website.id,
            diff={"product_ids": [None, [str(pid) for pid in new_ids]], "is_visible": is_visible},
        )
        site = SiteRef.of(website)
        change = impact.listing(site, site.locales)
        slugs: dict[uuid.UUID, dict[str, str]] = {pid: {} for pid in new_ids}
        for pid, loc, slug in await ctx.session.execute(
            select(
                ProductTranslation.product_id, ProductTranslation.locale, ProductTranslation.slug
            ).where(ProductTranslation.product_id.in_(new_ids))
        ):
            slugs[pid][loc] = slug
        for pid in new_ids:
            change.merge(impact.product(site, pid, slugs[pid], featured=False))
        ctx.changed(website.id, change)
    return BulkAssignOut(
        assigned=new_ids, already_assigned=[pid for pid in unique_ids if pid in already]
    )
