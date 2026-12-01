"""Website-exclusive products, localized specs and per-website stats."""

import json
import uuid

import httpx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import DeletedMedia, Product
from tests.admin.conftest import PUBLIC, Client, ok, pending_jobs
from tests.images import make_image

DE_PUBLIC = f"{PUBLIC}/sites/nordic-home-de"
FR_PUBLIC = f"{PUBLIC}/sites/nordic-home-fr"

SPECS_DE = [
    {"name": "Material", "value": "Zirbe"},
    {"name": "Breite", "value": "120 cm"},
    {"name": "Aufbau", "value": "Ohne Werkzeug"},
]


async def _pid(session: AsyncSession, sku: str) -> str:
    pid = await session.scalar(select(Product.id).where(Product.sku == sku))
    assert pid is not None
    return str(pid)


def _exclusive(sku: str, owner: uuid.UUID, **translations: dict[str, object]) -> dict[str, object]:
    return {"sku": sku, "owner_website_id": str(owner), "translations": translations}


async def _upload(client: httpx.AsyncClient, pid: str) -> httpx.Response:
    return await client.post(
        f"/products/{pid}/images",
        files={"file": ("photo.png", make_image("PNG"), "image/png")},
        data={"alt": json.dumps({"de": "Bank"})},
    )


async def test_seeded_scopes(admin: httpx.AsyncClient, site_ids: dict[str, uuid.UUID]) -> None:
    exclusive = await ok(await admin.get("/products?scope=exclusive"))
    owners = {p["sku"]: p["owner_website_key"] for p in exclusive["items"]}
    assert owners == {"NH-TABLE-ASH": "nordic-home-de", "NH-VASE-CERAMIC": "nordic-home-fr"}
    shared = await ok(await admin.get("/products?scope=shared&page_size=100"))
    assert shared["total"] == 8
    assert all(p["owner_website_id"] is None for p in shared["items"])
    lamp = next(p for p in shared["items"] if p["sku"] == "NH-LAMP-LINEN")
    assert lamp["website_keys"] == ["nordic-home-de", "nordic-home-fr"]

    owned = await ok(await admin.get(f"/products?owner_website_id={site_ids['fr']}"))
    assert [p["sku"] for p in owned["items"]] == ["NH-VASE-CERAMIC"]


async def test_exclusive_product_lives_only_on_its_website(
    admin: httpx.AsyncClient, site_ids: dict[str, uuid.UUID], db_session: AsyncSession
) -> None:
    de, fr = site_ids["de"], site_ids["fr"]
    created = await ok(
        await admin.post(
            "/products",
            json=_exclusive(
                "AT-SAUNA-BENCH",
                de,
                de={"name": "Saunabank aus Zirbe", "specs": SPECS_DE},
                fr={"name": "Banc de sauna en pin cembro"},
            ),
        ),
        201,
    )
    pid = created["id"]
    assert (created["owner_website_id"], created["owner_website_key"]) == (
        str(de),
        "nordic-home-de",
    )
    # Assigned to its website at once, visible (it has the default-locale translation).
    [link] = created["websites"]
    assert (link["website_key"], link["is_visible"], link["is_featured"]) == (
        "nordic-home-de",
        True,
        False,
    )
    assert set(await pending_jobs(db_session)) == {de}

    detail = await ok(await admin.get(f"{DE_PUBLIC}/products/saunabank-aus-zirbe"))
    assert detail["specs"] == SPECS_DE  # order preserved
    # Never on the other website, even though a French translation exists.
    r = await admin.get(f"{FR_PUBLIC}/products/banc-de-sauna-en-pin-cembro")
    assert r.status_code == 404

    for request in (
        admin.put(f"/websites/{fr}/products/{pid}", json={"is_visible": False}),
        admin.post(f"/websites/{fr}/products/bulk-assign", json={"product_ids": [pid]}),
    ):
        r = await request
        assert (r.status_code, r.json()["code"]) == (409, "product_exclusive")
        assert r.json()["product_ids"] == [pid]

    # The FR picker doesn't offer it; DE's doesn't either (already assigned).
    for site in (fr, de):
        offer = await ok(await admin.get(f"/products?assignable_to={site}&page_size=100"))
        assert pid not in {p["id"] for p in offer["items"]}
    fr_offer = await ok(await admin.get(f"/products?assignable_to={fr}&page_size=100"))
    assert {p["sku"] for p in fr_offer["items"]} == {"NH-CHAIR-OAK"}  # the only shared one left

    # It can't be taken off its website, only hidden or deleted.
    r = await admin.delete(f"/websites/{de}/products/{pid}")
    assert (r.status_code, r.json()["code"]) == (409, "exclusive_product_assignment")
    hidden = await ok(await admin.put(f"/websites/{de}/products/{pid}", json={"is_visible": False}))
    assert (hidden["is_exclusive"], hidden["is_visible"]) == (True, False)


