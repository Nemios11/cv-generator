import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAuth } from "react-oidc-context";
import { ApiClient, ApiError, type VersionedProfile } from "./api/client";
import { toCvData } from "./api/toCvData";
import type { MeDto, ProfileDto } from "./api/types";
import { CvView } from "./CvView";
import { ProfileEditor } from "./editor/ProfileEditor";
import { ImportPage } from "./import/ImportPage";
import { VariantsPage, type VariantBackend } from "./variants/VariantsPage";

type Loaded = { me: MeDto; profile: VersionedProfile | null };
type View = "cv" | "edit" | "variants" | "linkedin";

/** The signed-in area: the user's profile (CV, editor, targeted CVs), import/export and deletion. */
export function Workspace() {
  const auth = useAuth();
  const { t } = useTranslation();
  const [state, setState] = useState<Loaded | null>(null);
  const [message, setMessage] = useState<{ kind: "error" | "info"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState<View>("cv");
  const editing = view === "edit";
  /** The profile with the LinkedIn data, not saved yet: the editor opens on it. */
  const [imported, setImported] = useState<ProfileDto | null>(null);
  /** Unsaved changes on the variants page, checked before leaving it. */
  const variantsDirty = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const accessToken = auth.user?.access_token;
  const api = useMemo(() => new ApiClient(() => accessToken), [accessToken]);
  const variantBackend = useMemo<VariantBackend>(
    () => ({
      list: () => api.listVariants(),
      get: (id) => api.getVariant(id),
      create: (v) => api.createVariant(v),
      save: (id, v, etag) => api.saveVariant(id, v, etag),
      remove: (id) => api.deleteVariant(id),
      download: (id, format) => api.downloadVariant(id, format),
    }),
    [api],
  );

  function go(next: View) {
    if (view === "variants" && variantsDirty.current && !window.confirm(t("editor.confirmDiscard"))) return;
    variantsDirty.current = false;
    setMessage(null);
    setView(next);
  }

  const describe = useCallback(
    (error: unknown): string => {
      if (error instanceof ApiError) {
        if (error.status === 412) return t("conflict");
        if (error.problem?.field) return `${error.message} (${error.problem.field})`;
        return error.message;
      }
      return t("unexpectedError");
    },
    [t],
  );

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.me(), api.getProfile()])
      .then(([me, profile]) => {
        if (!cancelled) setState({ me, profile });
      })
      .catch((error: unknown) => {
        if (!cancelled) setMessage({ kind: "error", text: describe(error) });
      });
    return () => {
      cancelled = true;
    };
  }, [api, describe]);

  /** Runs an API action, reporting errors; returns whether it succeeded. */
  async function run(action: () => Promise<void>): Promise<boolean> {
    setBusy(true);
    setMessage(null);
    try {
      await action();
      return true;
    } catch (error) {
      setMessage({ kind: "error", text: describe(error) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  function save(profile: ProfileDto, etag: string | null, info: string) {
    return run(async () => {
      const saved = await api.saveProfile(profile, etag);
      setState((s) => (s ? { ...s, profile: saved } : s));
      setMessage({ kind: "info", text: info });
    });
  }

  async function onImport(file: File) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(await file.text());
    } catch {
      setMessage({ kind: "error", text: t("invalidFile") });
      return;
    }
    const candidate = parsed as Partial<ProfileDto>;
    if (!candidate || typeof candidate !== "object" || typeof candidate.header?.fullName !== "string") {
      setMessage({ kind: "error", text: t("invalidFile") });
      return;
    }
    const current = state?.profile;
    if (current && !window.confirm(t("confirmReplace"))) return;
    await save(candidate as ProfileDto, current?.etag ?? null, t("imported"));
  }

  function onExport() {
    if (!state?.profile) return;
    const blob = new Blob([JSON.stringify(state.profile.profile, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "cv-profile.json";
    link.click();
    URL.revokeObjectURL(url);
  }

  function onDelete() {
    if (!window.confirm(t("confirmDelete"))) return;
    void run(async () => {
      await api.deleteProfile();
      setState((s) => (s ? { ...s, profile: null } : s));
      setMessage({ kind: "info", text: t("deleted") });
    });
  }

  function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fullName = String(new FormData(event.currentTarget).get("fullName") ?? "").trim();
    if (fullName) {
      void save({ header: { fullName } }, null, t("created")).then((ok) => {
        if (ok) setView("edit");
      });
    }
  }

  const greetingName = state?.me.name || state?.me.username || "";

  return (
    <>
      <header className="app-bar">
        <span className="app-greeting">{state ? t("greeting", { name: greetingName }) : t("loading")}</span>
        <nav className="app-actions" aria-label={t("appNav")}>
          {state?.profile && !editing ? (
            <button type="button" className="primary" disabled={busy} onClick={() => go("edit")}>
              {t("editor.edit")}
            </button>
          ) : null}
          {state?.profile && view === "cv" ? (
            <button type="button" disabled={busy} onClick={() => go("variants")}>
              {t("variants.open")}
            </button>
          ) : null}
          {state?.profile && view === "variants" ? (
            <button type="button" disabled={busy} onClick={() => go("cv")}>
              {t("editor.showCv")}
            </button>
          ) : null}
          {state?.profile && view === "cv" ? (
            <button type="button" disabled={busy} onClick={() => go("linkedin")}>
              {t("import.open")}
            </button>
          ) : null}
          {view === "cv" ? (
            <>
              <button type="button" disabled={busy || !state} onClick={() => fileInput.current?.click()}>
                {t("importJson")}
              </button>
              <button type="button" disabled={busy || !state?.profile} onClick={onExport}>
                {t("exportJson")}
              </button>
              <button type="button" className="danger" disabled={busy || !state?.profile} onClick={onDelete}>
                {t("deleteProfile")}
              </button>
            </>
          ) : null}
          <input
            ref={fileInput}
            type="file"
            accept="application/json,.json"
            hidden
            data-testid="import-file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void onImport(file);
            }}
          />
          <button type="button" className="push-end" onClick={() => void auth.signoutRedirect()}>
            {t("signOut")}
          </button>
        </nav>
      </header>
      {message && view === "cv" ? (
        <p className={`notice ${message.kind}`} role={message.kind === "error" ? "alert" : "status"}>
          {message.text}
        </p>
      ) : null}
      {!state && view === "cv" && !message ? (
        <div className="skeleton" role="status" aria-label={t("loading")} aria-busy="true">
          <span />
          <span />
          <span />
        </div>
      ) : null}
      {!state && message?.kind === "error" ? (
        <p className="load-retry">
          <button type="button" className="primary" onClick={() => window.location.reload()}>
            {t("retry")}
          </button>
        </p>
      ) : null}
      {state && editing && (imported || state.profile) ? (
        <ProfileEditor
          initial={imported ?? state.profile!.profile}
          pending={imported !== null}
          busy={busy}
          notice={message}
          onSave={async (profile) => {
            const ok = await save(profile, state.profile?.etag ?? null, t("editor.saved"));
            if (ok) setImported(null);
            return ok;
          }}
          translate={(from, to, texts) => api.translate(from, to, texts)}
          onClose={() => {
            setImported(null);
            setView("cv");
          }}
        />
      ) : null}
      {state && view === "linkedin" ? (
        <ImportPage
          current={state.profile?.profile ?? null}
          onCancel={() => go("cv")}
          onApply={(profile) => {
            setImported(profile);
            setMessage({ kind: "info", text: t("import.applied") });
            setView("edit");
          }}
        />
      ) : null}
      {state?.profile && view === "variants" ? (
        <VariantsPage
          profile={state.profile.profile}
          backend={variantBackend}
          describe={describe}
          onDirtyChange={(dirty) => {
            variantsDirty.current = dirty;
          }}
        />
      ) : null}
      {state?.profile && view === "cv" ? <CvView data={toCvData(state.profile.profile)} /> : null}
      {state && !state.profile && view === "cv" ? (
        <main className="landing">
          <h1>{t("noProfileTitle")}</h1>
          <p className="summary">{t("noProfileIntro")}</p>
          <form className="create-form" onSubmit={onCreate}>
            <label htmlFor="fullName">{t("fullNameLabel")}</label>
            <input id="fullName" name="fullName" required maxLength={200} autoComplete="name" />
            <button type="submit" className="primary" disabled={busy}>
              {t("createProfile")}
            </button>
          </form>
          <p className="summary">
            <button type="button" disabled={busy} onClick={() => go("linkedin")}>
              {t("import.open")}
            </button>
          </p>
        </main>
      ) : null}
    </>
  );
}
