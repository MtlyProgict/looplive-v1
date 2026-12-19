import os, re, secrets, subprocess, threading
from pathlib import Path
from typing import Literal
import requests
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

app = FastAPI(title="LoopLive Worker", version="0.1.0")
TOKEN = os.environ.get("WORKER_TOKEN", "")
TMP = Path(os.environ.get("WORKER_TMP", "/tmp/looplive"))
TMP.mkdir(parents=True, exist_ok=True)
jobs: dict[str, dict] = {}
master_lock = threading.Lock()

class StartRequest(BaseModel):
    stream_id: str
    video_url: str
    rtmp_url: str
    stream_key: str
    resolution: Literal["1920x1080", "1280x720", "854x480"] = "1280x720"
    fps: int = Field(default=30, ge=25, le=60)
    bitrate: Literal["1500k", "2500k", "4000k", "6000k"] = "2500k"

class StopRequest(BaseModel):
    stream_id: str

def authorize(token: str | None):
    if not TOKEN or not token or not secrets.compare_digest(token, TOKEN):
        raise HTTPException(status_code=401, detail="Unauthorized worker request")

def safe_id(value: str) -> str:
    if not re.fullmatch(r"[a-fA-F0-9-]{20,40}", value):
        raise HTTPException(status_code=400, detail="Invalid stream id")
    return value

def run_stream(sid: str, body: StartRequest, job: dict):
    local_file = TMP / f"{sid}.mp4"
    try:
        # Download once so the signed R2 URL does not need to remain valid for the whole broadcast.
        with requests.get(body.video_url, stream=True, timeout=(15, 300)) as response:
            response.raise_for_status()
            with open(local_file, "wb") as output:
                for chunk in response.iter_content(chunk_size=1024*1024):
                    if job["cancel"].is_set():
                        return
                    if chunk:
                        output.write(chunk)
        if job["cancel"].is_set():
            return
        output_url = body.rtmp_url.rstrip("/") + "/" + body.stream_key
        width, height = body.resolution.split("x")
        command = [
            "ffmpeg", "-hide_banner", "-loglevel", "warning", "-re", "-stream_loop", "-1",
            "-i", str(local_file), "-vf", f"scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2,fps={body.fps}",
            "-c:v", "libx264", "-preset", "veryfast", "-b:v", body.bitrate, "-maxrate", body.bitrate,
            "-bufsize", str(int(body.bitrate[:-1]) * 2) + "k", "-pix_fmt", "yuv420p", "-g", str(body.fps*2),
            "-c:a", "aac", "-b:a", "128k", "-ar", "44100", "-f", "flv", output_url
        ]
        if job["cancel"].is_set():
            return
        # Never log the FFmpeg command: it contains the destination stream key.
        proc = subprocess.Popen(command, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        job["proc"] = proc
        job["status"] = "live"
        return_code = proc.wait()
        if job["cancel"].is_set():
            job["status"] = "stopped"
        else:
            job["status"] = "exited" if return_code == 0 else "failed"
            if return_code != 0:
                job["error"] = "FFmpeg exited with a non-zero status"
    except Exception as exc:
        if not job["cancel"].is_set():
            job["status"] = "failed"
            job["error"] = str(exc)[:300]
    finally:
        local_file.unlink(missing_ok=True)
        if job["cancel"].is_set():
            job["status"] = "stopped"

@app.get("/health")
def health():
    return {"ok": True, "active_processes": sum(j["status"] in ("starting", "live") for j in jobs.values())}

@app.post("/start")
def start(body: StartRequest, x_worker_token: str | None = Header(default=None)):
    authorize(x_worker_token)
    sid = safe_id(body.stream_id)
    if not body.rtmp_url.startswith(("rtmp://", "rtmps://")):
        raise HTTPException(status_code=400, detail="RTMP URL must start with rtmp:// or rtmps://")
    with master_lock:
        existing = jobs.get(sid)
        if existing and existing["status"] in ("starting", "live"):
            return {"stream_id": sid, "status": existing["status"]}
        job = {"status": "starting", "proc": None, "cancel": threading.Event(), "error": None}
        jobs[sid] = job
        thread = threading.Thread(target=run_stream, args=(sid, body, job), daemon=True)
        job["thread"] = thread
        thread.start()
    return {"stream_id": sid, "status": "starting"}

@app.post("/stop")
def stop(body: StopRequest, x_worker_token: str | None = Header(default=None)):
    authorize(x_worker_token)
    sid = safe_id(body.stream_id)
    job = jobs.get(sid)
    if not job:
        return {"stream_id": sid, "status": "stopped"}
    job["cancel"].set()
    proc = job.get("proc")
    if proc and proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=8)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)
    thread = job.get("thread")
    if thread and thread.is_alive():
        thread.join(timeout=2)
    job["status"] = "stopped"
    (TMP / f"{sid}.mp4").unlink(missing_ok=True)
    return {"stream_id": sid, "status": "stopped"}

@app.get("/status/{stream_id}")
def status(stream_id: str, x_worker_token: str | None = Header(default=None)):
    authorize(x_worker_token)
    sid = safe_id(stream_id)
    job = jobs.get(sid)
    if not job:
        return {"stream_id": sid, "status": "not_found"}
    result = {"stream_id": sid, "status": job["status"]}
    if job.get("error"):
        result["error"] = job["error"]
    return result
