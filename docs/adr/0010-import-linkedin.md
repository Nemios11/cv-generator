# ADR 0010 — Import dall'export dati di LinkedIn

- **Stato:** accettata
- **Data:** 2026-12-02

## Contesto
M4: chi ha già un profilo LinkedIn deve poterlo portare nel proprio profilo senza riscriverlo. L'ADR 0004
fissa i limiti:
- si usa solo l'archivio ZIP che l'utente scarica da LinkedIn (*Ottieni una copia dei tuoi dati*);
- niente scraping, vietato dai termini d'uso di LinkedIn;
- l'archivio non si conserva.

L'archivio contiene molto più del profilo: messaggi, contatti, inviti, ricerche. Quasi tutti sono dati
personali anche di altre persone.

L'utente può già avere un profilo, compilato a mano o da un import precedente. L'import quindi non può
sostituirlo: deve **unire** i dati e far decidere all'utente le differenze.

## Decisione
Decisioni prese con l'utente:
- **L'archivio si legge nel browser.**
  - Lo ZIP non viene caricato: si decomprimono solo i CSV del profilo (`Profile`, `Positions`,
    `Education`, `Skills`, `Certifications`, `Languages`, `Projects`, `Email Addresses`).
  - Messaggi e contatti non vengono mai letti, né nel browser né sul server.
  - Il server riceve solo il profilo che l'utente salva dall'editor, con il solito `PUT /api/profile`.
    Il backend non cambia.
- **Le differenze si rivedono campo per campo.**

### Lettura (`frontend/src/import/`)
- `archive.ts`: lo ZIP con **fflate** 0.8.3 (MIT), in modo sincrono.
  - La variante asincrona avvierebbe worker da URL `blob:`, che una CSP restrittiva può bloccare. Per
    pochi CSV piccoli non serve.
  - Limiti:
    - 500 MB per l'archivio;
    - 5 MB per ogni CSV, sia la dimensione dichiarata sia quella reale (contro gli *zip bomb*).
  - I file si cercano per nome in qualunque cartella dell'archivio.
- `csv.ts`: un parser RFC 4180 (virgolette, virgole e a capo nei campi). L'intestazione è la prima riga
  con la colonna attesa, perché alcuni file di LinkedIn iniziano con righe di note.
- `linkedin.ts`: dai CSV al modello dell'editor.
  - LinkedIn ha una lingua per profilo: l'utente sceglie quale (IT o EN) e i testi vanno solo lì.
    L'altra lingua si può poi tradurre nell'editor (ADR 0009).
  - Date: `Jan 2020`, `2020-01`, `01/2020` (anche con i mesi in italiano). Se c'è solo l'anno, diventa
    gennaio per l'inizio e dicembre per la fine, e la revisione chiede di controllare il mese.
  - Descrizioni: una riga diventa un punto dell'elenco e i simboli di elenco vengono tolti. Al massimo
    30 punti, come nel dominio.
  - Livelli delle lingue: dalle etichette di LinkedIn (in inglese o italiano) al QCER. La corrispondenza
    è approssimata e passa dalla revisione.

### Unione (`merge.ts`)
- **Corrispondenza delle voci:**
  - Esperienze: stessa azienda (senza maiuscole, accenti e punteggiatura) e stesso mese di inizio, o
    stesso ruolo.
  - Formazione: stesso istituto e stesso inizio o titolo. Se c'è un solo titolo per quell'istituto,
    basta l'istituto.
  - Progetti, certificazioni e lingue: per nome, confrontato con **entrambe** le lingue del profilo.
  - Competenze: per nome, in qualunque categoria.
- **Proposte per ogni campo diverso** (solo nella lingua scelta):
  - campo vuoto nel profilo: si riempie (scelta predefinita: LinkedIn);
  - valore diverso: è un *conflitto* e di default resta il profilo;
  - campo vuoto su LinkedIn: non svuota mai il profilo.
- **Voci nuove:** si aggiungono, ma si possono escludere.
  - Le esperienze vanno in ordine di data, se il profilo è ordinato dalla più recente.
  - Le competenze nuove vanno in una categoria esistente o in una nuova ("Altre competenze").
- **Voci del profilo che non sono su LinkedIn:** non vengono mai toccate.
- **Descrizione di un'esperienza:** se si sceglie quella di LinkedIn, sostituisce i punti. L'altra
  lingua di quei punti si perde e si può ritradurre.

### Flusso
1. *Importa da LinkedIn*: dall'area personale, anche senza un profilo (in quel caso il primo
   salvataggio lo crea).
2. Revisione.
3. *Apri nell'editor*: il risultato si apre nell'editor come modifica **non ancora salvata**. Uscire
   chiede conferma.
4. Il salvataggio passa dalla validazione dell'editor e del dominio, come una modifica a mano.

La demo `/demo/import` fa lo stesso sul profilo fittizio.

## Alternative considerate
- **Lettura sul server:** il parsing sarebbe in Java, con test JUnit. Ma l'intero archivio, messaggi
  compresi, finirebbe sul server, contro la minimizzazione (art. 5.1.c GDPR).
- **Scelta per voce intera** (tutto dal profilo o tutto da LinkedIn): più semplice, ma basta un campo
  migliore su LinkedIn per perdere quelli scritti a mano.
- **Sostituire il profilo:** è già possibile con l'import JSON, ma cancella il lavoro fatto nell'editor.
- **API di LinkedIn:** il profilo completo richiede l'accesso da partner. L'API per la portabilità
  (DMA) resta un'opzione per M6.
- **Decompressione senza librerie** (`DecompressionStream` del browser): nessuna dipendenza, ma bisogna
  scrivere e mantenere un lettore di ZIP. fflate è piccola, senza dipendenze e molto usata.

## Conseguenze
- L'import non ha costi sul server e non aggiunge dati personali da proteggere: lo ZIP non esce dal
  dispositivo.
- La logica è nel frontend, ed è coperta dai test e2e (`tests/import.spec.ts`) su un export fittizio
  costruito nel test:
  - conflitti, campi da riempire, voci nuove;
  - CSV con virgolette;
  - date con solo l'anno;
  - competenze;
  - file non validi.

  Il test con login reale (`auth.spec.ts`) crea un profilo partendo da un import.
- Se LinkedIn cambia i nomi delle colonne, l'import trova meno dati ma non si rompe: le colonne
  mancanti restano vuote. Va aggiornato `linkedin.ts`.
- Le date con solo l'anno ricevono un mese convenzionale, segnalato nella revisione.
