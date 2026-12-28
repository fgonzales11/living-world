"""The short lines people say in the street (manners.js BARKS): models/people/voices.bin, small mp3 files one after another, and voices.json, which says where each is.

They are spoken by a speech model, Kokoro-82M (Apache 2.0, https://huggingface.co/hexgrad/Kokoro-82M), not by recorded people. Needs ffmpeg and
    pip install kokoro-onnx numpy
and, from https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0, kokoro-v1.0.int8.onnx and voices-v1.0.bin in the folder given.
    python make-voices.py <folder with the model> <web/street/models/people>
"""
import json, subprocess, sys
import numpy as np
from kokoro_onnx import Kokoro

VOICES = {'f': ['af_heart', 'af_sarah', 'af_nova'], 'm': ['am_michael', 'am_fenrir', 'am_puck']}
LINES = {
    'excuse': ('Excuse me.', 1.0), 'sorry': ('Oh, sorry!', 1.05), 'hey': ('Hey!', 1.0), 'watch': ('Watch where you\'re going!', 1.15), 'oops': ('Oops!', 1.0),
    'hi': ('Hi there.', 1.0), 'hello': ('Hello.', 1.0), 'morning': ('Good morning.', 1.05), 'howdy': ('Hey, how\'s it going?', 1.1),
    'whoa': ('Whoa!', 1.0), 'oh': ('Oh!', 1.0), 'careful': ('Careful!', 1.05), 'jeez': ('Jeez!', 1.0),
    'run': ('Run!', 1.05), 'look-out': ('Look out!', 1.15), 'getaway': ('Get out of the way!', 1.2),
    'whatsthat': ('What is that?', 1.0), 'stayback': ('Stay back from that wire!', 1.1), 'seethat': ('Do you see that?', 1.05), 'hm': ('Hm?', 1.0),
}


def main(model, out):
    k = Kokoro(f'{model}/kokoro-v1.0.int8.onnx', f'{model}/voices-v1.0.bin'); data, clips, at = [], [], 0
    for sex, voices in VOICES.items():
        for n, voice in enumerate(voices):
            for name, (text, speed) in LINES.items():
                a, rate = k.create(text, voice=voice, speed=speed); a = np.asarray(a, dtype=np.float32).reshape(-1)
                loud = np.flatnonzero(np.abs(a) > 0.01 * np.abs(a).max()); a = a[max(0, loud[0] - 240):loud[-1] + 1400].copy(); a *= 0.12 / np.sqrt(np.mean(a * a)); a = np.clip(a, -0.98, 0.98); a[-1000:] *= np.linspace(1, 0, 1000)
                mp3 = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(rate), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '40k', '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', '-'], input=a.tobytes(), stdout=subprocess.PIPE, check=True).stdout
                clips.append({'line': name, 'sex': sex, 'voice': n, 'at': at, 'size': len(mp3), 'seconds': round(len(a) / rate, 2)}); data.append(mp3); at += len(mp3)
    with open(f'{out}/voices.bin', 'wb') as f: f.write(b''.join(data))
    with open(f'{out}/voices.json', 'w') as f: json.dump({'source': 'Kokoro-82M (Apache 2.0), a speech model: nobody was recorded', 'clips': clips}, f, separators=(',', ':'))
    print(len(clips), 'lines', at, 'bytes', sum(c['seconds'] for c in clips), 's', max(clips, key=lambda c: c['seconds']))


main(*sys.argv[1:3])
