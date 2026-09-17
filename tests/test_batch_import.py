import contextlib
import io
import json
import tempfile
import unittest
from pathlib import Path
from import_gps import batch_convert, main


def log_text():
    rows=[]
    for t in ('120000','120005'):
        body=f'GPRMC,{t},A,3730.000,N,12700.000,E,0,0,170926,,,A'
        checksum=0
        for ch in body: checksum ^= ord(ch)
        rows.append(f'${body}*{checksum:02X}\n')
    return ''.join(rows)


class BatchTests(unittest.TestCase):
    def test_recursive_dedup_names_backup_and_failure(self):
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stdout(io.StringIO()):
            root=Path(tmp); folder=root/'input'; folder.mkdir()
            (folder/'a').mkdir(); (folder/'b').mkdir()
            first=folder/'a'/'same.TXT'; first.write_text(log_text())
            (folder/'b'/'same.TXT').write_text(log_text())
            (folder/'bad.log').write_text('not GPS')
            target=root/'output'/'recordings.json'; target.parent.mkdir(); target.write_text('[]')
            success,errors,backup=batch_convert([folder,first],target,True)
            self.assertEqual(success,2)
            self.assertEqual(len(errors),1)
            self.assertEqual(backup.read_text(),'[]')
            tracks=json.loads(target.read_text())
            self.assertEqual({t['name'] for t in tracks},{'a/same.TXT','b/same.TXT'})
            self.assertEqual(target.stat().st_mode & 0o777,0o600)
            before=target.read_bytes()
            success,errors,backup=batch_convert([folder/'bad.log'],target)
            self.assertEqual(success,0)
            self.assertEqual(target.read_bytes(),before)
            self.assertIsNone(backup)
            with self.assertRaises(ValueError): batch_convert([first],first)

    def test_nonrecursive_missing_and_cli_exit_codes(self):
        with tempfile.TemporaryDirectory() as tmp, contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            root=Path(tmp); source=root/'input'; source.mkdir()
            (source/'nested').mkdir(); (source/'nested'/'good.nmea').write_text(log_text())
            target=root/'out.json'
            self.assertEqual(main([str(source),'-o',str(target)]),1)
            self.assertFalse(target.exists())
            self.assertEqual(main([str(source),'-r','-o',str(target)]),0)
            self.assertEqual(main([str(source),str(root/'missing'),'-r','-o',str(target)]),2)
