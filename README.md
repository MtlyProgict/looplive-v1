# LoopLive V1 starter

Prerecorded-video RTMP streamer. Next.js frontend/API on Vercel, Supabase Auth + Postgres, Cloudflare R2, and a FastAPI + FFmpeg worker packaged for Hugging Face Docker Spaces.

## Requirements
- Node.js 20+
- Python 3.11+ (only needed to run worker locally)
- Supabase project
- Cloudflare R2 bucket and S3 API credentials
- Hugging Face Docker Space (or local Docker worker for development)

## 1. Install frontend

```bash
npm install
cp .env.example .env.local
npm run dev
```

Fill `.env.local` before using the app. Open http://localhost:3000.

## 2. Configure Supabase

1. Create a Supabase project.
2. Open SQL Editor and run `supabase/schema.sql`.
3. Copy Project URL, publishable/anon key, and service role key into `.env.local`.
4. Enable Email auth. For quick local testing, configure email confirmation according to your preference.

The starter uses cookie-based Supabase sessions and RLS. The service role key is not used by the browser and must never have a `NEXT_PUBLIC_` prefix.

## 3. Configure Cloudflare R2

1. Create a private bucket named `looplive-videos` (or change `R2_BUCKET`).
2. Create an R2 API token with Object Read & Write for that bucket.
3. Add account ID, access key, secret, bucket and endpoint to `.env.local`.
4. Browser uploads use short-lived presigned PUT URLs; the bucket does not need to be public.

## 4. Configure the worker

For local worker testing:

```bash
cd worker
pip install -r requirements.txt
export WORKER_TOKEN='a-long-random-secret'
uvicorn main:app --host 0.0.0.0 --port 7860
```

Set `STREAM_WORKER_URL=http://localhost:7860` and the same `STREAM_WORKER_TOKEN` in frontend `.env.local`.

For Hugging Face:
1. Create a **Docker Space** and upload the contents of `worker/` as its repository root.
2. Add Space secret `WORKER_TOKEN` with a long random value.
3. Set `STREAM_WORKER_URL` and `STREAM_WORKER_TOKEN` in Vercel/local environment.
4. Use a public Docker Space for this starter; all stream-control endpoints require the shared `WORKER_TOKEN`. Do not expose or commit that token.

## 5. Required environment variables

See `.env.example`. Generate the encryption key with:

```bash
openssl rand -hex 32
```

Use a different long random value for `STREAM_WORKER_TOKEN`.

## 6. Deploy frontend to Vercel

Push this repository to GitHub, import it into Vercel, add the environment variables from `.env.example`, and deploy. Do not add `SUPABASE_SERVICE_ROLE_KEY`, R2 credentials, encryption secret, or worker token to any `NEXT_PUBLIC_` variable.

## V1 constraints and known hardening work

- Hugging Face free Spaces can sleep; they are not a reliable always-on streaming host. HF Space networking permits outbound ports 80, 443 and 8080; standard RTMP port 1935 may be blocked. Prefer RTMPS on 443 if the destination supports it, and test with your actual platform.
- The worker downloads the video to temporary local disk before starting FFmpeg. The signed R2 URL is used only for that download, not for the full stream duration.
- This initial worker is a single-container process manager. Multiple user streams may compete for CPU/RAM. Enforce a practical global concurrency limit before public launch.
- Add request rate limits, upload quota checks, file probing with ffprobe, robust FFmpeg stderr capture, worker-to-database heartbeats, retry/recovery, and periodic cleanup before production.
- The RTMP URL is stored as plaintext; the stream key is encrypted using AES-256-GCM. Restrict direct table access to destination secrets and never return encrypted fields to clients.
- Do not expose worker endpoints publicly without authentication. Rotate secrets if they are ever committed or shared.
