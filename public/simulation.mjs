export function distanceMeters(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b[0] - a[0]) * rad;
  const dLng = (b[1] - a[1]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}

export class Simulation {
  constructor(route) {
    if (!Array.isArray(route.coordinates) || route.coordinates.length < 2 ||
        !Number.isFinite(route.speed_mps) || route.speed_mps <= 0 ||
        !route.coordinates.every(p => Array.isArray(p) && p.length === 2 &&
          p.every(Number.isFinite) && Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180)) {
      throw new Error('경로 데이터 형식이 올바르지 않습니다.');
    }
    this.points = route.coordinates;
    this.speed = route.speed_mps;
    this.cumulative = [0];
    for (let i = 1; i < this.points.length; i++) {
      this.cumulative.push(this.cumulative[i - 1] + distanceMeters(this.points[i - 1], this.points[i]));
    }
    this.total = this.cumulative.at(-1);
    if (this.total <= 0) throw new Error('경로의 길이가 0입니다.');
    this.duration = this.total / this.speed;
    this.reset();
  }
  reset() { this.elapsed = 0; }
  advance(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error('잘못된 시간 값');
    this.elapsed = Math.min(this.duration, this.elapsed + seconds);
    return this.snapshot();
  }
  snapshot() {
    const distance = Math.min(this.total, this.elapsed * this.speed);
    let index = 1;
    while (index < this.points.length - 1 && this.cumulative[index] < distance) index++;
    const length = this.cumulative[index] - this.cumulative[index - 1];
    const ratio = length > 0 ? (distance - this.cumulative[index - 1]) / length : 0;
    const a = this.points[index - 1], b = this.points[index];
    const position = [a[0] + (b[0] - a[0]) * ratio, a[1] + (b[1] - a[1]) * ratio];
    return { position, distance, elapsed: this.elapsed, progress: distance / this.total,
      completed: this.elapsed >= this.duration,
      trail: [...this.points.slice(0, index), position] };
  }
}

// Recording playback uses measured points; missing intervals never become lines.
export class RecordingReplay {
  constructor(route) {
    if (!Array.isArray(route.samples) || route.samples.length < 2) throw new Error('GPS 기록이 부족합니다.');
    this.samples = route.samples;
    this.points = route.samples.map(s => s.slice(1));
    this.breaks = new Set(route.breaks);
    this.times = [0]; this.distances = [0]; this.segments = [[]];
    for (let i = 0; i < this.samples.length; i++) {
      if (i > 0) {
        const gap = this.breaks.has(i);
        this.times.push(this.times[i-1] + (gap ? 1 : this.samples[i][0] - this.samples[i-1][0]));
        this.distances.push(this.distances[i-1] + (gap ? 0 : distanceMeters(this.points[i-1], this.points[i])));
        if (gap) this.segments.push([]);
      }
      this.segments.at(-1).push(this.points[i]);
    }
    this.total = this.distances.at(-1);
    this.duration = this.times.at(-1);
    this.reset();
  }
  reset() { this.elapsed = 0; }
  advance(seconds) { this.elapsed = Math.min(this.duration, this.elapsed + Math.max(0, seconds)); }
  seek(fraction) { this.elapsed = this.duration * Math.min(1, Math.max(0, fraction)); }
  snapshot() {
    let low = 0, high = this.times.length;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (this.times[mid] <= this.elapsed) low = mid + 1; else high = mid;
    }
    const i = Math.max(0, low - 1), trail = [[]];
    for (let k = 0; k <= i; k++) {
      if (k > 0 && this.breaks.has(k)) trail.push([]);
      trail.at(-1).push(this.points[k]);
    }
    return { position: this.points[i], distance: this.distances[i], elapsed: this.elapsed,
      progress: this.elapsed / this.duration, completed: this.elapsed >= this.duration,
      timestamp: this.samples[i][0], index: i, trail };
  }
}