async def test_exclusive_product_without_default_translation_starts_hidden(
    admin: httpx.AsyncClient, site_ids: dict[str, uuid.UUID]
) -> None:
    de = site_ids["de"]
    created = await ok(
        await admin.post(
            "/products", json=_exclusive("EN-ONLY", de, en={"name": "English only bench"})
        ),
        201,
    )
    rows = {a["sku"]: a for a in await ok(await admin.get(f"/websites/{de}/products"))}
    row = rows["EN-ONLY"]
    assert (row["is_visible"], row["has_default_translation"]) == (False, False)
    assert row["missing_locales"] == ["de"]
    assert row["position"] == 90  # appended after the 8 seeded products
    assert rows["NH-TABLE-ASH"]["is_exclusive"]
    assert not rows["NH-LAMP-LINEN"]["is_exclusive"]

    await ok(
        await admin.put(f"/products/{created['id']}/translations/de", json={"name": "Bank"}), 201
    )
    shown = await ok(
        await admin.put(f"/websites/{de}/products/{created['id']}", json={"is_visible": True})
    )
    assert (shown["is_visible"], shown["missing_locales"]) == (True, [])


async def test_site_editor_manages_exclusive_products_of_granted_sites(
    as_role: Client, site_ids: dict[str, uuid.UUID], db_session: AsyncSession
) -> None:
    editor = as_role("site_editor")  # granted nordic-home-de only
    de, fr = site_ids["de"], site_ids["fr"]

    created = await ok(
        await editor.post("/products", json=_exclusive("DE-ONLY", de, de={"name": "Nur hier"})),
        201,
    )
    pid = created["id"]
    for body in (_exclusive("FR-ONLY", fr, fr={"name": "x"}), {"sku": "SHARED-1"}):
        assert (await editor.post("/products", json=body)).status_code == 403

    await ok(
        await editor.put(
            f"/products/{pid}/translations/de", json={"name": "Nur hier", "specs": SPECS_DE}
        )
    )
    image = await ok(await _upload(editor, pid), 201)
    await ok(await editor.patch(f"/images/{image['id']}", json={"alt": {"de": "Holzbank"}}))
    await ok(await editor.patch(f"/products/{pid}", json={"attributes": {"wood": "pine"}}))

    # Shared products and other websites' products stay off limits.
    lamp = await _pid(db_session, "NH-LAMP-LINEN")
    vase = await _pid(db_session, "NH-VASE-CERAMIC")  # exclusive to FR
    assert (
        await editor.put(f"/products/{lamp}/translations/de", json={"name": "x"})
    ).status_code == 403
    assert (await _upload(editor, lamp)).status_code == 403
    assert (await editor.get(f"/products/{vase}")).status_code == 403
    assert (await editor.get(f"/products/{vase}/images")).status_code == 403
    visible = await ok(await editor.get("/products?page_size=100"))
    skus = {p["sku"] for p in visible["items"]}
    assert "NH-VASE-CERAMIC" not in skus
    assert {"NH-TABLE-ASH", "NH-LAMP-LINEN", "DE-ONLY"} <= skus
    # Only catalog roles decide whether a product is shared.
    r = await editor.patch(f"/products/{pid}", json={"owner_website_id": None})
    assert (r.status_code, r.json()["code"]) == (403, "role_required")

    assert (await editor.delete(f"/products/{pid}")).status_code == 204
    assert (await editor.get(f"/products/{pid}")).status_code == 404


