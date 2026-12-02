import { useCallback, useEffect, useId, useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Download, Eye, Plus, Trash2 } from "lucide-react";
import type { Versioned } from "../api/client";
import { toCvData } from "../api/toCvData";
import type { ItemDto, ProfileDto, TextDto, VariantDto } from "../api/types";
import { CvView } from "../CvView";
import { ItemControls, Section, TextField, move } from "../editor/fields";
import { applyVariant, arrange } from "./applyVariant";
import { RoleSuggestions } from "./RoleSuggestions";

/** What the page needs from the server; the demo provides an in-memory one. */
export interface VariantBackend {
  list(): Promise<VariantDto[]>;
  get(id: string): Promise<Versioned<VariantDto>>;
  create(variant: VariantDto): Promise<Versioned<VariantDto>>;
  save(id: string, variant: VariantDto, etag: string | null): Promise<Versioned<VariantDto>>;
  remove(id: string): Promise<void>;
  /** Absent where files cannot be built (the demo has no backend). */
  download?(id: string, format: "pdf" | "docx"): Promise<{ blob: Blob; fileName: string }>;
}

type Notice = { kind: "error" | "info"; text: string } | null;
/** A profile entry of any section, read generically. */
type Entry = Record<string, unknown> & { id?: string };
type SectionKey = "experiences" | "projects" | "skillGroups" | "education" | "certifications" | "languages";
const SECTIONS: SectionKey[] = ["experiences", "projects", "skillGroups", "education", "certifications", "languages"];

/** Text in `lang`, or in the other language when missing. */
function pick(text: TextDto | undefined | null, lang: "it" | "en"): string {
  const first = (lang === "it" ? text?.it : text?.en)?.trim();
  return first || (lang === "it" ? text?.en : text?.it)?.trim() || "";
}

/**
 * The CV variants of the user: a list, the editor of the selected one (name,
 * language, own headline and summary, what to show and in which order), a
 * preview of unsaved changes and the PDF/DOCX downloads.
 */
