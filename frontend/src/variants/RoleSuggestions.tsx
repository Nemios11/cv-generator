import { useId, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { Wand2 } from "lucide-react";
import type { ProfileDto, TextDto, VariantDto } from "../api/types";
import { Section } from "../editor/fields";
import { applySuggestion, profileTechnologies, ROLES, suggest, technologiesFor, type Role } from "./roles";

const pick = (text: TextDto | undefined | null, lang: "it" | "en"): string =>
  ((lang === "it" ? text?.it : text?.en)?.trim() || (lang === "it" ? text?.en : text?.it)?.trim()) ?? "";

/**
 * "Suggestions by role": choose a role, adjust the technologies, see what would
 * be hidden and apply it to the selection below (ADR 0011).
 */
export function RoleSuggestions({
  profile,
  draft,
  change,
}: {
  profile: ProfileDto;
  draft: VariantDto;
  change: (update: (v: VariantDto) => VariantDto) => void;
}) {
  const { t } = useTranslation();
  const roleId = useId();
  const [role, setRole] = useState<Role | "">("");
  const [chosen, setChosen] = useState<string[]>([]);
  const technologies = useMemo(() => profileTechnologies(profile), [profile]);
  const suggestion = useMemo(() => suggest(profile, chosen), [profile, chosen]);

  const names = useMemo(() => {
    const map = new Map<string, string>();
    for (const e of profile.experiences ?? []) {
      if (e.id) map.set(e.id, [pick(e.role, draft.language), e.company].filter(Boolean).join(" @ "));
    }
    for (const p of profile.projects ?? []) {
      if (p.id) map.set(p.id, pick(p.name, draft.language));
    }
    return map;
  }, [profile, draft.language]);

  if (technologies.length === 0) {
    return (
      <Section id="variant-role" title={t("variants.role.title")}>
        <p className="field-hint">{t("variants.role.noTechnologies")}</p>
      </Section>
    );
  }

  function chooseRole(next: Role | "") {
    setRole(next);
    setChosen(next ? technologiesFor(next, technologies) : []);
  }

  function apply() {
    if (!role) return;
    const roleName = t(`variants.role.roles.${role}`);
    change((v) => {
      const next = applySuggestion(v, suggestion);
      // A CV still called with the default name takes the role as name.
      return v.name === t("variants.newName") ? { ...next, name: roleName } : next;
    });
  }

  return (
    <Section id="variant-role" title={t("variants.role.title")}>
      <p className="field-hint">{t("variants.role.intro")}</p>
      <div className="field">
        <label htmlFor={roleId}>{t("variants.role.role")}</label>
        <select id={roleId} value={role} onChange={(e) => chooseRole(e.target.value as Role | "")}>
          <option value="">{t("variants.role.choose")}</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {t(`variants.role.roles.${r}`)}
            </option>
          ))}
        </select>
      </div>

      {role ? (
        <>
          <fieldset className="field role-technologies">
            <legend>{t("variants.role.technologies")}</legend>
            <div className="role-chips">
              {technologies.map((tech) => (
                <label key={tech} className="checkbox">
                  <input
                    type="checkbox"
                    checked={chosen.includes(tech)}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setChosen((list) => (checked ? [...list, tech] : list.filter((x) => x !== tech)));
                    }}
                  />
                  {tech}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="role-outcome" role="status">
            {suggestion.hide.length === 0 ? (
              <p className="field-hint">{t("variants.role.nothingToHide")}</p>
            ) : (
              <>
                <p className="field-hint">{t("variants.role.willHide", { count: suggestion.hide.length })}</p>
                <ul>
                  {suggestion.hide.map((id) => (
                    <li key={id}>{names.get(id) || t("variants.untitled")}</li>
                  ))}
                </ul>
              </>
            )}
            <p className="field-hint">{t("variants.role.untouched")}</p>
          </div>
          <button type="button" className="add-button" onClick={apply}>
            <Wand2 size={14} aria-hidden="true" />
            {t("variants.role.apply")}
          </button>
        </>
      ) : null}
    </Section>
  );
}
