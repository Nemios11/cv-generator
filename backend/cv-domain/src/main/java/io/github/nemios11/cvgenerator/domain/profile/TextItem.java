package io.github.nemios11.cvgenerator.domain.profile;

import static io.github.nemios11.cvgenerator.domain.profile.Checks.requireId;
import static io.github.nemios11.cvgenerator.domain.profile.Checks.requireLocalized;

import java.util.UUID;

/**
 * One element of a list inside an entry: a bullet of an experience, a highlight
 * of a project, a skill of a group. The stable id lets a CV variant hide it
 * even after the list is edited or reordered.
 */
public record TextItem(UUID id, LocalizedText text) {

    public TextItem {
        id = requireId("id", id);
        text = requireLocalized("text", text);
    }

    public static TextItem of(UUID id, String it, String en) {
        return new TextItem(id, LocalizedText.of(it, en));
    }
}