export function VariantsPage({
  profile,
  backend,
  describe,
  onDirtyChange,
}: {
  profile: ProfileDto;
  backend: VariantBackend;
  describe: (error: unknown) => string;
  /** Lets the page around ask before leaving with unsaved changes. */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const { t, i18n } = useTranslation();
  const uiLang: "it" | "en" = i18n.language.startsWith("it") ? "it" : "en";
  const [variants, setVariants] = useState<VariantDto[] | null>(null);
  const [selected, setSelected] = useState<Versioned<VariantDto> | null>(null);
  const [draft, setDraft] = useState<VariantDto | null>(null);
  const [dirty, setDirty] = useState(false);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  const run = useCallback(
    async (action: () => Promise<void>) => {
      setBusy(true);
      setNotice(null);
      try {
        await action();
      } catch (error) {
        setNotice({ kind: "error", text: describe(error) });
      } finally {
        setBusy(false);
      }
    },
    [describe],
  );

  useEffect(() => {
    void run(async () => setVariants(await backend.list()));
  }, [backend, run]);

  // The form uses the dark theme; the preview (CvView) sets the ATS one itself.
  useEffect(() => {
    if (!preview) delete document.body.dataset.template;
  }, [preview]);

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!dirty) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  function canLeave(): boolean {
    return !dirty || window.confirm(t("editor.confirmDiscard"));
  }

  function open(id: string) {
    if (!canLeave()) return;
    void run(async () => {
      const loaded = await backend.get(id);
      setSelected(loaded);
      setDraft(loaded.value);
      setDirty(false);
      setPreview(false);
    });
  }

  function createNew() {
    if (!canLeave()) return;
    void run(async () => {
      const created = await backend.create({ name: t("variants.newName"), language: uiLang });
      setVariants((list) => [created.value, ...(list ?? [])]);
      setSelected(created);
      setDraft(created.value);
      setDirty(false);
      setPreview(false);
    });
  }

  function change(update: (v: VariantDto) => VariantDto) {
    setDraft((d) => (d ? update(d) : d));
    setDirty(true);
  }

  async function save(event?: FormEvent) {
    event?.preventDefault();
    if (!draft?.id || !selected) return;
    if (!draft.name.trim()) {
      setNotice({ kind: "error", text: t("variants.nameRequired") });
      return;
    }
    await run(async () => {
      const saved = await backend.save(draft.id!, draft, selected.etag);
      setSelected(saved);
      setDraft(saved.value);
      setDirty(false);
      setVariants((list) => (list ?? []).map((v) => (v.id === saved.value.id ? saved.value : v)));
      setNotice({ kind: "info", text: t("variants.saved") });
    });
  }

  function remove() {
    if (!draft?.id || !window.confirm(t("variants.confirmDelete", { name: draft.name }))) return;
    const id = draft.id;
    void run(async () => {
      await backend.remove(id);
      setVariants((list) => (list ?? []).filter((v) => v.id !== id));
      setSelected(null);
      setDraft(null);
      setDirty(false);
    });
  }

  function download(format: "pdf" | "docx") {
    if (!draft?.id || !backend.download) return;
    const id = draft.id;
    void run(async () => {
      const { blob, fileName } = await backend.download!(id, format);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      link.click();
      URL.revokeObjectURL(url);
    });
  }

  const previewData = useMemo(
    () => (draft ? toCvData(applyVariant(profile, draft)) : null),
    [draft, profile],
  );

  if (preview && draft && previewData) {
    return (
      <CvView
        data={previewData}
        preview={{
          lang: draft.language,
          template: draft.template ?? "ats",
          actions: (
            <button type="button" className="primary" onClick={() => setPreview(false)}>
              {t("variants.backToVariant")}
            </button>
          ),
        }}
      />
    );
  }

  return (
    <div className="editor-layout">
      <nav className="editor-nav" aria-label={t("variants.title")}>
        <button type="button" className="add-button" onClick={createNew} disabled={busy}>
          <Plus size={14} aria-hidden="true" />
          {t("variants.create")}
        </button>
        <ul>
          {(variants ?? []).map((v) => (
            <li key={v.id}>
              <a
                href={`#variant-${v.id}`}
                aria-current={v.id === draft?.id ? "true" : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  if (v.id && v.id !== draft?.id) open(v.id);
                }}
              >
                {draft && v.id === draft.id ? draft.name || t("variants.untitled") : v.name}
                <span className="count">{v.language.toUpperCase()}</span>
              </a>
            </li>
          ))}
        </ul>
      </nav>

      <form className="editor" onSubmit={save} noValidate>
        <h1>{t("variants.title")}</h1>
        <p className="editor-intro">{t("variants.intro")}</p>
        {variants && variants.length === 0 && !draft ? <p className="field-hint">{t("variants.none")}</p> : null}
        {variants && variants.length > 0 && !draft ? <p className="field-hint">{t("variants.choose")}</p> : null}

        {draft ? (
          <VariantForm
            key={draft.id}
            draft={draft}
            profile={profile}
            change={change}
          />
        ) : null}

        <div className="editor-footer">
          {notice ? (
            <span className={`editor-state ${notice.kind === "error" ? "error" : ""}`} role={notice.kind === "error" ? "alert" : "status"}>
              {notice.text}
            </span>
          ) : (
            <span className="editor-state" role="status">
              {draft ? (dirty ? t("editor.unsaved") : t("editor.allSaved")) : ""}
            </span>
          )}
          {draft ? (
            <div className="editor-footer-actions">
              <button type="button" className="icon-text" onClick={remove} disabled={busy}>
                <Trash2 size={15} aria-hidden="true" />
                {t("variants.delete")}
              </button>
              <button type="button" className="icon-text" onClick={() => setPreview(true)}>
                <Eye size={15} aria-hidden="true" />
                {t("variants.preview")}
              </button>
              {backend.download ? (
                <>
                  <button
                    type="button"
                    className="icon-text"
                    disabled={busy || dirty}
                    title={dirty ? t("variants.saveFirst") : undefined}
                    onClick={() => download("pdf")}
                  >
                    <Download size={15} aria-hidden="true" />
                    PDF
                  </button>
                  <button
                    type="button"
                    className="icon-text"
                    disabled={busy || dirty}
                    title={dirty ? t("variants.saveFirst") : undefined}
                    onClick={() => download("docx")}
                  >
                    <Download size={15} aria-hidden="true" />
                    DOCX
                  </button>
                </>
              ) : null}
              <button type="submit" className="primary" disabled={busy || !dirty}>
                {busy ? t("editor.saving") : t("editor.save")}
              </button>
            </div>
          ) : null}
        </div>
      </form>
    </div>
  );
}

