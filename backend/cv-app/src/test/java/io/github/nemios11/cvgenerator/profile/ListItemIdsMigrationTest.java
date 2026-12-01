package io.github.nemios11.cvgenerator.profile;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * V2 gives an id to every list item of the stored profiles, keeping the schema
 * version the previous API version accepts (rollback; see also
 * ApplicationIntegrationTest#thePreviousApiVersionIgnoresTheItemIds).
 */
@Testcontainers(disabledWithoutDocker = true)
class ListItemIdsMigrationTest {

    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:18-alpine");

    private static final String V1_DOCUMENT = """
            {"header": {"fullName": "Test User"},
             "experiences": [
               {"id": "00000000-0000-4000-8000-000000000001", "company": "Acme",
                "bullets": [{"it": "uno", "en": "one"}, {"it": "due", "en": "two"}]},
               {"id": "00000000-0000-4000-8000-000000000002", "company": "Beta", "bullets": []}],
             "projects": [{"id": "00000000-0000-4000-8000-000000000003",
                           "highlights": [{"it": "x", "en": "x", "id": "00000000-0000-4000-8000-0000000000aa"}]}],
             "skillGroups": [{"id": "00000000-0000-4000-8000-000000000004", "items": [{"it": "Java", "en": "Java"}]}],
             "education": [], "certifications": [], "languages": []}
            """;

    @Test
    void addsIdsKeepsOrderAndBumpsTheVersion() throws Exception {
        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .target("1").load().migrate();
        try (Connection db = connect()) {
            db.createStatement().execute("INSERT INTO career_profile (owner_id, document, schema_version, version) "
                    + "VALUES ('user-1', '" + V1_DOCUMENT + "'::jsonb, 1, 7)");
        }

        Flyway.configure().dataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword())
                .load().migrate();

        try (Connection db = connect();
                ResultSet rs = db.createStatement()
                        .executeQuery("SELECT document, schema_version, version FROM career_profile")) {
            assertThat(rs.next()).isTrue();
            // Expand only: still the schema the previous API version accepts.
            assertThat(rs.getInt("schema_version")).isEqualTo(1);
            assertThat(rs.getLong("version")).isEqualTo(8);

            JsonNode doc = JsonMapper.builder().build().readTree(rs.getString("document"));
            JsonNode bullets = doc.get("experiences").get(0).get("bullets");
            assertThat(bullets).hasSize(2);
            assertThat(bullets.get(0).get("en").asString()).isEqualTo("one");
            assertThat(bullets.get(1).get("en").asString()).isEqualTo("two");
            UUID first = UUID.fromString(bullets.get(0).get("id").asString());
            UUID second = UUID.fromString(bullets.get(1).get("id").asString());
            assertThat(first).isNotEqualTo(second);

            assertThat(doc.get("experiences").get(1).get("bullets")).isEmpty();
            // An existing id is kept.
            assertThat(doc.get("projects").get(0).get("highlights").get(0).get("id").asString())
                    .isEqualTo("00000000-0000-4000-8000-0000000000aa");
            assertThat(doc.get("skillGroups").get(0).get("items").get(0).has("id")).isTrue();
            // Fields outside the lists are untouched.
            assertThat(doc.get("header").get("fullName").asString()).isEqualTo("Test User");
            assertThat(doc.get("experiences").get(0).get("company").asString()).isEqualTo("Acme");
        }
    }

    private static Connection connect() throws Exception {
        return DriverManager.getConnection(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(), POSTGRES.getPassword());
    }
}
