package io.github.nemios11.cvgenerator.export;

import com.openhtmltopdf.outputdevice.helper.BaseRendererBuilder.FontStyle;
import com.openhtmltopdf.pdfboxout.PdfRendererBuilder;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;

/**
 * Inter (SIL OFL 1.1, resources/fonts), embedded in every PDF: PDF/UA requires
 * embedded fonts, and it is the typeface of the web view. Read once.
 */
final class Fonts {

    static final String FAMILY = "Inter";

    private static final byte[] REGULAR = load("Inter-Regular.ttf");
    private static final byte[] SEMIBOLD = load("Inter-SemiBold.ttf");
    private static final byte[] BOLD = load("Inter-Bold.ttf");

    private Fonts() {}

    static void register(PdfRendererBuilder builder) {
        builder.useFont(() -> new ByteArrayInputStream(REGULAR), FAMILY, 400, FontStyle.NORMAL, true);
        builder.useFont(() -> new ByteArrayInputStream(SEMIBOLD), FAMILY, 600, FontStyle.NORMAL, true);
        builder.useFont(() -> new ByteArrayInputStream(BOLD), FAMILY, 700, FontStyle.NORMAL, true);
    }

    private static byte[] load(String name) {
        try (InputStream in = Fonts.class.getResourceAsStream("/fonts/" + name)) {
            if (in == null) {
                throw new IllegalStateException("font not found: " + name);
            }
            return in.readAllBytes();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
