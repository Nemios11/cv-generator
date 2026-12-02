import {
  create,
  LIMITS,
  newId,
  type DraftCertification,
  type DraftEducation,
  type DraftExperience,
  type DraftLanguage,
  type DraftProject,
  type Item,
  type Level,
  type Text,
} from "../editor/draft";
import type { Lang } from "../editor/translate";
import type { CsvName } from "./archive";
import { records } from "./csv";

/*
 * Maps the CSV files of LinkedIn's data export to the editor's model. LinkedIn
 * has one language per profile: its texts go into the language the user picks,
 * the other one stays empty (the editor can translate it).
 */

export interface LinkedInHeader {
  fullName: string;
  headline: string;
  summary: string;
  location: string;
  email: string;
  website: string;
}

export interface LinkedInData {
  header: LinkedInHeader;
  experiences: DraftExperience[];
  projects: DraftProject[];
  education: DraftEducation[];
  certifications: DraftCertification[];
  languages: DraftLanguage[];
  skills: string[];
  /** Ids of the entries with a date LinkedIn gives only as a year. */
  approximate: Set<string>;
}

// --------------------------------------------------------------------- dates

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  gen: 1, mag: 5, giu: 6, lug: 7, ago: 8, set: 9, ott: 10, dic: 12,
};

const pad = (month: number): string => String(month).padStart(2, "0");

/**
 * A LinkedIn date ("Jan 2020", "2020-01", "01/2020" or just "2020") as
 * "YYYY-MM". A bare year becomes January for a start and December for an end,
 * and is flagged as approximate so the review can say so.
 */
export function parseDate(raw: string, edge: "start" | "end"): { value: string; approximate: boolean } {
  const s = raw.trim().toLowerCase();
  let m = /^(\d{4})-(\d{1,2})(-\d{1,2})?$/.exec(s);
  if (m && +m[2] >= 1 && +m[2] <= 12) return { value: `${m[1]}-${pad(+m[2])}`, approximate: false };
  m = /^(\d{1,2})\/(\d{4})$/.exec(s);
  if (m && +m[1] >= 1 && +m[1] <= 12) return { value: `${m[2]}-${pad(+m[1])}`, approximate: false };
  m = /^(\p{L}{3,})\.?\s+(\d{4})$/u.exec(s);
  if (m && MONTHS[m[1].slice(0, 3)]) return { value: `${m[2]}-${pad(MONTHS[m[1].slice(0, 3)])}`, approximate: false };
  m = /^(\d{4})$/.exec(s);
  if (m) return { value: `${m[1]}-${edge === "start" ? "01" : "12"}`, approximate: true };
  return { value: "", approximate: false };
}

// ------------------------------------------------------------------ helpers

const textIn = (lang: Lang, value: string): Text => ({ it: "", en: "", [lang]: value });

/** A description as list items: one per line, without bullet characters. */
export function toItems(description: string, lang: Lang): Item[] {
  const lines = description
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*(?:[•·▪◦●■\-–—*]|\d+[.)])\s+/, "").trim())
    .filter((line) => line !== "");
  // The domain allows at most LIMITS.bullets items: the rest joins the last one.
  if (lines.length > LIMITS.bullets) {
    lines.splice(LIMITS.bullets - 1, lines.length, lines.slice(LIMITS.bullets - 1).join(" "));
  }
  return lines.map((line) => ({ id: newId(), ...textIn(lang, line) }));
}

/** LinkedIn proficiency labels (English or Italian interface) to CEFR. */
export function toLevel(proficiency: string): Level | "" {
  const p = proficiency.toLowerCase();
  if (/native|bilingual|madrelingua|bilingue/.test(p)) return "NATIVE";
  if (/full professional|professionale completa/.test(p)) return "C2";
  if (/limited working|professionale limitata/.test(p)) return "B1";
  if (/professional working|professionale/.test(p)) return "C1";
  if (/elementary|elementare/.test(p)) return "A2";
  return "";
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "";
  } catch {
    return false;
  }
}

/** First http(s) link in a field like "[PERSONAL:https://example.org]". */
function firstUrl(value: string): string {
  for (const match of value.matchAll(/https?:\/\/[^\s,\]\[]+/g)) {
    if (isHttpUrl(match[0])) return match[0];
  }
  return "";
}

