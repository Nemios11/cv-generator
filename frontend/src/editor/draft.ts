import type {
  CertificationDto,
  EducationDto,
  ExperienceDto,
  HeaderDto,
  ItemDto,
  LanguageDto,
  ProfileDto,
  ProjectDto,
  SkillGroupDto,
  TextDto,
} from "../api/types";

/*
 * Editing model of the profile editor. It is the API shape with every list and
 * text present, so the form never deals with undefined. toPayload() turns it
 * back into what the API expects; validate() mirrors the invariants of the
 * domain model (backend/cv-domain), so most mistakes are shown next to the
 * field instead of coming back as a 400.
 */

export type Text = { it: string; en: string };

/** A list element with a stable id (variants can hide it). */
export type Item = Text & { id: string };

export interface DraftHeader {
  fullName: string;
  headline: Text;
  location: Text;
  email: string;
  phone: string;
  website: string;
  linkedin: string;
  github: string;
  summary: Text;
}

export interface DraftExperience {
  id: string;
  company: string;
  role: Text;
  location: Text;
  start: string;
  /** "" while the user has not chosen; ignored when ongoing. */
  end: string;
  ongoing: boolean;
  bullets: Item[];
  technologies: string[];
}

export interface DraftProject {
  id: string;
  name: Text;
  description: Text;
  highlights: Item[];
  technologies: string[];
  url: string;
}

export interface DraftSkillGroup {
  id: string;
  name: Text;
  items: Item[];
}

export interface DraftEducation {
  id: string;
  qualification: Text;
  institution: string;
  location: Text;
  start: string;
  end: string;
}

export interface DraftCertification {
  id: string;
  name: Text;
  issuer: string;
  issued: string;
  expires: string;
  credentialUrl: string;
}

export type Level = LanguageDto["level"];
export const LEVELS: readonly Level[] = ["A1", "A2", "B1", "B2", "C1", "C2", "NATIVE"];

export interface DraftLanguage {
  id: string;
  language: Text;
  level: Level | "";
}

export interface Draft {
  header: DraftHeader;
  experiences: DraftExperience[];
  projects: DraftProject[];
  skillGroups: DraftSkillGroup[];
  education: DraftEducation[];
  certifications: DraftCertification[];
  languages: DraftLanguage[];
}

/** Limits of backend/cv-domain ProfileLimits. */
export const LIMITS = {
  name: 200,
  shortText: 300,
  longText: 5000,
  url: 500,
  tag: 100,
  entries: 100,
  bullets: 30,
  tags: 60,
  skillItems: 100,
} as const;

// ------------------------------------------------------------------ creation

/** A random UUID; the API accepts client-generated ids for new entries. */
export function newId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const emptyText = (): Text => ({ it: "", en: "" });
export const emptyItem = (): Item => ({ id: newId(), it: "", en: "" });

export const create = {
  experience: (): DraftExperience => ({
    id: newId(),
    company: "",
    role: emptyText(),
    location: emptyText(),
    start: "",
    end: "",
    ongoing: false,
    bullets: [],
    technologies: [],
  }),
  project: (): DraftProject => ({
    id: newId(),
    name: emptyText(),
    description: emptyText(),
    highlights: [],
    technologies: [],
    url: "",
  }),
  skillGroup: (): DraftSkillGroup => ({ id: newId(), name: emptyText(), items: [] }),
  education: (): DraftEducation => ({
    id: newId(),
    qualification: emptyText(),
    institution: "",
    location: emptyText(),
    start: "",
    end: "",
  }),
  certification: (): DraftCertification => ({
    id: newId(),
    name: emptyText(),
    issuer: "",
    issued: "",
    expires: "",
    credentialUrl: "",
  }),
  language: (): DraftLanguage => ({ id: newId(), language: emptyText(), level: "" }),
};

// ------------------------------------------------------------- API → draft

const text = (t?: TextDto | null): Text => ({ it: t?.it ?? "", en: t?.en ?? "" });
const item = (t: ItemDto): Item => ({ id: t.id ?? newId(), it: t.it ?? "", en: t.en ?? "" });
const str = (s?: string | null): string => s ?? "";

