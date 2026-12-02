# CV Generator

Applicazione multi-utente per creare e mantenere il proprio profilo professionale e generare CV
mirati in italiano e inglese: un template **ATS** a una colonna e un template **Portfolio**,
esportabili in PDF e DOCX.

> **Dati personali:** il repository contiene solo dati di esempio fittizi.
> I dati reali si inseriscono dall'applicazione (da M1) e non vanno mai salvati nei file del progetto.
> Vedi [ADR 0004](docs/adr/0004-dati-personali-e-conformita.md).

Come è costruita e come si avvia in locale: [docs/architettura.md](docs/architettura.md).

## Struttura

| Cartella | Contenuto |
|---|---|
| `frontend/` | React 19 + TypeScript + Vite (prototipo evoluto) |
| `backend/` | Maven multi-modulo, Java 25, Spring Boot 4.2 (`cv-domain`, `cv-app`) |
| `infra/` | Postgres e Keycloak per lo sviluppo locale |
| `deploy/` | Rilasci: immagini versionate per commit, ambienti dev/staging/prod ([guida](deploy/README.md)) |
| `sandbox/` | Sandbox dei job degli agent: container, policy di rete, token brevi ([guida](sandbox/README.md)) |
| `docs/adr/` | Decisioni architetturali |
| `local/` | **Esclusa da git:** dati personali e pattern privati, solo sulla propria macchina |

## Requisiti
- JDK 25 (es. Eclipse Temurin) con `JAVA_HOME` impostato
- Node.js 22+ e npm
- Docker o Podman con Compose, per lo stack locale

## Primo avvio

```bash
# Attiva l'hook che blocca i dati personali nei commit
git config core.hooksPath .githooks

# Stack locale: Postgres (5432) e Keycloak (http://localhost:8180)
docker compose up -d --wait

# Backend su http://localhost:8080
cd backend && ./mvnw spring-boot:run -pl cv-app -am

# Frontend su http://localhost:5173 (le chiamate /api passano dal proxy di Vite)
cd frontend && npm ci && npm run dev
```

Utente di sviluppo nel realm Keycloak: `demo` / `demo-local-only-password`, valido solo in locale.
Le credenziali predefinite dello stack si sovrascrivono copiando `.env.example` in `.env`.

## Test

```bash
cd backend && ./mvnw verify                               # unit test e test di sicurezza delle API
cd frontend && npx playwright install chromium && npm run test:e2e
bash scripts/check-private-data.sh                        # controllo dati personali sui file in staging
```

La CI (`.github/workflows/ci.yml`) esegue tutti questi controlli più uno smoke test dello stack:
avvia Compose, verifica Keycloak e controlla che `/api/me` rifiuti le richieste senza token valido.
Il job `sandbox` verifica la policy del workflow degli agent ed esegue l'autotest della sandbox.
Il job `release` costruisce le immagini del commit, le installa in uno staging effimero sul runner e
lo verifica con lo smoke test e il login end-to-end.

## Rilasci e ambienti

Ogni commit diventa una versione (lo SHA) con due immagini, installabile negli ambienti `dev`,
`staging` e `prod` ([ADR 0007](docs/adr/0007-rilasci-e-ambienti.md)).

```bash
v=$(bash deploy/build.sh)            # immagini del commit corrente
bash deploy/stack.sh dev release "$v" # http://localhost:8280
bash deploy/smoke.sh dev "$v"
```
Concetti e comandi in [deploy/README.md](deploy/README.md).

L'agent rilascia, controlla e annulla i rilasci solo con i tre strumenti dei server MCP di deploy,
uno per ambiente (`.mcp.json`, [deploy/mcp/README.md](deploy/mcp/README.md)).

## Agent in sandbox

I job degli agent (Claude Code) girano in un container isolato, con allowlist di rete, token GitHub
di un'ora limitati a questo repository e nessuna credenziale di produzione ([ADR 0006](docs/adr/0006-sandbox-agent.md)).

```bash
bash sandbox/agent.sh --selftest --no-github   # verifica isolamento e policy di rete
bash sandbox/agent.sh -- claude                # Claude Code nella sandbox
```
Configurazione della GitHub App e del workflow di CI in [sandbox/README.md](sandbox/README.md).

### Come si incastrano sandbox e deploy (riassunto)

`cv-sandbox-agent` è il container in cui lavora l'agente, per qualsiasi compito: modificare codice e
aprire PR, oppure rilasciare. Rilascia solo se `agent.sh --deploy <env>` gli dà il token di quell'ambiente
(`dev`, `staging` o `prod`; `main` è un branch, non un ambiente). Sta solo nella rete `cv-sandbox-internal`
e verso Internet può uscire solo dal `cv-sandbox-proxy`, che sta a cavallo delle due reti. Il proxy riceve le
richieste sulla porta 8888 (`CONNECT host:443`) e apre tunnel cifrati solo verso 5 siti consentiti, sulla
porta 443: vede *dove* va l'agente, non *cosa* manda. "Solo 443" è una regola di sicurezza in più: niente
SSH, database remoti o altre porte, nemmeno verso un host consentito.

`cv-deploy-dev`, `cv-deploy-staging` e `cv-deploy-prod` sono i tre server MCP, uno per ambiente, con i tre
strumenti `release`, `status` e `rollback`. L'agente li chiama sulla rete interna
(`http://deploy-<env>:8080/mcp`); dal PC si possono chiamare sulle porte 9280, 9380 e 9480 (`127.0.0.1`,
con `deploy/mcp/src/client.ts`). Non hanno IA, quindi solo loro hanno il socket del motore dei container
(Podman rootless nella VM, Docker in CI), con i permessi dell'utente. Il socket non è diviso per ambiente:
a tenere ogni server nel suo ambiente è il codice del server, che lo fissa all'avvio. `cv-deploy-prod` è
anche sulla rete `cv-sandbox-egress`, e così può leggere su GitHub il ticket di modifica (`gate.ts`).