const cut = (value: string, max: number): string => value.slice(0, max);

// -------------------------------------------------------------------- parse

export function parseLinkedIn(files: Partial<Record<CsvName, string>>, lang: Lang): LinkedInData {
  const approximate = new Set<string>();
  const date = (id: string, raw: string | undefined, edge: "start" | "end"): string => {
    const parsed = parseDate(raw ?? "", edge);
    if (parsed.approximate) approximate.add(id);
    return parsed.value;
  };

  const profile = records(files["profile.csv"], "First Name")[0] ?? {};
  const emails = records(files["email addresses.csv"], "Email Address");
  const primary = emails.find((e) => /^yes$/i.test(e["Primary"] ?? "")) ?? emails[0];
  const header: LinkedInHeader = {
    fullName: cut([profile["First Name"], profile["Last Name"]].filter(Boolean).join(" "), LIMITS.name),
    headline: cut(profile["Headline"] ?? "", LIMITS.longText),
    summary: cut(profile["Summary"] ?? "", LIMITS.longText),
    location: cut(profile["Geo Location"] ?? "", LIMITS.longText),
    email: primary?.["Email Address"] ?? "",
    website: firstUrl(profile["Websites"] ?? ""),
  };

  const experiences = records(files["positions.csv"], "Company Name")
    .filter((r) => r["Company Name"] && r["Title"])
    .map((r): DraftExperience => {
      const e = create.experience();
      const end = date(e.id, r["Finished On"], "end");
      return {
        ...e,
        company: cut(r["Company Name"], LIMITS.name),
        role: textIn(lang, r["Title"]),
        location: textIn(lang, r["Location"] ?? ""),
        start: date(e.id, r["Started On"], "start"),
        end,
        ongoing: !end,
        bullets: toItems(r["Description"] ?? "", lang),
      };
    });

  const projects = records(files["projects.csv"], "Title")
    .filter((r) => r["Title"])
    .map((r): DraftProject => {
      const url = r["Url"] ?? "";
      return {
        ...create.project(),
        name: textIn(lang, r["Title"]),
        description: textIn(lang, r["Description"] ?? ""),
        url: isHttpUrl(url) ? url : "",
      };
    });

  const education = records(files["education.csv"], "School Name")
    .filter((r) => r["School Name"])
    .map((r): DraftEducation => {
      const e = create.education();
      return {
        ...e,
        // The qualification is required: without a degree, the school name.
        qualification: textIn(lang, r["Degree Name"] || r["School Name"]),
        institution: cut(r["School Name"], LIMITS.name),
        start: date(e.id, r["Start Date"], "start"),
        end: date(e.id, r["End Date"], "end"),
      };
    });

  const certifications = records(files["certifications.csv"], "Name")
    .filter((r) => r["Name"])
    .map((r): DraftCertification => {
      const c = create.certification();
      const url = r["Url"] ?? "";
      return {
        ...c,
        name: textIn(lang, r["Name"]),
        issuer: cut(r["Authority"] ?? "", LIMITS.name),
        issued: date(c.id, r["Started On"], "start"),
        expires: date(c.id, r["Finished On"], "end"),
        credentialUrl: isHttpUrl(url) ? url : "",
      };
    });

  const languages = records(files["languages.csv"], "Name")
    .filter((r) => r["Name"])
    .map((r): DraftLanguage => ({
      ...create.language(),
      language: textIn(lang, r["Name"]),
      level: toLevel(r["Proficiency"] ?? ""),
    }));

  const seen = new Set<string>();
  const skills = records(files["skills.csv"], "Name")
    .map((r) => cut(r["Name"] ?? "", LIMITS.tag))
    .filter((name) => name && !seen.has(name.toLowerCase()) && seen.add(name.toLowerCase()));

  return { header, experiences, projects, education, certifications, languages, skills, approximate };
}

/** Whether the archive had anything the import can use. */
export function isEmpty(data: LinkedInData): boolean {
  const h = data.header;
  return (
    !h.fullName && !h.headline && !h.summary && !h.location && !h.email && !h.website &&
    data.experiences.length + data.projects.length + data.education.length +
      data.certifications.length + data.languages.length + data.skills.length === 0
  );
}