export function toDraft(p: ProfileDto): Draft {
  const h = p.header;
  return {
    header: {
      fullName: h.fullName ?? "",
      headline: text(h.headline),
      location: text(h.location),
      email: str(h.email),
      phone: str(h.phone),
      website: str(h.website),
      linkedin: str(h.linkedin),
      github: str(h.github),
      summary: text(h.summary),
    },
    experiences: (p.experiences ?? []).map((e) => ({
      id: e.id ?? newId(),
      company: e.company ?? "",
      role: text(e.role),
      location: text(e.location),
      start: str(e.start),
      end: str(e.end),
      ongoing: !e.end,
      bullets: (e.bullets ?? []).map(item),
      technologies: e.technologies ?? [],
    })),
    projects: (p.projects ?? []).map((x) => ({
      id: x.id ?? newId(),
      name: text(x.name),
      description: text(x.description),
      highlights: (x.highlights ?? []).map(item),
      technologies: x.technologies ?? [],
      url: str(x.url),
    })),
    skillGroups: (p.skillGroups ?? []).map((s) => ({
      id: s.id ?? newId(),
      name: text(s.name),
      items: (s.items ?? []).map(item),
    })),
    education: (p.education ?? []).map((e) => ({
      id: e.id ?? newId(),
      qualification: text(e.qualification),
      institution: e.institution ?? "",
      location: text(e.location),
      start: str(e.start),
      end: str(e.end),
    })),
    certifications: (p.certifications ?? []).map((c) => ({
      id: c.id ?? newId(),
      name: text(c.name),
      issuer: c.issuer ?? "",
      issued: str(c.issued),
      expires: str(c.expires),
      credentialUrl: str(c.credentialUrl),
    })),
    languages: (p.languages ?? []).map((l) => ({
      id: l.id ?? newId(),
      language: text(l.language),
      level: l.level ?? "",
    })),
  };
}

// ------------------------------------------------------------- draft → API

const trimText = (t: Text): TextDto => ({ it: t.it.trim(), en: t.en.trim() });
const isBlank = (t: Text): boolean => !t.it.trim() && !t.en.trim();
const orNull = (s: string): string | null => s.trim() || null;
/** Blank rows (an empty bullet the user added and left) are dropped. */
const items = (list: Item[]): ItemDto[] =>
  list.filter((t) => !isBlank(t)).map((t) => ({ id: t.id, ...trimText(t) }));

/** Trimmed, non-blank tags; duplicates (ignoring case) keep the first spelling. */
export function cleanTags(tags: string[]): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of tags) {
    const tag = raw.trim();
    if (tag && !seen.has(tag.toLowerCase())) {
      seen.add(tag.toLowerCase());
      result.push(tag);
    }
  }
  return result;
}

export function toPayload(d: Draft): ProfileDto {
  const h = d.header;
  const header: HeaderDto = {
    fullName: h.fullName.trim(),
    headline: trimText(h.headline),
    location: trimText(h.location),
    email: orNull(h.email),
    phone: orNull(h.phone),
    website: orNull(h.website),
    linkedin: orNull(h.linkedin),
    github: orNull(h.github),
    summary: trimText(h.summary),
  };
  return {
    header,
    experiences: d.experiences.map(
      (e): ExperienceDto => ({
        id: e.id,
        company: e.company.trim(),
        role: trimText(e.role),
        location: trimText(e.location),
        start: e.start.trim(),
        end: e.ongoing ? null : orNull(e.end),
        bullets: items(e.bullets),
        technologies: cleanTags(e.technologies),
      }),
    ),
    projects: d.projects.map(
      (x): ProjectDto => ({
        id: x.id,
        name: trimText(x.name),
        description: trimText(x.description),
        highlights: items(x.highlights),
        technologies: cleanTags(x.technologies),
        url: orNull(x.url),
      }),
    ),
    skillGroups: d.skillGroups.map(
      (s): SkillGroupDto => ({ id: s.id, name: trimText(s.name), items: items(s.items) }),
    ),
    education: d.education.map(
      (e): EducationDto => ({
        id: e.id,
        qualification: trimText(e.qualification),
        institution: e.institution.trim(),
        location: trimText(e.location),
        start: orNull(e.start),
        end: orNull(e.end),
      }),
    ),
    certifications: d.certifications.map(
      (c): CertificationDto => ({
        id: c.id,
        name: trimText(c.name),
        issuer: c.issuer.trim(),
        issued: orNull(c.issued),
        expires: orNull(c.expires),
        credentialUrl: orNull(c.credentialUrl),
      }),
    ),
    languages: d.languages.map(
      (l): LanguageDto => ({ id: l.id, language: trimText(l.language), level: l.level as Level }),
    ),
  };
}

