import { useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FileArchive } from "lucide-react";
import { displayMonth } from "../api/toCvData";
import type { ProfileDto } from "../api/types";
import { toDraft, toPayload, type Draft } from "../editor/draft";
import { Section } from "../editor/fields";
import type { Lang } from "../editor/translate";
import { ArchiveError, readArchive } from "./archive";
import { isEmpty, parseLinkedIn } from "./linkedin";
import {
  applyPlan,
  buildPlan,
  countChosen,
  defaultDecisions,
  NEW_GROUP,
  ONGOING,
  type Change,
  type Decisions,
  type Display,
  type ImportPlan,
  type ListSection,
} from "./merge";

const SECTIONS: ListSection[] = ["experiences", "projects", "education", "certifications", "languages"];

/** Name of the skill group created for the imported skills. */
const NEW_GROUP_NAME = { it: "Altre competenze", en: "Other skills" };

interface Review {
  base: Draft;
  plan: ImportPlan;
  decisions: Decisions;
}

/**
 * Import from the ZIP of LinkedIn's data export (ADR 0010). The archive is
 * read in the browser; the result is a profile to review in the editor, which
 * saves it as usual. Nothing is saved here.
 */
export function ImportPage({
  current,
  onApply,
  onCancel,
}: {
  current: ProfileDto | null;
  onApply: (profile: ProfileDto) => void;
  onCancel: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [lang, setLang] = useState<Lang>(i18n.language.startsWith("it") ? "it" : "en");
  const [review, setReview] = useState<Review | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reading, setReading] = useState(false);
  const fileId = useId();

  async function read(file: File) {
    setError(null);
    setReading(true);
    try {
      const data = parseLinkedIn(await readArchive(file), lang);
      if (isEmpty(data)) throw new ArchiveError("notLinkedIn");
      const base = toDraft(current ?? { header: { fullName: "" } });
      const plan = buildPlan(base, data, lang);
      setReview({ base, plan, decisions: defaultDecisions(plan) });
    } catch (e) {
      setError(t(`import.error.${e instanceof ArchiveError ? e.code : "notZip"}`));
    } finally {
      setReading(false);
    }
  }

  function decide(update: (d: Decisions) => Decisions) {
    setReview((r) => (r ? { ...r, decisions: update(r.decisions) } : r));
  }

  if (!review) {
    return (
      <div className="editor-layout">
        <div />
        <div className="editor import">
          <h1>{t("import.title")}</h1>
          <p className="editor-intro">{t("import.intro")}</p>
          <ol className="import-steps">
            <li>{t("import.step1")}</li>
            <li>{t("import.step2")}</li>
            <li>{t("import.step3")}</li>
          </ol>
          <p className="field-hint">{t("import.privacy")}</p>

          <fieldset className="field">
            <legend>{t("import.language")}</legend>
            <div className="import-choice-row">
              {(["it", "en"] as const).map((l) => (
                <label key={l} className="checkbox">
                  <input type="radio" name="import-lang" checked={lang === l} onChange={() => setLang(l)} />
                  {t(`import.lang.${l}`)}
                </label>
              ))}
            </div>
            <span className="field-hint">{t("import.languageHint")}</span>
          </fieldset>

          <div className="field">
            <label htmlFor={fileId}>{t("import.file")}</label>
            <input
              id={fileId}
              type="file"
              accept=".zip,application/zip"
              disabled={reading}
              data-testid="linkedin-file"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void read(file);
              }}
            />
          </div>
          {reading ? <p className="field-hint" role="status">{t("import.reading")}</p> : null}
          {error ? (
            <p className="notice error" role="alert">
              {error}
            </p>
          ) : null}

          <div className="editor-footer">
            <span className="editor-state" />
            <div className="editor-footer-actions">
              <button type="button" onClick={onCancel}>
                {t("import.cancel")}
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const { base, plan, decisions } = review;
  const chosen = countChosen(plan, decisions);
  const proposals = plan.header.length + plan.matched.length + plan.added.length + plan.skills.length;
  const shown = SECTIONS.filter((s) => plan.matched.some((m) => m.section === s) || plan.added.some((a) => a.section === s));

  const value = (display: Display, v: string): string => {
    if (!v.trim()) return t("import.empty");
    if (display === "month") return displayMonth(v);
    if (display === "end") return v === ONGOING ? t("editor.ongoing") : displayMonth(v);
    if (display === "level") return v === "NATIVE" ? t("nativeSpeaker") : v;
    return v;
  };

  const changeRow = (c: Change) => (
    <fieldset key={c.key} className={`import-change${c.conflict ? " is-conflict" : ""}`}>
      <legend>
        {t(c.label)}
        {c.conflict ? <span className="import-badge">{t("import.conflict")}</span> : null}
      </legend>
      <label className="import-option">
        <input
          type="radio"
          name={c.key}
          checked={!decisions.take[c.key]}
          onChange={() => decide((d) => ({ ...d, take: { ...d.take, [c.key]: false } }))}
        />
        <span className="import-source">{t("import.keepProfile")}</span>
        <span className="import-value">{value(c.display, c.current)}</span>
      </label>
      <label className="import-option">
        <input
          type="radio"
          name={c.key}
          checked={!!decisions.take[c.key]}
          onChange={() => decide((d) => ({ ...d, take: { ...d.take, [c.key]: true } }))}
        />
        <span className="import-source">{t("import.takeLinkedIn")}</span>
        <span className="import-value">{value(c.display, c.incoming)}</span>
      </label>
      {c.approximate ? <span className="field-hint">{t("import.yearOnly")}</span> : null}
    </fieldset>
  );

  const card = (key: string, title: ReactNode, children: ReactNode) => (
    <div key={key} className="entry-card">
      <header>
        <h3>{title}</h3>
      </header>
      {children}
    </div>
  );

  return (
    <div className="editor-layout">
      <nav className="editor-nav" aria-label={t("import.title")}>
        <ul>
          {plan.header.length > 0 ? (
            <li>
              <a href="#import-header">{t("editor.section.header")}</a>
            </li>
          ) : null}
          {shown.map((s) => (
            <li key={s}>
              <a href={`#import-${s}`}>{t(`editor.section.${s}`)}</a>
            </li>
          ))}
          {plan.skills.length > 0 ? (
            <li>
              <a href="#import-skills">{t("editor.section.skillGroups")}</a>
            </li>
          ) : null}
        </ul>
      </nav>

      <div className="editor import">
        <h1>{t("import.reviewTitle")}</h1>
        <p className="editor-intro">
          {proposals === 0 ? t("import.nothingNew") : t("import.reviewIntro", { lang: t(`import.lang.${lang}`) })}
        </p>
        {plan.unchanged > 0 ? <p className="field-hint">{t("import.unchanged", { count: plan.unchanged })}</p> : null}

        {plan.header.length > 0 ? (
          <Section id="import-header" title={t("editor.section.header")}>
            {plan.header.map(changeRow)}
          </Section>
        ) : null}

        {shown.map((section) => (
          <Section key={section} id={`import-${section}`} title={t(`editor.section.${section}`)}>
            {plan.matched
              .filter((m) => m.section === section)
              .map((m) =>
                card(m.key, <>{m.label} <span className="import-badge muted">{t("import.inProfile")}</span></>, m.changes.map(changeRow)),
              )}
            {plan.added
              .filter((a) => a.section === section)
              .map((a) =>
                card(
                  a.key,
                  <label className="checkbox import-add">
                    <input
                      type="checkbox"
                      checked={!!decisions.add[a.key]}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        decide((d) => ({ ...d, add: { ...d.add, [a.key]: checked } }));
                      }}
                    />
                    {t("import.add", { name: a.label })}
                    <span className="import-badge">{t("import.new")}</span>
                  </label>,
                  <>
                    <dl className="import-details">
                      {a.details.map((detail) => (
                        <div key={detail.label}>
                          <dt>{t(detail.label)}</dt>
                          <dd>{value(detail.display, detail.value)}</dd>
                        </div>
                      ))}
                    </dl>
                    {a.approximate ? <p className="field-hint">{t("import.yearOnly")}</p> : null}
                  </>,
                ),
              )}
          </Section>
        ))}

        {plan.skills.length > 0 ? (
          <Section id="import-skills" title={t("editor.section.skillGroups")}>
            <p className="field-hint">{t("import.skillsHint")}</p>
            <div className="import-skills">
              {plan.skills.map((skill) => (
                <label key={skill} className="checkbox">
                  <input
                    type="checkbox"
                    checked={!!decisions.skills[skill]}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      decide((d) => ({ ...d, skills: { ...d.skills, [skill]: checked } }));
                    }}
                  />
                  {skill}
                </label>
              ))}
            </div>
            <div className="field">
              <label htmlFor="import-skill-group">{t("import.skillGroup")}</label>
              <select
                id="import-skill-group"
                value={decisions.skillGroup}
                onChange={(e) => {
                  const group = e.target.value;
                  decide((d) => ({ ...d, skillGroup: group }));
                }}
              >
                <option value={NEW_GROUP}>{t("import.newGroup", { name: NEW_GROUP_NAME[lang] })}</option>
                {base.skillGroups.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name[lang] || g.name.it || g.name.en}
                  </option>
                ))}
              </select>
            </div>
          </Section>
        ) : null}

        <div className="editor-footer">
          <span className="editor-state" role="status">
            {t("import.chosen", { count: chosen })}
          </span>
          <div className="editor-footer-actions">
            <button type="button" onClick={() => setReview(null)}>
              {t("import.otherFile")}
            </button>
            <button type="button" onClick={onCancel}>
              {t("import.cancel")}
            </button>
            <button
              type="button"
              className="primary icon-text"
              disabled={chosen === 0}
              onClick={() => onApply(toPayload(applyPlan(base, plan, decisions, NEW_GROUP_NAME)))}
            >
              <FileArchive size={15} aria-hidden="true" />
              {t("import.apply")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