`cv-dev`, `cv-staging` e `cv-prod` sono tre progetti Compose, ciascuno con i suoi 5 container (`web`, `api`,
`keycloak`, `postgres`, `synthetic`) sulla propria rete `cv-<env>_default`; il `web` risponde sulle porte
8280, 8380 e 8480.

| Pezzo | Cosa fa |
|---|---|
| `.mcp.json` | dice a Claude Code dove sono i tre server e con quale token presentarsi (`DEPLOY_<ENV>_TOKEN`) |
| `agent.sh --deploy <env>` | decide quali token riceve l'agente; senza token il server risponde 401 |
| `managed-settings.json` | regole non modificabili dall'agente: approva i tre server, dichiara l'hook, ammette solo hook gestiti |
| `hook.ts` | decide sulle sole chiamate `release`: dev *allow*; staging *allow* se il job l'ha avviato la pipeline per un push su `main`, altrimenti *ask*; prod *allow* solo con un ticket valido, altrimenti *deny* |
| `--allowedTools` + `dontAsk` | cosa l'agente fa senza chiedere; in prod `release` non c'è, quindi passa solo con l'*allow* dell'hook |
| server `deploy-prod` | ricontrolla il ticket prima di eseguire |

Il ticket di modifica è una issue GitHub e `gate.ts` lo accetta solo se: è una issue aperta (non una PR);
il titolo nomina una sola versione, quella da rilasciare; ha l'etichetta `release-approved`; l'ultima volta
l'ha messa un release manager; il titolo non è cambiato dopo l'approvazione. Il server aggiunge una regola:
il ticket non deve essere già stato usato per un rilascio riuscito.

In sintesi: l'hook decide dentro Claude Code prima che la chiamata parta, i server eseguono, e quello di prod
fa un secondo controllo. Dettagli in [ADR 0007](docs/adr/0007-rilasci-e-ambienti.md) e
[deploy/mcp/README.md](deploy/mcp/README.md).

## Export PDF

Dalla vista del CV, il pulsante PDF stampa il template visualizzato; nella finestra di stampa
si sceglie **Salva come PDF**.
- **ATS:** nero su bianco, A4 con margini, una colonna, link scritti per esteso. Il testo del PDF
  segue l'ordine di lettura (niente elementi posizionati né spaziature tra lettere), così i
  sistemi di selezione lo leggono correttamente.
- **Portfolio:** tema scuro con sfondo; pensato per le persone, non per i parser.

Per stampare senza margini e intestazioni del browser, nelle opzioni di stampa disattivare
*Intestazioni e piè di pagina*.

Export del prototipo da riga di comando:

```bash
cd frontend && npm run build && npm run preview   # in un terminale
cd frontend && npm run pdf                        # in un altro: dist/developer-cv.pdf
```

Per le candidature conviene il **CV mirato** (*CV mirati* nell'area personale): sceglie lingua,
contenuti e ordine a partire dal profilo e si scarica in **PDF** o **DOCX** generati dal backend
([ADR 0008](docs/adr/0008-varianti-cv-ed-export.md)).

Nell'editor, la **traduzione automatica** italiano ↔ inglese riempie i campi vuoti dell'altra lingua
con un modello open source che gira nel nostro container `translator/`: i testi non escono
dall'infrastruttura. La traduzione è una bozza da rivedere prima di salvare
([ADR 0009](docs/adr/0009-traduzione-automatica.md)).

**Import da LinkedIn:** dall'area personale (anche senza un profilo) si sceglie lo ZIP che LinkedIn
fornisce con *Ottieni una copia dei tuoi dati*.
- L'archivio si legge nel browser e non viene caricato: si leggono solo i file del profilo.
- Le differenze con il profilo si rivedono campo per campo: i campi vuoti si riempiono, nei conflitti
  di default resta il profilo, le voci che non sono su LinkedIn non vengono toccate.
- Il risultato si apre nell'editor da salvare ([ADR 0010](docs/adr/0010-import-linkedin.md)).

Prova senza account: `/demo/import`.

**Template e ruoli:** ogni CV mirato si scarica in **ATS** (chiaro, una colonna, per i portali) o
**Portfolio** (il design scuro del sito per il PDF, una versione chiara per il DOCX).
- I *Suggerimenti per ruolo* (Backend, Frontend, DevOps…) propongono cosa nascondere in base alle
  tecnologie del profilo; la selezione resta modificabile.
- I PDF sono **accessibili** (PDF/UA, con struttura e font incorporati).
- L'app è controllata con axe-core sulle regole WCAG 2.2 AA
  ([ADR 0011](docs/adr/0011-portfolio-ruoli-accessibilita.md)).

## Roadmap

| # | Milestone |
|---|---|
| M0 | Setup repository: monorepo, Maven multi-modulo, Compose, `/api/me` protetto, CI, ADR |
| M1 | Login PKCE nel frontend, `CareerProfile` per utente, CRUD REST + OpenAPI, import dei dati del prototipo, sandbox per i job degli agent |
| M2 | Editor del profilo nel frontend (IT/EN, validazione) |
| M3 | `CvVariant`, anteprima HTML, PDF e DOCX del template ATS |
| M4 | Import da ZIP dell'export dati LinkedIn con revisione dei conflitti |
| M5 | Template Portfolio in PDF/DOCX, varianti per ruolo, accessibilità |
| M6 | Opzionale: import via API DMA, login social, BFF, container e deploy |
