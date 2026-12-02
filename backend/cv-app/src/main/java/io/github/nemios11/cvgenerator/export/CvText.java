package io.github.nemios11.cvgenerator.export;

import io.github.nemios11.cvgenerator.domain.profile.LanguageSkill.Level;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant.Language;
import java.time.YearMonth;

/**
 * Fixed texts and formats of the exported CV, per language. They match the
 * views of the frontend (frontend/src/i18n).
 */
record CvText(
        String experience,
        String projects,
        String skills,
        String education,
        String certifications,
        String languages,
        String project,
        String present,
        String native_,
        String privacy) {

    static final CvText IT = new CvText(
            "Esperienze",
            "Progetti principali",
            "Competenze tecniche",
            "Formazione",
            "Certificazioni",
            "Lingue",
            "PROGETTO",
            "oggi",
            "madrelingua",
            "Autorizzo il trattamento dei dati personali contenuti nel presente curriculum vitae ai sensi del "
                    + "D.Lgs. 196/2003 e del Regolamento UE 2016/679 (GDPR).");

    static final CvText EN = new CvText(
            "Experience",
            "Main projects",
            "Technical skills",
            "Education",
            "Certifications",
            "Languages",
            "PROJECT",
            "Present",
            "native",
            "I authorize the processing of the personal data contained in this CV pursuant to Legislative "
                    + "Decree 196/2003 and EU Regulation 2016/679 (GDPR).");

    static CvText of(Language language) {
        return language == Language.IT ? IT : EN;
    }

    /** "07/2024"; empty for null. */
    static String month(YearMonth month) {
        return month == null ? "" : String.format("%02d/%d", month.getMonthValue(), month.getYear());
    }

    /** "01/2023 — 06/2024", "01/2023 — oggi" when ongoing. */
    String period(YearMonth start, YearMonth end) {
        return month(start) + " — " + (end == null ? present : month(end));
    }

    /** Education: the range if both ends are known, otherwise the one known month. */
    static String span(YearMonth start, YearMonth end) {
        if (start != null && end != null) {
            return month(start) + " — " + month(end);
        }
        return month(end != null ? end : start);
    }

    String level(Level level) {
        return level == Level.NATIVE ? native_ : level.name();
    }

    /** "https://www.example.com/me/" → "www.example.com/me", as in the ATS view. */
    static String displayUrl(String url) {
        return url.replaceFirst("(?i)^https?://", "").replaceFirst("/+$", "");
    }
}
