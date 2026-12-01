package io.github.nemios11.cvgenerator.variant;

import io.github.nemios11.cvgenerator.domain.UserId;
import io.github.nemios11.cvgenerator.variant.VariantStore.StoredVariant;
import io.github.nemios11.cvgenerator.web.ETags;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.net.URI;
import java.util.List;
import java.util.UUID;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The caller's CV variants. Concurrency control uses {@code ETag} / {@code If-Match}, as for the profile. */
@RestController
@RequestMapping("/api/variants")
@Tag(name = "Variants", description = "Targeted CVs derived from the profile")
public class VariantController {

    private final VariantService service;

    public VariantController(VariantService service) {
        this.service = service;
    }

    @GetMapping
    @Operation(summary = "List my variants", description = "Most recently updated first.")
    public List<VariantDto> list(@AuthenticationPrincipal Jwt jwt) {
        return service.list(caller(jwt)).stream().map(s -> VariantDto.of(s.variant())).toList();
    }

    @PostMapping
    @Operation(summary = "Create a variant", description = "201 with Location and ETag. At most 50 per user.")
    public ResponseEntity<VariantDto> create(@AuthenticationPrincipal Jwt jwt, @RequestBody VariantDto body) {
        StoredVariant stored = service.create(caller(jwt), body);
        return ResponseEntity.created(URI.create("/api/variants/" + stored.variant().id()))
                .eTag(ETags.of(stored.version()))
                .body(VariantDto.of(stored.variant()));
    }

    @GetMapping("/{id}")
    @Operation(summary = "Read a variant")
    public ResponseEntity<VariantDto> get(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        return ok(service.get(caller(jwt), id));
    }

    @PutMapping("/{id}")
    @Operation(summary = "Replace a variant",
            description = "Send If-Match with the last ETag to avoid overwriting concurrent changes (412).")
    public ResponseEntity<VariantDto> put(
            @AuthenticationPrincipal Jwt jwt,
            @PathVariable UUID id,
            @RequestBody VariantDto body,
            @Parameter(description = "ETag returned by a previous read or write")
            @RequestHeader(name = HttpHeaders.IF_MATCH, required = false) String ifMatch) {
        return ok(service.update(caller(jwt), id, body, ETags.parse(ifMatch)));
    }

    @DeleteMapping("/{id}")
    @Operation(summary = "Delete a variant")
    public ResponseEntity<Void> delete(@AuthenticationPrincipal Jwt jwt, @PathVariable UUID id) {
        service.delete(caller(jwt), id);
        return ResponseEntity.noContent().build();
    }

    static UserId caller(Jwt jwt) {
        return new UserId(jwt.getSubject());
    }

    private static ResponseEntity<VariantDto> ok(StoredVariant stored) {
        return ResponseEntity.ok().eTag(ETags.of(stored.version())).body(VariantDto.of(stored.variant()));
    }
}
