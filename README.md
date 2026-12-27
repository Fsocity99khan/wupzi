# Wupzi

QR-based document upload and print management for Xerox and printing shops.

## Try the screens (no database)

    cd client && npm ci && npm run build
    cd ../server && npm ci && npm run demo

Open http://localhost:4000. Admin: `admin@demo.in` / `demo-admin-pass`.
Register a shop, then open the shop's QR link. Data is lost on exit.

## Develop (needs MongoDB)

    cp .env.example server/.env      # set MONGO_URI, ADMIN_EMAIL, ADMIN_PASSWORD
    cd server && npm ci && npm run dev
    cd client && npm ci && npm run dev     # http://localhost:5173

## Deploy (one server with Docker)

Point your domain at the server, then:

    cp .env.example .env             # set DOMAIN, ADMIN_*, SMTP_URL, storage
    docker compose up -d --build

ClamAV needs about 3 GB of RAM and a few minutes to load on first start; uploads are refused until it is ready.
Back up the `db` volume.

## Test

    cd server && npm test

Tests use an in-memory stand-in for MongoDB (`test/memdb.ts`).

## Not yet verified

- Running against a real MongoDB, ClamAV, R2/S3 or SMTP server
- The Docker build and compose file
- Printing on a physical printer, and on tablets or phones
- Real Android and iPhone devices

## Choices that differ from the PRD

| Topic | What is built |
|---|---|
| Retention | Files deleted 24 h after completion or cancellation, 7 days at most |
| New vs Pending | New becomes Pending when the owner opens the order |
| DOC/DOCX | Download only; no preview |
| Pricing | Free by default (`FREE_MODE`). Paid plans are recorded by hand if turned on |
| Signed links | Downloads go through the API with a login and ownership check |
| Malware scan | Runs during upload, not as a background job |
| Sessions | Server-side sessions in an HttpOnly cookie |
| Staff accounts | Deferred |

## Before launch

- Add the official logo (`client/src/ui.tsx`, and the QR poster in `server/src/routes/owner.ts`)
- Have a lawyer review the consent notice and write a full privacy policy
- The QR poster font prints Latin letters only, so enter shop names in English

## Free hosting

See [DEPLOY-FREE.md](DEPLOY-FREE.md).
