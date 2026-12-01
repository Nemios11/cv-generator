# Rilasci e ambienti

Questa cartella trasforma un commit in una **versione** che si può installare (*deploy*) in un
**ambiente**: `dev`, `staging` o `prod`. È la base su cui poggiano gli strumenti di deploy dell'agent
(server MCP), i livelli di autonomia per ambiente e il rollback: le decisioni sono in
[ADR 0007](../docs/adr/0007-rilasci-e-ambienti.md).

```
 commit abc123…  ──deploy/build.sh──▶  immagini localhost/cv-generator-{api,web,db,idp}:abc123def456
                                                              │
        deploy/stack.sh <env> release abc123def456   (a mano, o dal server MCP deploy-<env>)
                                                              ▼
 ┌─ ambiente (progetto Compose cv-<env>, rete propria) ──────────────────────────────────┐
 │                                                                                        │
 │  browser ──▶ 127.0.0.1:<porta> ──▶ web (nginx) ──┬── /            app React (statica) │
 │                                                  ├── /api/        api (Spring Boot)   │
 │                                                  └── /realms/     keycloak (login)    │
 │                                                                      │         │       │
 │                                                                      ▼         ▼       │
 │                                                                   postgres (volume)    │
 └────────────────────────────────────────────────────────────────────────────────────────┘
```

| File | Ruolo |
|---|---|
| `build.sh` | Costruisce le quattro immagini di un commit (la versione è lo SHA) e, se manca, l'immagine del traduttore |
| `stack.sh` | Rilascio, stato, rollback e cronologia di un ambiente: l'unica implementazione |
| `smoke.sh` | Verifica dall'esterno che un ambiente risponda come deve |
| `watchdog.sh` | Controlla la banda (tasso di 5xx per endpoint) e fa rollback se è superata |
| `drill.sh` | Esercitazione di rollback: un rilascio difettoso apposta, che il watchdog deve annullare |
| `compose.yaml` | Lo stack di un ambiente: stesso file per tutti |
| `env/<env>.env` | Ciò che distingue gli ambienti: nome, porta, opzioni. Nessun segreto |
| `lib.sh` | Funzioni comuni agli script |
| `mcp/` | Server MCP di deploy, uno per ambiente: rilascio, stato e rollback come strumenti per l'agent ([guida](mcp/README.md)) |
| `../backend/Containerfile`, `../frontend/Containerfile` | Immagini `api` e `web` |
| `../infra/postgres/Containerfile`, `../infra/keycloak/Containerfile` | Immagini `db` (con lo script di init) e `idp` (con il realm) |

## Uso

```bash
v=$(bash deploy/build.sh)               # immagini del commit corrente (HEAD); stampa la versione
bash deploy/stack.sh dev release "$v"    # installa quella versione in dev; stampa l'ID del rilascio
bash deploy/smoke.sh dev "$v"            # verifica: tutte le righe devono essere PASS
bash deploy/stack.sh dev status --wait   # dopo la finestra di osservazione: errori 5xx per endpoint
bash deploy/stack.sh dev rollback        # torna all'ultima versione buona; stampa quella di nuovo attiva
bash deploy/stack.sh dev history         # rilasci e rollback, dal più vecchio
bash deploy/stack.sh dev version         # versione in esecuzione
bash deploy/stack.sh dev ps              # container e stato di salute
bash deploy/stack.sh dev logs api        # log di un servizio
bash deploy/stack.sh dev down            # ferma; il database resta
bash deploy/stack.sh dev destroy         # ferma e cancella anche il database
bash deploy/watchdog.sh dev --once       # un controllo della banda; rollback se è superata
bash deploy/drill.sh dev "$v"            # esercitazione di rollback (mai in prod), ~5 minuti
```

L'app di un ambiente si apre su `http://localhost:<porta>` e si entra con l'utente di prova
`demo` / `demo-local-only-password` (dati fittizi). Per una versione precedente:
`bash deploy/build.sh <commit>` e poi `release` con la versione stampata.

