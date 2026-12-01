package io.github.nemios11.cvgenerator.variant;

import io.github.nemios11.cvgenerator.domain.UserId;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * Persistence port for CV variants. Every operation takes the owner: a variant
 * of another user is indistinguishable from one that does not exist.
 */
public interface VariantStore {

    /** The owner's variants, most recently updated first. */
    List<StoredVariant> list(UserId owner);

    Optional<StoredVariant> find(UserId owner, UUID id);

    int count(UserId owner);

    StoredVariant insert(CvVariant variant);

    /** @return the stored variant, or empty if it does not exist or the version differs */
    Optional<StoredVariant> update(CvVariant variant, long expectedVersion);

    /** @return {@code true} if a variant was deleted */
    boolean delete(UserId owner, UUID id);

    /** Erases every variant of the owner (profile deletion). */
    void deleteAll(UserId owner);

    record StoredVariant(CvVariant variant, long version) {}
}