// ---------------------------------------------------------------- validation

/** i18n keys of the validation messages (editor.error.*). */
export type ErrorCode =
  | "required"
  | "requiredOneLanguage"
  | "email"
  | "phone"
  | "url"
  | "month"
  | "endBeforeStart"
  | "endOrOngoing";

/** Field path (e.g. "experiences.2.role") → error. */
export type Errors = Record<string, ErrorCode>;

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PHONE = /^\+?[0-9 ().-]{6,30}$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname !== "";
  } catch {
    return false;
  }
}

export function validate(d: Draft): Errors {
  const errors: Errors = {};
  const set = (path: string, code: ErrorCode) => {
    errors[path] ??= code;
  };
  const required = (path: string, value: string) => {
    if (!value.trim()) set(path, "required");
  };
  const requiredText = (path: string, value: Text) => {
    if (isBlank(value)) set(path, "requiredOneLanguage");
  };
  const optional = (path: string, value: string, ok: (v: string) => boolean, code: ErrorCode) => {
    const v = value.trim();
    if (v && !ok(v)) set(path, code);
  };
  const month = (path: string, value: string, isRequired: boolean) => {
    const v = value.trim();
    if (!v) {
      if (isRequired) set(path, "required");
    } else if (!MONTH.test(v)) set(path, "month");
  };
  /** Months are "YYYY-MM", so string order is chronological order. */
  const range = (start: string, endPath: string, end: string) => {
    if (MONTH.test(start.trim()) && MONTH.test(end.trim()) && end.trim() < start.trim()) {
      set(endPath, "endBeforeStart");
    }
  };

  const h = d.header;
  required("header.fullName", h.fullName);
  optional("header.email", h.email, (v) => EMAIL.test(v), "email");
  optional("header.phone", h.phone, (v) => PHONE.test(v), "phone");
  optional("header.website", h.website, isHttpUrl, "url");
  optional("header.linkedin", h.linkedin, isHttpUrl, "url");
  optional("header.github", h.github, isHttpUrl, "url");

  d.experiences.forEach((e, i) => {
    const p = `experiences.${i}`;
    required(`${p}.company`, e.company);
    requiredText(`${p}.role`, e.role);
    month(`${p}.start`, e.start, true);
    if (!e.ongoing) {
      if (!e.end.trim()) set(`${p}.end`, "endOrOngoing");
      else month(`${p}.end`, e.end, false);
      range(e.start, `${p}.end`, e.end);
    }
  });

  d.projects.forEach((x, i) => {
    requiredText(`projects.${i}.name`, x.name);
    optional(`projects.${i}.url`, x.url, isHttpUrl, "url");
  });

  d.skillGroups.forEach((s, i) => requiredText(`skillGroups.${i}.name`, s.name));

  d.education.forEach((e, i) => {
    const p = `education.${i}`;
    requiredText(`${p}.qualification`, e.qualification);
    required(`${p}.institution`, e.institution);
    month(`${p}.start`, e.start, false);
    month(`${p}.end`, e.end, false);
    range(e.start, `${p}.end`, e.end);
  });

  d.certifications.forEach((c, i) => {
    const p = `certifications.${i}`;
    requiredText(`${p}.name`, c.name);
    required(`${p}.issuer`, c.issuer);
    month(`${p}.issued`, c.issued, false);
    month(`${p}.expires`, c.expires, false);
    range(c.issued, `${p}.expires`, c.expires);
    optional(`${p}.credentialUrl`, c.credentialUrl, isHttpUrl, "url");
  });

  d.languages.forEach((l, i) => {
    requiredText(`languages.${i}.language`, l.language);
    if (!l.level) set(`languages.${i}.level`, "required");
  });

  return errors;
}
