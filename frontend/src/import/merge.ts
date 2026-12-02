import {
  LIMITS,
  newId,
  type Draft,
  type DraftCertification,
  type DraftEducation,
  type DraftExperience,
  type DraftLanguage,
  type DraftProject,
  type Item,
  type Text,
} from "../editor/draft";
import type { Lang } from "../editor/translate";
import type { LinkedInData } from "./linkedin";

/*
 * Merge of the LinkedIn data into the profile, reviewed field by field
 * (ADR 0010):
 *  - a LinkedIn entry that matches a profile entry proposes a change for each
 *    field that differs: an empty profile field is filled by default, a
 *    different value is a conflict and the profile wins by default;
 *  - an empty LinkedIn field never empties the profile;
 *  - a LinkedIn entry without a match is added (by default);
 *  - profile entries that are not on LinkedIn are never removed.
 * Only the language the LinkedIn texts are in is compared and written.
 */

export type ListSection = "experiences" | "projects" | "education" | "certifications" | "languages";

/** How a value is shown in the review. */
export type Display = "text" | "lines" | "month" | "end" | "level";

/** The "end" of a period that is still ongoing. */
export const ONGOING = "ongoing";

export interface Change {
  key: string;
  /** i18n key of the field label. */
  label: string;
  display: Display;
  current: string;
  incoming: string;
  /** The profile has a different value; otherwise the profile field is empty. */
  conflict: boolean;
  /** The LinkedIn date has only the year. */
  approximate: boolean;
  apply: (d: Draft) => Draft;
}

export interface MatchedEntry {
  key: string;
  section: ListSection;
  label: string;
  changes: Change[];
}

export interface NewEntry {
  key: string;
  section: ListSection;
  label: string;
  details: { label: string; display: Display; value: string }[];
  approximate: boolean;
  add: (d: Draft) => Draft;
}

export interface ImportPlan {
  header: Change[];
  matched: MatchedEntry[];
  added: NewEntry[];
  /** LinkedIn skills that are in no skill group of the profile. */
  skills: string[];
  /** LinkedIn entries already in the profile with the same values. */
  unchanged: number;
}

export interface Decisions {
  /** Change key → take the LinkedIn value. */
  take: Record<string, boolean>;
  /** New entry key → add it. */
  add: Record<string, boolean>;
  /** Skill → add it. */
  skills: Record<string, boolean>;
  /** Id of the skill group that receives the new skills, or NEW_GROUP. */
  skillGroup: string;
}

export const NEW_GROUP = "new";

// ------------------------------------------------------------------ helpers

