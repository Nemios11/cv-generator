package io.github.nemios11.cvgenerator.export;

import static io.github.nemios11.cvgenerator.export.AtsHtml.esc;
import static io.github.nemios11.cvgenerator.export.AtsHtml.join;
import static io.github.nemios11.cvgenerator.export.AtsHtml.link;
import static io.github.nemios11.cvgenerator.export.AtsHtml.paragraphs;

import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv.Header;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/**
 * The Portfolio CV as XHTML, the input of the PDF renderer: the dark design of
 * the web view (frontend/src/styles.css), for people rather than parsers
 * (ADR 0011). The PDF renderer handles transparency poorly, so the colors of
 * the web view are flattened onto the background; text colors keep at least
 * WCAG AA contrast (4.5:1). Every user text is escaped.
 */
final class PortfolioHtml {

    // Web view: --bg, --ink, --muted (white at 64%), --line (14%), --glass (5%), --accent.
    private static final String BG = "#14091e";
    private static final String INK = "#ffffff";
    private static final String MUTED = "#aaa6ae";   // 8.1:1 on BG
    private static final String LINE = "#352b3e";
    private static final String CARD = "#201529";
    private static final String ACCENT = "#c343ff";  // 5.1:1 on BG, 4.6:1 on CARD
    private static final String TAG = "#d47aff";     // 7.4:1 on BG

    private static final String CSS = """
            @page { size: A4; margin: 14mm 15mm 16mm; background-color: %1$s; }
            body { font-family: Inter, sans-serif; font-size: 9.5pt; line-height: 1.45; color: %2$s;
                   background-color: %1$s; margin: 0; }
            p { margin: 0 0 1.5mm; }
            a { color: %2$s; text-decoration: none; }
            .hero { padding: 1mm 0 5mm; border-bottom: 0.6pt solid %4$s; margin-bottom: 2mm; }
            h1 { font-size: 30pt; font-weight: 700; line-height: 1.05; letter-spacing: -0.5pt; margin: 0 0 2mm; }
            .headline { font-size: 13pt; font-weight: 600; color: %6$s; margin: 0 0 3mm; }
            .summary { color: %3$s; font-size: 10.5pt; margin: 0 0 2mm; }
            .contact { color: %3$s; margin: 3mm 0 0; }
            .contact a { color: %2$s; }
            h2 { font-size: 15pt; font-weight: 700; margin: 5.5mm 0 2.5mm; page-break-after: avoid; }
            h2 .num { color: %6$s; font-size: 10pt; font-weight: 600; margin-right: 3mm; }
            .card { background-color: %5$s; border: 0.6pt solid %4$s; border-radius: 3mm;
                    padding: 3mm 4.5mm 2mm; margin: 0 0 2.5mm; page-break-inside: avoid; }
            h3 { font-size: 11pt; font-weight: 600; margin: 0 0 0.5mm; page-break-after: avoid; }
            .meta { color: %3$s; margin: 0 0 1.5mm; }
            .index { color: %6$s; font-size: 8pt; font-weight: 600; letter-spacing: 1pt; margin: 0 0 1mm; }
            ul { margin: 1mm 0 1.5mm; padding-left: 4.5mm; }
            li { margin: 0 0 1mm; }
            .tags { margin: 1.5mm 0 1mm; line-height: 2; }
            .tag { color: %7$s; border: 0.6pt solid %6$s; border-radius: 3mm; padding: 0.4mm 2.2mm;
                   margin-right: 1.2mm; font-size: 8pt; white-space: nowrap; }
            .row { margin: 0 0 1.5mm; }
            .row b { font-weight: 600; }
            .privacy { margin-top: 5mm; font-size: 7.5pt; color: %3$s; }
            """.formatted(BG, INK, MUTED, LINE, CARD, ACCENT, TAG);

    private PortfolioHtml() {}

