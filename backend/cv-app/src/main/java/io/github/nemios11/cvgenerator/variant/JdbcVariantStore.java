package io.github.nemios11.cvgenerator.variant;

import io.github.nemios11.cvgenerator.domain.UserId;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import tools.jackson.databind.node.ObjectNode;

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

    /**
     * Stored documents stay readable by the previous version of the API, which
     * accepts only "ats" as template and fails on anything else (rollback,
     * ADR 0011): a template it does not know is stored in {@value #TEMPLATE_V2},
     * a field it ignores, and {@code template} keeps "ats". After a rollback the
     * CV shows as ATS instead of failing.
     */
    static final String TEMPLATE_V2 = "templateV2";

    private String write(CvVariant variant) {
        ObjectNode document = json.valueToTree(VariantDto.of(variant));
        if (variant.template() != CvVariant.Template.ATS) {
            document.put(TEMPLATE_V2, document.get("template").asString());
            document.put("template", "ats");
        }
        return json.writeValueAsString(document);
    }

    private StoredVariant read(UserId owner, UUID id, String document, int schemaVersion, long version) {
        if (schemaVersion != VariantDto.SCHEMA_VERSION) {
            throw new IllegalStateException("unsupported variant schema version " + schemaVersion);
        }
        ObjectNode node = (ObjectNode) json.readTree(document);
        JsonNode template = node.remove(TEMPLATE_V2);
        if (template != null && template.isString()) {
            node.set("template", template);
        }
        return new StoredVariant(json.treeToValue(node, VariantDto.class).toDomain(id, owner), version);
    }
}
