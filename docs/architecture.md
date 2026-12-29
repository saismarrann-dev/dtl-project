# Architecture

## Runtime and data flow

The frontend uses React, TypeScript, Vite, React Router and Lucide. FastAPI serves the API and the compiled frontend. The spatial view uses a WebGL point layer with Canvas connection styling. When WebGL is unavailable, Canvas also draws the points. The chart and graph routes load their visualization code on demand.

SQLite stores projects, original documents, source chunks, drafts, FTS5 text, versioned report payloads, confirmed relationships, extension roadmaps, survey observations and model settings. Project metadata is typed with Pydantic and stored as a JSON record linked to the source tables. Indexed content and projections have separate scopes for institutional and synthetic data. The seed generates 88 project families across 11 topics and adds recorded demo-only extension chains.

## Ingestion and source grounding

1. The upload endpoint limits file size and accepts PDF, DOCX, TXT and Markdown. PDFs are read by page. DOCX paragraphs retain document order. Plain text is decoded as UTF-8.
2. Heading-aware extraction proposes metadata and makes bounded, overlapping text chunks with source labels. Users review the original extraction and edit metadata.
3. The publish transaction persists the reviewed metadata, source bytes, and chunks, updates the FTS5 row, and rebuilds the corresponding vector index. Drafts are consumed once per publication. Reindexing uses a fingerprint of project content and model identity.
4. Search and proposal workflows return verbatim evidence snippets with a document label and location. Passage ranking uses query-term and concept intersections. Extension labels distinguish a source-supported limitation from an inferred opportunity. In the absence of specific future work, the app supplies an editable validation starting point.

## Search and spatial analytics

The default offline model learns a low-rank vector space from corpus-weighted terms and a curated set of domain aliases. NumPy performs exact inner-product retrieval over normalized vectors. With the optional transformer configured, the app embeds the project documents with the transformer and builds a FAISS inner-product index. The ranking pipeline applies filters to both retrieval routes and fuses the ranks using reciprocal rank fusion. Model matrices persist across restarts.

The API calculates document-vector relationships, identifies similarity communities, and projects the embedding matrix to three principal components. Knowledge Universe starts from those coordinates and relaxes nearby vertices using deterministic repulsion and link forces. The semantic landscape displays the principal components directly. Confirmed lineage comes from stored relationships and remains distinct from inferred similarity. Observatory filters use actual nodes and edges in the selected scope.

## Local access and data lifecycle

The demonstrator binds to loopback and supports student, faculty and administrator accounts. Reports, research logs and roadmaps persist in the configured SQLite file. Bookmark state and the selected archive persist in the browser. Search trails are opt-in and can be cleared in Settings. Campus identity integration and production deployment remain future institutional work.
