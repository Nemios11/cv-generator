import { createContext, useContext, useId, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { emptyItem, type ErrorCode, type Item, type Text } from "./draft";

/*
 * Form controls of the profile editor. Every control has a visible label, and
 * the error (if any) is linked with aria-describedby and aria-invalid, so the
 * first invalid control can be focused after a failed save.
 */

/**
 * Texts filled by machine translation, with the language that was filled. An
 * edit creates a new object, so the mark disappears as soon as the user
 * touches the text.
 */
export const AutoTranslated = createContext<WeakMap<object, "it" | "en">>(new WeakMap());

function AutoNote({ lang }: { lang?: "it" | "en" }) {
  const { t } = useTranslation();
  if (!lang) return null;
  return <span className="field-auto">{t("editor.autoTranslated", { lang: lang.toUpperCase() })}</span>;
}

function ErrorText({ id, code }: { id: string; code?: ErrorCode }) {
  const { t } = useTranslation();
  if (!code) return null;
  return (
    <span className="field-error" id={id}>
      {t(`editor.error.${code}`)}
    </span>
  );
}

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  error?: ErrorCode;
  maxLength?: number;
  type?: "text" | "email" | "tel" | "url";
  placeholder?: string;
  autoComplete?: string;
  hint?: string;
  required?: boolean;
}

export function TextField(props: TextFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [props.error ? errorId : "", props.hint ? hintId : ""].filter(Boolean).join(" ");
  return (
    <div className="field">
      <label htmlFor={id}>
        {props.label}
        {props.required ? <span aria-hidden="true"> *</span> : null}
      </label>
      <input
        id={id}
        type={props.type ?? "text"}
        value={props.value}
        maxLength={props.maxLength}
        placeholder={props.placeholder}
        autoComplete={props.autoComplete ?? "off"}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={describedBy || undefined}
        aria-required={props.required || undefined}
        onChange={(e) => props.onChange(e.target.value)}
      />
      {props.hint ? (
        <span className="field-hint" id={hintId}>
          {props.hint}
        </span>
      ) : null}
      <ErrorText id={errorId} code={props.error} />
    </div>
  );
}

/** A "YYYY-MM" month: a month picker where supported, plain text elsewhere. */
export function MonthField(props: Omit<TextFieldProps, "type" | "maxLength" | "placeholder"> & { disabled?: boolean }) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="field month">
      <label htmlFor={id}>
        {props.label}
        {props.required ? <span aria-hidden="true"> *</span> : null}
      </label>
      <input
        id={id}
        type="month"
        value={props.value}
        placeholder="YYYY-MM"
        pattern="\d{4}-\d{2}"
        disabled={props.disabled}
        aria-invalid={props.error ? true : undefined}
        aria-describedby={props.error ? errorId : undefined}
        aria-required={props.required || undefined}
        onChange={(e) => props.onChange(e.target.value)}
      />
      <ErrorText id={errorId} code={props.error} />
    </div>
  );
}

interface LocalizedFieldProps {
  label: string;
  value: Text;
  onChange: (value: Text) => void;
  error?: ErrorCode;
  maxLength?: number;
  multiline?: boolean;
  required?: boolean;
  hint?: string;
}

/**
 * The same text in Italian and English. Either one is enough: the CV falls
 * back to the other language when a translation is missing.
 */
export function LocalizedField(props: LocalizedFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const hintId = `${id}-hint`;
  const describedBy = [props.error ? errorId : "", props.hint ? hintId : ""].filter(Boolean).join(" ");
  const auto = useContext(AutoTranslated).get(props.value);
  const control = (lang: "it" | "en") => {
    const common = {
      id: `${id}-${lang}`,
      value: props.value[lang],
      maxLength: props.maxLength,
      lang,
      "aria-invalid": props.error ? true : undefined,
      "aria-describedby": describedBy || undefined,
      "aria-label": `${props.label} (${lang.toUpperCase()})`,
    };
    const change = (v: string) => props.onChange({ ...props.value, [lang]: v });
    return (
      <div className={auto === lang ? "lang-input is-auto" : "lang-input"}>
        <span className="lang-tag" aria-hidden="true">
          {lang.toUpperCase()}
        </span>
        {props.multiline ? (
          <textarea {...common} rows={4} onChange={(e) => change(e.target.value)} />
        ) : (
          <input {...common} type="text" autoComplete="off" onChange={(e) => change(e.target.value)} />
        )}
      </div>
    );
  };
  return (
    <fieldset className="field localized">
      <legend>
        {props.label}
        {props.required ? <span aria-hidden="true"> *</span> : null}
      </legend>
      <div className="lang-pair">
        {control("it")}
        {control("en")}
      </div>
      {props.hint ? (
        <span className="field-hint" id={hintId}>
          {props.hint}
        </span>
      ) : null}
      <AutoNote lang={auto} />
      <ErrorText id={errorId} code={props.error} />
    </fieldset>
  );
}

