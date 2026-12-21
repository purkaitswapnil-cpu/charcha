"""Frame-accurate timing for the faceless renderer, independent of providers."""
import math
import array
import subprocess


def onsets(ffmpeg, music):
    # Positive RMS changes on a 25 ms grid. Ignore sustained tones and silence.
    if not music:
        return []
    data = subprocess.check_output([ffmpeg, '-v', 'error', '-i', str(music), '-t', '30', '-ac', '1', '-ar', '8000', '-f', 's16le', '-'])
    samples = array.array('h', data)
    energy = [math.sqrt(sum(x*x for x in samples[i:i+200])/200) for i in range(0, len(samples), 200)]
    peak = max(energy, default=0)
    return [i/40 for i in range(4, len(energy)) if energy[i] > max(20, peak*.12, 1.55*sum(energy[i-4:i])/4)]


def plan(beats, voices, accents, fps=24):
    if len(beats) != len(voices) or not beats:
        raise ValueError('Each beat needs one narration clip')
    starts = [0.0]
    for i, voice in enumerate(voices):
        if not 0 < voice < 29:
            raise ValueError('Invalid voice duration')
        earliest = starts[-1] + voice + .45
        target = max(earliest, starts[-1] + min(6, max(3, float(beats[i].get('durationSec', 5)))))
        candidates = [a for a in accents if a >= earliest and abs(a-target) <= .24]
        cut = min(candidates, key=lambda a: abs(a-target), default=target)
        starts.append(math.ceil(cut*fps)/fps)
    end = max(20.5, starts.pop()+2.375)
    if end > 29:
        raise ValueError('Narration too long; shorten the Hindi lines rather than cutting the payoff')
    return starts, end


def frame_index(elapsed, length, count, fps=24, reveal=False):
    # Never reverse. Preserve the whole reveal action; trim long establishing shots.
    span = count if reveal else min(count, round(length*fps))
    return min(span-1, round(max(0,elapsed)*(span-1)/max(1/fps,length-1/fps)))
