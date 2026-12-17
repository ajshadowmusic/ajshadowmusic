# AJ Shadow Music

Artist homepage and contact API. Run with Node 22.17 or later in the 22.x series.

## Local
Run `npm run dev` and open http://127.0.0.1:4173. The local server uses SQLite. Run `npm run build` then `npm test` to check the selected release, audio files and in-memory contacts. No provider keys are required for tests. For PostgreSQL install dependencies with `npm install`.

## Deployment
Vercel builds the frontend into dist. The ajshadowmusic Docker web service on Render builds the root Dockerfile from main. Its health endpoint is https://ajshadowmusic-6s1p.onrender.com/health. An OK response verifies the server is listening, even when the database and admin credentials are absent. Supply values in the hosting dashboards. Never commit credentials.

| Where | Variable | Purpose |
| --- | --- | --- |
| Vercel | PUBLIC_API_URL | Render HTTPS origin, no trailing slash. Rebuild after changing. |
| Render | FRONTEND_ORIGIN | Exact Vercel HTTPS origin without trailing slash |
| Render | DATABASE_URL | Persistent PostgreSQL connection string, preferably internal. Tables created on start. |
| Render | ADMIN_TOKEN | Private, randomly generated sign-in key. Use at least 32 random bytes encoded as hex. |
| Render | CLOUDINARY_CLOUD_NAME | dwx9tdujh |
| Render | CLOUDINARY_API_KEY | Cloudinary product environment key |
| Render | CLOUDINARY_API_SECRET | Matching Cloudinary secret, backend only |
| Render | OWNER_EMAIL | Recipient of contact alerts |
| Render | AGENTMAIL_API_KEY, AGENTMAIL_INBOX_ID | Primary sender credentials |
| Render | BREVO_API_KEY, BREVO_FROM | Alternative transactional sender if AgentMail is unset. Use a verified sender. |

Without a database on Render, contact returns 503. Messages are saved first. A null read_at marks an unread message. A null notified_at means notification was not confirmed. Check those manually until retry tooling exists. No public inbox route. No automatic marketing enrollment. Configure consent separately before enabling Brevo campaigns.

## Content
Cloudinary hosts the nine initial assets in the ajshadowmusic folder. cloudinary.json maps the original local filenames to versioned delivery URLs. The build supplies the same mapping for both bundled content and the Render API. The browser falls back to bundled files on delivery errors. When replacing a bundled asset, update the corresponding mapping or remove that entry and rebuild. No API keys belong in this file.

AgentMail notifications use the inbox address as AGENTMAIL_INBOX_ID and an API key from the same organization on Render. Set OWNER_EMAIL to the address that receives inquiries. Reply-To points to the visitor. The tests intercept email requests locally and do not contact AgentMail. For production verification, confirm one real inquiry arrives and its notified_at is populated.

Replace sample tracks, placeholder releases, experience examples and generated visuals before promoting. Demo WAVs can be regenerated with node demo.mjs. build.mjs copies root media into dist/media. Use full Cloudinary HTTPS delivery URLs for hosted assets including audio, or media/filename for bundled media. No Cloudinary secret is needed for delivery.

content.json is the public fallback and data contract. Publish only public material here. Use stable IDs. Hero suggestions reference song IDs. Supply audio with duration in seconds for local playback. For provider playback omit audio and provide stream with an open.spotify.com/track/... or soundcloud.com URL. Other HTTPS services open externally. Playback depends on provider permissions. Set enabled false to hide a track. Albums support background, optional video, trailer HTTPS link and tracks. Change activeAlbum to switch releases. Experience supports optional logo, image, type, title and enabled. autoSwap controls rotation.

GET /api/content reads the current studio_state row, filters inactive albums and disabled projects and cards, and omits the media registry. On its first startup the server migrates from the legacy portfolio row or seeds from content.json. Subsequent edits use the studio. POST /api/contact accepts name, email, message and type (Hire, Collab or Other). The inbox works without email credentials.

## Artist Studio
Open /admin. Explore demo uses sample data and in-tab previews only. For live editing deploy the Node service and PostgreSQL, set the Render variables above, then set PUBLIC_API_URL in Vercel and redeploy. The current frontend origin is https://ajshadowmusic-six.vercel.app. Keep keys off Vercel and out of the repository. Admin sessions last one hour in memory. Use a single Render instance. Sign in again after restarts. To revoke all sessions, rotate ADMIN_TOKEN and restart.

Save each item to the draft, preview it, then publish. Drafts are lost on refresh. Publication uses optimistic revision checks. The Contacts inbox refreshes every 30 seconds and mark-as-read applies immediately. The Website Editor is reserved for later. For Spotify, SoundCloud and YouTube, Import details requests public metadata where available. Stream links and external thumbnails remain provider-owned. Upload a cover to manage it in Cloudinary.

### Media lifecycle
The server signs uploads to ajshadowmusic/identity, albums, songs, cover-art or experience. File replacements receive new random public IDs. Both published and hidden items protect their media, including shared covers. The server queues deletion only after publication removes the final reference to a registered asset. Deletion includes CDN invalidation and retries every five minutes while running. Unpublished uploads expire after 24 hours. External links are never deleted. A reference to a bundled demo file still exists in the repository and static demo even after its Cloudinary copy is removed. Do not use production Cloudinary credentials in local development against the seeded database.
