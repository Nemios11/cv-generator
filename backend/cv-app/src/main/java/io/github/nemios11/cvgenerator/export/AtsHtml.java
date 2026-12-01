package io.github.nemios11.cvgenerator.export;

import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv.Header;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * The ATS CV as XHTML, the input of the PDF renderer. One column, real
 * headings, text in reading order and links written out, like the ATS view of
 * the frontend. Every user text is escaped.
 */
final class AtsHtml {

    private static final String CSS = """
            @page { size: A4; margin: 14mm 16mm 16mm; }
            body { font-family: sans-serif; font-size: 10pt; line-height: 1.35; color: #1a202c; margin: 0; }
            p { margin: 0 0 1.2mm; }
            h1 { font-size: 20pt; margin: 0; }
            .headline { font-size: 12pt; color: #4a5568; margin: 1mm 0 3mm; }
            .summary { margin: 0 0 2mm; }
            .contact { margin: 2mm 0 0; }
            .contact a { color: #1a202c; text-decoration: none; }
            h2 { font-size: 11pt; text-transform: uppercase; border-bottom: 0.5pt solid #cbd5e0;
                 padding-bottom: 1mm; margin: 5mm 0 1.5mm; page-break-after: avoid; }
            h3 { font-size: 11pt; margin: 0; page-break-after: avoid; }
            .entry { padding: 2mm 0; border-top: 0.5pt solid #e2e8f0; }
            h2 + .entry { border-top: 0; }
            .meta { color: #4a5568; margin: 0.5mm 0 1mm; }
            ul { margin: 1mm 0; padding-left: 5mm; }
            li { margin: 0 0 0.8mm; page-break-inside: avoid; }
            .tags { font-size: 9pt; margin: 1mm 0 0; }
            .row { margin: 0 0 1mm; }
            .row b { display: inline-block; min-width: 40mm; }
            .privacy { margin-top: 5mm; font-size: 8pt; color: #4a5568; }
            """;

    private AtsHtml() {}

    static String render(ResolvedCv cv) {
        CvText t = CvText.of(cv.language());
        Header h = cv.header();
        StringBuilder b = new StringBuilder(8_192);
        String lang = cv.language().name().toLowerCase(Locale.ROOT);
        b.append("<!DOCTYPE html>\n<html lang=\"").append(lang).append("\"><head><meta charset=\"UTF-8\"/>")
                .append("<title>").append(esc(h.fullName())).append("</title>")
                .append("<meta name=\"author\" content=\"").append(esc(h.fullName())).append("\"/>")
                .append("<style>").append(CSS).append("</style></head><body>");

        b.append("<h1>").append(esc(h.fullName())).append("</h1>");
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

        if (!cv.experiences().isEmpty()) {
            b.append("<h2>").append(esc(t.experience())).append("</h2>");
            for (var job : cv.experiences()) {
                b.append("<div class=\"entry\"><h3>").append(esc(job.role())).append(" @ ")
                        .append(esc(job.company())).append("</h3>");
                b.append("<p class=\"meta\">").append(esc(join(t.period(job.start(), job.end()), job.location())))
                        .append("</p>");
                list(b, job.bullets());
                tags(b, job.technologies());
                b.append("</div>");
            }
        }
        if (!cv.projects().isEmpty()) {
            b.append("<h2>").append(esc(t.projects())).append("</h2>");
            for (var p : cv.projects()) {
                b.append("<div class=\"entry\"><h3>").append(esc(p.name())).append("</h3>");
                for (String paragraph : paragraphs(p.description())) {
                    b.append("<p>").append(esc(paragraph)).append("</p>");
                }
                list(b, p.highlights());
                tags(b, p.technologies());
                if (!p.url().isEmpty()) {
                    b.append("<p class=\"tags\">").append(link(p.url(), CvText.displayUrl(p.url()))).append("</p>");
                }
                b.append("</div>");
            }
        }
        if (!cv.skills().isEmpty()) {
            b.append("<h2>").append(esc(t.skills())).append("</h2>");
            for (var s : cv.skills()) {
                b.append("<p class=\"row\"><b>").append(esc(s.name())).append("</b> ")
                        .append(esc(String.join(" · ", s.items()))).append("</p>");
            }
        }
        if (!cv.education().isEmpty()) {
            b.append("<h2>").append(esc(t.education())).append("</h2>");
            for (var e : cv.education()) {
                b.append("<div class=\"entry\"><h3>").append(esc(e.qualification())).append("</h3>")
                        .append("<p class=\"meta\">")
                        .append(esc(join(e.institution(), e.location(), CvText.span(e.start(), e.end()))))
                        .append("</p></div>");
            }
        }
        if (!cv.certifications().isEmpty()) {
            b.append("<h2>").append(esc(t.certifications())).append("</h2>");
            for (var c : cv.certifications()) {
                b.append("<p class=\"row\"><b>").append(esc(c.name())).append("</b> ")
                        .append(esc(join(c.issuer(), CvText.month(c.issued()))));
                if (!c.url().isEmpty()) {
                    b.append(" · ").append(link(c.url(), CvText.displayUrl(c.url())));
                }
                b.append("</p>");
            }
        }
        if (!cv.languages().isEmpty()) {
            b.append("<h2>").append(esc(t.languages())).append("</h2><p>");
            List<String> spoken = cv.languages().stream()
                    .map(l -> esc(l.language() + " — " + t.level(l.level())))
                    .toList();
            b.append(String.join(" · ", spoken)).append("</p>");
        }

        b.append("<p class=\"privacy\">").append(esc(t.privacy())).append("</p>");
        return b.append("</body></html>").toString();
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
        b.append("<p class=\"tags\">").append(esc(String.join(" · ", tags))).append("</p>");
    }

    /** Non-empty parts joined with " · ". */
    static String join(String... parts) {
        return String.join(" · ", Arrays.stream(parts).filter(p -> p != null && !p.isBlank()).toList());
    }

    /** Paragraphs separated by blank lines or single newlines, as in the web view. */
    static List<String> paragraphs(String text) {
        return Arrays.stream(text.split("\\R")).map(String::strip).filter(p -> !p.isEmpty()).toList();
    }

    private static String link(String href, String text) {
        return "<a href=\"" + esc(href) + "\">" + esc(text) + "</a>";
    }

    /** XML escaping; also drops control characters that are not allowed in XML 1.0. */
    static String esc(String text) {
        StringBuilder out = new StringBuilder(text.length() + 16);
        text.codePoints().forEach(cp -> {
            switch (cp) {
                case '&' -> out.append("&amp;");
                case '<' -> out.append("&lt;");
                case '>' -> out.append("&gt;");
                case '"' -> out.append("&quot;");
                case '\'' -> out.append("&#39;");
                default -> {
                    if (cp >= 0x20 || cp == '\t' || cp == '\n' || cp == '\r') {
                        out.appendCodePoint(cp);
                    }
                }
            }
        });
        return out.toString();
    }
}