    static String render(ResolvedCv cv) {
        CvText t = CvText.of(cv.language());
        Header h = cv.header();
        StringBuilder b = new StringBuilder(12_288);
        String lang = cv.language().name().toLowerCase(Locale.ROOT);
        b.append("<!DOCTYPE html>\n<html lang=\"").append(lang).append("\"><head><meta charset=\"UTF-8\"/>")
                .append("<title>").append(esc(h.fullName())).append("</title>")
                .append("<meta name=\"author\" content=\"").append(esc(h.fullName())).append("\"/>")
                .append("<style>").append(CSS).append("</style></head><body>");

        b.append("<div class=\"hero\"><h1>").append(esc(h.fullName())).append("</h1>");
        if (!h.headline().isEmpty()) {
            b.append("<p class=\"headline\">").append(esc(h.headline())).append("</p>");
        }
        for (String paragraph : paragraphs(h.summary())) {
            b.append("<p class=\"summary\">").append(esc(paragraph)).append("</p>");
        }
        List<String> contacts = new ArrayList<>();
        if (!h.location().isEmpty()) contacts.add(esc(h.location()));
        if (!h.email().isEmpty()) contacts.add(link("mailto:" + h.email(), h.email()));
        if (!h.phone().isEmpty()) contacts.add(esc(h.phone()));
        for (String url : List.of(h.linkedin(), h.github(), h.website())) {
            if (!url.isEmpty()) contacts.add(link(url, CvText.displayUrl(url)));
        }
        if (!contacts.isEmpty()) {
            b.append("<p class=\"contact\">").append(String.join(" · ", contacts)).append("</p>");
        }
        b.append("</div>");

        int section = 0;
        if (!cv.experiences().isEmpty()) {
            heading(b, ++section, t.experience());
            for (var job : cv.experiences()) {
                b.append("<div class=\"card\"><h3>").append(esc(job.role())).append("</h3>");
                b.append("<p class=\"meta\">")
                        .append(esc(join(job.company(), t.period(job.start(), job.end()), job.location())))
                        .append("</p>");
                list(b, job.bullets());
                tags(b, job.technologies());
                b.append("</div>");
            }
        }
        if (!cv.projects().isEmpty()) {
            heading(b, ++section, t.projects());
            int n = 0;
            for (var p : cv.projects()) {
                b.append("<div class=\"card\"><p class=\"index\">").append(esc(t.project()))
                        .append(" / ").append(String.format("%02d", ++n)).append("</p>");
                b.append("<h3>").append(esc(p.name())).append("</h3>");
                for (String paragraph : paragraphs(p.description())) {
                    b.append("<p class=\"meta\">").append(esc(paragraph)).append("</p>");
                }
                list(b, p.highlights());
                tags(b, p.technologies());
                if (!p.url().isEmpty()) {
                    b.append("<p>").append(link(p.url(), CvText.displayUrl(p.url()))).append("</p>");
                }
                b.append("</div>");
            }
        }
        if (!cv.skills().isEmpty()) {
            heading(b, ++section, t.skills());
            for (var s : cv.skills()) {
                b.append("<div class=\"card\"><h3>").append(esc(s.name())).append("</h3>");
                tags(b, s.items());
                b.append("</div>");
            }
        }
        if (!cv.education().isEmpty()) {
            heading(b, ++section, t.education());
            for (var e : cv.education()) {
                b.append("<div class=\"card\"><h3>").append(esc(e.qualification())).append("</h3>")
                        .append("<p class=\"meta\">")
                        .append(esc(join(e.institution(), e.location(), CvText.span(e.start(), e.end()))))
                        .append("</p></div>");
            }
        }
        if (!cv.certifications().isEmpty()) {
            heading(b, ++section, t.certifications());
            for (var c : cv.certifications()) {
                b.append("<div class=\"card\"><h3>").append(esc(c.name())).append("</h3><p class=\"meta\">")
                        .append(esc(join(c.issuer(), CvText.month(c.issued()))));
                if (!c.url().isEmpty()) {
                    b.append(" · ").append(link(c.url(), CvText.displayUrl(c.url())));
                }
                b.append("</p></div>");
            }
        }
        if (!cv.languages().isEmpty()) {
            heading(b, ++section, t.languages());
            b.append("<div class=\"card\">");
            for (var l : cv.languages()) {
                b.append("<p class=\"row\"><b>").append(esc(l.language())).append("</b> · ")
                        .append(esc(t.level(l.level()))).append("</p>");
            }
            b.append("</div>");
        }

        b.append("<p class=\"privacy\">").append(esc(t.privacy())).append("</p>");
        return b.append("</body></html>").toString();
    }

    /** "01 Experience": the number is decoration, the heading text is the section name. */
    private static void heading(StringBuilder b, int number, String title) {
        b.append("<h2><span class=\"num\">").append(String.format("%02d", number)).append("</span>")
                .append(esc(title)).append("</h2>");
    }

    private static void list(StringBuilder b, List<String> items) {
        if (items.isEmpty()) return;
        b.append("<ul>");
        for (String item : items) {
            b.append("<li>").append(esc(item)).append("</li>");
        }
        b.append("</ul>");
    }

    private static void tags(StringBuilder b, List<String> tags) {
        if (tags.isEmpty()) return;
        b.append("<p class=\"tags\">");
        for (String tag : tags) {
            b.append("<span class=\"tag\">").append(esc(tag)).append("</span> ");
        }
        b.append("</p>");
    }
}
