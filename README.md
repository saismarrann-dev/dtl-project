# Episteme

Episteme is the institutional memory engine for student project discovery. It brings archived Experiential Learning projects, capstones and theses into a concept-searchable workspace. The Design Thinking work is in the Empathize phase and the application demonstrates a proposed intervention. It aligns with SDG 4 (Quality Education) and SDG 9 (Industry, Innovation and Infrastructure).

## Vercel deployment

Import the repository into Vercel from its root. The included `vercel.json` builds the React app and routes API calls through the same origin so login cookies work.

Run the included `Dockerfile` on a Python container host with a **persistent volume mounted at `/data`**. Use one application replica for the SQLite database. Set `EPISTEME_API_ORIGIN` in Vercel to that backend's HTTPS origin. Provision real accounts using the backend's account CLI. Enable `EPISTEME_DEMO_LOGINS=1` only in a restricted environment for a demo with synthetic data.

The default Vercel function payload limit is 4.5 MB including request overhead. Use documents of at most 4 MiB on the Vercel deployment unless the upload route is configured for larger payloads.

## Run locally on macOS

From the extracted `episteme` directory, use Python 3.11 or later and run:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r backend/requirements.txt
./scripts/start.sh --demo
```

Open [Episteme](http://127.0.0.1:8000). Choose a role on the sign-in screen. Use the menu beside the archive switcher or press **Cmd/Ctrl + K** to find any page available to your role. The workspace adapts the poster artwork from [KernelX Pro](https://github.com/saismarrann-dev/dsa-pbl) for Episteme.

| Workspace | Demo username | Demo password |
| --- | --- | --- |
| Student | `demo-student` | `Episteme-student-2026` |
| Faculty | `demo-faculty` | `Episteme-faculty-2026` |
| Admin | `demo-admin` | `Episteme-admin-2026` |

Demo mode binds to loopback and uses a separate `data/demo.sqlite3` with 398 synthetic projects. The unified Project Archive provides browsing and relevance-ranked search, with branch, project topic, subject, and semesters 1–8. Knowledge Universe adds a 3D curriculum map, and Research Observatory adds rotatable project counts by subject and semester.

Students upload a PDF, DOCX, TXT, or Markdown report, confirm subject and semester, and submit it. Faculty can approve it into the institutional archive or return it with feedback. Admins can provision accounts, stage imports, and rebuild the index. Each signed-in user can change their password from the profile link in the header.

### Set up an institutional instance

Use a fresh database path and keep demo credentials disabled. From the extracted project directory:

```bash
export EPISTEME_DB="$PWD/data/institutional.sqlite3"
export EPISTEME_NO_DEMO=1
(cd backend && python -m app.auth campus-admin admin)
./scripts/start.sh
```

Create student and faculty accounts under **Administration → Accounts** (the Accounts link is in the System navigation group). The CLI can also provision accounts. The app hashes passwords with scrypt and stores revocable, HTTP-only sessions. Use HTTPS with `EPISTEME_SECURE_COOKIE=1` when hosting the institutional instance. Institutional hosting, college identity-provider integration, real-record onboarding, and a pilot require the institution's infrastructure and approval.

The startup script builds a missing frontend and seeds synthetic records on first run. Rebuild with `npm run build --prefix frontend` after pulling changes. Earlier institutional records with no subject or semester remain browsable under the All filters until staff tags them.
For frontend development, start the backend and then run `npm ci` and `npm run dev` in `frontend`. The Vite development port defaults to 5173 and proxies the API to port 8000. Run `npm run build` to refresh the compiled frontend. The API documentation is available at [Swagger UI](http://127.0.0.1:8000/docs).

## Retrieval and optional dependencies

**Algorithm Lab** (`/pipeline`) is an interactive, read-only walkthrough of actual proposal extraction and archive search. Try the image-only PDF to exercise Tesseract OCR, or upload a proposal and optional reference paper. Play, pause, scrub the six stages, inspect recognized word boxes, source chunks, FTS5 postings, the active vector model, exact BM25/cosine ranks and reciprocal-rank fusion, and open original project evidence. The text example works without Tesseract; the scanned example requires it. The selected archive is respected and no similarity report is saved.

The default offline engine uses SQLite FTS5, archive-fitted latent semantic analysis (LSA), and a small, explicit concept vocabulary. Hybrid ranking combines the keyword and vector rankings with reciprocal rank fusion. Cosine scores and thresholds are provisional signals for review.

To use a sentence-transformer and FAISS, install `backend/requirements-semantic.txt` in a Python version supported by those packages. Set `EPISTEME_MODEL=sentence-transformers/all-MiniLM-L6-v2` or point it at a downloaded local model directory. Startup needs the model files available locally or access to download them on first use. The index rebuilds when the model identity changes. Use `backend/.env` with the configuration keys in `.env.example`.

The evidence digest works locally using retrieved excerpts and their source locations. An explicitly configured OpenAI-compatible endpoint can select the excerpts shown. Only configure a remote endpoint when the queries and document excerpts may be sent to it. Optional scanned-page OCR requires PyMuPDF, Tesseract and installed language data. Textless PDF pages use OCR automatically when Tesseract is available. Set `EPISTEME_OCR=0` to disable it.

## Demonstration and verification

- [Demonstration walkthrough](docs/demo.md)
- [Architecture](docs/architecture.md)
- [API reference](docs/api.md)
- [Retrieval evaluation](docs/evaluation.md)
- [Implementation checklist](docs/checklist.md)

Run the backend tests and regenerate the synthetic retrieval evaluation with:

```bash
python -m pip install httpx
cd backend
python -m unittest discover -s tests -v
python -m app.evaluate --output ../docs/retrieval-results.json
```

To run the browser suite against the running app, start the application in demo mode, enter `frontend/e2e`, run `npm install` and `npx playwright install chromium`, then run `npm test`. Use a disposable database for the browser tests because they save demo analyses and roadmaps.

## Two-document walkthrough

Open **Similarity Lab → Try shuttle example → Check synthetic demo**. For the institutional flow, choose **Use institutional archive**, upload the initial abstract and reference paper, and select **Extract both files**. Expand each file to inspect source passages and OCR page numbers. Review the merged fields and edit in the form as needed. Checking the archive saves a report. A faculty-approved project is needed for an institutional match. Shared reference text can inflate similarity. Faculty decide whether overlap is meaningful.

[Project folders](projects/demo-documents.zip) contain a report, abstract and short synthetic paper for each project, grouped by domain. These are fictional study protocols. The same documents are downloadable on each demo project page. Regenerate with `cd backend && python -m app.export_demo`. Demo upgrades refresh generated project files. Back up edited demo records first.

For a local language-model evidence selector in Project Archive ranked search, install backend/requirements-semantic.txt and set `EPISTEME_LOCAL_SELECTOR=google/flan-t5-small`. This setting takes precedence over the remote selector. Model weights download on first use or can be supplied by local directory. The basic app still runs without model downloads. On macOS, install Tesseract and English data for scanned pages. The Docker backend includes both.

### Search performance and demo queue
Keyword search skips vector initialization. Hybrid discovery shows a keyword preview during semantic ranking, and repeated transformer queries reuse cached embeddings. Advanced evidence selection is available on demand inside the evidence digest, so FLAN-T5 or a remote provider cannot delay ordinary search. The first semantic query may still need to load the model and build its index.

The demo student, faculty and admin share a seeded synthetic submission queue (three records in each of four statuses). Existing demo databases receive it once on startup. The examples are labelled synthetic and do not populate the institutional archive. Staff can reject with feedback, return for revision, or approve.
