"""product owner website and specs

Products get an optional owner website (NULL = shared catalog product, set = exclusive to
that website) and translations get `specs`: ordered, localized key:value pairs.

Revision ID: ea22e4197927
Revises: bae3421d73e3
Create Date: 2026-12-01 15:59:57.060977+00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "ea22e4197927"
down_revision: str | None = "bae3421d73e3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "product_translations",
        sa.Column(
            "specs",
            postgresql.JSONB(astext_type=sa.Text()),
            server_default=sa.text("'[]'::jsonb"),
            nullable=False,
        ),
    )
    op.add_column("products", sa.Column("owner_website_id", sa.Uuid(), nullable=True))
    op.create_index(
        op.f("ix_products_owner_website_id"), "products", ["owner_website_id"], unique=False
    )
    op.create_foreign_key(
        op.f("fk_products_owner_website_id_websites"),
        "products",
        "websites",
        ["owner_website_id"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_check_constraint(
        op.f("ck_product_translations_specs_is_array"),
        "product_translations",
        "jsonb_typeof(specs) = 'array'",
    )


def downgrade() -> None:
    op.drop_constraint(
        op.f("ck_product_translations_specs_is_array"), "product_translations", type_="check"
    )
    op.drop_constraint(
        op.f("fk_products_owner_website_id_websites"), "products", type_="foreignkey"
    )
    op.drop_index(op.f("ix_products_owner_website_id"), table_name="products")
    op.drop_column("products", "owner_website_id")
    op.drop_column("product_translations", "specs")
