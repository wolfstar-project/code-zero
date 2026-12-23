# Marketing site copy

The exact text for [the marketing plan](2026-12-23-marketing-plan.md). Keys are relative to
`marketing` in `packages/i18n/locales/<locale>/marketing.json`. Backticks mark inline code. Mode
values, verdicts, commands and product nouns stay in English in both locales.

In Italian a finding is "rilievo" and evidence is "prove", as in the Dashboard.

## Navigation and shared

| Key            | English               | Italian                    |
| -------------- | --------------------- | -------------------------- |
| `nav.modes`    | Modes                 | Modalità                   |
| `start.action` | Run your first review | Fai la tua prima revisione |

`nav.pricing`, `nav.blog`, `nav.docs`, `nav.github` and `nav.contact` keep their text.
`nav.features` and `nav.faq` are deleted.

## Hero (`hero`)

| Key                         | English                                                                                                                                                    | Italian                                                                                                                                                |
| --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `titleFirst`                | Find the problem.                                                                                                                                          | Trova il problema.                                                                                                                                     |
| `titleSecond`               | Prove the fix.                                                                                                                                             | Dimostra la correzione.                                                                                                                                |
| `subtitle`                  | Code Zero reads your change, tests each finding against your repository, and shows the evidence. It starts in `observe`, which never writes to your files. | Code Zero legge la tua modifica, confronta ogni rilievo con il tuo repository e mostra le prove. Parte in `observe`, che non scrive mai nei tuoi file. |
| `docs`                      | Read the docs                                                                                                                                              | Leggi la documentazione                                                                                                                                |
| `claims.label`              | Claims about one change                                                                                                                                    | Affermazioni su una modifica                                                                                                                           |
| `claims.hint`               | Three claims about one change. Pick one.                                                                                                                   | Tre affermazioni su una modifica. Scegline una.                                                                                                        |
| `claims.cited`              | cited line                                                                                                                                                 | riga citata                                                                                                                                            |
| `claims.caption`            | Illustrative example, not a real Task.                                                                                                                     | Esempio illustrativo, non un Task reale.                                                                                                               |
| `claims.items.order.claim`  | The refresh token is read before the null check.                                                                                                           | Il refresh token è letto prima del controllo su null.                                                                                                  |
| `claims.items.order.reason` | `store.get` returns nothing for an unknown id. Line 115 reads `refreshToken` before line 116 checks `session`.                                             | `store.get` non restituisce niente per un id sconosciuto. La riga 115 legge `refreshToken` prima che la riga 116 controlli `session`.                  |
| `claims.items.await.claim`  | `refresh` is called without `await`.                                                                                                                       | `refresh` è chiamata senza `await`.                                                                                                                    |
| `claims.items.await.reason` | Line 117 awaits `refresh`. The claim does not match the code.                                                                                              | La riga 117 usa `await` su `refresh`. L'affermazione non corrisponde al codice.                                                                        |
| `claims.items.retry.claim`  | `refresh` retries forever when the server answers 503.                                                                                                     | `refresh` riprova all'infinito quando il server risponde 503.                                                                                          |
| `claims.items.retry.reason` | `refresh` comes from a package outside this checkout. The repository holds no evidence. A person has to look.                                              | `refresh` viene da un pacchetto fuori da questo checkout. Il repository non contiene prove. Deve guardare una persona.                                 |

## Install steps (`install`)

