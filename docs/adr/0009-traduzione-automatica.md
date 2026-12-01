# ADR 0009 — Traduzione automatica italiano ↔ inglese

- **Stato:** accettata. Servizio, API e editor sono fatti, insieme allo stack locale e alla CI.
  Il deploy negli ambienti (dev, staging, prod) è ancora da fare.
- **Data:** 2026-12-01

## Contesto
Requisito aggiunto durante M3: un CV scritto in italiano deve poter essere tradotto
automaticamente in inglese, e viceversa. I testi del CV sono dati personali (ADR 0004) e il
progetto usa solo componenti gratuiti e con licenze libere (ADR 0002).

## Decisione
Decisioni prese con l'utente:
- **Motore:** un modello open source in un container nostro. I testi non escono dall'infrastruttura
  e il servizio non li salva né li scrive nei log.
- **Flusso:** nell'editor, *Italiano → inglese* e *Inglese → italiano* riempiono **solo i campi
  vuoti** dell'altra lingua.
  - È una bozza da rivedere prima di salvare.
  - I testi scritti a mano non vengono mai sovrascritti.
  - I campi tradotti restano evidenziati finché non vengono modificati.

### Servizio (`translator/`)
- Modelli **OPUS-MT** di Helsinki-NLP (`opus-mt-it-en`, `opus-mt-en-it`, Apache 2.0), fissati per
  commit di huggingface.co.
- **CTranslate2** 4.9.0 (MIT) con quantizzazione int8 e **SentencePiece** 0.2.3 (Apache 2.0).
- La conversione dei modelli avviene durante la build dell'immagine. torch e transformers esistono
  solo nello stadio di conversione e non nell'immagine finale (circa 530 MB).
- Un server HTTP della libreria standard di Python:
  - `POST /translate {from, to, texts}` restituisce `{texts}` nello stesso ordine;
  - `GET /health`.
  - I testi vengono divisi in righe e frasi, tradotti e ricomposti con gli stessi separatori.
- Limiti: 300 testi, 5.000 caratteri ciascuno, 60.000 in totale. I messaggi di errore non
  contengono mai i testi.
- Gira come utente non root, con filesystem in sola lettura e nessuna capability. Usa circa 300 MB
  di RAM.
- I test unitari girano nello stadio `test` della build: se falliscono, l'immagine non viene creata.

### API
- `POST /api/translate` (utenti autenticati) valida la richiesta con gli stessi limiti e la inoltra
  al servizio (`TRANSLATOR_URL`).
- Il client usa HTTP/1.1 e un corpo con `Content-Length`, perché il server della libreria standard
  non accetta corpi *chunked*.
- Se il servizio non risponde, risponde con errore o restituisce un numero sbagliato di testi,
  l'API risponde **503**, senza dettagli.

### Dove gira
- **Sviluppo locale:** `docker compose --profile translator up -d`. Il servizio è facoltativo:
  senza, l'editor mostra "traduzione non disponibile".
- **CI:** il job *Full stack* costruisce e avvia il traduttore. Il test e2e di login traduce
  davvero dall'inglese all'italiano e verifica che i testi scritti a mano non cambino.
- **Ambienti deployati:** da fare. Vedi *Conseguenze*.

## Alternative considerate
- **Traduttore integrato in Chrome** (modello sul dispositivo): non c'è nessun server, ma funziona
  solo su Chrome desktop recente.
- **Servizi esterni (DeepL, Claude):** qualità migliore, ma i dati personali andrebbero a terzi,
  con accordo sul trattamento e informativa, e servirebbe una chiave API a pagamento o con limiti.
- **Traduzione al momento dell'export:** nessuna revisione, quindi il testo esportato non passerebbe
  mai sotto gli occhi dell'utente.
- **LibreTranslate:** pronto all'uso, ma con licenza AGPL, esclusa dall'ADR 0002.
- **Pacchetti Argos Translate:** già convertiti, ma l'indice non ne dichiara la licenza.
- **transformers e torch a runtime:** niente conversione, ma un'immagine di diversi GB e circa
  1 GB di RAM.
- **Un framework web (FastAPI):** comodo, ma porta altre dipendenze per due endpoint.

## Conseguenze
- La qualità è buona per frasi brevi da CV, ma i termini tecnici possono venire tradotti male
  ("competenze tecniche" → "Technical competence"). Per questo la traduzione è una bozza da rivedere.
- La build dell'immagine scarica circa 1 GB (torch per la CPU e i checkpoint) e dura qualche minuto.
  Si ripete in ogni esecuzione del job *Full stack* della CI.
- **Deploy negli ambienti, da decidere:** gli ambienti fanno rollback a versioni precedenti, che non
  hanno un'immagine del traduttore. Prima di aggiungerlo a `deploy/compose.yaml` bisogna stabilire:
  - se versionare il traduttore a parte (la sua immagine cambia di rado e pesa 530 MB);
  - come avviarlo solo per le versioni che lo prevedono.
  Fino ad allora, negli ambienti deployati il pulsante risponde "traduzione non disponibile".