/**
 * Comma-separated tags (technologies). The raw text is kept while typing, so a
 * trailing comma is not swallowed; the parent receives the parsed list.
 */
export function TagsField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const { t } = useTranslation();
  const [raw, setRaw] = useState(() => value.join(", "));
  return (
    <TextField
      label={label}
      value={raw}
      hint={t("editor.tagsHint")}
      onChange={(v) => {
        setRaw(v);
        onChange(v.split(",").map((s) => s.trim()).filter(Boolean));
      }}
    />
  );
}

/** A list of short localized texts: bullets, highlights, skill items. */
export function LocalizedListField({
  label,
  addLabel,
  value,
  onChange,
  max,
  multiline,
}: {
  label: string;
  addLabel: string;
  value: Item[];
  onChange: (value: Item[]) => void;
  max: number;
  multiline?: boolean;
}) {
  const { t } = useTranslation();
  const autoFilled = useContext(AutoTranslated);
  return (
    <fieldset className="field list-field">
      <legend>{label}</legend>
      {value.length === 0 ? <p className="field-hint">{t("editor.emptyList")}</p> : null}
      <ol>
        {value.map((item, i) => (
          <li key={item.id}>
            <div className="lang-pair">
              {(["it", "en"] as const).map((lang) => (
                <div className={autoFilled.get(item) === lang ? "lang-input is-auto" : "lang-input"} key={lang}>
                  <span className="lang-tag" aria-hidden="true">
                    {lang.toUpperCase()}
                  </span>
                  {multiline ? (
                    <textarea
                      rows={2}
                      lang={lang}
                      value={item[lang]}
                      aria-label={`${label} ${i + 1} (${lang.toUpperCase()})`}
                      onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, [lang]: e.target.value } : x)))}
                    />
                  ) : (
                    <input
                      type="text"
                      lang={lang}
                      value={item[lang]}
                      autoComplete="off"
                      aria-label={`${label} ${i + 1} (${lang.toUpperCase()})`}
                      onChange={(e) => onChange(value.map((x, j) => (j === i ? { ...x, [lang]: e.target.value } : x)))}
                    />
                  )}
                </div>
              ))}
            </div>
            <ItemControls
              index={i}
              count={value.length}
              name={`${label} ${i + 1}`}
              onMove={(to) => onChange(move(value, i, to))}
              onRemove={() => onChange(value.filter((_, j) => j !== i))}
            />
          </li>
        ))}
      </ol>
      <button
        type="button"
        className="add-button"
        disabled={value.length >= max}
        onClick={() => onChange([...value, emptyItem()])}
      >
        <Plus size={14} aria-hidden="true" />
        {addLabel}
      </button>
    </fieldset>
  );
}

/** Returns a copy of the list with the item at `from` moved to `to`. */
export function move<T>(list: T[], from: number, to: number): T[] {
  if (to < 0 || to >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item);
  return copy;
}

/** Move up / move down / remove buttons of a list item (remove only with `onRemove`). */
export function ItemControls({
  index,
  count,
  name,
  onMove,
  onRemove,
}: {
  index: number;
  count: number;
  name: string;
  onMove: (to: number) => void;
  onRemove?: () => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="item-controls">
      <button
        type="button"
        className="icon-button"
        disabled={index === 0}
        aria-label={t("editor.moveUp", { name })}
        title={t("editor.moveUp", { name })}
        onClick={() => onMove(index - 1)}
      >
        <ArrowUp size={15} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="icon-button"
        disabled={index === count - 1}
        aria-label={t("editor.moveDown", { name })}
        title={t("editor.moveDown", { name })}
        onClick={() => onMove(index + 1)}
      >
        <ArrowDown size={15} aria-hidden="true" />
      </button>
      {onRemove ? (
        <button
          type="button"
          className="icon-button danger"
          aria-label={t("editor.remove", { name })}
          title={t("editor.remove", { name })}
          onClick={onRemove}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

/** One section of the editor, reachable from the side navigation. */
export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="editor-section" id={id} aria-labelledby={`${id}-title`}>
      <h2 id={`${id}-title`}>{title}</h2>
      {children}
    </section>
  );
}
