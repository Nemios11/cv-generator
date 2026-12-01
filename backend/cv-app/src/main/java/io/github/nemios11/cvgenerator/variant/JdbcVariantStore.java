package io.github.nemios11.cvgenerator.variant;

import io.github.nemios11.cvgenerator.domain.UserId;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/** Variants as JSONB documents; every statement filters on {@code owner_id}. */
@Repository
public class JdbcVariantStore implements VariantStore {

    private final JdbcClient jdbc;
    private final JsonMapper json;

    public JdbcVariantStore(JdbcClient jdbc, JsonMapper json) {
        this.jdbc = jdbc;
        this.json = json;
    }

    @Override
    @Transactional(readOnly = true)
    public List<StoredVariant> list(UserId owner) {
        return jdbc.sql("""
                        SELECT id, document, schema_version, version FROM cv_variant
                         WHERE owner_id = :owner ORDER BY updated_at DESC, id""")
                .param("owner", owner.value())
                .query((rs, row) -> read(owner, rs.getObject("id", UUID.class), rs.getString("document"),
                        rs.getInt("schema_version"), rs.getLong("version")))
                .list();
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<StoredVariant> find(UserId owner, UUID id) {
        return jdbc.sql("""
                        SELECT document, schema_version, version FROM cv_variant
                         WHERE owner_id = :owner AND id = :id""")
                .param("owner", owner.value())
                .param("id", id)
                .query((rs, row) -> read(owner, id, rs.getString("document"), rs.getInt("schema_version"),
                        rs.getLong("version")))
                .optional();
    }

    @Override
    @Transactional(readOnly = true)
    public int count(UserId owner) {
        return jdbc.sql("SELECT count(*) FROM cv_variant WHERE owner_id = :owner")
                .param("owner", owner.value())
                .query(Integer.class)
                .single();
    }

    @Override
    @Transactional
    public StoredVariant insert(CvVariant variant) {
        jdbc.sql("""
                        INSERT INTO cv_variant (id, owner_id, document, schema_version, version)
                        VALUES (:id, :owner, CAST(:document AS JSONB), :schema, 0)""")
                .param("id", variant.id())
                .param("owner", variant.owner().value())
                .param("document", write(variant))
                .param("schema", VariantDto.SCHEMA_VERSION)
                .update();
        return new StoredVariant(variant, 0);
    }

    @Override
    @Transactional
    public Optional<StoredVariant> update(CvVariant variant, long expectedVersion) {
        int rows = jdbc.sql("""
                        UPDATE cv_variant
                           SET document = CAST(:document AS JSONB), schema_version = :schema,
                               version = version + 1, updated_at = now()
                         WHERE owner_id = :owner AND id = :id AND version = :expected""")
                .param("document", write(variant))
                .param("schema", VariantDto.SCHEMA_VERSION)
                .param("owner", variant.owner().value())
                .param("id", variant.id())
                .param("expected", expectedVersion)
                .update();
        return rows == 1 ? Optional.of(new StoredVariant(variant, expectedVersion + 1)) : Optional.empty();
    }

    @Override
    @Transactional
    public boolean delete(UserId owner, UUID id) {
        return jdbc.sql("DELETE FROM cv_variant WHERE owner_id = :owner AND id = :id")
                .param("owner", owner.value())
                .param("id", id)
                .update() == 1;
    }

    @Override
    @Transactional
    public void deleteAll(UserId owner) {
        jdbc.sql("DELETE FROM cv_variant WHERE owner_id = :owner").param("owner", owner.value()).update();
    }

    private String write(CvVariant variant) {
        return json.writeValueAsString(VariantDto.of(variant));
    }

    private StoredVariant read(UserId owner, UUID id, String document, int schemaVersion, long version) {
        if (schemaVersion != VariantDto.SCHEMA_VERSION) {
            throw new IllegalStateException("unsupported variant schema version " + schemaVersion);
        }
        return new StoredVariant(json.readValue(document, VariantDto.class).toDomain(id, owner), version);
    }
}