| Ambiente | Porta | Dove gira | Swagger UI | Autonomia dell'agent ([mcp/README.md](mcp/README.md), sezione 7) |
|---|---|---|---|---|
| `dev` | 8280 | PC, Podman | sì | deploya liberamente |
| `staging` | 8380 | runner della CI, effimero (anche sul PC per prova) | sì | deploya dalla pipeline su `main` |
| `prod` | 8480 | PC, Podman (simulato, nessun dato reale) | no | prepara il rilascio, lo autorizza il release manager |

In locale servono Podman (macchina `cv-generator`) e `docker-compose`, che `podman compose` usa
dietro le quinte. In CI si usa Docker (`CONTAINER_ENGINE=docker`).

**Su Windows gli script vanno lanciati da Git Bash.** In PowerShell il comando `bash` è quello di
WSL (`C:\Windows\System32\bash.exe`), che esegue lo script *dentro* la distribuzione WSL predefinita,
qui una macchina Podman: lì non ci sono `openssl` né l'accesso a Podman, e gli script si fermano con
un messaggio. Da PowerShell si usa quindi il bash di Git:
```powershell
& "C:\Program Files\Git\bin\bash.exe" deploy/stack.sh dev down
```

---

## I concetti, uno per uno

### 1. Una versione è un commit, e non cambia più
La versione è lo SHA del commit, abbreviato a 12 caratteri (`c20f9654a202`). Ne seguono tre
proprietà utili:
- **tracciabilità:** dalla versione in esecuzione si risale esattamente al codice
  (`git show c20f9654a202`). La versione è scritta anche nell'etichetta OCI
  `org.opencontainers.image.revision` di ogni immagine, ed è da lì che `stack.sh <env> version` la
  legge;
- **immutabilità:** se le immagini di una versione esistono già, `build.sh` non le ricostruisce. La
  stessa etichetta indica sempre lo stesso contenuto, quindi tornare a una versione precedente
  significa riavviare le **stesse** immagini già provate, non ricostruirle;
- **niente "versione 1.4.2" da inventare:** il numero lo dà git.

**Una trappola trovata nella prova.** All'inizio l'etichetta era scritta nel `Containerfile` come
`LABEL …revision="${CV_VERSION}"`, con la versione passata come `ARG`. Costruendo un secondo commit
con lo stesso codice del backend, Podman ha riusato dalla cache il passo `LABEL` del commit
precedente: l'immagine `16e8c07afa3a` diceva di essere `c20f9654a202`. La cache di buildah confronta
il testo dell'istruzione, non il valore dell'`ARG`. Ora l'etichetta è passata a `build --label`,
che si applica all'immagine finale e non passa dalla cache. L'errore l'ha trovato lo smoke test, che
controlla la versione in esecuzione: è il motivo per cui quel controllo esiste.

**Un'eccezione voluta: il traduttore** (`translator/`, ADR 0009).
- **Versione propria:** la sua immagine pesa circa 530 MB e per costruirla bisogna scaricare circa
  1 GB di modelli. Per questo non ha come tag lo SHA del commit, ma l'**hash del contenuto** della
  cartella `translator/` (`git rev-parse --short=12 <commit>:translator`). Si ricostruisce solo
  quando quella cartella cambia.
- **Collegamento con la versione:** `build.sh` scrive sull'immagine `api` l'etichetta
  `io.github.nemios11.cv-generator.translator=<hash>`. `stack.sh` la legge dall'immagine, quindi
  non serve git: il server MCP di deploy non ha il repository.
  - Se la versione da rilasciare ha l'etichetta, il traduttore parte con lei (profile Compose
    `translator`).
  - Se non ce l'ha, il traduttore viene fermato. Sono le versioni precedenti al traduttore, per
    esempio la destinazione di un rollback.
- **Perché non come gli altri componenti:** il compose è uno solo per tutte le versioni. Con
  `translator:<sha>` nell'elenco dei componenti, il rollback a una versione di prima chiederebbe
  un'immagine mai costruita e si fermerebbe. Il percorso è stato provato su dev: rilascio con il
  traduttore, rollback a una versione senza (traduttore fermato, profilo ancora leggibile), di
  nuovo avanti.