| Key                   | English                                                                                       | Italian                                                                                                 |
| --------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `title`               | Run it on your own change                                                                     | Provalo su una tua modifica                                                                             |
| `subtitle`            | Three steps, then your first review. It reads your uncommitted work.                          | Tre passi, poi la tua prima revisione. Legge il lavoro che non hai ancora messo in commit.              |
| `steps.get.title`     | Get Code Zero                                                                                 | Scarica Code Zero                                                                                       |
| `steps.get.body`      | Clone the repository and build the command line.                                              | Clona il repository e compila la riga di comando.                                                       |
| `steps.key.title`     | Add your OpenAI key                                                                           | Aggiungi la tua chiave OpenAI                                                                           |
| `steps.key.body`      | Open the new `.env` file and set `OPENAI_API_KEY`. Only your model provider receives the key. | Apri il nuovo file `.env` e imposta `OPENAI_API_KEY`. Solo il tuo provider di modelli riceve la chiave. |
| `steps.key.other`     | Use another model provider                                                                    | Usa un altro provider di modelli                                                                        |
| `steps.run.title`     | Review your change                                                                            | Rivedi la tua modifica                                                                                  |
| `steps.run.body`      | Run it in any repository with uncommitted changes.                                            | Eseguilo in un repository con modifiche non ancora in commit.                                           |
| `copy.idle`           | Copy                                                                                          | Copia                                                                                                   |
| `copy.done`           | Copied                                                                                        | Copiato                                                                                                 |
| `copy.refused`        | Select and copy                                                                               | Seleziona e copia                                                                                       |
| `copy.box`            | Commands of step {step}                                                                       | Comandi del passo {step}                                                                                |
| `copy.step`           | the commands of step {step}                                                                   | i comandi del passo {step}                                                                              |
| `facts.need.term`     | You need                                                                                      | Ti serve                                                                                                |
| `facts.need.value`    | Git, mise, and an OpenAI key                                                                  | Git, mise e una chiave OpenAI                                                                           |
| `facts.read.term`     | It reads                                                                                      | Legge                                                                                                   |
| `facts.read.value`    | Your uncommitted changes and the list of tracked files                                        | Le modifiche non ancora in commit e l'elenco dei file tracciati                                         |
| `facts.write.term`    | It writes                                                                                     | Scrive                                                                                                  |
| `facts.write.value`   | Nothing                                                                                       | Niente                                                                                                  |
| `facts.licence.term`  | Licence                                                                                       | Licenza                                                                                                 |
| `facts.licence.value` | Apache-2.0                                                                                    | Apache-2.0                                                                                              |
| `guide`               | Read the installation guide                                                                   | Leggi la guida all'installazione                                                                        |

## Modes (`modes`)

| Key                      | English                                                                        | Italian                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `title`                  | You choose how far it goes                                                     | Decidi tu fin dove arriva                                                                      |
| `subtitle`               | Start with a review that cannot write. Allow more when you trust what you see. | Inizia con una revisione che non può scrivere. Permetti di più quando ti fidi di ciò che vedi. |
| `columns.mode`           | Mode                                                                           | Modalità                                                                                       |
| `columns.writes`         | Writes files                                                                   | Scrive file                                                                                    |
| `columns.does`           | What it does                                                                   | Che cosa fa                                                                                    |
| `rows.observe.writes`    | Never                                                                          | Mai                                                                                            |
| `rows.observe.does`      | Reads the change and reports. `observe` is the default.                        | Legge la modifica e riferisce. `observe` è il default.                                         |
| `rows.fix.writes`        | Only if your policy allows it                                                  | Solo se la tua policy lo permette                                                              |
| `rows.fix.does`          | Edits, then runs your own checks. If one still fails, a person decides.        | Modifica, poi esegue i tuoi controlli. Se uno fallisce ancora, decide una persona.             |
| `rows.autonomous.writes` | Only if your policy allows it                                                  | Solo se la tua policy lo permette                                                              |
| `rows.autonomous.does`   | The same limits as `fix`, and it can also start by itself.                     | Gli stessi limiti di `fix`, e può anche partire da sola.                                       |
| `safety`                 | Read every condition in the safety guide                                       | Leggi tutte le condizioni nella guida alla sicurezza                                           |

## Pull requests (`pullRequests`)

