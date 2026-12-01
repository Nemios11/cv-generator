import type { ItemDto, ProfileDto, VariantDto } from "../api/types";

/*
 * The variant rules on the client, for an instant preview of unsaved changes.
 * They mirror the backend (cv-domain VariantResolver), which builds the files:
 *  - content is shown unless its id is in `hidden`;
 *  - entries listed in `order` come first in that order, the others follow in
 *    profile order;
 *  - a skill group whose skills are all hidden disappears;
 *  - the variant headline and summary, when set, replace the profile ones.
 */

/** Visible entries of one section, in variant order. */
export function arrange<T extends { id?: string }>(entries: T[], order: string[], hidden?: Set<string>): T[] {
  const rank = new Map(order.map((id, i) => [id, i]));
  return entries
    .filter((e) => !hidden || !e.id || !hidden.has(e.id))
    .map((e, i) => ({ e, i, r: e.id !== undefined ? (rank.get(e.id) ?? Number.MAX_SAFE_INTEGER) : Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.r - b.r || a.i - b.i)
    .map((x) => x.e);
}

function visible(items: ItemDto[] | undefined, hidden: Set<string>): ItemDto[] {
  return (items ?? []).filter((i) => !i.id || !hidden.has(i.id));
}

/** The profile as this variant shows it, ready for CvView (toCvData). */
export function applyVariant(profile: ProfileDto, variant: VariantDto): ProfileDto {
  const hidden = new Set(variant.hidden ?? []);
  const order = variant.order ?? [];
  const own = (text: string | null | undefined) => (text?.trim() ? { it: text.trim(), en: text.trim() } : null);
  return {
    header: {
      ...profile.header,
      headline: own(variant.headline) ?? profile.header.headline,
      summary: own(variant.summary) ?? profile.header.summary,
    },
    experiences: arrange(profile.experiences ?? [], order, hidden).map((e) => ({
      ...e,
      bullets: visible(e.bullets, hidden),
    })),
    projects: arrange(profile.projects ?? [], order, hidden).map((p) => ({
      ...p,
      highlights: visible(p.highlights, hidden),
    })),
    skillGroups: arrange(profile.skillGroups ?? [], order, hidden)
      .map((s) => ({ ...s, items: visible(s.items, hidden) }))
      .filter((s) => s.items.length > 0),
    education: arrange(profile.education ?? [], order, hidden),
    certifications: arrange(profile.certifications ?? [], order, hidden),
    languages: arrange(profile.languages ?? [], order, hidden),
  };
}
