from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel
import os
import uuid
import subprocess
import tempfile

from argostranslate import translate as argos_translate

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

BASE_DIR = os.path.dirname(__file__)
PIPER_MODELS_DIR = os.path.join(BASE_DIR, "models", "piper")


@app.get("/")
def read_root():
    return {"message": "Backend is running"}


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/voices")
def get_voices():
    male_model = os.path.join(PIPER_MODELS_DIR, "male.onnx")
    female_model = os.path.join(PIPER_MODELS_DIR, "female.onnx")

    files = []
    if os.path.exists(PIPER_MODELS_DIR):
        files = os.listdir(PIPER_MODELS_DIR)

    return {
        "male_exists": os.path.exists(male_model),
        "female_exists": os.path.exists(female_model),
        "files": files,
    }


class TranslationRequest(BaseModel):
    text: str
    source_lang: str = "vi"
    target_lang: str = "en"


class TTSRequest(BaseModel):
    text: str
    voice: str = "female"
    mode: str = "medium"
    target_lang: str = "en"


@app.post("/translate-text")
def translate_text(req: TranslationRequest):
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text must not be empty")

    try:
        translated = argos_translate.translate(
            text,
            req.source_lang,
            req.target_lang
        )
    except Exception as exc:
        raise HTTPException(
            status_code=500,
            detail=f"Translation failed: {str(exc)}"
        ) from exc

    return {"translation": translated}


def pick_voice_model(voice: str) -> str:
    male_model = os.path.join(PIPER_MODELS_DIR, "male.onnx")
    female_model = os.path.join(PIPER_MODELS_DIR, "female.onnx")

    if voice.lower().strip() == "male":
        if os.path.exists(male_model):
            return male_model
        raise HTTPException(status_code=500, detail="male.onnx not found")

    if os.path.exists(female_model):
        return female_model

    raise HTTPException(status_code=500, detail="female.onnx not found")


def mode_to_length_scale(mode: str) -> str:
    mode = mode.lower().strip()

    if mode == "fast":
        return "0.85"
    if mode == "low":
        return "1.15"

    return "1.0"


@app.post("/tts")
def tts(req: TTSRequest):
    text = req.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Text must not be empty")

    model_path = pick_voice_model(req.voice)
    output_wav = os.path.join(tempfile.gettempdir(), f"{uuid.uuid4().hex}.wav")
    length_scale = mode_to_length_scale(req.mode)

    cmd = [
        "piper",
        "--model",
        model_path,
        "--output_file",
        output_wav,
        "--length_scale",
        length_scale,
    ]

    try:
        proc = subprocess.run(
            cmd,
            input=text.encode("utf-8"),
            capture_output=True,
            check=False,
        )
    except FileNotFoundError as exc:
        raise HTTPException(
            status_code=500,
            detail="Piper binary not found. Make sure piper-tts is installed."
        ) from exc

    if proc.returncode != 0:
        stderr = proc.stderr.decode("utf-8", errors="ignore")
        raise HTTPException(
            status_code=500,
            detail=f"Piper synthesis failed: {stderr}"
        )

    return FileResponse(
        output_wav,
        media_type="audio/wav",
        filename="speech.wav"
    )