"""Finds the beat in a music file, so reels can cut on it. Only numpy; ffmpeg reads the file.

    python lib/reels/beats.py <ffmpeg> <music file> > beats.json

Prints { bpm, beats: [seconds], downbeats: [seconds], seconds, energy: [per beat 0-1], starts: [good places to begin] }.
Onset strength from the spectrum's rise, tempo from its autocorrelation (weighted towards 115 bpm), beats by dynamic
programming (Ellis, 2007), bars from where the strongest of every four beats falls.
"""
import json
import subprocess
import sys

import numpy as np

SR = 22050
HOP = 256
NFFT = 1024


def load(ffmpeg, path):
    raw = subprocess.run([ffmpeg, "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0


def onsets(y):
    n = 1 + max(0, (len(y) - NFFT) // HOP)
    win = np.hanning(NFFT).astype(np.float32)
    idx = np.arange(NFFT)[None, :] + HOP * np.arange(n)[:, None]
    frames = y[np.minimum(idx, len(y) - 1)] * win
    mag = np.abs(np.fft.rfft(frames, axis=1))
    # Mel-ish weighting: compress, keep the lower bands where kicks and chords live.
    logm = np.log1p(mag * 10.0)
    flux = np.maximum(0.0, np.diff(logm, axis=0)).sum(axis=1)
    flux = np.concatenate([[0.0], flux])
    flux -= np.convolve(flux, np.ones(16) / 16, mode="same")
    flux = np.maximum(flux, 0.0)
    return flux / (flux.std() + 1e-9), np.sqrt((frames ** 2).mean(axis=1))


def tempo(env, fps):
    ac = np.correlate(env, env, mode="full")[len(env) - 1:]
    lags = np.arange(len(ac))
    bpm = 60.0 * fps / np.maximum(lags, 1)
    ok = (bpm > 60) & (bpm < 200)
    prior = np.exp(-0.5 * (np.log2(np.maximum(bpm, 1) / 115.0) / 0.9) ** 2)
    score = np.where(ok, ac * prior, 0)
    lag = int(np.argmax(score))
    return 60.0 * fps / lag, lag


def track(env, period, tight=100.0):
    n = len(env)
    score = env.astype(np.float64).copy()
    back = np.full(n, -1)
    lo, hi = int(round(period * 0.5)), int(round(period * 2))
    for i in range(n):
        a, b = i - hi, i - lo
        if b < 0:
            continue
        a = max(a, 0)
        prev = np.arange(a, b + 1)
        pen = -tight * (np.log((i - prev) / period)) ** 2
        cand = score[prev] + pen
        k = int(np.argmax(cand))
        if cand[k] > 0:
            score[i] += cand[k]
            back[i] = prev[k]
    # Follow the best chain back from the end.
    i = int(np.argmax(score[-int(period * 2):])) + n - int(period * 2)
    beats = []
    while i >= 0:
        beats.append(i)
        i = back[i]
    return np.array(beats[::-1])


def main():
    ffmpeg, path = sys.argv[1], sys.argv[2]
    y = load(ffmpeg, path)
    fps = SR / HOP
    env, rms = onsets(y)
    bpm, lag = tempo(env, fps)
    beats = track(env, lag)
    t = beats / fps
    # The bar: which of every four beats is loudest on average.
    phase = int(np.argmax([env[beats[k::4]].sum() for k in range(4)])) if len(beats) >= 8 else 0
    down = t[phase::4]
    loud = np.array([rms[b:b + int(lag)].mean() if b < len(rms) else 0 for b in beats])
    loud = loud / (loud.max() + 1e-9)
    # Good places to begin: on a bar, after the opening, where it is already lively.
    starts = [float(round(d, 3)) for d in down if d > 3.0 and loud[np.searchsorted(t, d)] > 0.55][:12] or [float(round(down[0], 3))] if len(down) else [0.0]
    json.dump({"bpm": round(float(bpm), 2), "beats": [round(float(x), 3) for x in t], "downbeats": [round(float(x), 3) for x in down],
               "seconds": round(len(y) / SR, 2), "energy": [round(float(x), 3) for x in loud], "starts": starts}, sys.stdout)


if __name__ == "__main__":
    main()