/** Comparison key: no accents, case, punctuation or extra spaces. */
export function norm(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

/** Whitespace-insensitive equality of two values shown to the user. */
const same = (a: string, b: string): boolean => a.replace(/\s+/g, " ").trim() === b.replace(/\s+/g, " ").trim();

/** Matches a name against both languages of a profile text. */
const sameName = (text: Text, name: string): boolean =>
  norm(name) !== "" && (norm(text.it) === norm(name) || norm(text.en) === norm(name));

const lines = (items: Item[], lang: Lang): string =>
  items
    .map((i) => i[lang].trim())
    .filter(Boolean)
    .join("\n");

/** A field of an entry type, as compared and written by the import. */
interface Field<E> {
  label: string;
  display: Display;
  get: (e: E, lang: Lang) => string;
  set: (e: E, value: string, lang: Lang, from: E) => E;
}

const localized = <E, K extends keyof E>(key: K, label: string, display: Display = "text"): Field<E> => ({
  label,
  display,
  get: (e, lang) => (e[key] as Text)[lang],
  set: (e, value, lang) => ({ ...e, [key]: { ...(e[key] as Text), [lang]: value } }),
});

const plain = <E, K extends keyof E>(key: K, label: string, display: Display = "text"): Field<E> => ({
  label,
  display,
  get: (e) => e[key] as string,
  set: (e, value) => ({ ...e, [key]: value }),
});

const FIELDS = {
  experiences: [
    localized<DraftExperience, "role">("role", "editor.role"),
    localized<DraftExperience, "location">("location", "editor.location"),
    plain<DraftExperience, "start">("start", "editor.start", "month"),
    {
      label: "editor.end",
      display: "end",
      get: (e) => (e.ongoing ? ONGOING : e.end),
      set: (e, value) => (value === ONGOING ? { ...e, ongoing: true, end: "" } : { ...e, ongoing: false, end: value }),
    },
    {
      label: "editor.bullets",
      display: "lines",
      get: (e, lang) => lines(e.bullets, lang),
      // The LinkedIn description replaces the points; the other language of
      // the replaced points goes with them (the editor can translate again).
      set: (e, _value, _lang, from) => ({ ...e, bullets: from.bullets.map((b) => ({ ...b, id: newId() })) }),
    },
  ] satisfies Field<DraftExperience>[],
  projects: [
    localized<DraftProject, "description">("description", "editor.description"),
    plain<DraftProject, "url">("url", "editor.url"),
  ] satisfies Field<DraftProject>[],
  education: [
    localized<DraftEducation, "qualification">("qualification", "editor.qualification"),
    plain<DraftEducation, "start">("start", "editor.start", "month"),
    plain<DraftEducation, "end">("end", "editor.endEducation", "month"),
  ] satisfies Field<DraftEducation>[],
  certifications: [
    plain<DraftCertification, "issuer">("issuer", "editor.issuer"),
    plain<DraftCertification, "issued">("issued", "editor.issued", "month"),
    plain<DraftCertification, "expires">("expires", "editor.expires", "month"),
    plain<DraftCertification, "credentialUrl">("credentialUrl", "editor.credentialUrl"),
  ] satisfies Field<DraftCertification>[],
  languages: [plain<DraftLanguage, "level">("level", "editor.level", "level")] satisfies Field<DraftLanguage>[],
};

type Entry<S extends ListSection> = Draft[S][number];

const label = {
  experiences: (e: DraftExperience, lang: Lang) => [e.role[lang], e.company].filter(Boolean).join(" · "),
  projects: (e: DraftProject, lang: Lang) => e.name[lang],
  education: (e: DraftEducation, lang: Lang) =>
    e.qualification[lang] === e.institution ? e.institution : [e.qualification[lang], e.institution].join(" · "),
  certifications: (e: DraftCertification, lang: Lang) => [e.name[lang], e.issuer].filter(Boolean).join(" · "),
  languages: (e: DraftLanguage, lang: Lang) => e.language[lang],
};

/** The profile entry a LinkedIn entry corresponds to, if any. */
const match = {
  experiences: (candidates: DraftExperience[], e: DraftExperience, lang: Lang) => {
    const company = candidates.filter((c) => norm(c.company) === norm(e.company));
    return (
      company.find((c) => c.start !== "" && c.start === e.start) ??
      company.find((c) => sameName(c.role, e.role[lang]))
    );
  },
  projects: (candidates: DraftProject[], e: DraftProject, lang: Lang) =>
    candidates.find((c) => sameName(c.name, e.name[lang])),
  education: (candidates: DraftEducation[], e: DraftEducation, lang: Lang) => {
    const school = candidates.filter((c) => norm(c.institution) === norm(e.institution));
    return (
      school.find((c) => c.start !== "" && c.start === e.start) ??
      school.find((c) => sameName(c.qualification, e.qualification[lang])) ??
      (school.length === 1 ? school[0] : undefined)
    );
  },
  certifications: (candidates: DraftCertification[], e: DraftCertification, lang: Lang) =>
    candidates.find((c) => sameName(c.name, e.name[lang])),
  languages: (candidates: DraftLanguage[], e: DraftLanguage, lang: Lang) =>
    candidates.find((c) => sameName(c.language, e.language[lang])),
};

/** Patches the entry `id` of a section, if it is still there. */
function patch<S extends ListSection>(d: Draft, section: S, id: string, update: (e: Entry<S>) => Entry<S>): Draft {
  return { ...d, [section]: (d[section] as Entry<S>[]).map((e) => (e.id === id ? update(e) : e)) };
}

/** Experiences go in date order when the profile is in date order (newest first). */
function insertExperience(list: DraftExperience[], entry: DraftExperience): DraftExperience[] {
  const sorted = list.every((e, i) => i === 0 || !e.start || !list[i - 1].start || list[i - 1].start >= e.start);
  const at = sorted && entry.start ? list.findIndex((e) => e.start !== "" && e.start < entry.start) : -1;
  return at < 0 ? [...list, entry] : [...list.slice(0, at), entry, ...list.slice(at)];
}

// --------------------------------------------------------------------- plan

export function buildPlan(draft: Draft, data: LinkedInData, lang: Lang): ImportPlan {
  const plan: ImportPlan = { header: [], matched: [], added: [], skills: [], unchanged: 0 };

  const propose = (
    key: string,
    fieldLabel: string,
    display: Display,
    current: string,
    incoming: string,
    approximate: boolean,
    apply: (d: Draft) => Draft,
  ): Change | null => {
    if (incoming.trim() === "" || same(current, incoming)) return null;
    return { key, label: fieldLabel, display, current, incoming, conflict: current.trim() !== "", approximate, apply };
  };

  // Header: one language for the localized fields, as for the entries.
  const h = draft.header;
  const li = data.header;
  const headerFields: [keyof typeof li, string, string, (d: Draft, v: string) => Draft][] = [
    ["fullName", "editor.fullName", h.fullName, (d, v) => ({ ...d, header: { ...d.header, fullName: v } })],
    ["headline", "editor.headline", h.headline[lang], (d, v) => ({ ...d, header: { ...d.header, headline: { ...d.header.headline, [lang]: v } } })],
    ["location", "editor.location", h.location[lang], (d, v) => ({ ...d, header: { ...d.header, location: { ...d.header.location, [lang]: v } } })],
    ["email", "editor.email", h.email, (d, v) => ({ ...d, header: { ...d.header, email: v } })],
    ["website", "editor.website", h.website, (d, v) => ({ ...d, header: { ...d.header, website: v } })],
    ["summary", "editor.summary", h.summary[lang], (d, v) => ({ ...d, header: { ...d.header, summary: { ...d.header.summary, [lang]: v } } })],
  ];
  for (const [key, fieldLabel, current, set] of headerFields) {
    const incoming = li[key];
    const change = propose(`header.${key}`, fieldLabel, key === "summary" ? "lines" : "text", current, incoming, false, (d) => set(d, incoming));
    if (change) plan.header.push(change);
  }

  // Lists.
  const sections: ListSection[] = ["experiences", "projects", "education", "certifications", "languages"];
  for (const section of sections) {
    const fields = FIELDS[section] as Field<Entry<typeof section>>[];
    const toLabel = label[section] as (e: Entry<typeof section>, lang: Lang) => string;
    const find = match[section] as (c: Entry<typeof section>[], e: Entry<typeof section>, lang: Lang) => Entry<typeof section> | undefined;
    const free = [...(draft[section] as Entry<typeof section>[])];

    (data[section] as Entry<typeof section>[]).forEach((incoming, index) => {
      const key = `${section}.${index}`;
      const approximate = data.approximate.has(incoming.id);
      const target = find(free, incoming, lang);
      if (target) {
        free.splice(free.indexOf(target), 1);
        const changes = fields
          .map((f, i) =>
            propose(`${key}.${i}`, f.label, f.display, f.get(target, lang), f.get(incoming, lang),
              approximate && f.display === "month",
              (d) => patch(d, section, target.id, (e) => f.set(e, f.get(incoming, lang), lang, incoming))),
          )
          .filter((c): c is Change => c !== null);
        if (changes.length > 0) plan.matched.push({ key, section, label: toLabel(target, lang) || toLabel(incoming, lang), changes });
        else plan.unchanged++;
      } else {
        plan.added.push({
          key,
          section,
          label: toLabel(incoming, lang),
          details: fields
            .map((f) => ({ label: f.label, display: f.display, value: f.get(incoming, lang) }))
            .filter((detail) => detail.value.trim() !== ""),
          approximate,
          add: (d) => {
            if (d[section].length >= LIMITS.entries) return d;
            const list = d[section] as Entry<typeof section>[];
            const next = section === "experiences"
              ? insertExperience(list as DraftExperience[], incoming as DraftExperience)
              : [...list, incoming];
            return { ...d, [section]: next };
          },
        });
      }
    });
  }

  // Skills: by name, in any group and in either language.
  const known = draft.skillGroups.flatMap((g) => g.items).flatMap((i) => [norm(i.it), norm(i.en)]);
  for (const skill of data.skills) {
    if (known.includes(norm(skill))) plan.unchanged++;
    else plan.skills.push(skill);
  }
  return plan;
}

/** Empty profile fields are filled, conflicts keep the profile, new entries are added. */
export function defaultDecisions(plan: ImportPlan): Decisions {
  const take: Record<string, boolean> = {};
  for (const change of [...plan.header, ...plan.matched.flatMap((m) => m.changes)]) take[change.key] = !change.conflict;
  return {
    take,
    add: Object.fromEntries(plan.added.map((a) => [a.key, true])),
    skills: Object.fromEntries(plan.skills.map((s) => [s, true])),
    skillGroup: NEW_GROUP,
  };
}

/** Number of changes the decisions would make to the profile. */
export function countChosen(plan: ImportPlan, decisions: Decisions): number {
  const changes = [...plan.header, ...plan.matched.flatMap((m) => m.changes)].filter((c) => decisions.take[c.key]);
  return (
    changes.length +
    plan.added.filter((a) => decisions.add[a.key]).length +
    plan.skills.filter((s) => decisions.skills[s]).length
  );
}

/**
 * The profile with the chosen changes. Skills are written in both languages
 * (they are mostly names of technologies); `groupName` names the new group.
 */
export function applyPlan(draft: Draft, plan: ImportPlan, decisions: Decisions, groupName: Text): Draft {
  let d = draft;
  for (const change of [...plan.header, ...plan.matched.flatMap((m) => m.changes)]) {
    if (decisions.take[change.key]) d = change.apply(d);
  }
  for (const entry of plan.added) {
    if (decisions.add[entry.key]) d = entry.add(d);
  }

  const items: Item[] = plan.skills.filter((s) => decisions.skills[s]).map((s) => ({ id: newId(), it: s, en: s }));
  if (items.length === 0) return d;
  let groups = d.skillGroups;
  let rest = items;
  const target = groups.find((g) => g.id === decisions.skillGroup);
  if (target) {
    const room = Math.max(0, LIMITS.skillItems - target.items.length);
    groups = groups.map((g) => (g === target ? { ...g, items: [...g.items, ...rest.slice(0, room)] } : g));
    rest = rest.slice(room);
  }
  if (rest.length > 0 && groups.length < LIMITS.entries) {
    groups = [...groups, { id: newId(), name: groupName, items: rest.slice(0, LIMITS.skillItems) }];
  }
  return { ...d, skillGroups: groups };
}
