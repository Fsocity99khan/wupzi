# Wupzi

QR-based document collection and print management SaaS for Xerox and printing shops.

## Stack
- Frontend: React + Vite + TypeScript
- Backend: Node.js + Express + TypeScript
- Database: MongoDB Atlas
- File storage: Cloudflare R2 (to be integrated)
- Hosting: Render
- Source control: GitHub

## Local setup
1. Install Node.js 20 or newer.
2. Create a MongoDB Atlas cluster and database user.
3. Copy `server/.env.example` to `server/.env` and fill in values.
4. Run `cd server && npm install && npm run dev`.
5. In another terminal run `cd client && npm install && npm run dev`.

Never commit `.env` files or customer documents.