### 2. Si costruisce dal commit, non dalla cartella di lavoro
`build.sh` estrae i file del commit con `git archive` in una cartella temporanea e costruisce da lì.
Quindi:
- una modifica non committata **non** entra nell'immagine (lo script lo segnala);
- i file ignorati da git (`local/` con i dati personali, `.env`) non possono entrare, perché
  `git archive` contiene solo file tracciati;
- costruire una versione vecchia è uguale a costruire quella nuova: `build.sh <commit>`.

### 3. Build in due fasi (*multi-stage*)
Ogni `Containerfile` ha due `FROM`:
1. **build:** un'immagine con JDK e Maven (o Node) compila il codice;
2. **runtime:** un'immagine minima che riceve **solo il risultato** (il jar, oppure i file statici
   del frontend).

Compilatori, sorgenti e cache non arrivano in produzione, quindi l'immagine è più piccola e offre
meno superficie di attacco:
- API: circa 370 MB, cioè la JRE (331 MB) più il jar. La sola base JDK pesa 414 MB, a cui si
  aggiungerebbero Maven, la sua cache e i sorgenti;
- web: circa 57 MB con nginx, contro i 232 MB della sola base Node a cui si aggiungerebbe
  `node_modules`. La cache di Maven e
npm è montata solo durante la build (`RUN --mount=type=cache`) e non finisce nell'immagine.

I test non girano nella build: lo stesso commit li ha già passati nella CI (job *Backend* e
*Frontend*). La build produce, non verifica.

### 4. Lo stesso artefatto in tutti gli ambienti
Si costruisce **una volta** e si installa ovunque (*build once, deploy many*): staging prova
esattamente ciò che arriverà in prod. Perciò nell'immagine non c'è niente di specifico di un
ambiente; ciò che cambia arriva **all'avvio**, da variabili d'ambiente (`env/<env>.env` e i segreti).

Il caso difficile era il frontend. Vite scrive le variabili `VITE_*` nel JavaScript **al momento
della build**, e l'indirizzo di Keycloak era una di queste: con porte diverse per ambiente sarebbe
servita un'immagine per ambiente. La soluzione è l'*authority* relativa: l'immagine è costruita con
`VITE_OIDC_AUTHORITY=/realms/cv-generator` e `src/auth/config.ts` la completa nel browser con
l'origine della pagina (`http://localhost:8280/realms/cv-generator` in dev, `…:8480…` in prod).
Lo sviluppo con `npm run dev` resta com'era: senza variabile si usa Keycloak su `:8180`.

### 5. Un solo punto d'ingresso: nginx
Di ogni ambiente è pubblicata **una sola porta**, quella del container `web`, e solo su `127.0.0.1`.
nginx serve l'app e inoltra il resto:

| Percorso | Destinazione |
|---|---|
| `/` | file statici dell'app; i percorsi sconosciuti ricadono su `index.html` (app a pagina singola) |
| `/api/` | container `api` |
| `/realms/`, `/resources/` | Keycloak, solo pagine di login e relativi file |
| `/admin` | **non** inoltrato: la console di amministrazione di Keycloak non è raggiungibile |

Vantaggi:
- **stessa origine** per app, API e login: niente CORS da configurare e un solo indirizzo da conoscere;
- API, Keycloak e database **non sono esposti**: si raggiungono solo dalla rete interna dell'ambiente;
- **emittente dei token unico:** Keycloak conosce il proprio indirizzo pubblico (`KC_HOSTNAME`) e lo
  scrive nei token (`iss`). L'API verifica che l'emittente sia quello, ma scarica le chiavi di firma
  direttamente da `http://keycloak:8080` dentro la rete (`…JWK_SET_URI` in `compose.yaml`).

**Risoluzione dinamica dei nomi.** Normalmente nginx risolve `api` in un indirizzo IP una volta sola,
all'avvio. Quando un nuovo deploy o un rollback ricreano il container `api`, l'IP cambia e nginx
continuerebbe a chiamare quello vecchio. Per questo la configurazione usa un `resolver` (il DNS dei
container, scritto dall'entrypoint dell'immagine) e una variabile in `proxy_pass`: il nome viene
risolto di nuovo al massimo ogni 10 secondi. È verificato: con l'`api` ricreata da 10.89.3.4 a
10.89.3.7, nginx ha continuato a rispondere senza riavvio.

