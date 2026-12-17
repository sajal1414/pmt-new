# Hazdemy: local React + Node.js project

The Hazdemy learning-services app as a real project you run on your own computer:

- **client/**: React 18 app built with Vite (pages, components, styling)
- **server/**: Node.js + Express REST API that stores data in a JSON file and imports Excel/CSV

---

## 1. Install the tools (one time)

| Tool | Why | Get it |
|---|---|---|
| **Node.js 20 LTS or newer** (includes npm) | Runs the server and builds the React app | https://nodejs.org → "LTS" installer |
| **VS Code** (recommended) | Editor with a built-in terminal | https://code.visualstudio.com |
| Git (optional) | Version control | https://git-scm.com |

Check Node is installed. Open a terminal (Windows: **PowerShell**, Mac: **Terminal**) and run:

```bash
node -v    # should print v20.x or higher
npm -v
```

## 2. Open the project

1. Unzip `nfolks-atlas.zip` somewhere easy, for example `C:\Projects\nfolks-atlas` or `~/Projects/nfolks-atlas`.
2. In VS Code: **File → Open Folder…** and pick that folder.
3. Open the terminal in VS Code: **Terminal → New Terminal**.

## 3. Install dependencies (one time)

From the project folder (the one with this README):

```bash
npm run setup
```

This installs packages for the root, `server/` and `client/`. It takes a minute or two.

## 4. Run it in development

```bash
npm run dev
```

This starts two processes side by side:

- **api**: the Node server on http://localhost:4000
- **web**: the React dev server on http://localhost:5173

Open **http://localhost:5173** in your browser. Edits you make to files in `client/src` show up instantly; edits to `server/src` restart the API automatically.

Stop everything with **Ctrl + C** in the terminal.

**Signing in:** the first time, sign in as `admin@hazdemy.example` with password `atlas-admin` (set `ATLAS_ADMIN_PASSWORD` to change that default). You'll be asked to choose your own password straight away. Users an admin creates sign in with their temporary password and set their own the same way. Only admins see the **Users** page and **Reset sample data**. Sessions last 12 hours and are signed with a key stored in `server/data/session.key`.

## 5. Load your real data

1. Go to **Courses → Bulk import**.
2. Choose your Excel file (for example `Hazdemy_Learning_Services_Course_Inventory.xlsx`).
3. Tick **Replace all existing courses with this file** to swap the sample courses for your inventory.
4. Click **Replace with … courses**.

Workbooks can also contain a **Lessons** sheet (Course Code, Order, Lesson Title, Timeline (mins), Video Link, Attachment, Article). Use **Download .xlsx** in the import dialog to get a sample with both sheets.

Import instructors the same way from **Instructors → Bulk import** (needs Name and Email columns).

All data is saved to `server/data/atlas.json`. Back that file up to keep a copy; delete it (or run `npm run reset-data`) to start again with no data (only the admin account). Set `ATLAS_SAMPLE_DATA=1` in `server/.env` first to get example courses and learners instead.

**Going live:** see [docs/PRODUCTION.md](docs/PRODUCTION.md) for the database, settings and Docker setup.

## 6. Run it like production (one server)

```bash
npm run build   # builds the React app into client/dist
npm start       # serves the app and the API together
```

Open **http://localhost:4000**. Others on your network can reach it at `http://<your-computer-ip>:4000`.

## 7. Update the live site

Pushing to GitHub does **not** update the live site: there is no automatic deploy. After pushing to `main`, sign in to the
production server and rebuild the container there:

```bash
cd <the Atlas folder on the server>
git pull origin main
docker compose -f docker-compose-prod.yaml up -d --build
```

The rebuild takes a few minutes. Data is in the PostgreSQL database (and the `atlas_data` volume), so it is kept.
Check the update: open the site, press **Ctrl + F5**, and look for the change.

**HTTPS is needed for the live classroom.** Browsers only allow the camera, microphone and screen sharing on `https://`
(or `http://localhost`). Put Caddy, nginx or an AWS load balancer with a certificate in front of the container.

---

## Who signs in where

| Role | Area | What they do |
|---|---|---|
| Admin | `/` | Everything: courses, instructors, users, schedule, settings |
| Instructor | `/teach` | Their courses, batches, learners, messages, reviews |
| Manager | `/manage` | The learners an admin put on their team: progress, the lesson each is on, live classes, certificates, CSV export, enrolling them |
| Learner | `/learn` | Their courses, live classes, certificates |

Admins create a manager in **Users** (choose the Manager role), then edit them to tick the learners on their team.
A learner has at most one manager.

**Live classroom** (`/classroom/<course>/<batch>`): video, chat, screen sharing and recording run in the browser; the
server only passes connection messages between the people in the class. Calls are peer to peer, so keep a class to
about 8 to 10 people with cameras on (16 at most). On strict office or mobile networks some people need a TURN relay:
run one (for example coturn) and set `ATLAS_ICE_SERVERS` (format in `server/src/meet.js`).

---

## Project structure

```
nfolks-atlas/
├─ package.json            root scripts: setup, dev, build, start, production, reset-data
├─ Dockerfile              production image (website + API in one container)
├─ server/
│  ├─ src/index.js         Express app and all API routes
│  ├─ src/db.js            JSON-file storage (load / save / reset)
│  ├─ src/importer.js      Excel/CSV parsing, column matching, validation, sample workbooks
│  ├─ src/constants.js     Statuses, field lists, helpers
│  ├─ src/seed.js          Starting data: empty, or example data with ATLAS_SAMPLE_DATA=1
│  ├─ src/learn.js         Learner area API (/api/learn)
│  ├─ src/teach.js         Instructor area API
│  ├─ src/manage.js        Manager area API (/api/manage) and admin team picking
│  ├─ src/meet.js          Live classroom signalling (/api/meet)
│  └─ data/atlas.json      Your data (created on first run)
└─ client/
   ├─ index.html
   ├─ vite.config.js       Dev server + /api proxy to :4000
   └─ src/
      ├─ main.jsx          Routes
      ├─ api.js            fetch wrapper
      ├─ styles.css        Soft glass gradient theme (light + dark)
      ├─ lib/              constants, data + toast providers
      ├─ components/       Layout (sidebar), Icon, Dialog, Field, DataTable, ImportDialog, TrainingCalendar
      ├─ pages/            Home, Courses, CourseDetail, Instructors, Users, Classroom
      ├─ learn/ teach/ manage/   the learner, instructor and manager areas
      └─ lib/meet.js, recorder.js, background.js   classroom video, recording and backgrounds
```

## API reference

| Method | Path | What it does |
|---|---|---|
| GET | `/api/courses` | All courses |
| POST | `/api/courses` | Create a course (`name`, `code` required) |
| GET / PUT / DELETE | `/api/courses/:id` | Read, update (any fields, including `lessons` and `instructors`), delete |
| GET / POST | `/api/instructors` | List / create (`name`, `email` required) |
| PUT / DELETE | `/api/instructors/:id` | Update / delete (also unlinks from courses) |
| GET / POST | `/api/users` | List / create (`email`, `password` ≥ 8 chars; stored as a scrypt hash) |
| PUT / DELETE | `/api/users/:id` | Update role and instructor profile / delete (the last admin is protected) |
| POST | `/api/import/courses` · `/api/import/instructors` | Multipart upload `file` (+ `replace`, `sheet`). Without `commit=true` it returns a preview; with it, it saves |
| GET | `/api/import/sample/:kind` | Sample .xlsx |
| GET | `/api/activity` · POST `/api/activity/read` | Notifications |
| POST | `/api/admin/reset-data` | Erase all data (admin accounts kept), after a backup |
| GET / PUT | `/api/users/:id/team` | A manager's team (learner ids) / set it (admins) |
| GET | `/api/manage/team` · `/api/manage/learners/:id` | Managers: the team with progress / one learner in detail |
| POST | `/api/manage/enrol` | Managers: enrol team members (`learners`, `courseId`, optional `batchId`, `deadline`) |
| GET | `/api/manage/export.csv` | Managers: the team's progress as a spreadsheet |
| GET | `/api/meet/:courseId/:batchId` (+ `/events`, POST `/signal` `/state` `/chat` `/host`) | Live classroom |

Validation errors come back as `422 { error, fields: { fieldName: message } }`, which the forms show under each field.

## Common problems

- **`npm` is not recognized**: Node isn't installed, or the terminal was open before you installed it. Close and reopen the terminal.
- **Port 4000 or 5173 already in use**: another app uses it. Stop it, or run the API on another port with `PORT=4001 npm --prefix server run dev` (Windows PowerShell: `$env:PORT=4001; npm --prefix server run dev`) and change the proxy in `client/vite.config.js` to match.
- **"Can’t reach the Hazdemy server"** banner in the app: the API isn't running. Use `npm run dev`, not just the client.
- **PowerShell blocks scripts** (`running scripts is disabled`): run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once, then retry.

## Security note on the Excel library

The project uses `xlsx` 0.18.5 from npm, the last version SheetJS published there. `npm audit` reports known issues in it for untrusted files. For a tool only your team uploads to, that's usually acceptable. To use the patched release, run this inside `server/`:

```bash
npm install https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz
```

## Suggested next steps

1. **HTTPS on the live site**, so the live classroom works there (see section 7).
2. **Automatic deploys**: a GitHub Action that runs the commands in section 7 on the server after each push to `main`.
3. **Keep secrets out of Git**: put the production settings in an env file on the server (not committed) and point
   `docker-compose-prod.yaml` at it with `env_file:`.
4. **A TURN relay** for the live classroom, for learners on strict office networks.
