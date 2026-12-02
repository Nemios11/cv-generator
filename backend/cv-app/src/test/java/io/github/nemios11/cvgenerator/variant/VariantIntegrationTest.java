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
import java.io.ByteArrayInputStream;
import java.util.List;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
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
import org.springframework.test.web.servlet.MvcResult;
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

    @Test
    void exportsPdfAndDocxFromTheCurrentProfile() throws Exception {
        RequestPostProcessor hal = jwt().jwt(t -> t.subject("hal"));
        String profile = mvc.perform(put("/api/profile").with(hal).contentType(MediaType.APPLICATION_JSON)
                        .content(ProfileFixtures.VALID))
                .andExpect(status().isCreated())
                .andReturn().getResponse().getContentAsString();
        String bullet = JsonPath.read(profile, "$.experiences[0].bullets[0].id");

        String english = create(hal, "{\"name\": \"Backend\", \"language\": \"en\"}");
        MvcResult pdf = mvc.perform(get("/api/variants/" + english + "/cv.pdf").with(hal))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", "application/pdf"))
                .andExpect(header().string("Cache-Control", "no-store"))
                .andExpect(header().string("Content-Disposition",
                        org.hamcrest.Matchers.containsString("CV Alex Example - Backend.pdf")))
                .andReturn();
        String text;
        try (PDDocument doc = Loader.loadPDF(pdf.getResponse().getContentAsByteArray())) {
            text = new PDFTextStripper().getText(doc);
        }
        // Reading order: name, headline, then the sections.
        assertThat(text.indexOf("Alex Example")).isLessThan(text.indexOf("Developer"));
        assertThat(text.indexOf("Developer")).isLessThan(text.indexOf("EXPERIENCE"));
        assertThat(text).contains("I design microservices", "example.com", "Java · Spring Boot", "English — C1");

        // Italian variant hiding the bullet: Italian texts and labels, bullet gone.
        String italian = create(hal, "{\"name\": \"Backend IT\", \"language\": \"it\", \"hidden\": [\""
                + bullet + "\"]}");
        byte[] docx = mvc.perform(get("/api/variants/" + italian + "/cv.docx").with(hal))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Type", VariantController.DOCX.toString()))
                .andReturn().getResponse().getContentAsByteArray();
        try (XWPFDocument doc = new XWPFDocument(new ByteArrayInputStream(docx))) {
            List<String> paragraphs = doc.getParagraphs().stream().map(XWPFParagraph::getText).toList();
            assertThat(paragraphs.getFirst()).isEqualTo("Alex Example");
            assertThat(paragraphs).contains("Sviluppatore", "ESPERIENZE", "Inglese — C1");
            assertThat(String.join("\n", paragraphs)).doesNotContain("Progetto microservizi");
        }
    }

    @Test
    void portfolioIsStoredSoThePreviousVersionStillReadsIt() throws Exception {
        RequestPostProcessor jo = jwt().jwt(t -> t.subject("jo"));
        String id = create(jo, "{\"name\": \"For people\", \"language\": \"en\", \"template\": \"portfolio\"}");
        mvc.perform(get("/api/variants/" + id).with(jo))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.template").value("portfolio"));

        // Rollback safety (ADR 0011): the previous version accepts only "ats" in
        // "template" and ignores fields it does not know.
        String document = jdbc.sql("SELECT document::text FROM cv_variant WHERE id = :id")
                .param("id", java.util.UUID.fromString(id)).query(String.class).single();
        assertThat((String) JsonPath.read(document, "$.template")).isEqualTo("ats");
        assertThat((String) JsonPath.read(document, "$." + JdbcVariantStore.TEMPLATE_V2)).isEqualTo("portfolio");

        // Back to ATS: no trace of the new field.
        mvc.perform(put("/api/variants/" + id).with(jo).header("If-Match", "\"0\"")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"For people\", \"language\": \"en\", \"template\": \"ats\"}"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.template").value("ats"));
        document = jdbc.sql("SELECT document::text FROM cv_variant WHERE id = :id")
                .param("id", java.util.UUID.fromString(id)).query(String.class).single();
        assertThat(document).doesNotContain(JdbcVariantStore.TEMPLATE_V2);

        mvc.perform(post("/api/variants").with(jo).contentType(MediaType.APPLICATION_JSON)
                        .content("{\"name\": \"CV\", \"language\": \"en\", \"template\": \"fancy\"}"))
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.field").value("template"));
    }

    @Test
    void exportsThePortfolioTemplate() throws Exception {
        RequestPostProcessor kim = jwt().jwt(t -> t.subject("kim"));
        mvc.perform(put("/api/profile").with(kim).contentType(MediaType.APPLICATION_JSON)
                .content(ProfileFixtures.VALID)).andExpect(status().isCreated());
        String id = create(kim, "{\"name\": \"People\", \"language\": \"en\", \"template\": \"portfolio\"}");

        byte[] pdf = mvc.perform(get("/api/variants/" + id + "/cv.pdf").with(kim))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        try (PDDocument doc = Loader.loadPDF(pdf)) {
            String text = new PDFTextStripper().getText(doc);
            // Portfolio: headings as written (not upper case) and numbered.
            assertThat(text).contains("01 Experience", "02 Languages", "I design microservices");
            assertThat(doc.getDocumentCatalog().getStructureTreeRoot()).isNotNull();
        }

        byte[] docx = mvc.perform(get("/api/variants/" + id + "/cv.docx").with(kim))
                .andExpect(status().isOk())
                .andReturn().getResponse().getContentAsByteArray();
        try (XWPFDocument doc = new XWPFDocument(new ByteArrayInputStream(docx))) {
            List<String> paragraphs = doc.getParagraphs().stream().map(XWPFParagraph::getText).toList();
            assertThat(paragraphs).contains("Experience");
            XWPFParagraph heading = doc.getParagraphs().stream()
                    .filter(p -> p.getText().equals("Experience")).findFirst().orElseThrow();
            assertThat(heading.getRuns().getFirst().getColor()).isEqualTo("6D28D9");
        }
    }

    @Test
    void exportWithoutAProfileIs404() throws Exception {
        RequestPostProcessor ivy = jwt().jwt(t -> t.subject("ivy"));
        String id = create(ivy, BACKEND);
        mvc.perform(get("/api/variants/" + id + "/cv.pdf").with(ivy))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.title").value("Profile not found"));
    }
}
