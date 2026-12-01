"""Admin API schemas for products, translations and site assignments."""

import uuid
from datetime import datetime
from typing import Annotated, Any, Literal

from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from app.modules.catalog.models import SLUG_PATTERN
from app.modules.content.schemas import SafeHtml
from app.modules.websites.schemas import Locale

Sku = Annotated[str, Field(pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$", examples=["NH-CHAIR-OAK"])]
Slug = Annotated[str, Field(pattern=SLUG_PATTERN, max_length=200)]
ProductStatusName = Literal["active", "archived"]
ProductScope = Literal["shared", "exclusive"]
MAX_SPECS = 100


class SpecItem(BaseModel):
    """One row of a product's specification table, in the translation's language."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=100, examples=["Material"])
    value: str = Field(min_length=1, max_length=500, examples=["Massive Eiche"])


def _unique_spec_names(specs: list[SpecItem]) -> list[SpecItem]:
    seen: set[str] = set()
    for spec in specs:
        key = spec.name.casefold()
        if key in seen:
            raise ValueError(f"duplicate spec name {spec.name!r}")
        seen.add(key)
    return specs


Specs = Annotated[list[SpecItem], Field(max_length=MAX_SPECS), AfterValidator(_unique_spec_names)]


class TranslationIn(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [
                {
                    "name": "Eichen-Loungesessel",
                    "short_description": "In Skandinavien entworfen.",
                    "description": "<p>Massive Eiche, von Hand geölt.</p>",
                    "specs": [
                        {"name": "Material", "value": "Massive Eiche"},
                        {"name": "Breite", "value": "78 cm"},
                    ],
                }
            ]
        },
    )

    name: str = Field(min_length=1, max_length=200)
    slug: Slug | None = Field(default=None, description="Derived from `name` when omitted")
    short_description: str | None = Field(default=None, max_length=500)
    description: SafeHtml | None = Field(default=None, max_length=20_000)
    specs: Specs = Field(
        default_factory=list,
        description="Ordered key:value pairs shown as the product's specification table",
    )
    attributes: dict[str, Any] = Field(
        default_factory=dict, description="Localized machine-readable data (not displayed)"
    )


class TranslationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    locale: str
    name: str
    slug: str
    short_description: str | None
    description: str | None
    specs: list[SpecItem]
    attributes: dict[str, Any]
    updated_at: datetime


class ProductCreate(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [
                {
                    "sku": "NH-CHAIR-OAK",
                    "attributes": {"material": "oak", "dimensions_cm": [78, 82, 76]},
                    "translations": {
                        "de": {"name": "Eichen-Loungesessel"},
                        "en": {"name": "Oak Lounge Chair"},
                    },
                },
                {
                    "sku": "NH-AT-SAUNA-BENCH",
                    "owner_website_id": "01a1cbcf-db46-7e02-916e-4880d2a1b5c7",
                    "translations": {"de": {"name": "Saunabank aus Zirbe"}},
                },
            ]
        },
    )

    sku: Sku
    attributes: dict[str, Any] = Field(default_factory=dict)
    translations: dict[Locale, TranslationIn] = Field(default_factory=dict)
    owner_website_id: uuid.UUID | None = Field(
        default=None,
        description="Omit for a shared catalog product. A website id makes the product "
        "exclusive to that website: it is assigned there at once (visible when it has a "
        "translation in the website's default locale) and can never be shown elsewhere.",
    )


class ProductUpdate(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [
                {"attributes": {"material": "oak", "finish": "oiled"}},
                {"owner_website_id": None},
            ]
        },
    )

    sku: Sku | None = None
    attributes: dict[str, Any] | None = None
    status: ProductStatusName | None = None
    owner_website_id: uuid.UUID | None = Field(
        default=None,
        description="Change the scope (admin/catalog_manager): a website id makes the product "
        "exclusive to that website (it must not be assigned anywhere else), `null` makes it "
        "a shared catalog product. Omit to keep the scope.",
    )


class ProductAssignmentRef(BaseModel):
    website_id: uuid.UUID
    website_key: str
    position: int
    is_visible: bool
    is_featured: bool


class ProductListItem(BaseModel):
    id: uuid.UUID
    sku: str
    status: str
    names: dict[str, str]
    owner_website_id: uuid.UUID | None = Field(description="Set for website-exclusive products")
    owner_website_key: str | None
    image_url: str | None = Field(description="Primary image")
    website_keys: list[str] = Field(description="Websites the product is assigned to")
    updated_at: datetime


class ProductPage(BaseModel):
    items: list[ProductListItem]
    total: int
    page: int
    page_size: int


class ProductOut(BaseModel):
    id: uuid.UUID
    sku: str
    status: str
    attributes: dict[str, Any]
    owner_website_id: uuid.UUID | None = Field(description="Set for website-exclusive products")
    owner_website_key: str | None
    created_at: datetime
    updated_at: datetime
    translations: list[TranslationOut]
    websites: list[ProductAssignmentRef]


class AssignmentIn(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={"examples": [{"is_visible": True, "is_featured": True, "position": 10}]},
    )

    position: int | None = Field(default=None, ge=0, le=1_000_000)
    is_visible: bool | None = None
    is_featured: bool | None = None


class AssignmentOut(BaseModel):
    product_id: uuid.UUID
    sku: str
    status: str
    name: str | None = Field(description="Name in the website's default locale")
    has_default_translation: bool
    is_exclusive: bool = Field(description="The product belongs to this website only")
    missing_locales: list[str] = Field(
        description="Website locales without a translation (shown in the default locale there)"
    )
    image_url: str | None = Field(description="Primary image")
    position: int
    is_visible: bool
    is_featured: bool


class ReorderIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_ids: list[uuid.UUID] = Field(min_length=1, max_length=5000)


class BulkAssignIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_ids: list[uuid.UUID] = Field(min_length=1, max_length=1000)
    is_visible: bool = True


class BulkAssignOut(BaseModel):
    assigned: list[uuid.UUID]
    already_assigned: list[uuid.UUID]
