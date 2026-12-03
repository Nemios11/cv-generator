import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AuthProvider, useAuth } from "react-oidc-context";
import { oidcConfig } from "./auth/config";
import { toCvData } from "./api/toCvData";
import type { ProfileDto } from "./api/types";
import { CvView } from "./CvView";
import { sampleCv } from "./data/sample";
import { sampleProfile } from "./data/sampleProfile";
import { ProfileEditor } from "./editor/ProfileEditor";
import { ImportPage } from "./import/ImportPage";
import { demoVariantBackend } from "./data/demoVariants";
import { VariantsPage } from "./variants/VariantsPage";
import { LanguageToggle } from "./LanguageToggle";
import { Workspace } from "./Workspace";

/**
 * Routes:
 *  - /demo         the CV rendered from fictional sample data, no login required;
 *  - /demo/editor  the profile editor on fictional data, kept only in memory;
 *  - /demo/import  the LinkedIn import into the same fictional profile, in memory;
 *  - /demo/variants targeted CVs on the same fictional profile, in memory;
 *  - /             sign-in, then the user's own profile.
 */
export default function App() {
  if (window.location.pathname.startsWith("/demo/editor")) {
    return <DemoEditor />;
  }
  if (window.location.pathname.startsWith("/demo/import")) {
    return <DemoEditor start="linkedin" />;
  }
  if (window.location.pathname.startsWith("/demo/variants")) {
    return <DemoVariants />;
  }
  if (window.location.pathname.startsWith("/demo")) {
    return <CvView data={sampleCv} />;
  }
  return (
    <AuthProvider {...oidcConfig}>
      <Home />
    </AuthProvider>
  );
}

function Home() {
  const auth = useAuth();
  const { t } = useTranslation();

  if (auth.isLoading || auth.activeNavigator) {
    return (
      <p className="status" role="status">
        {t("loading")}
      </p>
    );
  }
  if (!auth.isAuthenticated) {
    return <Landing error={auth.error ? t("signInFailed") : undefined} />;
  }
  return <Workspace />;
}

function Landing({ error }: { error?: string }) {
  const auth = useAuth();
  const { t } = useTranslation();

  return (
    <main className="landing">
      <div className="landing-top">
        <span className="brand">CV Generator</span>
        <LanguageToggle />
      </div>
      <h1>{t("landingTitle")}</h1>
      <p className="summary">{t("landingIntro")}</p>
      {error ? (
        <p className="notice error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="landing-actions">
        <button type="button" className="primary" onClick={() => void auth.signinRedirect()}>
          {t("signIn")}
        </button>
        <a href="/demo">{t("seeExample")}</a>
      </div>
      <p className="privacy">{t("landingPrivacy")}</p>
    </main>
  );
}

/** The editor without an account: saving only updates the CV shown in this tab. */
function DemoEditor({ start = "edit" }: { start?: "edit" | "linkedin" }) {
  const { t } = useTranslation();
  const [profile, setProfile] = useState<ProfileDto>(sampleProfile);
  const [mode, setMode] = useState<"edit" | "cv" | "linkedin">(start);
  const [imported, setImported] = useState<ProfileDto | null>(null);
  const [notice, setNotice] = useState<{ kind: "info"; text: string } | null>(null);

  return (
    <>
      <div className="app-bar">
        <span>{t("demoEditorNote")}</span>
        <div className="app-actions">
          {mode === "cv" ? (
            <>
              <button type="button" className="primary" onClick={() => setMode("edit")}>
                {t("editor.edit")}
              </button>
              <button type="button" onClick={() => setMode("linkedin")}>
                {t("import.open")}
              </button>
            </>
          ) : null}
        </div>
      </div>
      {mode === "edit" ? (
        <ProfileEditor
          initial={imported ?? profile}
          pending={imported !== null}
          busy={false}
          notice={notice}
          onSave={async (saved) => {
            setProfile(saved);
            setImported(null);
            setNotice({ kind: "info", text: t("editor.saved") });
            return true;
          }}
          onClose={() => {
            setImported(null);
            setMode("cv");
          }}
        />
      ) : null}
      {mode === "linkedin" ? (
        <ImportPage
          current={profile}
          onCancel={() => setMode("cv")}
          onApply={(merged) => {
            setImported(merged);
            setNotice({ kind: "info", text: t("import.applied") });
            setMode("edit");
          }}
        />
      ) : null}
      {mode === "cv" ? <CvView data={toCvData(profile)} /> : null}
    </>
  );
}

/** Targeted CVs without an account: in memory, no PDF/DOCX (built by the backend). */
function DemoVariants() {
  const { t } = useTranslation();
  const [backend] = useState(demoVariantBackend);
  return (
    <>
      <div className="app-bar">
        <span>
          {t("demoEditorNote")} {t("variants.demoNoDownload")}
        </span>
      </div>
      <VariantsPage
        profile={sampleProfile}
        backend={backend}
        describe={(e) => String(e)}
        onDirtyChange={(dirty) => {
          document.title = dirty ? "* CV" : "CV";
        }}
      />
    </>
  );
}
