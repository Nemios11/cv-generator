package io.github.nemios11.cvgenerator.web;

/** ETag / If-Match handling for resources versioned with a row counter. */
public final class ETags {

    /** A version no stored row can have: an unparseable If-Match never matches. */
    public static final long NO_MATCH = -1;

    private ETags() {}

    public static String of(long version) {
        return "\"" + version + "\"";
    }

    /**
     * Accepts {@code "3"} or {@code W/"3"}.
     *
     * @return {@code null} without If-Match, {@link #NO_MATCH} when it is not a version
     */
    public static Long parse(String ifMatch) {
        if (ifMatch == null || ifMatch.isBlank()) {
            return null;
        }
        String value = ifMatch.strip();
        if (value.startsWith("W/")) {
            value = value.substring(2);
        }
        value = value.replace("\"", "");
        try {
            long version = Long.parseLong(value);
            return version < 0 ? NO_MATCH : version;
        } catch (NumberFormatException e) {
            return NO_MATCH;
        }
    }
}
