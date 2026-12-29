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

Open [Episteme](http://127.0.0.1:8000). Choose a role on the sign-in screen.

| Workspace | Demo username | Demo password |
| --- | --- | --- |
| Student | `demo-student` | `Episteme-student-2026` |
| Faculty | `demo-faculty` | `Episteme-faculty-2026` |
| Admin | `demo-admin` | `Episteme-admin-2026` |

Demo mode binds to loopback and uses a separate `data/demo.sqlite3` with 266 synthetic projects. Project Archive and Discover both support branch, project topic, subject, and semesters 1–8. Knowledge Universe adds a 3D curriculum map, and Research Observatory adds rotatable project counts by subject and semester.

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

The package includes a compiled frontend and the previous synthetic SQLite snapshot. Existing project records are preserved. Earlier institutional records with no subject or semester remain browsable under the All filters until staff tags them.
For frontend development, start the backend and then run `npm ci` and `npm run dev` in `frontend`. The Vite development port defaults to 5173 and proxies the API to port 8000. Run `npm run build` to refresh the compiled frontend. The API documentation is available at [Swagger UI](http://127.0.0.1:8000/docs).

## Retrieval and optional dependencies

The default offline engine uses SQLite FTS5, archive-fitted latent semantic analysis (LSA), and a small, explicit concept vocabulary. Hybrid ranking combines the keyword and vector rankings with reciprocal rank fusion. Cosine scores and thresholds are provisional signals for review.

To use a sentence-transformer and FAISS, install `backend/requirements-semantic.txt` in a Python version supported by those packages. Set `EPISTEME_MODEL=sentence-transformers/all-MiniLM-L6-v2` or point it at a downloaded local model directory. Startup needs the model files available locally or access to download them on first use. The index rebuilds when the model identity changes. Use `backend/.env` with the configuration keys in `.env.example`.

The evidence digest works locally using retrieved excerpts and their source locations. An explicitly configured OpenAI-compatible endpoint can select the excerpts shown. Only configure a remote endpoint when the queries and document excerpts may be sent to it. Optional scanned-page OCR requires PyMuPDF, Tesseract and installed language data. Set `EPISTEME_OCR=1`.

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