### 6. Ambienti isolati, stesso file Compose
`stack.sh` usa sempre `deploy/compose.yaml`, con un **nome di progetto** diverso (`-p cv-dev`). Per
Compose sono stack indipendenti: container (`cv-dev-api-1`, `cv-prod-api-1`), rete
(`cv-dev_default`) e volume del database (`cv-dev_pgdata`) separati. Un errore in dev non tocca i
dati di prod.

Il `compose.yaml` della radice del repository è un'altra cosa: avvia solo Postgres e Keycloak per
lanciare l'app dall'IDE.

**Anche la configurazione è nella versione.** Il realm di Keycloak e lo script che crea il database
di Keycloak sono dentro le immagini `idp` e `db`, costruite dallo stesso commit. Il
`deploy/compose.yaml` non monta niente dal checkout. Ne seguono due cose:
- un rollback riporta anche la configurazione della versione precedente;
- lo stack si può avviare da qualunque posto che parli con il motore dei container, per esempio dal
  container del server MCP, che non ha il repository del PC.

### 7. Segreti fuori dal repository, diversi per ambiente
Nel repository non c'è nessuna password di un ambiente. Lo stato di ogni ambiente sta in una cartella
sua, fuori dal repository:

```
~/.config/cv-generator-deploy/
├── dev/
│   ├── secrets     password generate da stack.sh (openssl rand), permessi 600
│   ├── history     cronologia di rilasci e rollback
│   └── mcp-token   token del server MCP deploy-dev (deploy/mcp/start.sh)
└── prod/ …
```

Al primo avvio `stack.sh` genera le password mancanti e le passa a Compose. Se mancano,
`compose.yaml` si rifiuta di partire (`${VAR:?…}`): non esistono password di default. Il segreto del
client `cv-synthetic` (traffico sintetico, vedi sotto) arriva al realm con un segnaposto
`${CV_SYNTHETIC_CLIENT_SECRET}`, che Keycloak risolve all'import. Una cartella per ambiente permette
di dare al server MCP di dev **solo** lo stato di dev.

Attenzione: Postgres imposta la password **solo alla prima creazione del volume**. Se si cancella
il file dei segreti, l'ambiente va ricreato con `destroy`.

