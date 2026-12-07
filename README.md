# GridironPulse

**Live Cloud Run production URL:** [https://gridironpulse-651650799843.us-central1.run.app/]

GridironPulse is a unified football recovery, workout, and film study tracker. It gives student-athletes one place to record daily readiness and soreness, log workouts and mobility sessions, and organize opponent film notes with play-by-play timestamps.

## Project overview and Sprint 3 status

Student-athletes often split their preparation across paper notebooks, spreadsheets, and separate tracking tools. That fragmentation makes it harder to connect recovery habits, training sessions, and film observations. GridironPulse brings those workflows together in one searchable application.

**Sprint 3 MVP is implemented.** The application has three primary tabs:

- **Recovery & Workouts:** daily sleep, fatigue, soreness, and notes check-ins; workout and mobility logging; editable history; and a football-focused AI recovery coach with a deterministic local fallback.
- **Film Notebook:** searchable session notes, timestamped plays, and an AI scouting breakdown for opponent tendencies and practice focus.
- **14-Day Analytics Dashboard:** readiness and training-volume trends, recent-workout KPIs, and the most frequently reported sore area.
- **PostgreSQL auto-migrations:** the Express server applies ordered, unrecorded SQL migrations before accepting requests.
- **Google Cloud deployment configuration:** Cloud Build can build the production image, push it to Artifact Registry, and deploy a private Cloud Run service connected to Cloud SQL, with database credentials in Secret Manager.

The Cloud Build delivery workflow is defined in `cloudbuild.yaml` and can be run with `gcloud builds submit`. A Git push trigger is configured separately in Google Cloud, if desired; it is not defined in this repository. No live service URL is checked in, so verify the deployed service and its status in the target Google Cloud project.

## Architecture and technology stack

- **Frontend:** React, Vite, and TypeScript.
- **API:** Node.js 22 and Express.
- **Database:** PostgreSQL relational schema designed for PostgreSQL 16; the local Compose service currently uses PostgreSQL 17.
- **Local environment:** Docker Compose runs the client, API, and database.
- **Cloud environment:** Cloud Run hosts the production client/API container; Cloud SQL provides PostgreSQL; Artifact Registry stores the container image; Secret Manager supplies the database password; Cloud Build builds, pushes, and deploys the image.
- **AI integrations:** Gemini or OpenAI for generated plans and scouting summaries, with deterministic local fallbacks when no provider key is configured.

The local Vite development server proxies API requests to Express. In production, the Express container serves the built React application and `/api` endpoints from the same Cloud Run service.

## Architecture Decisions

- **React/Vite and Express:** Keep the athlete-facing SPA and JSON API independently understandable during development, then serve the built client and API from one production container.
- **PostgreSQL 16 relational schema:** Store athletes, readiness logs, workouts, and film notes in relational tables with database constraints and indexes. The migrations use PostgreSQL features compatible with version 16; local Compose currently runs PostgreSQL 17.
- **Idempotent startup migrations:** The server applies sorted SQL migrations in transactions, records applied filenames, and uses an advisory lock before listening. This avoids separate manual schema setup in local and Cloud Run environments.
- **Cloud Run, Cloud SQL, and Secret Manager:** Run the container on Cloud Run, connect to Cloud SQL through its Unix socket, and inject database/provider credentials from Secret Manager rather than baking secrets into images.
- **Dual-mode AI:** Use Gemini or OpenAI when configured; otherwise provide deterministic recovery and football-film analysis so local development and CI do not depend on network services or API credentials.

## Run locally

### Prerequisites

- Docker Desktop with Docker Compose, or Docker Engine with the Compose plugin.
- Git.

### Setup

1. Clone the repository and enter its folder:

   ```sh
   git clone https://github.com/bockmanl/GridironWebpage.git
   cd GridironWebpage
   ```

2. Create the local environment file. On PowerShell:

   ```powershell
   Copy-Item .env.example .env
   ```

   On macOS/Linux:

   ```sh
   cp .env.example .env
   ```

   `.env.example` contains development-only PostgreSQL defaults. Change them in `.env` if needed; never use these defaults for a shared or production environment.

3. Build and start the services:

   ```sh
   docker-compose up --build
   ```

   With current Docker Compose installations, `docker compose up --build` is equivalent. Wait for the database and API health checks to pass. On server startup, the migration runner creates its tracking table, then applies each unapplied SQL migration in sorted order and records it. No manual SQL setup is required.

4. Open the app and check the API:

   - React client: [http://localhost:5173](http://localhost:5173)
   - Express health check: [http://localhost:3000/api/health](http://localhost:3000/api/health)
   - PostgreSQL: `localhost:5432`

   A healthy API returns `{"status":"ok","database":"connected"}`.

5. Stop the services with `Ctrl+C`, or run:

   ```sh
   docker-compose down
   ```

PostgreSQL data remains in the `postgres_data` named volume. To reset the local database and remove all its data, run `docker-compose down -v` only when that is intended.

### Build and run the standalone root Dockerfile

The root `Dockerfile` mirrors `Dockerfile.cloud`; Cloud Build continues to use `Dockerfile.cloud` unchanged. The standalone container includes the built React app and Express API, but it does not start PostgreSQL. Provide a reachable PostgreSQL database and create an ignored local `.env.container` file containing the runtime variables:

```dotenv
NODE_ENV=production
PORT=8080
PGHOST=host.docker.internal
PGPORT=5432
PGDATABASE=gridiron
PGUSER=gridiron
PGPASSWORD=your_local_database_password
# Optional: include one provider key to enable external AI generation.
# GEMINI_API_KEY=your_gemini_key
# OPENAI_API_KEY=your_openai_key
```

Build and run it from the repository root:

```sh
docker build -t gridironpulse:root-check .
docker run --rm --env-file .env.container -p 8080:8080 gridironpulse:root-check
```

Visit `http://localhost:8080`. `host.docker.internal` is suitable when PostgreSQL is running on the host; if it is in another container, set `PGHOST` to that database's hostname and attach the standalone container to its Docker network. Keep `.env.container` private; it is ignored by Git.

### Environment variables

| Environment | Variables | Purpose |
| --- | --- | --- |
| Local `.env` | `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Configure the PostgreSQL container. Compose passes these values to the server as `PGDATABASE`, `PGUSER`, and `PGPASSWORD`; the server connects to the `db` service on port `5432`. |
| Local client | `API_PROXY_TARGET` | Compose sets this to `http://server:3000` for Vite's API proxy. |
| Optional AI providers | `GEMINI_API_KEY`, `OPENAI_API_KEY` | Set one provider key in the untracked local `.env` to enable generated coaching and film breakdowns. Without a key, both features use deterministic local rules. Optional model overrides are `GEMINI_MODEL` and `OPENAI_MODEL`. |
| Cloud Run | `NODE_ENV=production`, `PORT=8080`, `PGHOST`, `PGPORT=5432`, `PGDATABASE`, `PGUSER` | Configure the production Express process and its Cloud SQL Unix socket connection. `PGHOST` is `/cloudsql/PROJECT_ID:REGION:INSTANCE`. |
| Cloud Run secret | `PGPASSWORD` | Injected from the `gridiron-db-password` Secret Manager secret; do not put database credentials in source control or build arguments. |

### Google Cloud deployment

The checked-in Cloud Build configuration performs the delivery sequence **build image → push to Artifact Registry → deploy to Cloud Run**. The Cloud Run service is private by default because this MVP has no authentication or per-athlete data isolation. Do not expose real athlete data through a public service.

One-time setup in the target Google Cloud project:

1. Install and authenticate the Google Cloud CLI, select the billable project, and choose a region:

   ```sh
   gcloud auth login
   gcloud config set project YOUR_PROJECT_ID
   gcloud config set run/region us-central1
   ```

2. Enable the required services and create the Artifact Registry repository:

   ```sh
   gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com sqladmin.googleapis.com secretmanager.googleapis.com
   gcloud artifacts repositories create gridironpulse --repository-format=docker --location=us-central1
   ```

3. Create a Cloud SQL PostgreSQL instance, a database named `gridiron`, and a database user named `gridiron`. The user must be allowed to create/alter tables in the `public` schema so startup migrations can run. Record the instance connection name (`PROJECT_ID:REGION:INSTANCE`).

4. Create the Cloud Run runtime service account, grant it Cloud SQL access, and store the database user's password in Secret Manager as `gridiron-db-password`:

   ```sh
   gcloud iam service-accounts create gridironpulse-runtime
   gcloud projects add-iam-policy-binding YOUR_PROJECT_ID --member="serviceAccount:gridironpulse-runtime@YOUR_PROJECT_ID.iam.gserviceaccount.com" --role=roles/cloudsql.client
   gcloud secrets add-iam-policy-binding gridiron-db-password --member="serviceAccount:gridironpulse-runtime@YOUR_PROJECT_ID.iam.gserviceaccount.com" --role=roles/secretmanager.secretAccessor
   ```

   Create the secret and add its password value in Secret Manager before deploying. The Cloud Build identity also needs permission to push images, deploy Cloud Run, and act as the runtime service account.

5. Submit the build and deploy from the repository root, replacing the project, instance, and account values:

   ```sh
   gcloud builds submit --config cloudbuild.yaml --substitutions="_REGION=us-central1,_REPOSITORY=gridironpulse,_SERVICE=gridironpulse,_INSTANCE_CONNECTION_NAME=YOUR_PROJECT_ID:us-central1:YOUR_INSTANCE,_DATABASE=gridiron,_DB_USER=gridiron,_DB_PASSWORD_SECRET=gridiron-db-password,_RUNTIME_SERVICE_ACCOUNT=gridironpulse-runtime@YOUR_PROJECT_ID.iam.gserviceaccount.com" .
   ```

   The build uses `Dockerfile.cloud`, pushes the image to Artifact Registry, attaches the Cloud SQL instance to Cloud Run, sets the PostgreSQL connection variables, and injects `PGPASSWORD` from Secret Manager. The server applies database migrations before listening for requests.

   To enable an external AI provider in Cloud Run, create a separate Secret Manager secret, grant the runtime service account `roles/secretmanager.secretAccessor`, then attach it with `gcloud run services update gridironpulse --update-secrets=GEMINI_API_KEY=gridiron-gemini-api-key:latest --region us-central1` (or use `OPENAI_API_KEY`). Cloud Build updates the database-password mapping without removing this optional provider secret.

6. To allow a specific Google identity to invoke the private service and access it locally:

   ```sh
   gcloud run services add-iam-policy-binding gridironpulse --region us-central1 --member="user:YOUR_GOOGLE_ACCOUNT_EMAIL" --role=roles/run.invoker
   gcloud run services proxy gridironpulse --region us-central1 --port 8080
   ```

   Then visit [http://localhost:8080](http://localhost:8080). For automatic deployments on repository pushes, configure a Cloud Build trigger for this repository in Google Cloud and select `cloudbuild.yaml`; trigger configuration and live service details are project-side, not stored here.

## API reference

All routes are under `/api`. The MVP currently uses a seeded demo athlete; authentication and multi-user isolation are not implemented.

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Checks API/database connectivity. |
| `GET` | `/api/dashboard/trends` | Returns 14 daily readiness/workout points plus `avgReadiness7d`, workout/minute totals, and `topSoreArea` for the demo athlete. |
| `POST` | `/api/readiness` | Creates a readiness check-in. Body: `sleep_quality` and `fatigue_level` (1–10), `sore_muscles` (array), and `notes`. |
| `POST` | `/api/workouts` | Creates a workout. Body: `type` (`Lifting` or `Mobility/Rehab`), `duration_mins`, `intensity` (1–10), and `notes`. |
| `GET` | `/api/logs` | Returns readiness and workout history, each ordered newest first. |
| `PUT` | `/api/logs/:type/:id` | Updates an existing log; `:type` is `readiness` or `workout`. |
| `GET` | `/api/dashboard/trends` | Returns a chronological 14-day series and summary KPIs. Optional `userId` accepts `1` for the seeded demo athlete or a UUID. Empty periods return 14 zero-workout days and `null` readiness values. |
| `POST` | `/api/film-notes` | Creates a film note with opponent, session date/type (`Game` or `Practice`), general notes, and a `timestamps` array of `{ time, observation, correction }`. |
| `GET` | `/api/film-notes` | Lists notes ordered by session date descending. Optional `opponent` filters by opponent; optional `search` searches opponent and general notes. Both can be provided together. |
| `PUT` | `/api/film-notes/:id` | Updates a film note and its timestamped plays. |
| `DELETE` | `/api/film-notes/:id` | Deletes a film note. |
| `POST` | `/api/ai/recovery-coach` | Generates a football recovery plan from optional readiness overrides or the latest check-in and 7-day workout load. |
| `POST` | `/api/ai/film-summary` | Returns an executive summary, recorded opponent tendencies, timestamp takeaways, and practice focus areas. Body accepts `entryId` or `filmNoteId`, or inline `title`, `opponent`, `notes`, and `timestamps`. |

Example filtered request:

```text
GET /api/film-notes?opponent=Eagles&search=coverage
```

The recovery coach accepts optional `sleep_quality`, `fatigue_level`, `sore_muscles`, and `notes` fields. The film summarizer accepts a saved note ID or inline film details. Without `GEMINI_API_KEY` or `OPENAI_API_KEY`, both use deterministic local analysis and do not call an external provider. When a provider key is configured, the corresponding athlete check-in/workout context or film-session notes and timestamps are sent to that provider. Review the provider's privacy terms and avoid entering personally identifying information before enabling an external key. For local Docker Compose, put the key in your untracked `.env`; for Cloud Run, use Secret Manager as described above.

## AI Tool Usage

AI tools supported development, with people responsible for requirements, review, and acceptance:

- **Migration and CI scaffolding:** AI assistance drafted the transactional, idempotent PostgreSQL migration runner and GitHub Actions workflow; relevant behavior and commands were exercised locally, and CI is configured to repeat the checks on pushes and pull requests.
- **Analytics UI:** AI assistance scaffolded the responsive 14-day readiness and training-volume visualizations, KPI cards, and loading/error/empty states using the project's native SVG/CSS chart approach.
- **AI coaching and film analysis:** AI assistance scaffolded the structured Gemini/OpenAI recovery-coach and film-breakdown endpoints, request validation, and deterministic football-specific fallbacks for environments without provider credentials.
- **Component development:** AI assistance supported React page/component scaffolding, refactoring, styling, and documentation updates across Recovery & Workouts, Film Notebook, and Analytics.
- **Human verification checkpoints** included reviewing generated code and SQL against the requirements; running server tests, client lint/build, Docker builds, and API checks; starting the stack with Docker Compose; and checking migration startup behavior. API keys and athlete data were not committed.
- **Deployment checkpoint:** review Cloud Build substitutions, IAM permissions, Secret Manager usage, Cloud SQL connectivity, and private-by-default access in the target project before deploying. A successful local build or checked-in Cloud Build configuration alone does not establish that a live Cloud Run deployment is healthy.

AI output is treated as a draft: review code, commands, SQL changes, and security-sensitive configuration before merging or deploying.
