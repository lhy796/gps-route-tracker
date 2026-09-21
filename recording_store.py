"""Thread-safe snapshots of imported recordings and locally captured NMEA files."""
import hashlib
import json
import logging
import threading
from pathlib import Path
from import_gps import convert


class RecordingStore:
    def __init__(self, root):
        self.root = Path(root)
        self.lock = threading.Lock()
        self.tracks = {}
        self.cache = {}

    def refresh(self):
        files = [self.root / 'data' / 'recordings.json']
        logroot = self.root / 'gps-logs'
        if logroot.is_dir() and not logroot.is_symlink():
            files.extend(sorted(logroot.glob('*/*.nmea')))
        next_tracks, next_cache = {}, {}
        for path in files:
            try:
                if not path.is_file() or path.is_symlink() or path.parent.is_symlink():
                    continue
                try:
                    path.resolve().relative_to(self.root.resolve())
                except ValueError:
                    continue
                stat = path.stat()
                signature = (stat.st_mtime_ns, stat.st_size, stat.st_ino)
                previous = self.cache.get(path)
                if previous and previous[0] == signature:
                    entries = previous[1]
                else:
                    if path.name == 'recordings.json':
                        tracks = json.loads(path.read_text(encoding='utf-8'))
                        if not isinstance(tracks, list):
                            raise ValueError('recordings must be a list')
                        entries = {}
                        for i, track in enumerate(tracks):
                            if not isinstance(track, dict) or len(track.get('samples', [])) < 2:
                                raise ValueError('recording has no usable samples')
                            key = 'import-' + str(i)
                            track = dict(track)
                            track['revision'] = hashlib.sha256(json.dumps(track, sort_keys=True).encode()).hexdigest()[:16]
                            entries[key] = track
                    else:
                        key = 'log-' + hashlib.sha256(str(path.relative_to(self.root)).encode()).hexdigest()[:20]
                        try:
                            track = convert(path)
                        except ValueError:
                            # A new file with fewer than two valid fixes is not ready yet.
                            entries = {}
                        else:
                            track['revision'] = ':'.join(map(str, signature))
                            entries = {key: track}
                next_cache[path] = (signature, entries)
                next_tracks.update(entries)
            except (OSError, ValueError, TypeError, KeyError):
                logging.warning('GPS 기록 읽기 실패: %s', path.name)
                # Keep last good data and retry on next scan after partial writes.
                if path in self.cache:
                    next_cache[path] = self.cache[path]
                    next_tracks.update(self.cache[path][1])
        self.cache = next_cache
        with self.lock:
            self.tracks = next_tracks

    def listing(self):
        with self.lock:
            return [{'id': key, 'name': track['name'], 'points': len(track['samples']),
                     'revision': track['revision']} for key, track in self.tracks.items()]

    def get(self, key):
        with self.lock:
            return self.tracks.get(key)

    def watch(self, stop):
        while not stop.wait(5):
            try:
                self.refresh()
            except Exception:
                logging.exception('GPS 자동 갱신 실패; 다음 주기에 재시도합니다.')
