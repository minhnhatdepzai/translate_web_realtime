"""
Simple test script to ensure faster-whisper loads correctly on your
machine. Run this script after installing the dependencies to verify
that the Whisper model can be loaded on CPU.

Usage::

    python test_faster_whisper.py

You should see ``Model loaded successfully`` printed to the console.
"""

from faster_whisper import WhisperModel


def main() -> None:
    model = WhisperModel("tiny", device="cpu", compute_type="int8")
    print("Model loaded successfully")


if __name__ == "__main__":
    main()