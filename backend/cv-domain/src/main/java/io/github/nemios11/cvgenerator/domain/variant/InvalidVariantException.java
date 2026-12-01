package io.github.nemios11.cvgenerator.domain.variant;

/** A CV variant invariant was violated; {@code field} names the offending input. */
public class InvalidVariantException extends RuntimeException {

    private final String field;
    private final String reason;

    public InvalidVariantException(String field, String reason) {
        super(field + ": " + reason);
        this.field = field;
        this.reason = reason;
    }

    public String field() {
        return field;
    }

    public String reason() {
        return reason;
    }
}