/** Name, language, own texts and the content selection of one variant. */
function VariantForm({
  draft,
  profile,
  change,
}: {
  draft: VariantDto;
  profile: ProfileDto;
  change: (update: (v: VariantDto) => VariantDto) => void;
}) {
  const { t } = useTranslation();
  const lang = draft.language;
  const hidden = new Set(draft.hidden ?? []);
  const order = draft.order ?? [];
  const languageId = useId();
  const templateId = useId();
  const summaryId = useId();

  function toggle(id: string | undefined, show: boolean) {
    if (!id) return;
    change((v) => {
      const set = new Set(v.hidden ?? []);
      if (show) set.delete(id);
      else set.add(id);
      return { ...v, hidden: [...set] };
    });
  }

  /** Entries of every section in the order shown, with one section moved. */
  function reorder(section: SectionKey, from: number, to: number) {
    change((v) => {
      const current = v.order ?? [];
      const ids = SECTIONS.flatMap((s) => {
        const shown = arrange((profile[s] ?? []) as { id?: string }[], current).map((e) => e.id ?? "");
        return s === section ? move(shown, from, to) : shown;
      });
      return { ...v, order: ids.filter(Boolean) };
    });
  }

  /** How an entry is named in the selection list, in the variant language. */
  function labelOf(section: SectionKey, entry: Entry): string {
    const text = (key: string) => pick(entry[key] as TextDto | undefined, lang);
    const plain = (key: string) => (entry[key] as string | undefined) ?? "";
    const parts: Record<SectionKey, string[]> = {
      experiences: [text("role"), plain("company")],
      projects: [text("name")],
      skillGroups: [text("name")],
      education: [text("qualification"), plain("institution")],
      certifications: [text("name"), plain("issuer")],
      languages: [text("language"), entry.level === "NATIVE" ? t("nativeSpeaker", { lng: lang }) : plain("level")],
    };
    return parts[section].filter(Boolean).join(section === "experiences" ? " @ " : " — ");
  }

  /** The list elements that can be hidden one by one. */
  function itemsOf(section: SectionKey, entry: Entry): ItemDto[] {
    const key = { experiences: "bullets", projects: "highlights", skillGroups: "items" }[section as string];
    return key ? ((entry[key] as ItemDto[] | undefined) ?? []) : [];
  }

  return (
    <>
      <Section id="variant-settings" title={t("variants.settings")}>
        <div className="grid three">
          <TextField
            label={t("variants.name")}
            value={draft.name}
            onChange={(name) => change((v) => ({ ...v, name }))}
            maxLength={200}
            hint={t("variants.nameHint")}
            required
          />
          <div className="field">
            <label htmlFor={languageId}>{t("variants.language")}</label>
            <select
              id={languageId}
              value={lang}
              onChange={(e) => change((v) => ({ ...v, language: e.target.value as "it" | "en" }))}
            >
              <option value="it">Italiano</option>
              <option value="en">English</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor={templateId}>{t("variants.template")}</label>
            <select
              id={templateId}
              value={draft.template ?? "ats"}
              aria-describedby={`${templateId}-hint`}
              onChange={(e) => change((v) => ({ ...v, template: e.target.value as "ats" | "portfolio" }))}
            >
              <option value="ats">{t("variants.templates.ats")}</option>
              <option value="portfolio">{t("variants.templates.portfolio")}</option>
            </select>
          </div>
        </div>
        <p className="field-hint" id={`${templateId}-hint`}>
          {t("variants.templateHint")}
        </p>
        <TextField
          label={t("variants.headline")}
          value={draft.headline ?? ""}
          onChange={(headline) => change((v) => ({ ...v, headline }))}
          maxLength={300}
          placeholder={pick(profile.header.headline, lang)}
          hint={t("variants.ownTextHint")}
        />
        <div className="field">
          <label htmlFor={summaryId}>{t("variants.summary")}</label>
          <textarea
            id={summaryId}
            rows={4}
            lang={lang}
            maxLength={5000}
            value={draft.summary ?? ""}
            placeholder={pick(profile.header.summary, lang)}
            aria-describedby={`${summaryId}-hint`}
            onChange={(e) => change((v) => ({ ...v, summary: e.target.value }))}
          />
          <span className="field-hint" id={`${summaryId}-hint`}>
            {t("variants.ownTextHint")}
          </span>
        </div>
      </Section>

      <RoleSuggestions profile={profile} draft={draft} change={change} />

      {SECTIONS.map((section) => {
        const entries = arrange((profile[section] ?? []) as unknown as Entry[], order);
        if (entries.length === 0) return null;
        return (
          <Section key={section} id={`variant-${section}`} title={t(`editor.section.${section}`)}>
            <p className="field-hint">{t("variants.selectionHint")}</p>
            <ul className="selection">
              {entries.map((entry, i) => {
                const name = labelOf(section, entry) || t("variants.untitled");
                const shown = !hidden.has(entry.id ?? "");
                const items = itemsOf(section, entry);
                return (
                  <li key={entry.id} className={shown ? undefined : "is-hidden"}>
                    <div className="selection-row">
                      <label className="checkbox">
                        <input type="checkbox" checked={shown} onChange={(e) => toggle(entry.id, e.target.checked)} />
                        {name}
                      </label>
                      <ItemControls
                        index={i}
                        count={entries.length}
                        name={name}
                        onMove={(to) => reorder(section, i, to)}
                      />
                    </div>
                    {shown && items.length > 0 ? (
                      <ul className="selection-items">
                        {items.map((item) => (
                          <li key={item.id}>
                            <label className="checkbox">
                              <input
                                type="checkbox"
                                checked={!hidden.has(item.id ?? "")}
                                onChange={(e) => toggle(item.id, e.target.checked)}
                              />
                              {pick(item, lang)}
                            </label>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          </Section>
        );
      })}
    </>
  );
}