| Key      | English                                                                                                                                                                              | Italian                                                                                                                                                                     |
| -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`  | For pull requests, run the Dashboard                                                                                                                                                 | Per le pull request, usa la Dashboard                                                                                                                                       |
| `body`   | Host it yourself with Postgres and connect a repository. Each Task shows its findings, the diff, the log and your checks on one page. When it needs you, approve or reject it there. | Ospitala tu con Postgres e collega un repository. Ogni Task mostra i rilievi, la diff, il log e i tuoi controlli in una pagina. Quando tocca a te, approva o rifiuta da lì. |
| `alt`    | A Task page in the Dashboard with a finding, its verdict and the diff                                                                                                                | Una pagina Task nella Dashboard con un rilievo, il verdetto e la diff                                                                                                       |
| `deploy` | Read the deployment guide                                                                                                                                                            | Leggi la guida al deployment                                                                                                                                                |

## Pricing (`pricing`)

| Key                              | English                                                                                   | Italian                                                                                                |
| -------------------------------- | ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `title`                          | Free to run yourself                                                                      | Gratis se lo esegui tu                                                                                 |
| `subtitle`                       | One Plan today. We will publish a price for the managed cloud when it can run your Tasks. | Oggi c'è un solo Plan. Pubblicheremo un prezzo per il managed cloud quando potrà eseguire i tuoi Task. |
| `plans.community.name`           | Community                                                                                 | Community                                                                                              |
| `plans.community.price`          | Free                                                                                      | Gratis                                                                                                 |
| `plans.community.description`    | Apache-2.0, self-hosted                                                                   | Apache-2.0, self-hosted                                                                                |
| `plans.community.features.one`   | All four Modes                                                                            | Tutte e quattro le modalità                                                                            |
| `plans.community.features.two`   | The command line and the Dashboard                                                        | La riga di comando e la Dashboard                                                                      |
| `plans.community.features.three` | Your own model provider and key                                                           | Il tuo provider di modelli e la tua chiave                                                             |
| `plans.community.features.four`  | Help from the community on GitHub                                                         | L'aiuto della community su GitHub                                                                      |
| `managedCloud.name`              | Managed cloud                                                                             | Managed cloud                                                                                          |
| `managedCloud.status`            | Coming                                                                                    | In arrivo                                                                                              |
| `managedCloud.description`       | We host the Dashboard and the runners.                                                    | Ospitiamo noi la Dashboard e i runner.                                                                 |
| `managedCloud.body`              | It is not ready, so there is no trial and no date. Tell us what you would need from it.   | Non è pronto, quindi non c'è una prova e non c'è una data. Dicci che cosa ti servirebbe.               |
| `managedCloud.cta`               | Start a discussion                                                                        | Apri una discussione                                                                                   |

`plans.community.cta` is deleted. The button uses `start.action`.

## Questions (`faq`)

`faq.title` is "Before the first run" / "Prima della prima esecuzione". `faq.subtitle` is deleted.

| Id             | English                                                                                                                                                                                                                          | Italian                                                                                                                                                                                                                                                |
| -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `write`        | **Can it change my repository?** Not in `observe` or `suggest`. The other Modes write only if your policy allows it, and every write goes through one runner.                                                                    | **Può modificare il mio repository?** Non in `observe` o `suggest`. Le altre modalità scrivono solo se la tua policy lo permette, e ogni scrittura passa da un solo runner.                                                                            |
| `key`          | **Do I need a model key?** You need a model provider. Use a key for OpenAI, Anthropic, Google or any OpenAI-compatible endpoint. Without a provider, a review ends with no useful finding.                                       | **Mi serve una chiave per un modello?** Ti serve un provider di modelli. Usa una chiave di OpenAI, Anthropic, Google o di un endpoint compatibile con OpenAI. Senza un provider, una revisione finisce senza rilievi utili.                            |
| `code`         | **Where does my code go?** To the model provider you configure. It receives your change and the list of tracked files. If a fix fails your checks, it also receives their output. The command line sends your code nowhere else. | **Dove va il mio codice?** Al provider di modelli che configuri. Riceve la tua modifica e l'elenco dei file tracciati. Se una correzione non supera i tuoi controlli, riceve anche il loro output. La riga di comando non invia il tuo codice altrove. |
| `pullRequests` | **Can it review pull requests?** Yes, with the Dashboard that you host. The command line reads uncommitted changes in a local folder.                                                                                            | **Può esaminare le pull request?** Sì, con la Dashboard che ospiti tu. La riga di comando legge le modifiche non ancora in commit in una cartella locale.                                                                                              |
| `npm`          | **Is there an npm package?** Not yet. The npm package named `code-zero` is not ours. Install from the GitHub repository.                                                                                                         | **Esiste un pacchetto npm?** Non ancora. Il pacchetto npm chiamato `code-zero` non è nostro. Installa dal repository GitHub.                                                                                                                           |

Bold text is `faq.items.<id>.question`. The rest is `faq.items.<id>.answer`.

## Closing (`cta`)

| Key        | English                                            | Italian                                                                 |
| ---------- | -------------------------------------------------- | ----------------------------------------------------------------------- |
| `title`    | Try it on the change you have open                 | Provalo sulla modifica che hai aperta                                   |
| `subtitle` | It reads your uncommitted work and writes nothing. | Legge il lavoro che non hai ancora messo in commit e non scrive niente. |

`cta.primary` and `cta.secondary` are deleted.

## Page metadata (`pages`)

| Key                | English                                                                                                                                                                       | Italian                                                                                                                                                        |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `home.title`       | Find the problem. Prove the fix.                                                                                                                                              | Trova il problema. Dimostra la correzione.                                                                                                                     |
| `home.description` | Code Zero is the open-source autonomous engineer you run yourself. It tests each finding against your repository, and it starts in observe, which never writes to your files. | Code Zero è l'ingegnere autonomo open source che esegui tu. Confronta ogni rilievo con il tuo repository e parte in observe, che non scrive mai nei tuoi file. |

The other pages keep the text on `main`.
