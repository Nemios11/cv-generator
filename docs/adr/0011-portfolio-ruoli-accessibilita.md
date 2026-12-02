# ADR 0011 — Template Portfolio nei file, suggerimenti per ruolo e accessibilità

- **Stato:** accettata
- **Data:** 2026-12-02

## Contesto
M5 chiude tre punti rimasti aperti:
- Il CV mirato (ADR 0008) si scaricava solo nel template ATS. Il Portfolio esisteva solo come pagina
  web.
- Creare un CV mirato significava scegliere a mano cosa nascondere, voce per voce.
- L'accessibilità non era mai stata verificata in modo sistematico, né nell'app né nei PDF.

## Decisione
Decisioni prese con l'utente:
- **Portfolio nei file:** il PDF è **scuro come il sito**. Il DOCX resta chiaro, perché in Word gli
  sfondi scuri funzionano male: ha colore d'accento e tipografia del Portfolio su pagina bianca.
- **Per ruolo:** ogni CV mirato sceglie il template. In più ci sono **suggerimenti per ruolo** su cosa
  nascondere.
- **Accessibilità:** controlli automatici WCAG 2.2 AA sull'app, con le correzioni, e **PDF taggati
  PDF/UA**.

### Template nella variante
- `template` vale `"ats"` o `"portfolio"`. Il default resta ATS.
- **Compatibilità col rollback** (*expand/contract*, `deploy/README.md`):
  - la versione precedente accetta solo `"ats"` e risponde con errore a qualunque altro valore;
  - un Portfolio si salva quindi con `template: "ats"` più un campo nuovo, `templateV2: "portfolio"`,
    che la versione precedente ignora (vedi `JdbcVariantStore`);
  - dopo un rollback quel CV appare come ATS invece di rompere l'elenco;
  - se la versione precedente lo salva, il campo nuovo si perde e il CV torna ATS: nessun dato del
    profilo va perso.
  - Quando nessun ambiente potrà più tornare a una versione precedente a M5, si potrà scrivere
    `template` direttamente (fase *contract*).
- L'anteprima nel browser usa il template scelto.

### PDF Portfolio (`PortfolioHtml`)
- Stessa struttura e stessi colori della vista web (`styles.css`):
  - sfondo scuro su tutta la pagina;
  - sezioni numerate (`01 Esperienze`);
  - schede, progetti con indice (`PROGETTO / 01`), tecnologie come etichette.
- Il motore PDF gestisce male la trasparenza, quindi i colori semitrasparenti del sito diventano colori
  pieni sullo sfondo.
- Testo e sfondo restano almeno a **4,5:1** (WCAG AA):
  - grigio del testo secondario 8,1:1;
  - viola d'accento 5,1:1 sullo sfondo e 4,6:1 sulle schede.

### PDF accessibili (entrambi i template)
- openhtmltopdf con `usePdfUaAccessibility`:
  - albero di struttura con titoli, elenchi e ordine di lettura;
  - lingua del documento (`it`/`en`) e titolo mostrato dal lettore.
- PDF/UA chiede i **font incorporati**: si usa Inter (OFL-1.1, `cv-app/src/main/resources/fonts`, con
  la licenza), lo stesso carattere del sito. Anche l'ATS passa da un sans-serif generico a Inter.
- `PdfExporterTest` verifica, per entrambi i template:
  - marcatura e albero di struttura con H1, H2 ed elenchi;
  - lingua, titolo e font incorporati;
  - ordine del testo.

  Una validazione completa (veraPDF) non è nella CI.

### DOCX
- Stesso esportatore per i due template, con uno stile diverso:
  - **ATS:** come prima;
  - **Portfolio:** nome più grande, titoli non in maiuscolo con il viola d'accento scurito a 7,1:1 sul
    bianco.
- Il font è Arial in entrambi: Word sostituisce i font non installati, e Inter raramente lo è.
- Per tutti e due: lingua del documento (correttore e lettori di schermo) e livelli di struttura per
  titoli di sezione e di voce, che compaiono nella navigazione di Word.

### Suggerimenti per ruolo (`variants/roles.ts`, solo nel browser)
1. Si sceglie un ruolo: Backend, Frontend, Full stack, DevOps/Cloud, Dati o Mobile.
2. Il ruolo preseleziona, **tra le tecnologie del proprio profilo**, quelle collegate (elenco fisso di
   parole chiave). L'utente può aggiungerne o toglierne.
3. Le esperienze e i progetti che hanno tecnologie, ma nessuna di quelle scelte, sono proposti come
   nascosti. L'anteprima li elenca prima di applicare.
4. *Applica alla selezione* aggiorna la solita selezione, che resta modificabile.
   - Le voci senza tecnologie non vengono toccate: non si possono giudicare.
   - Un CV che ha ancora il nome predefinito prende quello del ruolo.
- Niente modelli linguistici né server: è una regola trasparente, che l'utente vede e corregge.

### Accessibilità dell'app
- **`tests/a11y.spec.ts`:** axe-core (`@axe-core/playwright`, MPL-2.0) con le regole WCAG 2.0, 2.1 e
  2.2 di livello A e AA, su ogni pagina e negli stati che un utente raggiunge:
  - CV Portfolio e ATS;
  - editor, anche con errori di validazione;
  - CV mirati con i suggerimenti e l'anteprima Portfolio;
  - import da LinkedIn, scelta e revisione.
- **Correzioni per quello che ha trovato:**
  - **Contrasto:** il grigio chiaro `--faint` passa dal 40% al 58% di bianco, e da 3,8:1 ad almeno
    5:1 su pagina, schede e campi. Lo usavano suggerimenti, etichette IT/EN, contatori, schede delle
    esperienze inattive e piè di pagina del CV.
  - **Nome accessibile:** i pulsanti della lingua mostrano "IT" ma si chiamavano "Switch to Italian".
    Ora il nome inizia dal testo visibile ("IT · Switch to Italian", WCAG 2.5.3), così chi usa il
    controllo vocale può dire "IT".
- **Tastiera:**
  - le schede delle esperienze nel CV seguono lo schema ARIA delle schede: frecce, Home/End, e solo la
    scheda attiva nell'ordine di tabulazione;
  - c'è un test e2e dedicato.

## Alternative considerate
- **PDF Portfolio chiaro:** più adatto alla stampa, ma l'utente ha preferito la coerenza con il sito.
  Per la stampa c'è il template ATS.
- **Scrivere subito `template: "portfolio"`:** più semplice, ma un rollback a M4 renderebbe
  illeggibile l'elenco dei CV mirati.
- **Suggerimenti con un modello linguistico:** più "intelligenti", ma meno prevedibili, e i dati del
  profilo andrebbero inviati a un modello.
- **Lighthouse o pa11y** al posto di axe-core: usano comunque axe e aggiungono strumenti.
  `@axe-core/playwright` si integra nei test che già esistono.

## Conseguenze
- Il jar dell'API cresce di circa 1,2 MB per i tre pesi di Inter.
- Gli strumenti automatici trovano solo una parte dei problemi di accessibilità. Restano da fare a
  mano:
  - una prova con un lettore di schermo (NVDA o VoiceOver);
  - una validazione PDF/UA completa con veraPDF, prima di aprire il servizio a terzi.
- L'elenco delle parole chiave dei ruoli va aggiornato a mano. Una tecnologia sconosciuta resta
  comunque selezionabile a mano.
