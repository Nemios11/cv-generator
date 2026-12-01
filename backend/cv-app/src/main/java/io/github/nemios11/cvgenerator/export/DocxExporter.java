package io.github.nemios11.cvgenerator.export;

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
 * ATS CV as DOCX (Apache POI), with the same content and order as the PDF.
 * One column, no tables, text boxes or images: what CV parsers and recruiters
 * editing the file expect.
 */
@Component
public class DocxExporter {

    private static final String FONT = "Arial";
    private static final String INK = "1A202C";
    private static final String MUTED = "4A5568";
    /** Twentieths of a point per millimetre. */
    private static final double TWIPS_PER_MM = 56.6929;

    public byte[] export(ResolvedCv cv) {
        CvText t = CvText.of(cv.language());
        Header h = cv.header();
        try (XWPFDocument doc = new XWPFDocument()) {
            page(doc);
            doc.getProperties().getCoreProperties().setTitle(h.fullName());
            doc.getProperties().getCoreProperties().setCreator(h.fullName());

            text(doc.createParagraph(), h.fullName(), 20, true, INK);
            if (!h.headline().isEmpty()) {
                text(doc.createParagraph(), h.headline(), 12, false, MUTED);
            }
            for (String p : AtsHtml.paragraphs(h.summary())) {
                text(doc.createParagraph(), p, 10, false, INK);
            }
            contacts(doc, h);

            if (!cv.experiences().isEmpty()) {
                heading(doc, t.experience());
                for (var job : cv.experiences()) {
                    title(doc, job.role() + " @ " + job.company());
                    meta(doc, AtsHtml.join(t.period(job.start(), job.end()), job.location()));
                    bullets(doc, job.bullets());
                    tags(doc, job.technologies());
                }
            }
            if (!cv.projects().isEmpty()) {
                heading(doc, t.projects());
                for (var p : cv.projects()) {
                    title(doc, p.name());
                    for (String paragraph : AtsHtml.paragraphs(p.description())) {
                        text(doc.createParagraph(), paragraph, 10, false, INK);
                    }
                    bullets(doc, p.highlights());
                    tags(doc, p.technologies());
                    if (!p.url().isEmpty()) {
                        link(doc.createParagraph(), p.url(), CvText.displayUrl(p.url()));
                    }
                }
            }
            if (!cv.skills().isEmpty()) {
                heading(doc, t.skills());
                for (var s : cv.skills()) {
                    XWPFParagraph row = doc.createParagraph();
                    run(row, s.name() + ": ", 10, true, INK);
                    run(row, String.join(" · ", s.items()), 10, false, INK);
                }
            }
            if (!cv.education().isEmpty()) {
                heading(doc, t.education());
                for (var e : cv.education()) {
                    title(doc, e.qualification());
                    meta(doc, AtsHtml.join(e.institution(), e.location(), CvText.span(e.start(), e.end())));
                }
            }
            if (!cv.certifications().isEmpty()) {
                heading(doc, t.certifications());
                for (var c : cv.certifications()) {
                    XWPFParagraph row = doc.createParagraph();
                    run(row, c.name(), 10, true, INK);
                    run(row, " · " + AtsHtml.join(c.issuer(), CvText.month(c.issued())), 10, false, INK);
                    if (!c.url().isEmpty()) {
                        run(row, " · ", 10, false, INK);
                        link(row, c.url(), CvText.displayUrl(c.url()));
                    }
                }
            }
            if (!cv.languages().isEmpty()) {
                heading(doc, t.languages());
                List<String> spoken = cv.languages().stream()
                        .map(l -> l.language() + " — " + t.level(l.level()))
                        .toList();
                text(doc.createParagraph(), String.join(" · ", spoken), 10, false, INK);
            }

            XWPFParagraph privacy = doc.createParagraph();
            privacy.setSpacingBefore(360);
            text(privacy, t.privacy(), 8, false, MUTED);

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

    private static void contacts(XWPFDocument doc, Header h) {
        List<Runnable> parts = new ArrayList<>();
        XWPFParagraph p = doc.createParagraph();
        if (!h.location().isEmpty()) parts.add(() -> run(p, h.location(), 10, false, INK));
        if (!h.email().isEmpty()) parts.add(() -> link(p, "mailto:" + h.email(), h.email()));
        if (!h.phone().isEmpty()) parts.add(() -> run(p, h.phone(), 10, false, INK));
        for (String url : List.of(h.linkedin(), h.github(), h.website())) {
            if (!url.isEmpty()) parts.add(() -> link(p, url, CvText.displayUrl(url)));
        }
        for (int i = 0; i < parts.size(); i++) {
            if (i > 0) run(p, " · ", 10, false, INK);
            parts.get(i).run();
        }
    }

    /** Section heading: Word's "Heading 1" outline level, bold, upper case, rule below. */
    private static void heading(XWPFDocument doc, String text) {
        XWPFParagraph p = doc.createParagraph();
        p.setSpacingBefore(240);
        p.setSpacingAfter(80);
        p.setBorderBottom(Borders.SINGLE);
        CTPPr ppr = p.getCTP().isSetPPr() ? p.getCTP().getPPr() : p.getCTP().addNewPPr();
        ppr.addNewOutlineLvl().setVal(BigInteger.ZERO);
        p.setKeepNext(true);
        text(p, text.toUpperCase(Locale.ROOT), 11, true, INK);
    }

    private static void title(XWPFDocument doc, String text) {
        XWPFParagraph p = doc.createParagraph();
        p.setSpacingBefore(120);
        p.setKeepNext(true);
        text(p, text, 11, true, INK);
    }

    private static void meta(XWPFDocument doc, String text) {
        if (!text.isEmpty()) text(doc.createParagraph(), text, 10, false, MUTED);
    }

    private static void bullets(XWPFDocument doc, List<String> items) {
        for (String item : items) {
            XWPFParagraph p = doc.createParagraph();
            p.setIndentationLeft(284);
            p.setIndentationHanging(284);
            text(p, "• " + item, 10, false, INK);
        }
    }

    private static void tags(XWPFDocument doc, List<String> tags) {
        if (!tags.isEmpty()) text(doc.createParagraph(), String.join(" · ", tags), 9, false, INK);
    }

    private static void text(XWPFParagraph p, String text, int size, boolean bold, String color) {
        p.setSpacingAfter(Math.max(p.getSpacingAfter(), 60));
        run(p, text, size, bold, color);
    }

    private static void run(XWPFParagraph p, String text, int size, boolean bold, String color) {
        XWPFRun r = p.createRun();
        style(r, size, bold, color);
        r.setText(text);
    }

    private static void link(XWPFParagraph p, String url, String text) {
        XWPFHyperlinkRun r = p.createHyperlinkRun(url);
        style(r, 10, false, INK);
        r.setText(text);
    }

    private static void style(XWPFRun r, int size, boolean bold, String color) {
        r.setFontFamily(FONT);
        r.setFontSize(size);
        r.setBold(bold);
        r.setColor(color);
    }
}
