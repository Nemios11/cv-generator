package io.github.nemios11.cvgenerator.export;

import com.openhtmltopdf.outputdevice.helper.ExternalResourceControlPriority;
import com.openhtmltopdf.pdfboxout.PdfRendererBuilder;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant.Template;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import org.springframework.stereotype.Component;

/**
 * The CV as PDF: the XHTML of {@link AtsHtml} or {@link PortfolioHtml}
 * rendered by openhtmltopdf.
 * <ul>
 *   <li>Tagged PDF/UA (ADR 0011): headings, lists and reading order are in the
 *       structure tree, so screen readers and CV parsers read the document in
 *       order; the language and the title are set; fonts are embedded.</li>
 *   <li>No external resource is ever loaded.</li>
 * </ul>
 */
@Component
public class PdfExporter {

    public byte[] export(ResolvedCv cv, Template template) {
        String html = template == Template.PORTFOLIO ? PortfolioHtml.render(cv) : AtsHtml.render(cv);
        ByteArrayOutputStream out = new ByteArrayOutputStream(64 * 1024);
        PdfRendererBuilder builder = new PdfRendererBuilder();
        builder.useFastMode();
        builder.usePdfUaAccessibility(true);
        builder.withProducer("cv-generator");
        Fonts.register(builder);
        builder.useExternalResourceAccessControl((uri, type) -> false,
                ExternalResourceControlPriority.RUN_BEFORE_RESOLVING_URI);
        builder.useExternalResourceAccessControl((uri, type) -> false,
                ExternalResourceControlPriority.RUN_AFTER_RESOLVING_URI);
        builder.withHtmlContent(html, null);
        builder.toStream(out);
        try {
            builder.run();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        return out.toByteArray();
    }
}
