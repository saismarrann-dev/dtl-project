# API reference

With the local app running, [Swagger UI](http://127.0.0.1:8000/docs) exposes complete request and response schemas. Dataset-scoped routes accept `demo` or `institutional`. Project IDs, report IDs and roadmap IDs are numeric.


The API uses the session cookie issued by `POST /api/auth/login`. Send `X-Episteme-Request: 1` on requests that change state and on POST search requests. Project listing and analytics accept `subject` and `semester` query parameters. Semantic search accepts the same fields in its `filters` object.

| Area | Methods and routes |
|---|---|
| Projects | `GET /api/projects`, `GET /api/projects/{id}`, `POST /api/projects`, `PATCH /api/projects/{id}` |
| Ingestion | `POST /api/projects/upload`, `POST /api/proposals/extract`, `GET /api/documents/{id}` |
| Algorithm Lab | `GET /api/simulation/sample?scanned=true`, `POST /api/proposals/extract?preview=true`, `POST /api/simulation/trace` (no saved report) |
| Search | `POST /api/search`, `GET /api/search/filters`, `GET /api/search/suggestions` |
| Overlap | `POST /api/similarity/analyze`, `GET /api/similarity/reports/{id}`, `GET /api/similarity/history` |
| Graph | `GET /api/graph`, `GET /api/graph/neighborhood/{id}`, `GET /api/graph/timeline` |
| Extensions | `GET /api/projects/{id}/extensions`, `GET /api/projects/suggest`, `GET /api/extension-source/{id}`, `POST /api/extensions/pdf`, `GET /api/extensions`, `POST /api/extensions`, `PATCH /api/extensions/{id}` |
| Analytics | `GET /api/analytics/overview`, `/departments`, `/themes`, `/relationships` |
| Empathy research | `GET /api/research/studies`, `GET /api/research/insights`, `GET /api/research/entries`, `POST /api/research/interviews`, `POST /api/research/observations` |
| Faculty | `GET /api/faculty/reviews`, `POST /api/faculty/reviews`, `POST /api/faculty/relationships` |
| Administration | `POST /api/admin/import`, `POST /api/admin/reindex`, `GET /api/admin/health`, `PUT /api/settings/thresholds` |

Uploads use multipart form data with a field named `file`. The batch import uses repeated `files` fields and reports each extraction result. A successful project upload returns a `draft_id`. Send that ID, the chosen dataset, and the reviewed metadata to `POST /api/projects` to publish the record. Use `offset` and `limit` for project listing pagination.

A search body includes `query`, `dataset`, `mode`, `limit`, and optional `filters`. Filter keys include `department`, `year`, `category`, `theme`, `technologies`, and `supervisor`. A proposal retry or revision can provide a previous report ID in `previous`.

```bash
curl http://127.0.0.1:8000/api/search \
  -H 'Content-Type: application/json' \
  -d '{"query":"reduce food wastage in hostels","mode":"hybrid","dataset":"demo","limit":5}'
```


| Workflow | Endpoints |
| --- | --- |
| Session | `POST /api/auth/login`, `GET /api/auth/me`, `POST /api/auth/password`, `POST /api/auth/logout` |
| Account provisioning | `GET /api/auth/accounts`, `POST /api/auth/accounts` (admin) |
| Submissions | `GET /api/submissions`, `POST /api/submissions`, `GET /api/submissions/{id}/evidence` |
| Submission approval | `POST /api/submissions/{id}/decision` (faculty or admin) |
