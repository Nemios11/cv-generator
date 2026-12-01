import type { MeDto, ProblemDto, ProfileDto, VariantDto } from "./types";

/** Error carrying the API problem details, if any. */
export class ApiError extends Error {
  readonly status: number;
  readonly problem?: ProblemDto;

  constructor(status: number, problem?: ProblemDto) {
    super(problem?.detail ?? problem?.title ?? `HTTP ${status}`);
    this.status = status;
    this.problem = problem;
  }
}

/** A resource with its version for optimistic locking (ETag). */
export interface Versioned<T> {
  value: T;
  etag: string | null;
}

/** File name from Content-Disposition, preferring the UTF-8 form (RFC 6266). */
export function fileNameOf(header: string | null): string | null {
  if (!header) return null;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1].trim());
    } catch {
      /* fall through to the plain form */
    }
  }
  const plain = /filename="([^"]+)"/i.exec(header);
  return plain ? plain[1] : null;
}

export interface VersionedProfile {
  profile: ProfileDto;
  /** Opaque version for optimistic locking (ETag). */
  etag: string | null;
}

/**
 * Thin client for the backend. Calls are same-origin (/api) and authenticated
 * with the access token; the token is never persisted by this module.
 */
export class ApiClient {
  private readonly token: () => string | undefined;

  constructor(token: () => string | undefined) {
    this.token = token;
  }

  async me(): Promise<MeDto> {
    const res = await this.request("GET", "/api/me");
    return (await res.json()) as MeDto;
  }

  /** The caller's profile, or null if it has not been created yet. */
  async getProfile(): Promise<VersionedProfile | null> {
    const res = await this.request("GET", "/api/profile", undefined, undefined, [404]);
    if (res.status === 404) return null;
    return { profile: (await res.json()) as ProfileDto, etag: res.headers.get("ETag") };
  }

  async saveProfile(profile: ProfileDto, etag: string | null): Promise<VersionedProfile> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (etag) headers["If-Match"] = etag;
    const res = await this.request("PUT", "/api/profile", JSON.stringify(profile), headers);
    return { profile: (await res.json()) as ProfileDto, etag: res.headers.get("ETag") };
  }

  async deleteProfile(): Promise<void> {
    await this.request("DELETE", "/api/profile");
  }

  /** Machine translation of CV texts (same order and length); 503 when unavailable. */
  async translate(from: "it" | "en", to: "it" | "en", texts: string[]): Promise<string[]> {
    const res = await this.request("POST", "/api/translate", JSON.stringify({ from, to, texts }), {
      "Content-Type": "application/json",
    });
    return ((await res.json()) as { texts: string[] }).texts;
  }

  async listVariants(): Promise<VariantDto[]> {
    const res = await this.request("GET", "/api/variants");
    return (await res.json()) as VariantDto[];
  }

  async getVariant(id: string): Promise<Versioned<VariantDto>> {
    const res = await this.request("GET", `/api/variants/${encodeURIComponent(id)}`);
    return { value: (await res.json()) as VariantDto, etag: res.headers.get("ETag") };
  }

  async createVariant(variant: VariantDto): Promise<Versioned<VariantDto>> {
    const res = await this.request("POST", "/api/variants", JSON.stringify(variant), {
      "Content-Type": "application/json",
    });
    return { value: (await res.json()) as VariantDto, etag: res.headers.get("ETag") };
  }

  async saveVariant(id: string, variant: VariantDto, etag: string | null): Promise<Versioned<VariantDto>> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (etag) headers["If-Match"] = etag;
    const res = await this.request("PUT", `/api/variants/${encodeURIComponent(id)}`, JSON.stringify(variant), headers);
    return { value: (await res.json()) as VariantDto, etag: res.headers.get("ETag") };
  }

  async deleteVariant(id: string): Promise<void> {
    await this.request("DELETE", `/api/variants/${encodeURIComponent(id)}`);
  }

  /** The CV file of a variant, built by the backend from the current profile. */
  async downloadVariant(id: string, format: "pdf" | "docx"): Promise<{ blob: Blob; fileName: string }> {
    const res = await this.request("GET", `/api/variants/${encodeURIComponent(id)}/cv.${format}`, undefined, {
      Accept: "*/*",
    });
    return { blob: await res.blob(), fileName: fileNameOf(res.headers.get("Content-Disposition")) ?? `cv.${format}` };
  }

  private async request(
    method: string,
    path: string,
    body?: string,
    headers: Record<string, string> = {},
    accepted: number[] = [],
  ): Promise<Response> {
    const token = this.token();
    const res = await fetch(path, {
      method,
      body,
      headers: { Accept: "application/json", ...headers, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      credentials: "omit",
      cache: "no-store",
    });
    if (!res.ok && !accepted.includes(res.status)) {
      let problem: ProblemDto | undefined;
      try {
        problem = (await res.json()) as ProblemDto;
      } catch {
        problem = undefined;
      }
      throw new ApiError(res.status, problem);
    }
    return res;
  }
}