async def test_scope_changes(
    as_role: Client, site_ids: dict[str, uuid.UUID], db_session: AsyncSession
) -> None:
    catalog = as_role("catalog_manager")
    de, fr = site_ids["de"], site_ids["fr"]
    lamp = await _pid(db_session, "NH-LAMP-LINEN")  # on both websites
    mirror = await _pid(db_session, "NH-MIRROR-BRASS")  # FR only
    table = await _pid(db_session, "NH-TABLE-ASH")  # exclusive to DE

    r = await catalog.patch(f"/products/{lamp}", json={"owner_website_id": str(de)})
    assert (r.status_code, r.json()["code"]) == (409, "product_assigned_elsewhere")
    assert r.json()["websites"] == ["nordic-home-fr"]

    owned = await ok(await catalog.patch(f"/products/{mirror}", json={"owner_website_id": str(fr)}))
    assert owned["owner_website_key"] == "nordic-home-fr"

    # A product nobody uses yet moves onto its new website (hidden: no German translation).
    fresh = await ok(
        await catalog.post(
            "/products", json={"sku": "FRESH", "translations": {"fr": {"name": "Neuf"}}}
        ),
        201,
    )
    moved = await ok(
        await catalog.patch(f"/products/{fresh['id']}", json={"owner_website_id": str(de)})
    )
    assert [(w["website_key"], w["is_visible"]) for w in moved["websites"]] == [
        ("nordic-home-de", False)
    ]

    # Exclusive → shared: stays where it is and becomes assignable everywhere.
    shared = await ok(await catalog.patch(f"/products/{table}", json={"owner_website_id": None}))
    assert shared["owner_website_id"] is None
    assert [w["website_key"] for w in shared["websites"]] == ["nordic-home-de"]
    await ok(await as_role("admin").put(f"/websites/{fr}/products/{table}", json={}))


async def test_delete_product(
    admin: httpx.AsyncClient, site_ids: dict[str, uuid.UUID], db_session: AsyncSession
) -> None:
    de = site_ids["de"]
    lamp = await _pid(db_session, "NH-LAMP-LINEN")
    r = await admin.delete(f"/products/{lamp}")
    assert (r.status_code, r.json()["code"]) == (409, "product_in_use")
    assert r.json()["websites"] == ["nordic-home-de", "nordic-home-fr"]

    unused = await ok(await admin.post("/products", json={"sku": "UNUSED"}), 201)
    assert (await admin.delete(f"/products/{unused['id']}")).status_code == 204

    # An exclusive product goes together with its own assignment and images.
    table = await _pid(db_session, "NH-TABLE-ASH")
    image = await ok(await _upload(admin, table), 201)
    await db_session.commit()  # the upload committed; start from a clean job slate below
    assert (await admin.delete(f"/products/{table}")).status_code == 204
    assert f"site:{de}:product:{table}" in (await pending_jobs(db_session))[de].tags
    retired = await db_session.scalar(
        select(DeletedMedia).where(DeletedMedia.storage_key == image["key"])
    )
    assert retired is not None
    assert (await admin.get(f"{DE_PUBLIC}/products/esstisch-aus-esche")).status_code == 404
    rows = await ok(await admin.get(f"/websites/{de}/products"))
    assert table not in {a["product_id"] for a in rows}


async def test_specs_validation(admin: httpx.AsyncClient, db_session: AsyncSession) -> None:
    chair = await _pid(db_session, "NH-CHAIR-OAK")
    url = f"/products/{chair}/translations/en"
    dup = [{"name": "Size", "value": "S"}, {"name": "size", "value": "M"}]
    for specs in (dup, [{"name": "Size", "value": "  "}], [{"name": "Size"}]):
        r = await admin.put(url, json={"name": "Oak Lounge Chair", "specs": specs})
        assert r.status_code == 422, specs

    specs = [{"name": " Seat height ", "value": "42 cm"}, {"name": "Colour", "value": "Natural"}]
    saved = await ok(await admin.put(url, json={"name": "Oak Lounge Chair", "specs": specs}))
    assert saved["specs"] == [
        {"name": "Seat height", "value": "42 cm"},
        {"name": "Colour", "value": "Natural"},
    ]
    detail = await ok(await admin.get(f"{DE_PUBLIC}/products/oak-lounge-chair?locale=en"))
    assert [s["name"] for s in detail["specs"]] == ["Seat height", "Colour"]


async def test_website_stats(admin: httpx.AsyncClient, site_ids: dict[str, uuid.UUID]) -> None:
    sites = {s["key"]: s["stats"] for s in await ok(await admin.get("/websites"))}
    assert sites["nordic-home-de"] == {
        "domains": 3,
        "active_domains": 2,
        "products": 8,
        "visible_products": 8,
        "exclusive_products": 1,
    }
    assert sites["nordic-home-fr"] == {
        "domains": 1,
        "active_domains": 1,
        "products": 8,
        "visible_products": 7,
        "exclusive_products": 1,
    }
    one = await ok(await admin.get(f"/websites/{site_ids['fr']}"))
    assert one["stats"] == sites["nordic-home-fr"]
