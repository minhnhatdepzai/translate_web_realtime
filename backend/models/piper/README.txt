This directory should contain your Piper voice models.

Piper voice models are distributed as pairs of files:

* ``<voice>.onnx`` – The neural network that generates speech.
* ``<voice>.onnx.json`` – The configuration for the model (phoneme
  mapping, sample rate, etc.).

To get started quickly, download a small English voice from the Piper
repository (for example ``en_US-lessac-medium``) and place both the
``.onnx`` and ``.onnx.json`` files in this folder. The backend will
automatically pick the first ``.onnx`` file it finds when processing
TTS requests.

Example::

    backend/models/piper/en_US-lessac-medium.onnx
    backend/models/piper/en_US-lessac-medium.onnx.json

Without any voice models, the `/tts` endpoint will return an error.