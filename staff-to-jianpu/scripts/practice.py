"""Render and audit a pitched rehearsal part with audible metronome beats.

Pure Python 3.9+. write_wav(path, events, clicks, length) takes seconds.
Each event has time, dur and midi (0 = rest). Optional tr is an upper MIDI
pitch, gain defaults to .8, and staccato/accent/tenuto/legato are flags.
Merge ties before rendering. Clicks are (time, downbeat) pairs. Use concert
pitch MIDI values. Pass the same note and click lists to check_wav().

The audit measures the rendered PCM against its event list, not the score.
It is specific to this synthesizer and a single melodic line. It does not
certify dynamics, expression, unlisted beats or transcription accuracy.
"""
import array
import bisect
import functools
import math
import operator
import statistics
import sys
import wave

_SR = 32000
_SIZE = 16384
_TAU = 2 * math.pi


def _frame(seconds):
    value = float(seconds)
    if not math.isfinite(value) or value < 0:
        raise ValueError("time and duration must be finite and nonnegative")
    return round(value * _SR)


def _pitch(value):
    midi = int(value)
    if midi != value or not 0 <= midi <= 127:
        raise ValueError("expected an integer MIDI pitch from 0 to 127")
    return midi


def _inputs(events, clicks):
    rows = []
    for i, event in enumerate(events):
        t = float(event["time"])
        start, stop = _frame(t), _frame(t + float(event["dur"]))
        if stop <= start:
            raise ValueError("event %d needs a positive duration" % i)
        midi = _pitch(event["midi"])
        upper = _pitch(event.get("tr") or 0)
        if upper and (not midi or upper <= midi):
            raise ValueError("event %d needs an upper trill pitch" % i)
        gain = float(event.get("gain", .8))
        if not 0 <= gain <= 1.4:
            raise ValueError("event %d gain outside 0..1.4" % i)
        rows.append((start, stop, i, midi, upper, gain, event))
    ticks = sorted((_frame(t), bool(down), i) for i, (t, down) in enumerate(clicks))
    return sorted(rows), ticks


def _hz(midi):
    return 440.0 * 2 ** ((midi - 69) / 12)


@functools.lru_cache(maxsize=4)
def _table(count):
    # Keep the reed-like upper partials below Nyquist at high pitches.
    weights = (1, .095, .196, .038)[:count]
    scale = 11900 / sum(weights)
    return tuple(scale * sum(w * math.sin(_TAU * i * k / _SIZE)
                             for k, w in enumerate(weights, 1))
                 for i in range(_SIZE))


@functools.lru_cache(maxsize=2)
def _tick(down):
    # Two swept woodblock tones. Pitch and amplitude distinguish the downbeat.
    f, peak = (4600, 8600) if down else (3200, 6350)
    result = []
    for i in range(round(.04 * _SR)):
        t = i / _SR
        p = _TAU * f * (t - 15 * t * t + 160 * t ** 3)
        env = min(1., t / .00045) * math.exp(-142 * t) * min(1., (.04-t) / .004)
        result.append(round(peak * env * (.66 * math.sin(p) + .34 * math.sin(1.652*p))))
    return tuple(result)


def _gate(n, event):
    if event.get("staccato"):
        return max(1, round(n * .52))
    if event.get("legato") or event.get("tenuto"):
        return n
    return max(1, n - min(round(.014 * _SR), round(n * .046)))


def _oscillators(count, midi, upper):
    # An odd number of intervals returns every trill to the main tone.
    pairs = max(1, round((count * 12.4 / _SR - 1) / 2)) if upper else 0
    segments = pairs * 2 + 1
    for j in range(segments):
        first = round(j * count / segments)
        end = round((j + 1) * count / segments)
        if first < end:
            yield first, end, upper if j % 2 else midi


