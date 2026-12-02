package io.github.nemios11.cvgenerator.export;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.nemios11.cvgenerator.domain.profile.LanguageSkill.Level;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant.Language;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant.Template;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv.Header;
import java.io.IOException;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import org.apache.pdfbox.Loader;
import org.apache.pdfbox.cos.COSName;
import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.pdmodel.PDPage;
import org.apache.pdfbox.pdmodel.PDResources;
import org.apache.pdfbox.pdmodel.documentinterchange.logicalstructure.PDStructureElement;
import org.apache.pdfbox.pdmodel.documentinterchange.logicalstructure.PDStructureNode;
import org.apache.pdfbox.pdmodel.font.PDFont;
import org.apache.pdfbox.text.PDFTextStripper;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

/** Both templates produce a tagged, accessible PDF (PDF/UA, ADR 0011) with the CV content in order. */
class PdfExporterTest {

    static final ResolvedCv CV = new ResolvedCv(Language.EN,
            new Header("Alex Example", "Backend developer", "Sample City", "alex@example.com", "", "",
                    "", "https://github.com/example", "I build services."),
            List.of(new ResolvedCv.Job("Acme", "Developer", "Remote", YearMonth.of(2023, 1), null,
                    List.of("Built an API."), List.of("Java", "PostgreSQL"))),
            List.of(new ResolvedCv.Work("Sample project", "A demo.", List.of("Shipped it."), List.of("TypeScript"), "")),
            List.of(new ResolvedCv.Skills("Languages", List.of("Java", "TypeScript"))),
            List.of(new ResolvedCv.Study("BSc Computer Science", "University of Example", "", null, YearMonth.of(2017, 7))),
            List.of(),
            List.of(new ResolvedCv.Spoken("English", Level.C1)));

    private final PdfExporter exporter = new PdfExporter();

    @ParameterizedTest
    @EnumSource(Template.class)
    void isTaggedWithLanguageTitleAndEmbeddedFonts(Template template) throws IOException {
        try (PDDocument pdf = Loader.loadPDF(exporter.export(CV, template))) {
            var catalog = pdf.getDocumentCatalog();
            assertThat(catalog.getMarkInfo()).isNotNull();
            assertThat(catalog.getMarkInfo().isMarked()).isTrue();
            assertThat(catalog.getStructureTreeRoot()).isNotNull();
            assertThat(catalog.getLanguage()).isEqualTo("en");
            assertThat(pdf.getDocumentInformation().getTitle()).isEqualTo("Alex Example");
            assertThat(catalog.getViewerPreferences().displayDocTitle()).isTrue();

            for (PDPage page : pdf.getPages()) {
                PDResources resources = page.getResources();
                for (COSName name : resources.getFontNames()) {
                    PDFont font = resources.getFont(name);
                    assertThat(font.isEmbedded()).as("font %s embedded", font.getName()).isTrue();
                    assertThat(font.getName()).contains("Inter");
                }
            }

            List<String> tags = new ArrayList<>();
            collect(catalog.getStructureTreeRoot(), tags);
            assertThat(tags).contains("H1", "H2", "L", "LI");

            String text = new PDFTextStripper().getText(pdf);
            assertThat(text.indexOf("Alex Example")).isLessThan(text.indexOf("Backend developer"));
            assertThat(text.indexOf("Built an API.")).isLessThan(text.indexOf("Sample project"));
            assertThat(text).contains("BSc Computer Science", "English");
        }
    }

    @ParameterizedTest
    @EnumSource(Template.class)
    void italianCvIsMarkedItalian(Template template) throws IOException {
        ResolvedCv italian = new ResolvedCv(Language.IT, CV.header(), CV.experiences(), List.of(), List.of(),
                List.of(), List.of(), List.of());
        try (PDDocument pdf = Loader.loadPDF(exporter.export(italian, template))) {
            assertThat(pdf.getDocumentCatalog().getLanguage()).isEqualTo("it");
            assertThat(new PDFTextStripper().getText(pdf)).contains("oggi");
        }
    }

    private static void collect(PDStructureNode node, List<String> tags) {
        for (Object kid : node.getKids()) {
            if (kid instanceof PDStructureElement element) {
                tags.add(element.getStructureType());
                collect(element, tags);
            }
        }
    }
}
