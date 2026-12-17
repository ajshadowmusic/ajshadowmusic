# AJ Shadow Music

Artist homepage and contact API. Run with Node 22.17 or later in the 22.x series.

## Local
Run `npm run dev` and open http://127.0.0.1:4173. The local server uses SQLite. Run `npm run build` then `npm test` to check the selected release, audio files and in-memory contacts. No provider keys are required for tests. For PostgreSQL install dependencies with `npm install`.

## Deployment
Import this repo as ajshadowmusic on Vercel. The build publishes only dist. Use Render's Blueprint with render.yaml or a Node web service named ajshadowmusic, build with npm install --omit=dev and start with node server.mjs. Check /health. Supply values in the hosting dashboards. Never commit credentials.

| Where | Variable | Purpose |
| --- | --- | --- |
| Vercel | PUBLIC_API_URL | Render HTTPS origin, no trailing slash. Rebuild after changing. |
| Render | FRONTEND_ORIGIN | Exact Vercel HTTPS origin without trailing slash |
| Render | DATABASE_URL | Persistent PostgreSQL connection string, preferably internal. Tables created on start. |
| Render | OWNER_EMAIL | Recipient of contact alerts |
| Render | AGENTMAIL_API_KEY, AGENTMAIL_INBOX_ID | Primary sender credentials |
| Render | BREVO_API_KEY, BREVO_FROM | Alternative transactional sender if AgentMail is unset. Use a verified sender. |

Without a database on Render, contact returns 503. Messages are saved first. A null read_at marks an unread message. A null notified_at means notification was not confirmed. Check those manually until retry tooling exists. No public inbox route. No automatic marketing enrollment. Configure consent separately before enabling Brevo campaigns.

## Content
Cloudinary hosts the nine initial assets in the ajshadowmusic folder. cloudinary.json maps the original local filenames to versioned delivery URLs. The build supplies the same mapping for both bundled content and the Render API. The browser falls back to bundled files on delivery errors. When replacing a bundled asset, update the corresponding mapping or remove that entry and rebuild. No API keys belong in this file.

AgentMail notifications use the inbox address as AGENTMAIL_INBOX_ID and an API key from the same organization on Render. Set OWNER_EMAIL to the address that receives inquiries. Reply-To points to the visitor. The tests intercept email requests locally and do not contact AgentMail. For production verification, confirm one real inquiry arrives and its notified_at is populated.

Replace sample tracks, placeholder releases, experience examples and generated visuals before promoting. Demo WAVs can be regenerated with node demo.mjs. build.mjs copies root media into dist/media. Use full Cloudinary HTTPS delivery URLs for hosted assets including audio, or media/filename for bundled media. No Cloudinary secret is needed for delivery.

content.json is the public fallback and data contract. Publish only public material here. Use stable IDs. Hero suggestions reference song IDs. Supply audio with duration in seconds for local playback. For provider playback omit audio and provide stream with an open.spotify.com/track/... or soundcloud.com URL. Other HTTPS services open externally. Playback depends on provider permissions. Set enabled false to hide a track. Albums support background, optional video, trailer HTTPS link and tracks. Change activeAlbum to switch releases. Experience supports optional logo, image, type, title and enabled. autoSwap controls rotation.

GET /api/content reads the published JSONB document in portfolio (id 'published') before falling back to the bundled data. A cold API may show the static fallback after 1.8 seconds. Keep the fallback up to date. POST /api/contact accepts name, email, message and type (Hire, Collab or Other). Run a live test after configuring providers.

## Next phase
Authenticated admin sidebar for Hero, Upcoming, Categories, Songs, Experiences and Contacts. Add renameable albums with a single active selection, song CRUD and disabling, category edits, cloud uploads and streaming metadata import, label logos and achievements, unread badge and mark-as-read. Keep a Website Editor button as a placeholder. Individual text, media, cards, inputs and controls are separate DOM elements with data-element keys. Preserve IDs for future positioning and resize controls. Add signed Cloudinary uploads server-side and keep credentials off the frontend.
