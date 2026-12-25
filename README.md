# Stream TV 1.0.1

Lettore IPTV per **Samsung Tizen TV** (Tizen 2.3 / TV 2015 e successivi), scritto in **ES5 puro** senza dipendenze esterne, con tema **Electric Neon Blue**.

> Stream TV è un semplice lettore: non fornisce, ospita né distribuisce alcun contenuto. Tutti i contenuti provengono dai server Xtream Codes o dalle playlist M3U configurati dall'utente.

---

## Funzionalità

- **Accesso** con due modalità in un'unica schermata: **Xtream Codes** (host, utente, password) oppure **Playlist M3U**; i link M3U di tipo Xtream (`get.php?username=...&password=...`) vengono riconosciuti e accedono in modalità Xtream completa (stesse funzioni di Xtream Codes). Profili multipli salvati sul dispositivo.
- **Home** con topbar (logo, data/ora, ricerca, profilo, impostazioni, LogOut, uscita), sfondo a piena schermata (`img/sfondo.svg`, dietro anche la topbar) e 3 card principali compatte (**Live TV**, **Film**, **Serie TV**); «Continua a guardare» è nel **Profilo**.
- **Live**: categorie a sinistra, griglia da 5 card per riga (solo logo centrato, senza nome canale sotto), strip EPG "ora / a seguire" per il canale selezionato con logo del canale nell'icona (fallback alle iniziali senza logo o se non carica).
- **Preferiti dalle card**: in Live, Film, Serie TV e Cerca tieni premuto **OK** (650 ms) sulla card per aggiungere o togliere il titolo dai preferiti (funziona anche con pressione lunga del mouse/touch); in alternativa il tasto **Blu** del telecomando. Il badge stella sulla card e il contatore nella sidebar si aggiornano subito.
- **Film**: catalogo con categorie, dettaglio con locandina, backdrop, anno, durata, generi, rating, trama, cast e regia; **Guarda / Riprendi / Ricomincia**.
- **Serie TV**: dettaglio con stagioni ed episodi (miniatura, codice, titolo, durata, trama, avanzamento, spunta visto); ogni episodio ha **Riproduci** (parte dall'inizio) e, se interrotto in precedenza, anche **Riprendi** dalla posizione salvata; passaggio automatico all'episodio successivo.
- **Player** (AVPlay su Tizen, fallback HTML5 `<video>` nel browser):
  - Play/Pausa e salto avanti/indietro di **60 s** con FF/RW, ◀/▶ e ▲/▼;
  - barra di avanzamento in basso (tempo trascorso, durata, cursore luminoso) con anteprima durante il salto anche a comandi chiusi;
  - pulsanti rotondi in stile app con icona ed etichetta nel VOD (in Live solo icona), navigabili con le frecce quando i comandi sono aperti; in Live l'EPG con la barra del programma è in basso, sotto i pulsanti;
  - traccia audio (Rosso), sottotitoli (Verde), formato/aspect (Giallo, parte sempre da **Riempi**), lista canali (Blu), guida EPG completa (Info / OK su Live);
  - zapping, buffer, overlay di fine riproduzione con conto alla rovescia;
  - **riprendi da dove eri rimasto** (salvato ogni ~5 s, alla pausa, alla chiusura o quando l'app va in background; "visto" a fine visione).
- **Ricerca** su Live, Film e Serie TV, raggiungibile dalla topbar (pulsante Cerca in Home e campo «Cerca...» nei cataloghi); il campo è un `<input>` nativo che apre la **tastiera di sistema** Samsung Tizen OS.
- **Profilo**: dati account (stato, scadenza, connessioni, server o conteggi M3U), **Continua a guardare**, preferiti, cronologia di ripresa, pulizia dati, cambio/aggiunta/eliminazione profilo; pagina scorrevole (rotella/touch o seguendo il focus con le frecce) fino ai comandi in fondo.
- **Impostazioni** (novità 1.0.1), 3 card adattate alle funzioni reali:
  - **Player video**: informazioni su AVPlay / fallback HTML5;
  - **Controllo parentale**: filtro PIN (4 cifre, predefinito `0000`) che nasconde categorie e titoli per adulti in Live, Film, Serie, ricerca e relative liste; attivazione/disattivazione e cambio PIN richiedono il codice attuale, digitato nella modale con la tastiera di sistema;
  - **Versione**: versione app reale **1.0.1** e info legali (lettore IPTV senza contenuti forniti, responsabilità dell'utente sulle fonti; aggiornamenti solo con installazione manuale `.wgt`).

## Tema

Palette blu elettrico neon: sfondi `#02060f` – `#0a1930`, accento primario `#00c8ff`, secondario `#0088ff`, bagliori `rgba(0,200,255,…)`, card Home con gradienti blu/ciano, focus con anello luminoso. Il tema è implementato nei CSS esistenti più i livelli `css/neon.css` e `css/restyle.css`; le impostazioni usano `css/settings.css`.

Il restyle dell'interfaccia è raccolto in `css/restyle.css`, caricato dopo `neon.css` e `settings.css`:

- **Topbar contestuale**: in Home logo con icona dell'app e scritta «StreamTV», data/ora, utente con scadenza, impostazioni, LogOut e uscita; nelle pagine interne pulsante «← Indietro», titolo centrato e, su Live/Film/Serie TV, campo «Cerca...».
- **Sfondo Home**: `img/sfondo.svg` (SVG che incorpora l'immagine `sfondo.jpeg` originale) usato a piena schermata con `background-size: cover`, esteso a tutta la vista Home (dietro anche la topbar, resa traslucida).
- **Focus con cursore**: passando il mouse su una card (Home, cataloghi, Cerca, Impostazioni) questa riceve il focus e si ingrandisce leggermente.
- **Pressione lunga OK**: sulle card di cataloghi e Cerca aggiunge/toglie il contenuto dai preferiti senza aprire la card.
- **Card Live**: solo logo centrato, senza nome canale sotto; griglia da 5 card per riga.
- **Dettagli Film / Serie TV**: velo scuro di sfondo più trasparente per lasciar vedere il backdrop dietro i metadati.
- **Episodi Serie TV**: se l'episodio parte da zero mostra solo **Riproduci**; se interrotto in precedenza mostra **Riproduci** (riparte da zero e azzera l'avanzamento) e **Riprendi** (riprende dalla posizione salvata), con navigazione tra i due pulsanti e stato «Riprendi da …» con barra di avanzamento.
- **Player**: pulsanti rotondi con icona ed etichetta coerenti con lo stile dell'app (focus con anello e bagliore ciano), barra di avanzamento in basso con tempi trascorso/totale e anteprima durante il salto; avanti/indietro di 60 s con FF/RW, ◀/▶ e ▲/▼; a comandi chiusi ◀/▶ spostano direttamente la barra di ±60 s; con CH+ / CH- si passa al canale successivo/precedente in Live, al film successivo/precedente nell'elenco per i Film e all'episodio successivo/precedente per le Serie TV.
- **Schermate ridisegnate**: Home a 3 card compatte (−30% rispetto alla versione precedente), cataloghi con sidebar categorie, dettagli Film/Serie TV, episodi, modali, Impostazioni, Cerca e Profilo. Setup iniziale invariato.

## Telecomando (Tizen TV)

| Tasto | Azione |
|---|---|
| Frecce / OK | Navigazione e conferma (OK tenuto premuto sulle card: aggiungi/togli preferiti); nel player con comandi chiusi ◀ ▶ = ±60 s, ▲ ▼ = ±60 s; con comandi aperti spostano il focus tra i pulsanti |
| Back / Return | Indietro, chiude overlay o esce dal player (nasconde l'anteprima della barra) |
| Play / Pausa | Play / Pausa |
| FF / RW | Avanti / indietro di 60 s (Film/Serie); zapping (Live) |
| Canale Su / Giù | Live: canale successivo / precedente; Film: film successivo / precedente nell'elenco; Episodi: episodio successivo / precedente |
| Rosso / Verde / Giallo / Blu | Audio / Sottotitoli / Aspect / Lista canali (Blu = Preferiti nei cataloghi) |
| Info | EPG (player Live) |
| Volume / Mute | Gestiti direttamente dalla TV Samsung (OSD di sistema) |

Tastiera e volume sono quelli nativi di Samsung Tizen OS: l'app non disegna tastiere su schermo e non intercetta i tasti volume/mute. Nei campi di testo (Accesso, Cerca, PIN) premere **OK** per attivare il focus sul campo e far comparire la tastiera di sistema; Invio conferma, Indietro chiude la tastiera.

---

## Aprire il progetto in Tizen Studio (risolvere "No Platform")

Il progetto include i file di metadati richiesti da Tizen Studio:

- `.project` — progetto Tizen Web (nature `WebNature`, builder `WebBuilder` e validatore JSON);
- `.tproject` — piattaforma dichiarata **`tv-samsung-3.0`** (il profilo Samsung TV più vecchio disponibile in Tizen Studio 10.0) e blacklist di packaging per `dev/`, `README.md`, `.project`, `.tproject`, `.settings`, `sfondo.jpeg` e file `*.wgt/zip/log/tmp`.

`config.xml` mantiene `required_version="2.3"`, quindi il widget resta installabile dai TV Tizen 2.3 (2015) in poi. Il profilo `tv-samsung-2.3` non esiste più in Tizen Studio 10.0: se `.tproject` indica una piattaforma non installata (o manca del tutto), l'IDE mostra **No Platform**.

Se il progetto era già stato importato con la vecchia versione dei metadati:

1. In **Project Explorer** fai clic destro su `Stream TV` → **Delete** → **non** selezionare "Delete project contents on disk" → conferma.
2. **File → Open Projects from File System…** (oppure **Import → Tizen Web Project** / *Existing Projects into Workspace*), scegli la cartella `C:\Users\host\Desktop\Stream TV` e completa.
3. In alternativa riavvia Tizen Studio dopo aver rimosso il progetto dal workspace e reimportalo.

Il progetto viene riconosciuto come *Tizen Web Project* con piattaforma **TV Samsung 3.0**; `config.xml` è valido rispetto agli schemi delle piattaforme TV 2.4 public, 3.0 e 10.0.

### Identificativi applicazione

- Package: `StrmTV0001` (10 caratteri alfanumerici, come richiesto dallo schema Tizen)
- Application ID: `StrmTV0001.StreamTV`
- Versione widget: `1.0.1`

## Packaging e installazione

### Da Tizen Studio

Clic destro sul progetto → **Build Signed Package** (o *Run As → Tizen Web Application* con TV/emulatore collegato), scegliendo il proprio profilo di firma Samsung.

### Da riga di comando (Tizen CLI)

```bat
cd /d "C:\Users\host\Desktop\Stream TV"
"C:\tizen-studio\tools\ide\bin\tizen.bat" package -t wgt -s <profilo-firma> -o C:\percorso\output
"C:\tizen-studio\tools\ide\bin\tizen.bat" install -n "Stream TV Player.wgt" -t <id-dispositivo>
```

Per un pacchetto pulito (senza `dev/` né file sorgente), eseguire il packaging da una copia che contenga solo `config.xml`, `icon.png`, `index.html`, `css/`, `js/`, `img/` e i file di metadati.

### Firma

Su TV Samsung serve un certificato **Samsung** (author + distributor) creato con il Certificate Manager di Tizen Studio e registrato sul TV (modalità sviluppatore). I profili già presenti sulla macchina sono elencati con:

```bat
"C:\tizen-studio\tools\ide\bin\tizen.bat" security-profiles list
```

## Sviluppo e test locale (browser)

Requisiti: Node.js 22+, Chrome/Chromium.

```bat
node dev\mock-server.js
```

- App: `http://127.0.0.1:8787/index.html`
- Credenziali demo Xtream: host `http://127.0.0.1:8787`, utente `demo`, password `demo`
- Playlist M3U demo: `http://127.0.0.1:8787/playlist.m3u`
- Link M3U stile Xtream demo (riconosciuto come Xtream Codes): `http://127.0.0.1:8787/get.php?username=demo&password=demo&type=m3u_plus&output=ts`

Nel browser il player usa il fallback HTML5 (`<video>`); su Tizen TV usa `webapis.avplay` (caricato tramite `$WEBAPIS/webapis/webapis.js`, incluso in `index.html`). Il ponte AVPlay, derivato dal player di KoolTV-Tizen23 e integrato con l'interfaccia di Stream TV, cura in particolare: listener nativi con nomi minuscoli, battito di stato ogni 250 ms con rilevamento del READY, seek di ripresa in attesa applicato in PLAYING/PAUSED, fallback una volta sull'altro formato del canale Live (`.m3u8` ↔ `.ts`), parametri di buffering, rettangolo video scalato sulla tela 1920×1080, trasparenza della pagina (`html.avplay-on`), riconnessione automatica della diretta se il tempo resta fermo, nuovo tentativo di avvio senza dati (8 s, stesso URL una volta) e nuovo tentativo del VOD dalla posizione corrente. Il mock server espone anche categorie/titoli "Adulti" per provare il Parental Control.

## Note tecniche

- Tutto il codice applicativo è in `js/` sotto il namespace globale `window.STV`, caricato in ordine da `index.html`; nessun bundler.
- Solo ES5 e `XMLHttpRequest`: compatibile con i WebView Tizen 2.3; nessuna CSS Grid né variabili CSS.
- Tastiera e volume di sistema: nessuna tastiera su schermo custom (rimossi `js/keyboard.js` e `css/keyboard.css`); i campi usano `<input>` nativi con focus per richiamare l'IME Samsung Tizen OS. I tasti volume/mute non vengono registrati né intercettati (`registerTizenKeys()` gestisce solo i tasti multimediali/telecomando).
- Sfondo Home: `img/sfondo.svg` (SVG con `sfondo.jpeg` incorporato in base64, `viewBox="0 0 1344 756"`, `preserveAspectRatio="xMidYMid slice"`) applicato con `cover`; su Tizen 2.3 funziona anche senza unità viewport perché il fallback px è gestito da `js/compat.js`.
- Navigazione spaziale del telecomando: la topbar può dichiarare collegamenti espliciti con `data-nav-left/right/up/down` (es. da «Indietro» a «Cerca...»), con fallback geometrico.
- Dati locali (`localStorage`): `stv_profiles`, `stv_active_profile`, `stv_favs_<profilo>`, `stv_resume_<profilo>`, `stv_watched_<profilo>`, `stv_parental`, `stv_m3u_<profilo>` (cache playlist M3U).
- Endpoint Xtream usati: `player_api.php` (accesso, `get_live_categories`, `get_live_streams`, `get_vod_categories`, `get_vod_streams`, `get_vod_info`, `get_series_categories`, `get_series`, `get_series_info`, `get_short_epg`, `get_simple_data_table`).
- URL di riproduzione: `host/live|movie|series/utente/password/ID.ext`.
- Un link M3U di tipo Xtream (`/get.php?username=...&password=...`) viene convertito in profilo Xtream e usa `player_api.php`: EPG, trame, stagioni, dettagli e download identici a Xtream Codes.
- Con playlist M3U generiche non sono disponibili EPG e metadati ricchi: le viste mostrano i dati essenziali di canali/film/serie (raggruppati per stagione); la playlist viene salvata in cache locale per profilo.
- Le categorie Xtream usate come separatori/indici (es. `---- Italia ----`, `=== example ===`, `★★★★ SPORT ★★★★`) vengono scartate al caricamento: in sidebar restano solo le categorie reali.
- Nessuna funzione di download, registrazione o condivisione di contenuti.

## Struttura

```
config.xml            metadati widget Tizen (v1.0.1)
.project / .tproject  progetto Tizen Studio e piattaforma tv-samsung-3.0
icon.png              icona applicazione
sfondo.jpeg           immagine sorgente dello sfondo (non serve nel pacchetto: l'app usa img/sfondo.svg)
index.html            shell e caricamento script/CSS
img/sfondo.svg        sfondo Home SVG con JPEG incorporato, usato a piena schermata
css/                  base, views, app, settings, neon, restyle
js/                   core, compat, icons, store, ui, api, data, player-*, views/*, app
dev/                  mock server Xtream/M3U, helper CDP e asset di test (esclusi dal pacchetto)
README.md             questo documento
```

## Limitazioni note

- La riproduzione reale con AVPlay, i codec e l'EPG dipendono dal firmware del TV e dal server IPTV.
- La ricerca e i cataloghi lavorano sui dati caricati in memoria dal server dell'utente.
- Tizen Studio 10.0 non offre più il profilo `tv-samsung-2.3`: il progetto usa `tv-samsung-3.0` come piattaforma IDE ma dichiara `required_version="2.3"` nel widget.
