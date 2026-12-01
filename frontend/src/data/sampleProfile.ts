import type { ProfileDto } from "../api/types";

/**
 * FICTIONAL profile in the API shape, used by the editor demo (/demo/editor)
 * and its tests. Every person, company and contact is invented.
 */
export const sampleProfile: ProfileDto = {
  header: {
    fullName: "Alex Example",
    headline: { it: "Sviluppatore backend", en: "Backend developer" },
    location: { it: "Città di Esempio, Italia", en: "Sample City, Italy" },
    email: "alex@example.com",
    website: "https://example.com",
    summary: {
      it: "[ESEMPIO] Sviluppatore backend con esperienza in API REST e integrazione tra sistemi.",
      en: "[SAMPLE] Backend developer experienced in REST APIs and system integration.",
    },
  },
  experiences: [
    {
      id: "6f1d2c3a-0000-4000-8000-000000000001",
      company: "Acme Software",
      role: { it: "Sviluppatore backend", en: "Backend developer" },
      location: { it: "Città di Esempio", en: "Sample City" },
      start: "2023-01",
      end: null,
      bullets: [
        {
          id: "6f1d2c3a-0000-4000-8000-000000000011",
          it: "[ESEMPIO] Sviluppo microservizi per un portale di vendita.",
          en: "[SAMPLE] I build microservices for a sales portal.",
        },
      ],
      technologies: ["Java", "Spring Boot", "PostgreSQL"],
    },
    {
      id: "6f1d2c3a-0000-4000-8000-000000000004",
      company: "Example Consulting",
      role: { it: "Sviluppatore software", en: "Software developer" },
      start: "2019-03",
      end: "2022-12",
      bullets: [
        {
          id: "6f1d2c3a-0000-4000-8000-000000000012",
          it: "[ESEMPIO] Componenti di integrazione con messaggistica asincrona.",
          en: "[SAMPLE] Integration components based on asynchronous messaging.",
        },
        {
          id: "6f1d2c3a-0000-4000-8000-000000000013",
          it: "[ESEMPIO] Manutenzione di un'applicazione gestionale.",
          en: "[SAMPLE] Maintenance of a back-office application.",
        },
      ],
      technologies: ["Java", "Kafka"],
    },
  ],
  skillGroups: [
    {
      id: "6f1d2c3a-0000-4000-8000-000000000002",
      name: { it: "Linguaggi", en: "Languages" },
      items: [
        { id: "6f1d2c3a-0000-4000-8000-000000000021", it: "Java", en: "Java" },
        { id: "6f1d2c3a-0000-4000-8000-000000000022", it: "TypeScript", en: "TypeScript" },
      ],
    },
  ],
  languages: [
    { id: "6f1d2c3a-0000-4000-8000-000000000003", language: { it: "Inglese", en: "English" }, level: "C1" },
  ],
};
