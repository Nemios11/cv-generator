package io.github.nemios11.cvgenerator.export;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.nemios11.cvgenerator.domain.variant.CvVariant.Language;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv.Header;
import java.util.List;
import org.junit.jupiter.api.Test;

class PortfolioHtmlTest {

    private static ResolvedCv cv(String name, Language language) {
        return new ResolvedCv(language,
                new Header(name, "Dev & Ops", "", "", "", "", "", "", ""),
                List.of(),
                List.of(new ResolvedCv.Work("One", "", List.of(), List.of("<b>"), ""),
                        new ResolvedCv.Work("Two", "", List.of(), List.of(), "")),
                List.of(new ResolvedCv.Skills("Tools", List.of("Git"))),
                List.of(), List.of(), List.of());
    }

    @Test
    void userTextIsEscaped() {
        String html = PortfolioHtml.render(cv("<script>x</script>", Language.EN));
        assertThat(html).contains("&lt;script&gt;x&lt;/script&gt;", "Dev &amp; Ops", "&lt;b&gt;")
                .doesNotContain("<script>");
    }

    @Test
    void sectionsAndProjectsAreNumberedInOrder() {
        String html = PortfolioHtml.render(cv("Alex", Language.IT));
        // Sections present: projects (01) and skills (02); experience is empty, so not counted.
        assertThat(html).contains("<span class=\"num\">01</span>Progetti principali",
                "<span class=\"num\">02</span>Competenze tecniche",
                "PROGETTO / 01", "PROGETTO / 02", "<html lang=\"it\">");
    }
}
