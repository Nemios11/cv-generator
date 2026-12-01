import type { Draft, Text } from "./draft";

/*
 * Machine translation of the profile draft (ADR 0009). Only fields written in
 * the source language and EMPTY in the target language are filled: what the
 * user wrote by hand is never overwritten. The result is a draft to review.
 */

export type Lang = "it" | "en";
export type Translate = (from: Lang, to: Lang, texts: string[]) => Promise<string[]>;

/** Applies `fn` to every localized text of the draft, in a fixed order. */
function mapTexts(d: Draft, fn: <T extends Text>(t: T) => T): Draft {
  return {
    header: {
      ...d.header,
      headline: fn(d.header.headline),
      location: fn(d.header.location),
      summary: fn(d.header.summary),
    },
    experiences: d.experiences.map((e) => ({
      ...e,
      role: fn(e.role),
      location: fn(e.location),
      bullets: e.bullets.map(fn),
    })),
    projects: d.projects.map((p) => ({
      ...p,
      name: fn(p.name),
      description: fn(p.description),
      highlights: p.highlights.map(fn),
    })),
    skillGroups: d.skillGroups.map((s) => ({ ...s, name: fn(s.name), items: s.items.map(fn) })),
    education: d.education.map((e) => ({ ...e, qualification: fn(e.qualification), location: fn(e.location) })),
    certifications: d.certifications.map((c) => ({ ...c, name: fn(c.name) })),
    languages: d.languages.map((l) => ({ ...l, language: fn(l.language) })),
  };
}

const needs = (t: Text, from: Lang, to: Lang) => t[from].trim() !== "" && t[to].trim() === "";

/** The source texts that would be translated, in the order `fillTranslations` expects. */
export function missingTranslations(d: Draft, from: Lang, to: Lang): string[] {
  const texts: string[] = [];
  mapTexts(d, (t) => {
    if (needs(t, from, to)) texts.push(t[from]);
    return t;
  });
  return texts;
}

/**
 * The draft with the translations written into the empty `to` fields. The
 * texts that received one are new objects, returned in `filled`, so the
 * editor can mark them until the user edits them.
 */
export function fillTranslations(
  d: Draft,
  from: Lang,
  to: Lang,
  translations: string[],
): { draft: Draft; filled: Text[] } {
  const filled: Text[] = [];
  let next = 0;
  const draft = mapTexts(d, (t) => {
    if (!needs(t, from, to)) return t;
    const translated = (translations[next++] ?? "").trim();
    if (!translated) return t;
    const copy = { ...t, [to]: translated };
    filled.push(copy);
    return copy;
  });
  return { draft, filled };
}
