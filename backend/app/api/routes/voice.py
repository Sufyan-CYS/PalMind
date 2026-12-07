"""Voice in both directions + local AI status - all served by this machine, no internet."""
from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response

from app.auth.dependencies import get_current_user
from app.models import User
from app.services import llm_service, voice_service

router = APIRouter(prefix="/api", tags=["Voice & Local AI"])

MAX_AUDIO_BYTES = 5 * 1024 * 1024  # ~ 1 minute of compressed speech
MAX_TTS_CHARS = 600


@router.get("/voice/status", summary="Which voice features are installed on this server?")
def voice_status():
    return voice_service.status()


@router.get("/ai/status", summary="Local AI components (language model, speech in/out)")
def ai_status():
    v = voice_service.status()
    llm = llm_service.status()
    return {"llm": llm_service.available(), "llm_model": llm["model"], "stt": v["available"], "stt_model": v["model"],
            "tts": v["tts_available"], "tts_voices": v["tts_voices"]}


@router.get("/voice/speak", summary="Read text aloud (online Palestinian narrator if configured, else local Piper)",
            responses={200: {"content": {"audio/mpeg": {}, "audio/wav": {}}}})
async def speak(text: str = Query(..., min_length=1, max_length=MAX_TTS_CHARS),
                lang: str | None = Query(None, pattern="^(ar|en)$")):
    # Public on purpose: the login screen reads buttons aloud before anyone is signed in.
    try:
        audio, media_type = await run_in_threadpool(voice_service.synthesize_any, text, lang)
    except voice_service.VoiceUnavailable as e:
        raise HTTPException(503, str(e))
    except ValueError:
        raise HTTPException(422, "Nothing to say")
    return Response(audio, media_type=media_type, headers={"Cache-Control": "public, max-age=86400"})


@router.post("/voice/transcribe", summary="Turn a short recording into text (offline Whisper model)")
async def transcribe(
    audio: UploadFile = File(..., description="Recorded audio (webm/ogg/wav)"),
    language: str = Query("ar", pattern="^(ar|en)$"),
    _: User = Depends(get_current_user),
):
    if audio.content_type and not audio.content_type.startswith(("audio/", "video/webm", "application/octet-stream")):
        raise HTTPException(422, "Audio file expected")
    data = await audio.read(MAX_AUDIO_BYTES + 1)
    if len(data) > MAX_AUDIO_BYTES:
        raise HTTPException(413, "Recording too long")
    if not data:
        raise HTTPException(422, "Empty recording")
    try:
        text = await run_in_threadpool(voice_service.transcribe, data, language)
    except voice_service.VoiceUnavailable as e:
        raise HTTPException(503, str(e))
    except Exception:  # undecodable audio etc.
        raise HTTPException(422, "Could not understand the recording")
    return {"text": text, "language": language}
