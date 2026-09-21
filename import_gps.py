"""Convert local NMEA logs to private replay data. No network requests."""
import argparse
import json
import math
import os
import shutil
import sys
import tempfile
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
    with path.open(encoding='utf-8-sig', errors='replace') as stream:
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


SUPPORTED_EXTENSIONS = {'.txt', '.nmea', '.log'}


def unlink_if_present(path):
    try:
        path.unlink()
    except FileNotFoundError:
        pass


def discover(inputs, recursive=False):
    files, errors = set(), []
    for value in inputs:
        path = Path(value).expanduser()
        if path.is_file():
            files.add(path.resolve())
        elif path.is_dir():
            candidates = path.rglob('*') if recursive else path.iterdir()
            matched = [p.resolve() for p in candidates
                       if p.is_file() and p.suffix.lower() in SUPPORTED_EXTENSIONS]
            files.update(matched)
            if not matched:
                errors.append(f'{path}: 변환 대상 파일 없음 (.txt/.nmea/.log)')
        else:
            errors.append(f'{path}: 파일 또는 폴더를 찾을 수 없음')
    return sorted(files), errors


def batch_convert(inputs, target, recursive=False):
    """Stream tracks to a private temporary file, then atomically publish it."""
    files, errors = discover(inputs, recursive)
    target = Path(target).expanduser().resolve()
    if target in files:
        raise ValueError('출력 경로는 입력 파일과 달라야 합니다.')
    if not files:
        return 0, errors, None
    target.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    counts = Counter(p.name for p in files)
    common = Path(os.path.commonpath([str(p.parent) for p in files]))
    fd, temporary = tempfile.mkstemp(prefix='.gps-convert-', suffix='.tmp', dir=target.parent)
    temporary = Path(temporary)
    success = 0
    backup = None
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as stream:
            stream.write('[')
            for index, path in enumerate(files, 1):
                try:
                    track = convert(path)
                except (OSError, ValueError) as exc:
                    errors.append(f'{path}: {exc}')
                    print(f'[{index}/{len(files)}] 건너뜀: {path.name}', flush=True)
                    continue
                if counts[path.name] > 1:
                    track['name'] = path.relative_to(common).as_posix()
                if success:
                    stream.write(',')
                json.dump(track, stream, ensure_ascii=False, allow_nan=False)
                success += 1
                print(f'[{index}/{len(files)}] 완료: {track["name"]} '
                      f'({len(track["samples"]):,}개 좌표, {len(track["breaks"])}개 구간)', flush=True)
            stream.write(']')
            stream.flush()
            os.fsync(stream.fileno())
        if success:
            if target.exists():
                backup_fd, backup_name = tempfile.mkstemp(
                    prefix=target.name + '.backup-', suffix='.bak', dir=target.parent)
                backup = Path(backup_name)
                try:
                    with os.fdopen(backup_fd, 'wb') as dest, target.open('rb') as source:
                        shutil.copyfileobj(source, dest)
                        dest.flush()
                        os.fsync(dest.fileno())
                except BaseException:
                    unlink_if_present(backup)
                    raise
            os.replace(temporary, target)
    finally:
        unlink_if_present(temporary)
    return success, errors, backup


def main(argv=None):
    parser = argparse.ArgumentParser(description='GPS NMEA 파일/폴더를 웹 재생용 JSON으로 일괄 변환')
    parser.add_argument('files', nargs='+', type=Path, help='파일 또는 폴더 (여러 개 지정 가능)')
    parser.add_argument('-r', '--recursive', action='store_true', help='하위 폴더까지 검색')
    parser.add_argument('-o', '--output', type=Path,
                        default=Path(__file__).resolve().parent / 'data' / 'recordings.json',
                        help='출력 JSON 경로 (기본: 프로젝트/data/recordings.json)')
    args = parser.parse_args(argv)
    try:
        success, errors, backup = batch_convert(args.files, args.output, args.recursive)
    except (OSError, ValueError) as exc:
        print(f'변환 실패: {exc}', file=sys.stderr)
        return 1
    for error in errors:
        print(f'주의: {error}', file=sys.stderr)
    if success:
        print(f'저장 완료: {args.output.expanduser().resolve()} ({success}개 기록)')
        if backup:
            print(f'이전 결과 백업: {backup}')
        if errors:
            print('일부 파일을 제외하고 저장했습니다. 위 오류를 확인하세요.', file=sys.stderr)
        return 2 if errors else 0
    print('변환 가능한 기록이 없습니다. 기존 출력은 유지했습니다.', file=sys.stderr)
    return 1


if __name__ == '__main__':
    raise SystemExit(main())
