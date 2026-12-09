# DB Designer

A drawDB-style database designer built with Next.js, SQLite and an atomic component architecture.

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # unit tests
npm run build
```

Data is stored in `data/designs.db` (override with `DB_PATH`). **Your designs live only in that file** (plus its `-wal`/`-shm` side files):
don't delete the `data/` folder, and back it up if the designs matter. The dev server never resets it; restarting keeps your data. Requires Node 20+ (native `better-sqlite3`).

**Accounts.** Copy `.env.example` to `.env.local` and set `ADMIN_EMAIL` / `ADMIN_PASSWORD`: that is the super admin
(user id 0, not stored in the database), who owns every design made before accounts existed and manages users and
groups on `/admin`. Anyone else signs up on `/signup` (no email verification). Restart `next dev` after changing env files.

- `/login`, `/signup`, `/account` (change your password), `/admin` (super admin: users, passwords, groups), `/shared` (shared with me)
- `/files/<user id>/<folder>/<sub folder>/<design>` – a user's folder tree in the address; the last segment may be a design (opens the editor)
- `/` – redirects to your own files (or to the login page)
- (in the files view) list / create / edit / delete / import designs
- `/designs/[id]` – ER editor. *File* → export SQL / JSON, import; *View* → full / logical; *Settings* → corner radius etc.

Docs: [JSON protocol (for people and AI)](docs/JSON_PROTOCOL.md) · [requirements](docs/REQUIREMENTS.md) · [architecture](docs/ARCHITECTURE.md) · [SQL comment protocol](docs/SQL_COMMENT_PROTOCOL.md)
