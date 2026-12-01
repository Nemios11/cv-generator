package io.github.nemios11.cvgenerator.export;

import static org.assertj.core.api.Assertions.assertThat;

import io.github.nemios11.cvgenerator.domain.variant.CvVariant.Language;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv.Header;
import java.time.YearMonth;
import java.util.List;
import org.junit.jupiter.api.Test;

class AtsHtmlTest {

    private static ResolvedCv cv(String name) {
        return new ResolvedCv(Language.EN,
                new Header(name, "", "", "", "", "https://www.example.com/me/", "", "", "One\nTwo"),
                List.of(new ResolvedCv.Job("Acme", "Dev", "", YearMonth.of(2023, 1), null, List.of("a < b"), List.of())),
                List.of(), List.of(), List.of(), List.of(), List.of());
    }

    @Test
    void userTextIsEscaped() {
        String html = AtsHtml.render(cv("<script>alert(1)</script> & Co"));
        assertThat(html).contains("&lt;script&gt;alert(1)&lt;/script&gt; &amp; Co", "a &lt; b")
                .doesNotContain("<script>");
    }

    @Test
    void controlCharactersAreDroppedSoTheXmlStaysValid() {
        assertThat(AtsHtml.esc("a\u0000b\u0007c\td")).isEqualTo("abc\td");
    }

    @Test
    void periodsLinksAndParagraphs() {
        String html = AtsHtml.render(cv("Alex"));
        assertThat(html).contains("01/2023 — Present", ">www.example.com/me</a>",
                "<p class=\"summary\">One</p><p class=\"summary\">Two</p>");
        assertThat(CvText.span(null, YearMonth.of(2018, 7))).isEqualTo("07/2018");
        assertThat(CvText.IT.period(YearMonth.of(2020, 3), YearMonth.of(2021, 12))).isEqualTo("03/2020 — 12/2021");
    }
}
