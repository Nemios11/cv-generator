package io.github.nemios11.cvgenerator.export;

import io.github.nemios11.cvgenerator.domain.variant.CvVariant.Template;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv.Header;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigInteger;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.apache.poi.xwpf.usermodel.Borders;
import org.apache.poi.xwpf.usermodel.XWPFDocument;
import org.apache.poi.xwpf.usermodel.XWPFHyperlinkRun;
import org.apache.poi.xwpf.usermodel.XWPFParagraph;
import org.apache.poi.xwpf.usermodel.XWPFRun;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTPPr;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTPageMar;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTPageSz;
import org.openxmlformats.schemas.wordprocessingml.x2006.main.CTSectPr;
import org.springframework.stereotype.Component;

/**
 * The CV as DOCX (Apache POI), with the same content and order as the PDF.
 * One column, no tables, text boxes or images: what CV parsers and recruiters
 * editing the file expect. Both templates share the structure; the Portfolio
 * one has the accent color and typography of the web view on a white page,
 * since dark pages work badly in Word (ADR 0011). Colors keep WCAG AA contrast.
 */
@Component
public class DocxExporter {

    /** Colors and type of one template. */
    private record Style(String font, String ink, String muted, String accent, int nameSize, boolean upperHeadings) {}

    private static final Style ATS = new Style("Arial", "1A202C", "4A5568", "1A202C", 20, true);
    /**
     * Accent: the web purple darkened to 7.1:1 on white. Arial, not Inter: Word
     * replaces fonts that are not installed, and Inter rarely is.
     */
    private static final Style PORTFOLIO = new Style("Arial", "14091E", "4A4550", "6D28D9", 26, false);

    /** Twentieths of a point per millimetre. */
    private static final double TWIPS_PER_MM = 56.6929;

