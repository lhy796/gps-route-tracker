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
