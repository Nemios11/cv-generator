package io.github.nemios11.cvgenerator.web;

import io.github.nemios11.cvgenerator.domain.profile.InvalidProfileException;
import io.github.nemios11.cvgenerator.domain.variant.InvalidVariantException;
import io.github.nemios11.cvgenerator.profile.ProfileService.ProfileNotFoundException;
import io.github.nemios11.cvgenerator.profile.ProfileService.ProfileVersionConflictException;
import io.github.nemios11.cvgenerator.translation.TranslationClient.InvalidTranslationRequestException;
import io.github.nemios11.cvgenerator.translation.TranslationClient.TranslationUnavailableException;
import io.github.nemios11.cvgenerator.variant.VariantService.VariantNotFoundException;
import io.github.nemios11.cvgenerator.variant.VariantService.VariantVersionConflictException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/**
 * Maps domain and application errors to RFC 9457 problem details. Messages are
 * generic and never echo submitted values back (they may contain personal data).
 */
@RestControllerAdvice
public class ApiExceptionHandler {

    private static final Logger LOG = LoggerFactory.getLogger(ApiExceptionHandler.class);

    @ExceptionHandler(InvalidProfileException.class)
    ProblemDetail invalidProfile(InvalidProfileException e) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.reason());
        problem.setTitle("Invalid profile");
        problem.setProperty("field", e.field());
        return problem;
    }

    @ExceptionHandler(ProfileNotFoundException.class)
    ProblemDetail notFound(ProfileNotFoundException e) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, "No profile exists yet.");
        problem.setTitle("Profile not found");
        return problem;
    }

    @ExceptionHandler(ProfileVersionConflictException.class)
    ProblemDetail conflict(ProfileVersionConflictException e) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.PRECONDITION_FAILED,
                "The profile was changed by another request. Reload it and try again.");
        problem.setTitle("Version conflict");
        return problem;
    }

    @ExceptionHandler(InvalidVariantException.class)
    ProblemDetail invalidVariant(InvalidVariantException e) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.reason());
        problem.setTitle("Invalid variant");
        problem.setProperty("field", e.field());
        return problem;
    }

    @ExceptionHandler(VariantNotFoundException.class)
    ProblemDetail variantNotFound(VariantNotFoundException e) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.NOT_FOUND, "No such variant.");
        problem.setTitle("Variant not found");
        return problem;
    }

    @ExceptionHandler(VariantVersionConflictException.class)
    ProblemDetail variantConflict(VariantVersionConflictException e) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.PRECONDITION_FAILED,
                "The variant was changed by another request. Reload it and try again.");
        problem.setTitle("Version conflict");
        return problem;
    }

    @ExceptionHandler(InvalidTranslationRequestException.class)
    ProblemDetail invalidTranslation(InvalidTranslationRequestException e) {
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, e.getMessage());
        problem.setTitle("Invalid translation request");
        problem.setProperty("field", e.field());
        return problem;
    }

    @ExceptionHandler(TranslationUnavailableException.class)
    ProblemDetail translationUnavailable(TranslationUnavailableException e) {
        LOG.warn("{}", e.getMessage());
        ProblemDetail problem = ProblemDetail.forStatusAndDetail(HttpStatus.SERVICE_UNAVAILABLE,
                "Machine translation is not available right now. Try again later.");
        problem.setTitle("Translation unavailable");
        return problem;
    }
}
