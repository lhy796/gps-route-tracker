import json
import tempfile
import unittest
from pathlib import Path
from recording_store import RecordingStore


def rmc(clock):
    body=f'GPRMC,{clock},A,4807.038,N,01131.000,E,0,0,230394,,,A'
    checksum=0
    for ch in body: checksum ^= ord(ch)
    return f'${body}*{checksum:02X}\n'

class StoreTests(unittest.TestCase):
    def test_new_append_delete(self):
        with tempfile.TemporaryDirectory() as root:
            store=RecordingStore(root)
            store.refresh()
            self.assertEqual(store.listing(), [])
            folder=Path(root)/'gps-logs'/'day'; folder.mkdir(parents=True)
            path=folder/'test.nmea'; path.write_text(rmc('120000'))
            store.refresh(); self.assertEqual(store.listing(), [])
            with path.open('a') as f: f.write(rmc('120005'))
            store.refresh(); item=store.listing()[0]
            self.assertEqual(item['points'],2)
            with path.open('a') as f: f.write(rmc('120010'))
            store.refresh(); updated=store.listing()[0]
            self.assertEqual(updated['id'],item['id'])
            self.assertNotEqual(updated['revision'],item['revision'])
            self.assertEqual(updated['points'],3)
            path.unlink(); store.refresh(); self.assertEqual(store.listing(), [])

    def test_import_replacement_and_partial_write(self):
        with tempfile.TemporaryDirectory() as root:
            store=RecordingStore(root)
            folder=Path(root)/'data'; folder.mkdir()
            path=folder/'recordings.json'
            track={'name':'test','samples':[[1,0,0],[2,0,1]],'breaks':[0],'source':'recording'}
            path.write_text(json.dumps([track])); store.refresh()
            original=store.listing()
            path.write_text('['); store.refresh(); store.refresh()
            self.assertEqual(store.listing(),original)
            path.write_text('[]'); store.refresh(); self.assertEqual(store.listing(),[])

    def test_symlink_skipped(self):
        with tempfile.TemporaryDirectory() as root:
            folder=Path(root)/'gps-logs'/'day'; folder.mkdir(parents=True)
            target=Path(root)/'other'; target.write_text(rmc('120000')+rmc('120005'))
            (folder/'test.nmea').symlink_to(target)
            store=RecordingStore(root); store.refresh()
            self.assertEqual(store.listing(),[])
