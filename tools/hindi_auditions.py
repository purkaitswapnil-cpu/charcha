"""Generate three blind, level-matched readings on an unbilled Gemini project only."""
import base64
import json
import os
from pathlib import Path
import subprocess
import tempfile
import urllib.request
import urllib.error

BRIGHT = ('Zephyr', 'Leda', 'Erinome')
VOICES = ('Sulafat', 'Achernar', 'Aoede') + BRIGHT
DEFAULT_VOICE = 'Leda'
LEDA_MIX = ('highpass=f=85,equalizer=f=300:t=q:w=1:g=-2,highshelf=f=5550:g=-4,'
            'loudnorm=I=-16:TP=-2:LRA=7,aresample=44100')
DIRECTION = ('Bright, clear young adult female voice. Natural urban Indian Hindi, lively high speaking register. '
             'Tell a funny wedding secret to your closest friend. Crisp consonants, quick clean attacks, no breathiness or whisper. '
             'Keep a smile in the voice and pause briefly before the punchline. Not an ad read.')
COPY = 'मेरी बेस्ट फ्रेंड की हल्दी थी। उसकी बस एक शर्त थी। फूल मत देना। मैंने फूल ही दिए। वो भी पीले! गुलदस्ते में नहीं… ईयररिंग्स में।'


def speak(text, voice, output):
    if os.getenv('GEMINI_UNBILLED_CONFIRMED') != 'yes' or not os.getenv('GEMINI_API_KEY'):
        raise RuntimeError('Requires a confirmed unbilled Gemini project')
    if voice not in VOICES or not 1 <= len(text) <= 400:
        raise ValueError('Unsupported audition voice or copy length')
    body = {
        'contents': [{'role':'user', 'parts':[{'text':text, 'speech_metadata':{
            'style':DIRECTION if voice in BRIGHT else 'Conversational Hindi, warm close-mic aside to a best friend. A teasing smile, a beat before the punchline. No announcer cadence.'}}]}],
        'generationConfig': {
            'responseModalities':['AUDIO'],
            'responseFormat': {'audio': {'mimeType':'AUDIO_WAV', 'sampleRate':24000}},
            'speechConfig': {'voiceConfig': {'voice':voice}},
        },
    }
    request = urllib.request.Request(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash-tts:generateContent',
        data=json.dumps(body).encode(), headers={'Content-Type':'application/json','x-goog-api-key':os.environ['GEMINI_API_KEY']})
    try:
        with urllib.request.urlopen(request, timeout=75) as res:
            parts = json.load(res)['candidates'][0]['content']['parts']
    except urllib.error.HTTPError as error:
        raise RuntimeError(f'Speech paused: Gemini HTTP {error.code}; no fallback') from None
    data = base64.b64decode(next(p['inlineData']['data'] for p in parts if 'inlineData' in p))
    if not data.startswith(b'RIFF') or data[8:12] != b'WAVE':
        raise RuntimeError('Speech paused: expected WAV')
    output.write_bytes(data)


def audition(folder):
    folder = Path(folder)
    folder.mkdir(exist_ok=True, parents=True)
    for label, voice in zip('DEF', BRIGHT):
        output = folder / f'haldi-voice-{label}.mp3'
        if output.exists():
            continue
        with tempfile.TemporaryDirectory() as td:
            raw = Path(td) / 'take.wav'
            speak(COPY, voice, raw)
            subprocess.run(['ffmpeg','-v','error','-i',str(raw),'-af','loudnorm=I=-16:TP=-2:LRA=7','-ar','44100','-b:a','160k',str(output)],check=True)


if __name__ == '__main__':
    import sys
    audition(sys.argv[1])