### 8. Container irrigiditi
Le stesse idee della sandbox dell'agent ([ADR 0006](../docs/adr/0006-sandbox-agent.md)), applicate
all'applicazione:
- utente non root (`10001` per l'API, `101` per nginx);
- filesystem in sola lettura (`read_only`) con `tmpfs` solo dove serve scrivere;
- nessuna capability (`cap_drop: [ALL]`), `no-new-privileges`;
- limiti di memoria; la JVM usa il 75% del limite e termina in caso di memoria esaurita invece di
  restare in uno stato instabile.

### 9. Quando un deploy è "finito"
Ogni servizio ha un **healthcheck**, e i `depends_on` con `service_healthy` impongono l'ordine:
postgres → keycloak → api → web. `stack.sh release` usa `compose up --wait`: ritorna solo quando
**tutti** i container sono sani, oppure fallisce. "Deploy completato" significa quindi "la nuova
versione risponde", non "i container sono partiti". Lo strumento `release` del server MCP restituisce
l'ID del rilascio solo a quel punto.

Per l'API il controllo è `/actuator/health/readiness`, cioè "pronta a ricevere traffico", che è più
dell'essere viva. Si trova sulla porta di management `8081`, interna alla rete dell'ambiente (vedi
la [guida MCP](mcp/README.md)). Le immagini non contengono `curl`: il controllo apre la connessione con
`/dev/tcp` di bash. Va chiamato con `bash -c`, perché `/bin/sh` nell'immagine Ubuntu è dash e
`/dev/tcp` non lo conosce; è stato il primo errore della prova.

### 10. Verificare dall'esterno
`smoke.sh` si comporta come un utente: entry point, app, login con l'emittente giusto, API che
rifiuta senza token, console di amministrazione non pubblicata, versione attesa in esecuzione. Il
test end-to-end di login (`frontend/tests/auth.spec.ts`) gira anche contro un ambiente deployato con
`E2E_BASE_URL`:
```bash
cd frontend && E2E_AUTH=1 E2E_BASE_URL=http://localhost:8280 npx playwright test tests/auth.spec.ts
```
Questo prova il flusso completo: PKCE attraverso nginx, token, API, database.

### 11. In CI: staging effimero
Il job *Release images (build + staging deploy + smoke)* della CI, su ogni PR e su `main`:
1. costruisce le immagini del commit;
2. crea uno staging sul runner;
3. esegue lo smoke test e il login end-to-end;
4. avvia il server MCP `deploy-staging` e gli chiede `status` dalla rete della sandbox, come farebbe
   l'agent;
5. distrugge tutto.

Lo staging non esiste tra un job e l'altro: ogni volta parte da zero, quindi non accumula stato
né derive di configurazione.

### 12. Il rollback è il percorso più provato
Un rollback serve quando qualcosa è già andato storto: è il momento peggiore per scoprire che non
funziona. Per questo si esercita **regolarmente**, con un guasto vero e lo stesso comando dei casi
reali. I pezzi:

- **Interruttore di guasto nell'API** (`FaultInjectionConfig`). Se la variabile
  `CV_FAULT_INJECTION_PATHS` è impostata (per esempio `/api/me`), quegli endpoint rispondono 500,
  dopo l'autenticazione e dopo che Spring ha riconosciuto l'endpoint. Il guasto finisce quindi
  nella metrica `http_server_requests_seconds_count` con `uri="/api/me"` e `status="500"`, come un
  bug vero. Di default è spento.
- **Versione da esercitazione `<versione>-drill`.** `drill.sh` la ricava da una versione buona:
  l'immagine `api` è la stessa con la variabile accesa (`FROM ...` + `ENV`), le altre tre sono le
  stesse immagini con un'etichetta in più. È una versione distinta, quindi la cronologia e il
  rollback la trattano come qualunque rilascio.
  - `stack.sh` rifiuta una versione `-drill` in prod;
  - il server MCP la rifiuta ovunque, perché accetta solo 12 caratteri esadecimali: l'agent non può
    rilasciare una versione guasta.
- **Watchdog** (`watchdog.sh`): esegue `status` e, se un endpoint è fuori dalla banda
  (`breached: true`), esegue `rollback`. Non sceglie dove tornare: lo decide `stack.sh`. Con
  `--once` fa un solo controllo (exit 0 sano, 3 rollback eseguito, 1 errore); senza, controlla di
  continuo. È il pezzo che la fase 6 (*Maintain*) usa quando un indicatore esce dai limiti.
- **Esercitazione** (`drill.sh <env> <versione>`, solo `dev` o `staging`):
  1. costruisce `<versione>-drill`;
  2. rilascia `<versione>`, se non è già attiva;
  3. rilascia `<versione>-drill`, il rilascio difettoso;
  4. `watchdog.sh --once`: aspetta la finestra di osservazione, vede `/api/me` al 100% di 5xx e
     fa rollback;
  5. verifica che `<versione>` sia di nuovo attiva, che la cronologia registri il rollback e che,
     dopo una nuova finestra, l'ambiente sia dentro la banda;
  6. stampa il **tempo di ripristino**: dal rilascio difettoso alla fine del rollback.

  La finestra è di 60 secondi (`CV_STATUS_WINDOW_SECONDS`): con il traffico sintetico ogni
  2 secondi sono circa 30 richieste per endpoint.
- **In CI** (workflow *Rollback drill*): ogni lunedì, a mano, e su ogni PR che tocca `backend/`,
  `deploy/` o `infra/`. Il workflow crea staging sul runner, esegue l'esercitazione e lo distrugge.
  Non usa l'agent né segreti.

L'agent esegue lo **stesso** rollback con lo strumento MCP `rollback`, e le persone con
`stack.sh <env> rollback`. Un solo percorso, provato ogni settimana.

## Limiti noti
- **Il watchdog guarda i contatori dall'avvio della versione.** Un guasto che compare dopo ore di
  traffico sano viene diluito. Una banda su una finestra mobile (per esempio gli ultimi 5 minuti)
  richiederebbe di salvare i contatori a intervalli, o Prometheus: è un passo della fase 6.
- **Breve interruzione durante il deploy.** Compose sostituisce il container: per qualche secondo
  l'API non risponde. Servirebbero due copie in parallelo (*blue/green*) o un orchestratore; per
  questo progetto basta.
- **Le migrazioni del database vanno solo avanti.** Flyway applica le migrazioni nuove all'avvio
  della nuova versione. Un rollback riporta il codice, **non** lo schema: le migrazioni devono quindi
  restare compatibili con la versione precedente (prima si aggiunge, si rimuove solo in un rilascio
  successivo, il modello *expand/contract*). Il rollback ne terrà conto.
- **Il realm si importa solo su un database vuoto.** Una versione con un realm modificato non lo
  applica a un ambiente che esiste già: serve `destroy` e poi `release`. In un sistema reale le
  modifiche al realm passerebbero dall'API di amministrazione di Keycloak.
- **Nessun registry.** Le immagini restano nel motore locale (Podman sul PC, Docker sul runner).
  Un registry (per esempio GHCR) servirà per condividerle tra macchine.
- **Keycloak in `start-dev`** anche in prod: va bene per un ambiente simulato, non per uno reale
  (servirebbero HTTPS e `start` con la configurazione di produzione).

## Domande per verificare di aver capito
1. Perché la versione è lo SHA del commit e non un numero scelto a mano?
2. Cosa succede se lancio `build.sh` con una modifica non ancora committata?
3. Perché `local/` non può finire in un'immagine, anche per errore?
4. Perché l'indirizzo di Keycloak nel frontend è relativo?
5. Cosa succederebbe a nginx, senza `resolver`, dopo un rollback?
6. Perché solo il container `web` pubblica una porta?
7. Perché "`release` è terminato" significa che la versione funziona, e non solo che è partita?
8. Perché un rollback non annulla una migrazione del database?
9. Perché il guasto dell'esercitazione è nell'API e non, per esempio, in nginx?
10. Perché l'agent non può rilasciare una versione `-drill`?
11. Cosa dimostra l'esercitazione che una prova a mano del rollback non dimostra?

<details>
<summary>Risposte</summary>

1. Collega la versione al codice esatto, è unica e non va gestita a mano; con immagini immutabili
   la stessa versione indica sempre lo stesso contenuto.
2. La modifica non entra: si costruisce dal commit con `git archive`. Lo script avvisa.
3. `git archive` contiene solo file tracciati, e `local/` è ignorata da git.
4. Perché l'immagine sia uguale in tutti gli ambienti: l'indirizzo si completa nel browser con
   l'origine della pagina, e ogni ambiente ha la sua porta.
5. Continuerebbe a inviare le richieste all'IP del container vecchio, che non esiste più: errori
   fino al riavvio di nginx.
6. Un solo punto d'ingresso: API, Keycloak e database restano sulla rete interna; meno superficie
   esposta e nessun CORS.
7. Per `--wait` e gli healthcheck: `release` ritorna con successo solo quando tutti i servizi, nell'ordine
   delle dipendenze, risultano sani.
8. Il rollback rimette le immagini precedenti; lo schema del database resta quello nuovo. Per questo
   le migrazioni devono essere compatibili con la versione precedente.
9. `status` misura le metriche dell'API (`http_server_requests_seconds_count`). Un errore prodotto da
   nginx non passerebbe dall'API e non verrebbe contato: il watchdog non lo vedrebbe.
10. Il server MCP accetta solo versioni di 12 caratteri esadecimali. Una versione `-drill` si
    rilascia solo con `stack.sh`, e mai in prod.
11. Che l'intera catena funziona da sola: il guasto viene misurato, il watchdog decide, il rollback
    sceglie la versione giusta e l'ambiente torna sano. E lo misura: il tempo di ripristino.
</details>
