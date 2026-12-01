package io.github.nemios11.cvgenerator.variant;

import io.github.nemios11.cvgenerator.domain.UserId;
import io.github.nemios11.cvgenerator.domain.variant.CvVariant;
import io.github.nemios11.cvgenerator.domain.variant.InvalidVariantException;
import io.github.nemios11.cvgenerator.domain.variant.ResolvedCv;
import io.github.nemios11.cvgenerator.profile.ProfileService.ProfileDeleted;
import io.github.nemios11.cvgenerator.profile.ProfileService;
import io.github.nemios11.cvgenerator.variant.VariantStore.StoredVariant;
import java.util.List;
import java.util.UUID;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Service;

/**
 * Use cases on the caller's CV variants. As for the profile, the owner always
 * comes from the token; a variant id of another user behaves as unknown (404).
 */
@Service
public class VariantService {

    private final VariantStore store;
    private final ProfileService profiles;

    public VariantService(VariantStore store, ProfileService profiles) {
        this.store = store;
        this.profiles = profiles;
    }

    public List<StoredVariant> list(UserId caller) {
        return store.list(caller);
    }

    public StoredVariant get(UserId caller, UUID id) {
        return store.find(caller, id).orElseThrow(VariantNotFoundException::new);
    }

    /** Creates a variant with a new id; the id in the request, if any, is ignored. */
    public StoredVariant create(UserId caller, VariantDto body) {
        if (store.count(caller) >= CvVariant.MAX_PER_OWNER) {
            throw new InvalidVariantException("variants", "at most " + CvVariant.MAX_PER_OWNER + " per user");
        }
        return store.insert(body.toDomain(UUID.randomUUID(), caller));
    }

    /**
     * Replaces a variant.
     *
     * @param expectedVersion from If-Match; {@code null} replaces whatever is stored
     */
    public StoredVariant update(UserId caller, UUID id, VariantDto body, Long expectedVersion) {
        CvVariant variant = body.toDomain(id, caller);
        long expected = expectedVersion != null ? expectedVersion : get(caller, id).version();
        return store.update(variant, expected).orElseThrow(() -> store.find(caller, id).isPresent()
                ? new VariantVersionConflictException()
                : new VariantNotFoundException());
    }

    /** The profile is gone: its variants are personal data derived from it. */
    @EventListener
    public void onProfileDeleted(ProfileDeleted event) {
        store.deleteAll(event.owner());
    }

    public void delete(UserId caller, UUID id) {
        if (!store.delete(caller, id)) {
            throw new VariantNotFoundException();
        }
    }

    /** The CV of a variant, from the caller's current profile. */
    public Resolved resolve(UserId caller, UUID id) {
        CvVariant variant = get(caller, id).variant();
        return new Resolved(variant, variant.apply(profiles.get(caller).profile()));
    }

    public record Resolved(CvVariant variant, ResolvedCv cv) {}

    public static class VariantNotFoundException extends RuntimeException {
        public VariantNotFoundException() {
            super("variant not found");
        }
    }

    public static class VariantVersionConflictException extends RuntimeException {
        public VariantVersionConflictException() {
            super("the variant was modified by another request");
        }
    }
}
