import type { ProfileDto, VariantDto } from "../api/types";

/*
 * Suggestions by role for a targeted CV (ADR 0011): a role preselects the
 * technologies of the profile related to it; experiences and projects whose
 * technologies are all outside the selection are proposed as hidden. Entries
 * without technologies cannot be judged and are left as they are. Nothing is
 * applied without the user, and the result is the usual selection.
 */

export const ROLES = ["backend", "frontend", "fullstack", "devops", "data", "mobile"] as const;
export type Role = (typeof ROLES)[number];

const BACKEND = [
  "java", "spring", "spring boot", "kotlin", "go", "golang", "python", "django", "flask", "fastapi", "node",
  "node.js", "nodejs", "express", "nestjs", "c#", ".net", "asp.net", "php", "laravel", "ruby", "rails", "rust",
  "scala", "quarkus", "micronaut", "hibernate", "jpa", "sql", "postgresql", "postgres", "mysql", "mariadb",
  "oracle", "mongodb", "redis", "kafka", "rabbitmq", "elasticsearch", "graphql", "rest", "grpc", "microservices",
  "docker", "keycloak", "flyway", "liquibase", "maven", "gradle",
];
const FRONTEND = [
  "javascript", "typescript", "react", "angular", "vue", "vue.js", "svelte", "next.js", "nuxt", "html", "css",
  "sass", "scss", "tailwind", "tailwind css", "redux", "rxjs", "vite", "webpack", "jest", "vitest", "playwright",
  "cypress", "storybook", "accessibility", "a11y", "figma", "web components",
];
const DEVOPS = [
  "docker", "podman", "kubernetes", "k8s", "helm", "terraform", "ansible", "aws", "azure", "gcp",
  "google cloud", "ci/cd", "github actions", "gitlab ci", "jenkins", "argo cd", "argocd", "linux", "bash",
  "prometheus", "grafana", "opentelemetry", "nginx", "openshift", "vault",
];
const DATA = [
  "python", "sql", "pandas", "numpy", "spark", "pyspark", "airflow", "dbt", "kafka", "postgresql", "bigquery",
  "snowflake", "databricks", "tableau", "power bi", "machine learning", "pytorch", "tensorflow",
  "scikit-learn", "r", "jupyter", "etl",
];
const MOBILE = [
  "kotlin", "swift", "android", "ios", "flutter", "dart", "react native", "jetpack compose", "swiftui",
  "objective-c", "xcode",
];

export const ROLE_KEYWORDS: Record<Role, string[]> = {
  backend: BACKEND,
  frontend: FRONTEND,
  fullstack: [...BACKEND, ...FRONTEND],
  devops: DEVOPS,
  data: DATA,
  mobile: MOBILE,
};

export const normTech = (tech: string): string => tech.trim().toLowerCase().replace(/\s+/g, " ");

/** "Spring Boot 3" is related to "spring boot"; "Java 25" to "java". */
function related(tech: string, keywords: string[]): boolean {
  const t = normTech(tech);
  return keywords.some((k) => t === k || t.startsWith(`${k} `));
}

type WithTech = { id?: string; technologies?: string[] | null };

/** The technologies of experiences and projects, first spelling kept, in profile order. */
export function profileTechnologies(profile: ProfileDto): string[] {
  const seen = new Map<string, string>();
  for (const entry of [...(profile.experiences ?? []), ...(profile.projects ?? [])] as WithTech[]) {
    for (const tech of entry.technologies ?? []) {
      if (tech.trim() && !seen.has(normTech(tech))) seen.set(normTech(tech), tech.trim());
    }
  }
  return [...seen.values()];
}

/** The profile technologies a role preselects. */
export function technologiesFor(role: Role, technologies: string[]): string[] {
  return technologies.filter((tech) => related(tech, ROLE_KEYWORDS[role]));
}

export interface Suggestion {
  /** Entries to hide: they have technologies, none of them chosen. */
  hide: string[];
  /** Entries to show: at least one chosen technology. */
  show: string[];
}

export function suggest(profile: ProfileDto, chosen: string[]): Suggestion {
  const wanted = new Set(chosen.map(normTech));
  const result: Suggestion = { hide: [], show: [] };
  for (const entry of [...(profile.experiences ?? []), ...(profile.projects ?? [])] as WithTech[]) {
    const techs = (entry.technologies ?? []).filter((t) => t.trim());
    if (!entry.id || techs.length === 0) continue;
    if (techs.some((t) => wanted.has(normTech(t)))) result.show.push(entry.id);
    else result.hide.push(entry.id);
  }
  return result;
}

/** The variant with the suggestion applied; other hidden content stays as it is. */
export function applySuggestion(variant: VariantDto, suggestion: Suggestion): VariantDto {
  const hidden = new Set(variant.hidden ?? []);
  suggestion.show.forEach((id) => hidden.delete(id));
  suggestion.hide.forEach((id) => hidden.add(id));
  return { ...variant, hidden: [...hidden] };
}