    public byte[] export(ResolvedCv cv, Template template) {
        Style s = template == Template.PORTFOLIO ? PORTFOLIO : ATS;
        CvText t = CvText.of(cv.language());
        Header h = cv.header();
        try (XWPFDocument doc = new XWPFDocument()) {
            page(doc);
            doc.getProperties().getCoreProperties().setTitle(h.fullName());
            doc.getProperties().getCoreProperties().setCreator(h.fullName());
            language(doc, cv.language().name().toLowerCase(Locale.ROOT));
            Writer w = new Writer(doc, s);

            w.text(doc.createParagraph(), h.fullName(), s.nameSize(), true, s.ink());
            if (!h.headline().isEmpty()) {
                boolean portfolio = template == Template.PORTFOLIO;
                w.text(doc.createParagraph(), h.headline(), 12, portfolio, portfolio ? s.accent() : s.muted());
            }
            for (String p : AtsHtml.paragraphs(h.summary())) {
                w.text(doc.createParagraph(), p, 10, false, s.ink());
            }
            w.contacts(h);

            if (!cv.experiences().isEmpty()) {
                w.heading(t.experience());
                for (var job : cv.experiences()) {
                    w.title(job.role() + " @ " + job.company());
                    w.meta(AtsHtml.join(t.period(job.start(), job.end()), job.location()));
                    w.bullets(job.bullets());
                    w.tags(job.technologies());
                }
            }
            if (!cv.projects().isEmpty()) {
                w.heading(t.projects());
                for (var p : cv.projects()) {
                    w.title(p.name());
                    for (String paragraph : AtsHtml.paragraphs(p.description())) {
                        w.text(doc.createParagraph(), paragraph, 10, false, s.ink());
                    }
                    w.bullets(p.highlights());
                    w.tags(p.technologies());
                    if (!p.url().isEmpty()) {
                        w.link(doc.createParagraph(), p.url(), CvText.displayUrl(p.url()));
                    }
                }
            }
            if (!cv.skills().isEmpty()) {
                w.heading(t.skills());
                for (var g : cv.skills()) {
                    XWPFParagraph row = doc.createParagraph();
                    w.run(row, g.name() + ": ", 10, true, s.ink());
                    w.run(row, String.join(" · ", g.items()), 10, false, s.ink());
                }
            }
            if (!cv.education().isEmpty()) {
                w.heading(t.education());
                for (var e : cv.education()) {
                    w.title(e.qualification());
                    w.meta(AtsHtml.join(e.institution(), e.location(), CvText.span(e.start(), e.end())));
                }
            }
            if (!cv.certifications().isEmpty()) {
                w.heading(t.certifications());
                for (var c : cv.certifications()) {
                    XWPFParagraph row = doc.createParagraph();
                    w.run(row, c.name(), 10, true, s.ink());
                    w.run(row, " · " + AtsHtml.join(c.issuer(), CvText.month(c.issued())), 10, false, s.ink());
                    if (!c.url().isEmpty()) {
                        w.run(row, " · ", 10, false, s.ink());
                        w.link(row, c.url(), CvText.displayUrl(c.url()));
                    }
                }
            }
            if (!cv.languages().isEmpty()) {
                w.heading(t.languages());
                List<String> spoken = cv.languages().stream()
                        .map(l -> l.language() + " — " + t.level(l.level()))
                        .toList();
                w.text(doc.createParagraph(), String.join(" · ", spoken), 10, false, s.ink());
            }

            XWPFParagraph privacy = doc.createParagraph();
            privacy.setSpacingBefore(360);
            w.text(privacy, t.privacy(), 8, false, s.muted());

            ByteArrayOutputStream out = new ByteArrayOutputStream(32 * 1024);
            doc.write(out);
            return out.toByteArray();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** A4 with the same margins as the PDF. */
    private static void page(XWPFDocument doc) {
        CTSectPr sect = doc.getDocument().getBody().addNewSectPr();
        CTPageSz size = sect.addNewPgSz();
        size.setW(BigInteger.valueOf(11906));
        size.setH(BigInteger.valueOf(16838));
        CTPageMar margin = sect.addNewPgMar();
        margin.setTop(mm(14));
        margin.setBottom(mm(16));
        margin.setLeft(mm(16));
        margin.setRight(mm(16));
    }

    private static BigInteger mm(double millimetres) {
        return BigInteger.valueOf(Math.round(millimetres * TWIPS_PER_MM));
    }

    /** Document language (w:lang of the default run style): screen readers pick the voice from it. */
    private static void language(XWPFDocument doc, String lang) {
        String tag = "it".equals(lang) ? "it-IT" : "en-GB";
        if (doc.getStyles() == null) {
            doc.createStyles();
        }
        doc.getStyles().setSpellingLanguage(tag);
    }

    /** Writes paragraphs in one template's style. */
    private record Writer(XWPFDocument doc, Style s) {

        void contacts(Header h) {
            List<Runnable> parts = new ArrayList<>();
            XWPFParagraph p = doc.createParagraph();
            if (!h.location().isEmpty()) parts.add(() -> run(p, h.location(), 10, false, s.ink()));
            if (!h.email().isEmpty()) parts.add(() -> link(p, "mailto:" + h.email(), h.email()));
            if (!h.phone().isEmpty()) parts.add(() -> run(p, h.phone(), 10, false, s.ink()));
            for (String url : List.of(h.linkedin(), h.github(), h.website())) {
                if (!url.isEmpty()) parts.add(() -> link(p, url, CvText.displayUrl(url)));
            }
            for (int i = 0; i < parts.size(); i++) {
                if (i > 0) run(p, " · ", 10, false, s.ink());
                parts.get(i).run();
            }
        }

        /** Section heading: Word's "Heading 1" outline level, bold, rule below. */
        void heading(String text) {
            XWPFParagraph p = doc.createParagraph();
            p.setSpacingBefore(240);
            p.setSpacingAfter(80);
            p.setBorderBottom(Borders.SINGLE);
            CTPPr ppr = p.getCTP().isSetPPr() ? p.getCTP().getPPr() : p.getCTP().addNewPPr();
            ppr.addNewOutlineLvl().setVal(BigInteger.ZERO);
            p.setKeepNext(true);
            String shown = s.upperHeadings() ? text.toUpperCase(Locale.ROOT) : text;
            text(p, shown, s.upperHeadings() ? 11 : 14, true, s.accent());
        }

        void title(String text) {
            XWPFParagraph p = doc.createParagraph();
            p.setSpacingBefore(120);
            p.setKeepNext(true);
            CTPPr ppr = p.getCTP().isSetPPr() ? p.getCTP().getPPr() : p.getCTP().addNewPPr();
            ppr.addNewOutlineLvl().setVal(BigInteger.ONE);
            text(p, text, 11, true, s.ink());
        }

        void meta(String text) {
            if (!text.isEmpty()) text(doc.createParagraph(), text, 10, false, s.muted());
        }

        void bullets(List<String> items) {
            for (String item : items) {
                XWPFParagraph p = doc.createParagraph();
                p.setIndentationLeft(284);
                p.setIndentationHanging(284);
                text(p, "• " + item, 10, false, s.ink());
            }
        }

        void tags(List<String> tags) {
            if (!tags.isEmpty()) text(doc.createParagraph(), String.join(" · ", tags), 9, false, s.accent());
        }

        void text(XWPFParagraph p, String text, int size, boolean bold, String color) {
            p.setSpacingAfter(Math.max(p.getSpacingAfter(), 60));
            run(p, text, size, bold, color);
        }

        void run(XWPFParagraph p, String text, int size, boolean bold, String color) {
            XWPFRun r = p.createRun();
            style(r, size, bold, color);
            r.setText(text);
        }

        void link(XWPFParagraph p, String url, String text) {
            XWPFHyperlinkRun r = p.createHyperlinkRun(url);
            style(r, 10, false, s.accent());
            r.setText(text);
        }

        private void style(XWPFRun r, int size, boolean bold, String color) {
            r.setFontFamily(s.font());
            r.setFontSize(size);
            r.setBold(bold);
            r.setColor(color);
        }
    }
}
