// Native capture stores at most one reading per active second, excluding pauses.
export function heartMetrics(samples: [number, number][], elapsedMs: number) {
  if (!Array.isArray(samples) || !Number.isSafeInteger(elapsedMs) || elapsedMs < 1) return null;
  const seconds = Math.ceil(elapsedMs / 1000);
  const readings = new Map<number, number>();
  for (const sample of samples) {
    if (!Array.isArray(sample) || sample.length !== 2) continue;
    const [second, bpm] = sample;
    if (Number.isInteger(second) && second >= 0 && second < seconds &&
        Number.isInteger(bpm) && bpm >= 1 && bpm <= 300 && !readings.has(second)) {
      readings.set(second, bpm);
    }
  }
  if (!readings.size) return null;

  let sum = 0, min = Infinity, peak = 0, peakAt = 0;
  const times = Array.from(readings.keys()).sort((a, b) => a - b);
  for (const second of times) {
    const bpm = readings.get(second)!;
    sum += bpm;
    min = Math.min(min, bpm);
    if (bpm > peak) {
      peak = bpm;
      peakAt = second;
    }
  }

  const top = Math.ceil((peak + 1) / 10) * 10;
  const bottom = Math.floor((min - 1) / 10) * 10;
  // A single SVG path keeps long sessions cheap to scrub. Each gap starts a
  // fresh subpath. The zero-length stroke gives even an isolated point a dot.
  const path = times.map((second, i) => {
    const y = top - readings.get(second)!;
    return second === times[i - 1] + 1 ? `L${second} ${y}` : `M${second} ${y}h0`;
  }).join("");
  return { seconds, readings, average: Math.round(sum / readings.size), min, peak, peakAt, top, bottom, path };
}
