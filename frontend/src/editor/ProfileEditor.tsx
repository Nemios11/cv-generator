import { useEffect, useId, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Languages, Plus } from "lucide-react";
import type { ProfileDto } from "../api/types";
import {
  create,
  LEVELS,
  LIMITS,
  toDraft,
  toPayload,
  validate,
  type Draft,
  type DraftLanguage,
  type Errors,
  type Text,
} from "./draft";
import {
  AutoTranslated,
  ItemControls,
  LocalizedField,
  LocalizedListField,
  MonthField,
  Section,
  TagsField,
  TextField,
  move,
} from "./fields";
import { fillTranslations, missingTranslations, type Lang, type Translate } from "./translate";

type ListKey = "experiences" | "projects" | "skillGroups" | "education" | "certifications" | "languages";

const SECTIONS = ["header", "experiences", "projects", "skillGroups", "education", "certifications", "languages"] as const;

/**
 * Form for the whole career profile. It edits a local draft and hands the API
 * payload to `onSave` (which returns whether the save succeeded); nothing is
 * sent while the draft has validation errors.
 */
export function ProfileEditor({
  initial,
  onSave,
  onClose,
  busy,
  notice,
  translate,
  pending = false,
}: {
  initial: ProfileDto;
  onSave: (profile: ProfileDto) => Promise<boolean>;
  onClose: () => void;
  busy: boolean;
  /** Outcome of the last save, shown in the footer that stays on screen. */
  notice?: { kind: "error" | "info"; text: string } | null;
  /** Machine translation; without it (demo) the translate buttons are not shown. */
  translate?: Translate;
  /** `initial` is not saved yet (e.g. the result of an import): the editor starts dirty. */
  pending?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [draft, setDraft] = useState<Draft>(() => toDraft(initial));
  const [dirty, setDirty] = useState(pending);
  const [submitted, setSubmitted] = useState(false);
  const errors: Errors = useMemo(() => (submitted ? validate(draft) : {}), [draft, submitted]);
  const [autoFilled, setAutoFilled] = useState(() => new WeakMap<object, Lang>());
  const [translating, setTranslating] = useState(false);
  // Opened on an import: the page's message (what to do with it) stays until the first save.
  const [translateNotice, setTranslateNotice] = useState<{ kind: "error" | "info"; text: string } | null>(() =>
    pending && notice?.kind === "info" ? notice : null,
  );
  /** A save error from the page wins over the outcome of a translation. */
  const shown = notice?.kind === "error" ? notice : translateNotice;
  const errorCount = Object.keys(errors).length;
  const err = (path: string) => errors[path];

  // The editor uses the dark theme even if the CV was last shown as ATS.
  useEffect(() => {
    delete document.body.dataset.template;
    document.documentElement.lang = i18n.language.startsWith("it") ? "it" : "en";
  }, [i18n.language]);

  // Warn before leaving the page with unsaved changes.
  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  function change(update: (d: Draft) => Draft) {
    setDraft(update);
    setDirty(true);
  }

  function setHeader<K extends keyof Draft["header"]>(key: K, value: Draft["header"][K]) {
    change((d) => ({ ...d, header: { ...d.header, [key]: value } }));
  }

  /** Patches the entry `index` of a list section. */
  function patch<K extends ListKey>(key: K, index: number, value: Partial<Draft[K][number]>) {
    change((d) => ({ ...d, [key]: d[key].map((item, i) => (i === index ? { ...item, ...value } : item)) }));
  }

  function setList<K extends ListKey>(key: K, items: Draft[K]) {
    change((d) => ({ ...d, [key]: items }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitted(true);
    if (Object.keys(validate(draft)).length > 0) {
      // Focus the first invalid control once the errors are rendered.
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.editor [aria-invalid="true"]')?.focus());
      return;
    }
    if (await onSave(toPayload(draft))) {
      setDirty(false);
      // Saved: the outcome of the last translation is no longer news.
      setTranslateNotice(null);
    }
  }

  /** Fills the empty `to` fields from the `from` ones, as a draft to review. */
  async function autoTranslate(from: Lang, to: Lang) {
    if (!translate) return;
    const texts = missingTranslations(draft, from, to);
    if (texts.length === 0) {
      setTranslateNotice({ kind: "info", text: t("editor.nothingToTranslate") });
      return;
    }
    setTranslating(true);
    setTranslateNotice(null);
    try {
      const translations = await translate(from, to, texts);
      const { draft: next, filled } = fillTranslations(draft, from, to, translations);
      const marks = new WeakMap<object, Lang>();
      filled.forEach((text) => marks.set(text, to));
      setAutoFilled(marks);
      change(() => next);
      setTranslateNotice({ kind: "info", text: t("editor.translated", { count: filled.length }) });
    } catch {
      setTranslateNotice({ kind: "error", text: t("editor.translateFailed") });
    } finally {
      setTranslating(false);
    }
  }

  function close() {
    if (!dirty || window.confirm(t("editor.confirmDiscard"))) onClose();
  }

  const h = draft.header;

  return (
    <div className="editor-layout">
      <nav className="editor-nav" aria-label={t("editor.sections")}>
        <ul>
          {SECTIONS.map((s) => (
            <li key={s}>
              <a href={`#section-${s}`}>
                {t(`editor.section.${s}`)}
                {s !== "header" ? <span className="count">{draft[s].length}</span> : null}
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <AutoTranslated.Provider value={autoFilled}>
        <form className="editor" onSubmit={submit} noValidate>
          <h1>{t("editor.title")}</h1>
          <p className="editor-intro">{t("editor.intro")}</p>
          {translate ? (
            <div className="translate-bar">
              <Languages size={16} aria-hidden="true" />
              <span>{t("editor.translateIntro")}</span>
              <button type="button" disabled={busy || translating} onClick={() => void autoTranslate("it", "en")}>
                {t("editor.translateToEn")}
              </button>
              <button type="button" disabled={busy || translating} onClick={() => void autoTranslate("en", "it")}>
                {t("editor.translateToIt")}
              </button>
              {translating ? (
                <span className="field-hint" role="status">
                  {t("editor.translating")}
                </span>
              ) : null}
            </div>
          ) : null}

          <Section id="section-header" title={t("editor.section.header")}>
            <div className="grid two">
              <TextField
                label={t("editor.fullName")}
                value={h.fullName}
                onChange={(v) => setHeader("fullName", v)}
                error={err("header.fullName")}
                maxLength={LIMITS.name}
                autoComplete="name"
                required
              />
            </div>
            <LocalizedField
              label={t("editor.headline")}
              hint={t("editor.headlineHint")}
              value={h.headline}
              onChange={(v) => setHeader("headline", v)}
              maxLength={LIMITS.shortText}
            />
            <LocalizedField
              label={t("editor.location")}
              value={h.location}
              onChange={(v) => setHeader("location", v)}
              maxLength={LIMITS.shortText}
            />
            <div className="grid two">
              <TextField
                label={t("editor.email")}
                type="email"
                value={h.email}
                onChange={(v) => setHeader("email", v)}
                error={err("header.email")}
                maxLength={254}
                autoComplete="email"
              />
              <TextField
                label={t("editor.phone")}
                type="tel"
                value={h.phone}
                onChange={(v) => setHeader("phone", v)}
                error={err("header.phone")}
                maxLength={30}
                autoComplete="tel"
              />
              <TextField
                label={t("editor.linkedin")}
                type="url"
                value={h.linkedin}
                onChange={(v) => setHeader("linkedin", v)}
                error={err("header.linkedin")}
                maxLength={LIMITS.url}
                placeholder="https://www.linkedin.com/in/…"
              />
              <TextField
                label={t("editor.github")}
                type="url"
                value={h.github}
                onChange={(v) => setHeader("github", v)}
                error={err("header.github")}
                maxLength={LIMITS.url}
                placeholder="https://github.com/…"
              />
              <TextField
                label={t("editor.website")}
                type="url"
                value={h.website}
                onChange={(v) => setHeader("website", v)}
                error={err("header.website")}
                maxLength={LIMITS.url}
                placeholder="https://…"
              />
            </div>
            <LocalizedField
              label={t("editor.summary")}
              hint={t("editor.summaryHint")}
              value={h.summary}
              onChange={(v) => setHeader("summary", v)}
              maxLength={LIMITS.longText}
              multiline
            />
          </Section>

          <Section id="section-experiences" title={t("editor.section.experiences")}>
            <EntryList
              items={draft.experiences}
              onChange={(items) => setList("experiences", items)}
              create={create.experience}
              addLabel={t("editor.addExperience")}
              titleOf={(e) => [pick(e.role, i18n.language), e.company].filter(Boolean).join(" @ ")}
              fallbackTitle={t("editor.newExperience")}
              render={(e, i) => (
                <>
                  <div className="grid two">
                    <TextField
                      label={t("editor.company")}
                      value={e.company}
                      onChange={(v) => patch("experiences", i, { company: v })}
                      error={err(`experiences.${i}.company`)}
                      maxLength={LIMITS.name}
                      required
                    />
                  </div>
                  <LocalizedField
                    label={t("editor.role")}
                    value={e.role}
                    onChange={(v) => patch("experiences", i, { role: v })}
                    error={err(`experiences.${i}.role`)}
                    maxLength={LIMITS.shortText}
                    required
                  />
                  <LocalizedField
                    label={t("editor.location")}
                    value={e.location}
                    onChange={(v) => patch("experiences", i, { location: v })}
                    maxLength={LIMITS.shortText}
                  />
                  <div className="grid three">
                    <MonthField
                      label={t("editor.start")}
                      value={e.start}
                      onChange={(v) => patch("experiences", i, { start: v })}
                      error={err(`experiences.${i}.start`)}
                      required
                    />
                    <MonthField
                      label={t("editor.end")}
                      value={e.ongoing ? "" : e.end}
                      disabled={e.ongoing}
                      onChange={(v) => patch("experiences", i, { end: v })}
                      error={err(`experiences.${i}.end`)}
                    />
                    <label className="checkbox">
                      <input
                        type="checkbox"
                        checked={e.ongoing}
                        onChange={(ev) => patch("experiences", i, { ongoing: ev.target.checked })}
                      />
                      {t("editor.ongoing")}
                    </label>
                  </div>
                  <LocalizedListField
                    label={t("editor.bullets")}
                    addLabel={t("editor.addBullet")}
                    value={e.bullets}
                    onChange={(v) => patch("experiences", i, { bullets: v })}
                    max={LIMITS.bullets}
                    multiline
                  />
                  <TagsField
                    label={t("editor.technologies")}
                    value={e.technologies}
                    onChange={(v) => patch("experiences", i, { technologies: v })}
                  />
                </>
              )}
            />
          </Section>

          <Section id="section-projects" title={t("editor.section.projects")}>
            <EntryList
              items={draft.projects}
              onChange={(items) => setList("projects", items)}
              create={create.project}
              addLabel={t("editor.addProject")}
              titleOf={(x) => pick(x.name, i18n.language)}
              fallbackTitle={t("editor.newProject")}
              render={(x, i) => (
                <>
                  <LocalizedField
                    label={t("editor.projectName")}
                    value={x.name}
                    onChange={(v) => patch("projects", i, { name: v })}
                    error={err(`projects.${i}.name`)}
                    maxLength={LIMITS.shortText}
                    required
                  />
                  <LocalizedField
                    label={t("editor.description")}
                    value={x.description}
                    onChange={(v) => patch("projects", i, { description: v })}
                    maxLength={LIMITS.longText}
                    multiline
                  />
                  <LocalizedListField
                    label={t("editor.highlights")}
                    addLabel={t("editor.addHighlight")}
                    value={x.highlights}
                    onChange={(v) => patch("projects", i, { highlights: v })}
                    max={LIMITS.bullets}
                    multiline
                  />
                  <div className="grid two">
                    <TagsField
                      label={t("editor.technologies")}
                      value={x.technologies}
                      onChange={(v) => patch("projects", i, { technologies: v })}
                    />
                    <TextField
                      label={t("editor.url")}
                      type="url"
                      value={x.url}
                      onChange={(v) => patch("projects", i, { url: v })}
                      error={err(`projects.${i}.url`)}
                      maxLength={LIMITS.url}
                      placeholder="https://…"
                    />
                  </div>
                </>
              )}
            />
          </Section>

          <Section id="section-skillGroups" title={t("editor.section.skillGroups")}>
            <EntryList
              items={draft.skillGroups}
              onChange={(items) => setList("skillGroups", items)}
              create={create.skillGroup}
              addLabel={t("editor.addSkillGroup")}
              titleOf={(s) => pick(s.name, i18n.language)}
              fallbackTitle={t("editor.newSkillGroup")}
              render={(s, i) => (
                <>
                  <LocalizedField
                    label={t("editor.skillGroupName")}
                    hint={t("editor.skillGroupHint")}
                    value={s.name}
                    onChange={(v) => patch("skillGroups", i, { name: v })}
                    error={err(`skillGroups.${i}.name`)}
                    maxLength={LIMITS.shortText}
                    required
                  />
                  <LocalizedListField
                    label={t("editor.skillItems")}
                    addLabel={t("editor.addSkill")}
                    value={s.items}
                    onChange={(v) => patch("skillGroups", i, { items: v })}
                    max={LIMITS.skillItems}
                  />
                </>
              )}
            />
          </Section>

          <Section id="section-education" title={t("editor.section.education")}>
            <EntryList
              items={draft.education}
              onChange={(items) => setList("education", items)}
              create={create.education}
              addLabel={t("editor.addEducation")}
              titleOf={(e) => pick(e.qualification, i18n.language)}
              fallbackTitle={t("editor.newEducation")}
              render={(e, i) => (
                <>
                  <LocalizedField
                    label={t("editor.qualification")}
                    value={e.qualification}
                    onChange={(v) => patch("education", i, { qualification: v })}
                    error={err(`education.${i}.qualification`)}
                    maxLength={LIMITS.shortText}
                    required
                  />
                  <div className="grid two">
                    <TextField
                      label={t("editor.institution")}
                      value={e.institution}
                      onChange={(v) => patch("education", i, { institution: v })}
                      error={err(`education.${i}.institution`)}
                      maxLength={LIMITS.name}
                      required
                    />
                  </div>
                  <LocalizedField
                    label={t("editor.location")}
                    value={e.location}
                    onChange={(v) => patch("education", i, { location: v })}
                    maxLength={LIMITS.shortText}
                  />
                  <div className="grid three">
                    <MonthField
                      label={t("editor.start")}
                      value={e.start}
                      onChange={(v) => patch("education", i, { start: v })}
                      error={err(`education.${i}.start`)}
                    />
                    <MonthField
                      label={t("editor.endEducation")}
                      value={e.end}
                      onChange={(v) => patch("education", i, { end: v })}
                      error={err(`education.${i}.end`)}
                    />
                  </div>
                </>
              )}
            />
          </Section>

          <Section id="section-certifications" title={t("editor.section.certifications")}>
            <EntryList
              items={draft.certifications}
              onChange={(items) => setList("certifications", items)}
              create={create.certification}
              addLabel={t("editor.addCertification")}
              titleOf={(c) => pick(c.name, i18n.language)}
              fallbackTitle={t("editor.newCertification")}
              render={(c, i) => (
                <>
                  <LocalizedField
                    label={t("editor.certificationName")}
                    value={c.name}
                    onChange={(v) => patch("certifications", i, { name: v })}
                    error={err(`certifications.${i}.name`)}
                    maxLength={LIMITS.shortText}
                    required
                  />
                  <div className="grid two">
                    <TextField
                      label={t("editor.issuer")}
                      value={c.issuer}
                      onChange={(v) => patch("certifications", i, { issuer: v })}
                      error={err(`certifications.${i}.issuer`)}
                      maxLength={LIMITS.name}
                      required
                    />
                    <TextField
                      label={t("editor.credentialUrl")}
                      type="url"
                      value={c.credentialUrl}
                      onChange={(v) => patch("certifications", i, { credentialUrl: v })}
                      error={err(`certifications.${i}.credentialUrl`)}
                      maxLength={LIMITS.url}
                      placeholder="https://…"
                    />
                  </div>
                  <div className="grid three">
                    <MonthField
                      label={t("editor.issued")}
                      value={c.issued}
                      onChange={(v) => patch("certifications", i, { issued: v })}
                      error={err(`certifications.${i}.issued`)}
                    />
                    <MonthField
                      label={t("editor.expires")}
                      value={c.expires}
                      onChange={(v) => patch("certifications", i, { expires: v })}
                      error={err(`certifications.${i}.expires`)}
                    />
                  </div>
                </>
              )}
            />
          </Section>

          <Section id="section-languages" title={t("editor.section.languages")}>
            <EntryList
              items={draft.languages}
              onChange={(items) => setList("languages", items)}
              create={create.language}
              addLabel={t("editor.addLanguage")}
              titleOf={(l) => pick(l.language, i18n.language)}
              fallbackTitle={t("editor.newLanguage")}
              render={(l, i) => (
                <div className="grid language-row">
                  <LocalizedField
                    label={t("editor.language")}
                    value={l.language}
                    onChange={(v) => patch("languages", i, { language: v })}
                    error={err(`languages.${i}.language`)}
                    maxLength={LIMITS.shortText}
                    required
                  />
                  <LevelField
                    label={t("editor.level")}
                    value={l.level}
                    onChange={(v) => patch("languages", i, { level: v })}
                    error={err(`languages.${i}.level`) ? t("editor.error.required") : undefined}
                  />
                </div>
              )}
            />
          </Section>

          <div className="editor-footer">
            {shown ? (
              <span
                className={shown.kind === "error" ? "editor-state error" : "editor-state"}
                role={shown.kind === "error" ? "alert" : "status"}
              >
                {shown.text}
              </span>
            ) : (
              <span className={errorCount > 0 ? "editor-state error" : "editor-state"} role="status">
                {errorCount > 0
                  ? t("editor.fixErrors", { count: errorCount })
                  : dirty
                    ? t("editor.unsaved")
                    : t("editor.allSaved")}
              </span>
            )}
            <div className="editor-footer-actions">
              <button type="button" onClick={close}>
                {t("editor.showCv")}
              </button>
              <button type="submit" className="primary" disabled={busy || !dirty}>
                {busy ? t("editor.saving") : t("editor.save")}
              </button>
            </div>
          </div>
        </form>
      </AutoTranslated.Provider>
    </div>
  );
}

/** Text in the UI language, or the other one if missing. */
function pick(text: Text, language: string): string {
  const first = language.startsWith("it") ? text.it : text.en;
  return (first || text.it || text.en).trim();
}

/** The entries of one list section, each one a card with its own controls. */
function EntryList<T extends { id: string }>({
  items,
  onChange,
  create,
  render,
  titleOf,
  fallbackTitle,
  addLabel,
}: {
  items: T[];
  onChange: (items: T[]) => void;
  create: () => T;
  render: (item: T, index: number) => ReactNode;
  titleOf: (item: T) => string;
  fallbackTitle: string;
  addLabel: string;
}) {
  const { t } = useTranslation();
  return (
    <>
      {items.length === 0 ? <p className="field-hint">{t("editor.emptySection")}</p> : null}
      {items.map((item, i) => {
        const title = titleOf(item) || fallbackTitle;
        return (
          <article className="entry-card" key={item.id} aria-label={title}>
            <header>
              <h3>{title}</h3>
              <ItemControls
                index={i}
                count={items.length}
                name={title}
                onMove={(to) => onChange(move(items, i, to))}
                onRemove={() => {
                  if (window.confirm(t("editor.confirmRemove", { name: title }))) {
                    onChange(items.filter((_, j) => j !== i));
                  }
                }}
              />
            </header>
            {render(item, i)}
          </article>
        );
      })}
      <button
        type="button"
        className="add-button"
        disabled={items.length >= LIMITS.entries}
        onClick={() => onChange([...items, create()])}
      >
        <Plus size={14} aria-hidden="true" />
        {addLabel}
      </button>
    </>
  );
}

function LevelField({
  label,
  value,
  onChange,
  error,
}: {
  label: string;
  value: DraftLanguage["level"];
  onChange: (value: DraftLanguage["level"]) => void;
  error?: string;
}) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        <span aria-hidden="true"> *</span>
      </label>
      <select
        id={id}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        aria-required
        onChange={(e) => onChange(e.target.value as DraftLanguage["level"])}
      >
        <option value="">{t("editor.chooseLevel")}</option>
        {LEVELS.map((level) => (
          <option key={level} value={level}>
            {level === "NATIVE" ? t("nativeSpeaker") : level}
          </option>
        ))}
      </select>
      {error ? (
        <span className="field-error" id={`${id}-error`}>
          {error}
        </span>
      ) : null}
    </div>
  );
}
