-- CV variants (ADR 0008): targeted CVs derived from the career profile.
-- Like the profile, each variant is a small JSON document read and written as
-- a whole. owner_id is the isolation key: every statement filters on it.
CREATE TABLE cv_variant (
    id             UUID         PRIMARY KEY,
    owner_id       VARCHAR(255) NOT NULL,
    document       JSONB        NOT NULL,
    schema_version INTEGER      NOT NULL,
    version        BIGINT       NOT NULL,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX cv_variant_owner ON cv_variant (owner_id, updated_at DESC);
