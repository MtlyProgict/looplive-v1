---
title: LoopLive Streaming Worker
emoji: 📡
colorFrom: purple
colorTo: blue
sdk: docker
app_port: 7860
---

# LoopLive FFmpeg worker

Private Hugging Face Docker Space recommended. Set `WORKER_TOKEN` as a Space secret.

Free Spaces may sleep and are not suitable for guaranteed 24/7 streams. HF Spaces currently restrict outbound network requests to ports 80, 443 and 8080; standard RTMP on 1935 may fail. Test RTMPS on 443 with your destination before relying on this worker.
