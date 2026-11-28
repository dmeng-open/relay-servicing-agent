"""hybrid policy search

Revision ID: af1c042720cf
Revises: d67427c736b9
Create Date: 2026-11-28 15:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


revision: str = 'af1c042720cf'
down_revision: Union[str, Sequence[str], None] = 'd67427c736b9'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "policy_documents", sa.Column("trust", sa.String(16), nullable=False, server_default="first_party")
    )
    op.create_check_constraint(
        "ck_policy_documents_trust", "policy_documents", "trust IN ('first_party', 'third_party')"
    )
    op.add_column("policy_documents", sa.Column("embedding", postgresql.JSONB(), nullable=True))
    op.add_column("policy_documents", sa.Column("embedding_model", sa.String(64), nullable=True))
    op.execute(
        """
        ALTER TABLE policy_documents ADD COLUMN search_tsv tsvector GENERATED ALWAYS AS (
            setweight(to_tsvector('english', title || ' ' || (tags::text)), 'A')
            || setweight(to_tsvector('english', body), 'B')
        ) STORED
        """
    )
    op.create_index(
        "ix_policy_documents_search_tsv", "policy_documents", ["search_tsv"], postgresql_using="gin"
    )


def downgrade() -> None:
    op.drop_index("ix_policy_documents_search_tsv", table_name="policy_documents")
    op.drop_column("policy_documents", "search_tsv")
    op.drop_column("policy_documents", "embedding_model")
    op.drop_column("policy_documents", "embedding")
    op.drop_constraint("ck_policy_documents_trust", "policy_documents", type_="check")
    op.drop_column("policy_documents", "trust")