def _render(buf, offset, row, connected):
    start, stop, _, midi, upper, gain, event = row
    n = _gate(stop - start, event)
    left, right = max(0, offset-start), min(n, offset+len(buf)-start)
    if right <= left or not midi or not gain:
        return
    leg = connected or event.get("legato")
    attack = min(n // 5, round(_SR * (.005 if leg else .012)))
    release = min(n // 5, round(_SR * (.006 if leg else .011 if event.get("tenuto") else .024)))
    peak = 1.24 if event.get("accent") else 1.
    steady = 1.035 if event.get("accent") else .93
    points = [(0, 0.), (attack, peak), (min(n // 3, attack + 2200), steady),
              (n // 2, steady * 1.025), (n-release, steady * .975), (n, 0.)]
    mask = _SIZE - 1
    phase = 0.
    for a, b, note in _oscillators(n, midi, upper):
        freq = _hz(note)
        step = freq * _SIZE / _SR
        if b > left and a < right:
            table = _table(max(1, min(4, int(.48 * _SR / freq))))
            for (u, v), (x, y) in zip(points, points[1:]):
                lo, hi = max(a, u, left), min(b, x, right)
                if lo >= hi:
                    continue
                pos = phase + step * (lo-a)
                inc = gain * (y-v) / (x-u)
                amp = v * gain + inc * (lo-u)
                for k in range(start-offset+lo, start-offset+hi):
                    buf[k] += amp * table[int(pos) & mask]
                    pos += step
                    amp += inc
        phase = (phase + step * (b-a)) % _SIZE
        if b >= right:
            break


def write_wav(path, events, clicks, length):
    """Write mono 32 kHz 16-bit WAV, preserving final rests and a .2 s tail."""
    rows, ticks = _inputs(events, clicks)
    samples = max(_frame(length), max((r[1] for r in rows), default=0),
                  ticks[-1][0] if ticks else 0) + _SR // 5
    if samples * 2 > 0xffffffff - 36:
        raise ValueError("too long for a standard WAV file")
    voices, ticks_on = [], []
    e = c = 0
    with wave.open(str(path), "wb") as output:
        output.setparams((1, 2, _SR, samples, "NONE", "NONE"))
        for offset in range(0, samples, _SR):
            size = min(_SR, samples-offset)
            buf = [0.] * size
            while e < len(rows) and rows[e][0] < offset + size:
                row = rows[e]
                linked = bool(e and rows[e-1][1] == row[0] and rows[e-1][3]
                              and rows[e-1][6].get("legato"))
                if row[3] and row[5]:
                    voices.append((row, linked))
                e += 1
            while c < len(ticks) and ticks[c][0] < offset + size:
                at, down, _ = ticks[c]
                ticks_on.append((at, _tick(down)))
                c += 1
            for row, linked in voices:
                _render(buf, offset, row, linked)
            voices = [(r, link) for r, link in voices if r[1] > offset + size]
            for at, sound in ticks_on:
                delta = at - offset
                for i in range(max(0, -delta), min(size-delta, len(sound))):
                    buf[i+delta] += sound[i]
            ticks_on = [(at, s) for at, s in ticks_on if at + len(s) > offset + size]
            if min(buf) < -32767 or max(buf) > 32767:
                buf = [max(-32767, min(32767, x)) for x in buf]
            pcm = array.array("h", map(int, buf))
            if sys.byteorder != "little":
                pcm.byteswap()
            output.writeframesraw(pcm.tobytes())


class _Audio:
    """Random-access reader. Subtract only beats found by template matching."""
    def __init__(self, source, lossy):
        self.lossy = lossy
        self.quiet = 400 if lossy else 20
        self.source = source
        self.length = source.getnframes()
        self.times = []
        self.signals = []

    def read(self, begin, end, remove=True):
        begin, end = max(begin, 0), min(self.length, end)
        data = array.array("h")
        if end <= begin:
            return data
        self.source.setpos(begin)
        data.frombytes(self.source.readframes(end-begin))
        if sys.byteorder != "little":
            data.byteswap()
        if not remove:
            return data
        lo = bisect.bisect_left(self.times, begin-len(_tick(False)))
        hi = bisect.bisect_left(self.times, end)
        if hi > lo:
            data = list(data)
            for i in range(lo, hi):
                at, tone = self.times[i]-begin, self.signals[i]
                for j in range(max(-at, 0), min(len(data)-at, len(tone))):
                    data[j+at] -= tone[j]
        return data


def _problem(row, reason, unknown=False):
    if row["status"] != "fail":
        row["status"] = "uncertain" if unknown else "fail"
    row.setdefault("reasons", []).append(reason)


def _base(kind, i, start):
    return {"kind": kind, "index": i, "time": round(start / _SR, 6), "status": "pass"}


def _notch(data, freq):
    # Cancel a sustained high melody before matching the swept click.
    c = 2 * math.cos(_TAU * freq / _SR)
    return [a + b - c*x for a,x,b in zip(data, data[1:], data[2:])]


def _beats(audio, ticks, rows):
    tables = [_tick(False), _tick(True)]
    power = [sum(map(operator.mul, t, t)) for t in tables]
    nr = 0
    for at, expected, i in ticks:
        while nr < len(rows) and rows[nr][1] <= at:
            nr += 1
        row = _base("click", i, at)
        data = audio.read(at, at+len(tables[0]), False)
        scores = [sum(map(operator.mul, t, data)) / p for t, p in zip(tables, power)]
        if nr < len(rows) and rows[nr][0] < at + 180 and rows[nr][3] >= 80:
            # At very high pitches the tone itself may mask one click band.
            # The same notch on signal and template preserves matched gain.
            freq = _hz(rows[nr][3])
            if rows[nr][4]:
                start, stop, _, midi, upper, _, event = rows[nr]
                for a,b,note in _oscillators(_gate(stop-start,event),midi,upper):
                    if a <= at+96-start < b:
                        freq = _hz(note)
                        break
            filtered = _notch(data, freq)
            for k, tone in enumerate(tables):
                template = _notch(tone, freq)
                scores[k] = sum(map(operator.mul, template, filtered)) / sum(map(operator.mul, template, template))
        found = int(scores[1] > scores[0])
        row.update(downbeat=expected, measured_downbeat=bool(found) if scores[found]>.5 else None,
                   match=round(scores[expected], 3))
        if scores[found] <= .5:
            _problem(row, "missing or mistimed beat")
        elif scores[found] > 1.55 or min(scores) > .5:
            _problem(row, "overlapping beat or strong interference", True)
        else:
            audio.times.append(at)
            audio.signals.append(tables[found])
            if found != expected:
                _problem(row, "wrong beat accent")
        yield row


def _estimate(data):
    # This tone has one positive-going zero crossing per cycle. The pitch
    # estimate uses measured periods; the target frequency is not an input.
    if len(data) < 5 or max(data) < 12:
        return None
    points = []
    prev = data[0]
    for i, value in enumerate(data[1:], 1):
        if prev <= 0 < value:
            points.append(i - value / (value-prev))
        prev = value
    if len(points) < 3:
        return None
    period = (points[-1]-points[0]) / (len(points)-1)
    if max(abs(x - points[0] - i*period) for i, x in enumerate(points)) > .25*period:
        return None
    return _SR / period


def _peak(data):
    return max(max(data), -min(data)) if data else 0


def _silence(audio, start, end):
    high = 0
    audible = False
    for a in range(start, end, _SR):
        data = audio.read(a, min(end, a+_SR))
        peak = _peak(data)
        high = max(high, peak)
        if peak <= audio.quiet:
            continue
        if not audio.lossy or peak > 1100:
            audible = True
            continue
        # The MP3 filter bank can spread a short tick across nearby frames.
        # Only permit the higher residue near *verified* beat transients.
        lo = bisect.bisect_left(audio.times, a-320)
        hi = bisect.bisect_right(audio.times, a+len(data)+160)
        data = list(data)
        for at in audio.times[lo:hi]:
            i, j = max(0, at-a-160), min(len(data), at-a+320)
            data[i:j] = [0]*(j-i)
        if _peak(data) > audio.quiet:
            audible = True
    return high, audible


def _check_note(audio, event, overlap):
    start, stop, i, midi, upper, gain, flags = event
    rest = not midi or not gain
    result = _base("rest" if rest else "note", i, start)
    result["dur"] = round((stop-start)/_SR, 6)
    if stop > audio.length:
        _problem(result, "event extends beyond WAV")
        return result
    if overlap:
        _problem(result, "overlap requires manual check", True)
        return result
    if rest:
        high, audible = _silence(audio, start, stop)
        result["peak"] = round(high/32768, 6)
        if audible:
            _problem(result, "signal during rest")
        return result

    n = _gate(stop-start, flags)
    result["midi"] = midi
    if upper:
        result["tr"] = upper
    # Check the attack independently, including notes following a rest.
    threshold = max(10, round(gain*800))
    head = audio.read(start, start+min(n, round(.075*_SR)))
    hit = next((j for j,v in enumerate(head) if abs(v)>threshold), None)
    result["onset_s"] = None if hit is None else round((start+hit)/_SR, 6)
    if gain < .01:
        _problem(result, "very low gain", True)
    elif hit is None or hit/_SR > .012 + .55/_hz(midi):
        _problem(result, "missing or late attack")
    elif hit == 0:
        _problem(result, "attack boundary unclear", True)

    values = {}
    unknown = wrong = 0
    for a, b, target in _oscillators(n, midi, upper):
        # Prefer a stable window near the center, spanning at least 4 cycles
        # when possible. Inspect each alternating note of a trill.
        mid = start + (a+b)//2
        half = min(round(.115*_SR), round(.39*(b-a)))
        data = audio.read(mid-half, mid+half)
        frequency = _estimate(data)
        if frequency is None:
            if gain >= .01 and half > 100 and _peak(data) < 8:
                wrong += 1
            else:
                unknown += 1
            continue
        cents = 1200 * math.log2(frequency / _hz(target))
        values.setdefault(target, []).append((frequency, cents))
        if abs(cents) > 25:
            wrong += 1
    result["hz"] = {str(k): round(sum(v[0] for v in vs)/len(vs), 3) for k,vs in values.items()}
    result["max_cents"] = round(max((abs(c) for vs in values.values() for _,c in vs), default=0.), 2) if values else None
    if wrong:
        _problem(result, "wrong or missing pitch")
    if unknown:
        _problem(result, "too short or unstable for pitch measurement", True)
    if flags.get("staccato") and _silence(audio, start+n, stop)[1]:
        _problem(result, "sound continues past staccato release")
    # The last pitched cycles should still be audible before the release.
    tail = audio.read(start+round(.75*n), start+round(.89*n))
    if gain >= .01 and len(tail) > _SR / _hz(midi) and _peak(tail) < threshold:
        _problem(result, "early release")
    return result


def check_wav(path, events, clicks, lossy=False):
    """Return a JSON-compatible PCM audit. All list indices are zero based.

    Set lossy=True for MP3 decoded back to aligned 32 kHz 16-bit mono WAV.
    This calibrates click attenuation and accepts peak residue up to 400
    PCM units (about -38 dBFS) in rests, versus 20 for the original PCM.
    From 5 ms before to 10 ms after a verified beat the lossy limit is 1100.
    ok excludes detected failures; complete additionally excludes uncertainty.
    counts gives totals for notes, rests, clicks, failed and uncertain items.
    issues contains non-passing records. hz is measured Hz by target MIDI.
    onset_s is the first detected threshold crossing inside the event, not a
    test for early onsets outside scored rests. Beat matches are checked at
    their expected sample, using this renderer's own acoustic click templates.
    """
    rows, ticks = _inputs(events, clicks)
    with wave.open(str(path), "rb") as source:
        if (source.getframerate(), source.getnchannels(), source.getsampwidth()) != (_SR,1,2):
            raise ValueError("expected mono 32 kHz 16-bit PCM generated by write_wav")
        audio = _Audio(source, lossy)
        beats = list(_beats(audio, ticks, rows))
        good = [b["match"] for b in beats if b["status"] == "pass"]
        if lossy and good:
            scale = min(1., max(.91, statistics.median(good)))
            adjusted = {t: tuple(round(x*scale) for x in t) for t in (_tick(False), _tick(True))}
            audio.signals = [adjusted[t] for t in audio.signals]
        notes, rests = [], []
        end = 0
        for j, row in enumerate(rows):
            overlap = row[0] < end or (j+1<len(rows) and rows[j+1][0]<row[1])
            end = max(end, row[1])
            entry = _check_note(audio, row, overlap)
            (rests if entry["kind"]=="rest" else notes).append(entry)
    issues = [r for r in notes+rests+beats if r["status"]!="pass"]
    failed = sum(r["status"]=="fail" for r in issues)
    counts = dict(notes=len(notes), rests=len(rests), clicks=len(beats),
                  failed=failed, uncertain=len(issues)-failed)
    return dict(ok=not failed, complete=not issues, seconds=audio.length/_SR,
                sample_rate=_SR, lossy=bool(lossy), counts=counts, issues=issues,
                notes=notes, rests=rests, clicks=beats)
