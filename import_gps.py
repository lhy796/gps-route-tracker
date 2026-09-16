"""Convert local NMEA logs to private replay data. No network requests."""
import argparse
import json
import math
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path


def parse_rmc(raw):
    body, sep, checksum = raw.strip().partition('*')
    if not sep or len(checksum) != 2:
        return None
    actual = 0
    for char in body:
        actual ^= ord(char)
    try:
        if actual != int(checksum, 16):
            return None
        f = body.split(',')
        if len(f) < 10 or f[0] not in ('GPRMC', 'GNRMC') or f[2] != 'A':
            return None
        def coordinate(value, hemisphere, limit):
            number = float(value)
            degrees = int(number // 100)
            minutes = number - degrees * 100
            result = degrees + minutes / 60
            if number < 0 or minutes >= 60 or not math.isfinite(result) or result > limit:
                raise ValueError('invalid coordinate')
            return -result if hemisphere in ('S', 'W') else result
        if f[4] not in ('N', 'S') or f[6] not in ('E', 'W'):
            return None
        when = datetime.strptime(f[9] + f[1].split('.')[0], '%d%m%y%H%M%S').replace(tzinfo=timezone.utc)
        return [int(when.timestamp()), coordinate(f[3], f[4], 90), coordinate(f[5], f[6], 180)]
    except (ValueError, IndexError, OverflowError):
        return None


def distance(a, b):
    lat1, lat2 = math.radians(a[1]), math.radians(b[1])
    h = math.sin((lat2-lat1)/2)**2 + math.cos(lat1)*math.cos(lat2)*math.sin(math.radians(b[2]-a[2])/2)**2
    return 12742000 * math.asin(math.sqrt(min(1, h)))


def convert(path):
    points = {}
    stats = Counter()
    with path.open(errors='replace') as stream:
        for line in stream:
            for raw in line.split('$')[1:]:
                if not raw.startswith(('GPRMC,', 'GNRMC,')):
                    continue
                stats['rmc'] += 1
                point = parse_rmc(raw)
                if point is None:
                    stats['rejected'] += 1
                    continue
                if point[0] in points:
                    stats['duplicates'] += 1
                points[point[0]] = point
    ordered = sorted(points.values())
    if len(ordered) < 2:
        raise ValueError(f'{path.name}: usable points missing')
    breaks = [0]
    for i in range(1, len(ordered)):
        dt = ordered[i][0] - ordered[i-1][0]
        if dt > 10 or distance(ordered[i-1], ordered[i]) / dt > 70:
            breaks.append(i)
    return {'name': path.name, 'source': 'recording', 'samples': ordered,
            'breaks': breaks, 'stats': dict(stats), 'gap_threshold_seconds': 10}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('files', nargs='+', type=Path)
    args = parser.parse_args()
    tracks = [convert(p) for p in args.files]
    directory = Path(__file__).resolve().parent / 'data'
    directory.mkdir(mode=0o700, exist_ok=True)
    target = directory / 'recordings.json'
    target.write_text(json.dumps(tracks, ensure_ascii=False), encoding='utf-8')
    target.chmod(0o600)
    for track in tracks:
        print(track['name'], 'points=', len(track['samples']), 'segments=', len(track['breaks']), track['stats'])


if __name__ == '__main__':
    main()
