import type { Versioned } from "../api/client";
import type { VariantDto } from "../api/types";
import { newId } from "../editor/draft";
import type { VariantBackend } from "../variants/VariantsPage";

/**
 * In-memory variants for the demo (/demo/variants): nothing leaves the tab,
 * and there is no download because files are built by the backend.
 */
export function demoVariantBackend(): VariantBackend {
  const store = new Map<string, { value: VariantDto; version: number }>();
  const versioned = (id: string): Versioned<VariantDto> => {
    const entry = store.get(id);
    if (!entry) throw new Error("not found");
    return { value: structuredClone(entry.value), etag: `"${entry.version}"` };
  };
  const seed: VariantDto = {
    id: newId(),
    name: "Backend Java",
    language: "en",
    template: "ats",
    headline: "Java backend developer",
    hidden: ["6f1d2c3a-0000-4000-8000-000000000013"],
    order: [],
  };
  store.set(seed.id!, { value: seed, version: 0 });

  return {
    list: async () => [...store.values()].map((e) => structuredClone(e.value)).reverse(),
    get: async (id) => versioned(id),
    create: async (variant) => {
      const id = newId();
      store.set(id, { value: { template: "ats", hidden: [], order: [], ...variant, id }, version: 0 });
      return versioned(id);
    },
    save: async (id, variant) => {
      const entry = store.get(id);
      if (!entry) throw new Error("not found");
      store.set(id, { value: { ...variant, id }, version: entry.version + 1 });
      return versioned(id);
    },
    remove: async (id) => {
      store.delete(id);
    },
  };
}
