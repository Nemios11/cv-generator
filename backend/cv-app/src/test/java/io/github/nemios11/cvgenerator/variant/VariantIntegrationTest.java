package io.github.nemios11.cvgenerator.variant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import com.jayway.jsonpath.JsonPath;
import io.github.nemios11.cvgenerator.profile.ProfileFixtures;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.RequestPostProcessor;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/** CV variants against a real PostgreSQL: CRUD, isolation, locking and erasure with the profile. */
@SpringBootTest
@AutoConfigureMockMvc
@Testcontainers(disabledWithoutDocker = true)
class VariantIntegrationTest {

    @Container
    @ServiceConnection
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:18-alpine");

    static final RequestPostProcessor ERIN = jwt().jwt(t -> t.subject("erin"));
    static final RequestPostProcessor FRANK = jwt().jwt(t -> t.subject("frank"));

    static final String BACKEND = """
            {"name": "Backend Java", "language": "en", "headline": "Java developer",
             "hidden": ["00000000-0000-4000-8000-000000000001"]}
            """;

    @Autowired
    MockMvc mvc;

    @Autowired
    JdbcClient jdbc;

    @MockitoBean
    JwtDecoder jwtDecoder;

    private String create(RequestPostProcessor user, String body) throws Exception {
        String json = mvc.perform(post("/api/variants").with(user).contentType(MediaType.APPLICATION_JSON)
                        .content(body))
                .andExpect(status().isCreated())
                .andExpect(header().string("ETag", "\"0\""))
                .andReturn().getResponse().getContentAsString();
        return JsonPath.read(json, "$.id");
    }

    @Test
    void createReadUpdateDelete() throws Exception {
        String id = create(ERIN, BACKEND);

        mvc.perform(get("/api/variants/" + id).with(ERIN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.name").value("Backend Java"))
                .andExpect(jsonPath("$.language").value("en"))
                .andExpect(jsonPath("$.template").value("ats"))
                .andExpect(jsonPath("$.hidden[0]").value("00000000-0000-4000-8000-000000000001"));
        mvc.perform(get("/api/variants").with(ERIN))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].id").value(id));

        String renamed = BACKEND.replace("Backend Java", "Backend Kotlin");
        mvc.perform(put("/api/variants/" + id).with(ERIN).header("If-Match", "\"0\"")
                        .contentType(MediaType.APPLICATION_JSON).content(renamed))
                .andExpect(status().isOk())
                .andExpect(header().string("ETag", "\"1\""))
                .andExpect(jsonPath("$.name").value("Backend Kotlin"));
        // A stale version is refused.
        mvc.perform(put("/api/variants/" + id).with(ERIN).header("If-Match", "\"0\"")
                        .contentType(MediaType.APPLICATION_JSON).content(BACKEND))
                .andExpect(status().isPreconditionFailed());

        mvc.perform(delete("/api/variants/" + id).with(ERIN)).andExpect(status().isNoContent());
        mvc.perform(get("/api/variants/" + id).with(ERIN)).andExpect(status().isNotFound());
    }

    @Test
    void anotherUsersVariantLooksMissing() throws Exception {
        String id = create(ERIN, BACKEND);
        mvc.perform(get("/api/variants/" + id).with(FRANK)).andExpect(status().isNotFound());
        mvc.perform(put("/api/variants/" + id).with(FRANK).contentType(MediaType.APPLICATION_JSON)
                .content(BACKEND)).andExpect(status().isNotFound());
        mvc.perform(delete("/api/variants/" + id).with(FRANK)).andExpect(status().isNotFound());
        mvc.perform(get("/api/variants").with(FRANK)).andExpect(jsonPath("$").isEmpty());
        mvc.perform(get("/api/variants/" + id).with(ERIN)).andExpect(status().isOk());
    }

    @Test
    void invalidInputIsA400WithTheField() throws Exception {
        mvc.perform(post("/api/variants").with(ERIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"CV\", \"language\": \"de\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.title").value("Invalid variant"))
                .andExpect(jsonPath("$.field").value("language"));
        mvc.perform(post("/api/variants").with(ERIN).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"language\": \"it\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.field").value("name"));
    }

    @Test
    void deletingTheProfileErasesTheVariants() throws Exception {
        RequestPostProcessor gina = jwt().jwt(t -> t.subject("gina"));
        mvc.perform(put("/api/profile").with(gina).contentType(MediaType.APPLICATION_JSON)
                .content(ProfileFixtures.VALID)).andExpect(status().isCreated());
        create(gina, BACKEND);
        create(gina, BACKEND.replace("\"en\"", "\"it\""));

        mvc.perform(delete("/api/profile").with(gina)).andExpect(status().isNoContent());
        assertThat(jdbc.sql("SELECT count(*) FROM cv_variant WHERE owner_id = 'gina'")
                .query(Long.class).single()).isZero();
    }
}
