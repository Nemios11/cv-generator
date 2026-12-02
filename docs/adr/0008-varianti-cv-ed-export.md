# ADR 0008 — Varianti del CV ed export PDF/DOCX

- **Stato:** accettata (la traduzione automatica, arrivata nella stessa milestone, è nell'ADR 0009)
- **Data:** 2026-12-01

## Contesto
Con l'editor (M2) il profilo è la fonte unica del percorso professionale. Per candidarsi serve però
un CV **mirato**: in una lingua, con solo le esperienze e i punti utili per quella posizione, a volte
con un titolo e una presentazione su misura. Serve anche un file da allegare, in PDF o in DOCX, che i
sistemi di selezione (ATS) leggano correttamente.

## Decisione

### Cos'è una variante
Decisioni prese con l'utente:
- **Contenuto:** una variante sceglie lingua, cosa mostrare e in che ordine. Può avere un titolo e
  una presentazione propri. Tutto il resto viene dal profilo: una correzione fatta una volta vale in
  ogni CV.
- **Modello a esclusione:** la variante memorizza cosa **nascondere** (`hidden`), non cosa includere.
  Una voce aggiunta al profilo compare in tutte le varianti finché non la si nasconde.
- **Ordine:** `order` elenca gli id delle voci nell'ordine del CV. Le voci non elencate seguono
  nell'ordine del profilo.
- Gli id che non esistono più nel profilo (voci eliminate) vengono ignorati.
- **Template:** ATS o Portfolio ([ADR 0011](0011-portfolio-ruoli-accessibilita.md), M5).

### Id stabili per gli elementi delle liste
- Per nascondere un singolo punto serve un'identità che sopravviva a modifiche e riordini.
  La posizione non basta.
- Punti delle esperienze, contributi dei progetti e competenze diventano `TextItem(id, testo)`.
  Nel JSON il formato è `{id, it, en}`. L'id è facoltativo in scrittura, quindi il formato precedente
  resta valido.
- La migrazione `V2` assegna un id agli elementi salvati e conserva ordine e id già presenti.
  Incrementa anche la versione della riga, così un editor aperto con l'ETag vecchio ricarica prima
  di salvare.
- La modifica è solo **additiva** (*expand/contract*, `deploy/README.md`) e `schema_version` resta 1:
  - la versione precedente dell'API legge i documenti ignorando il campo `id`, quindi un rollback
    continua a funzionare;
  - un profilo salvato dalla versione precedente perde gli id, e il codice nuovo li rigenera. Nel
    caso peggiore un punto nascosto in una variante ricompare, ma nessun dato va perso.

### Persistenza e API
- La tabella `cv_variant` ha un documento JSONB per variante e `owner_id` come chiave d'isolamento,
  come per il profilo (ADR 0005).
- Ci sono al massimo 50 varianti per utente.
- `GET|POST /api/variants` e `GET|PUT|DELETE /api/variants/{id}` usano ETag e `If-Match`.
  La variante di un altro utente risponde 404, come se non esistesse.
- Eliminare il profilo elimina anche le varianti, nella stessa transazione (evento `ProfileDeleted`).
  Sono dati personali derivati dal profilo (art. 17 GDPR).

### Risoluzione
- `CvVariant.apply(profile)` produce un `ResolvedCv`: testi già nella lingua della variante (con
  ripiego sull'altra lingua se manca la traduzione), contenuti nascosti rimossi, ordine applicato.
- I file sono costruiti dal backend.
- L'anteprima nel browser applica le stesse regole in `applyVariant.ts`, così mostra anche le
  modifiche non ancora salvate.

### Export
- `GET /api/variants/{id}/cv.pdf` e `/cv.docx` usano sempre il profilo **attuale**.
- La risposta è un allegato con nome leggibile (`CV <nome> - <variante>.pdf`) e `Cache-Control: no-store`.
- **PDF:** l'XHTML viene generato in Java, con escaping di ogni testo, e convertito da
  **openhtmltopdf 1.1.114** (LGPL 2.1+, su Apache PDFBox).
  - Il livello di testo segue l'ordine di lettura.
  - Il renderer non carica alcuna risorsa esterna.
- **DOCX:** **Apache POI 6.0.0** (Apache 2.0) produce gli stessi contenuti nello stesso ordine.
  - Una colonna, senza tabelle né caselle di testo.
  - I titoli di sezione hanno il livello di struttura di Word.
- Per entrambe le librerie è stata scelta la versione più recente con almeno due settimane
  dalla pubblicazione.

## Alternative considerate
- **Modello a inclusione:** le varianti restano congelate, comodo per una candidatura già inviata,
  ma ogni voce nuova va aggiunta a mano a tutte. L'utente ha scelto l'esclusione.
- **Copia modificabile del profilo per variante:** massima libertà, ma le correzioni andrebbero
  ripetute in ogni copia.
- **Elementi nascosti per posizione:** non serve una migrazione, ma un riordino nel profilo
  cambierebbe quale punto è nascosto.
- **PDF dalla stampa del browser** (la stampa ATS del frontend resta disponibile): dipende dal
  browser e dalle sue opzioni di stampa, che aggiungono intestazioni e piè di pagina, e non produce un DOCX.
- **iText 7+:** licenza AGPL o commerciale, esclusa dall'ADR 0002.
- **docx4j:** Apache 2.0, ma più pesante di POI per un documento così semplice.
- **Anteprima HTML generata dal backend:** identica al PDF, ma per vedere le modifiche bisognerebbe
  salvarle a ogni passo.

## Conseguenze
- Il PDF usa i font standard (Helvetica). Coprono l'italiano e la punteggiatura comune, ma non
  alfabeti diversi dal latino. Se servirà, si incorporerà un font con licenza libera.
- Le regole di risoluzione esistono in due punti (Java e TypeScript). I test di entrambi verificano
  gli stessi casi: esclusione, ordine, ripiego della lingua, gruppi di competenze svuotati.
- Il nome del file contiene il nome dell'utente: è il comportamento atteso per un CV, ma il file
  non viene mai salvato sul server.
