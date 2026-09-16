import unittest
from import_gps import parse_rmc

def sentence(body):
    checksum = 0
    for ch in body: checksum ^= ord(ch)
    return f'{body}*{checksum:02X}'

class ImportTests(unittest.TestCase):
    def test_valid_and_invalid(self):
        body='GPRMC,123519.00,A,4807.038,N,01131.000,E,0,0,230394,,,A'
        point=parse_rmc(sentence(body))
        self.assertAlmostEqual(point[1],48.1173)
        self.assertIsNone(parse_rmc(sentence(body.replace(',A,',',V,',1))))
        self.assertIsNone(parse_rmc(sentence(body).replace('*','*00')))
        self.assertIsNone(parse_rmc(sentence(body.replace('4807.038','4867.038'))))
        self.assertIsNone(parse_rmc(sentence(body.replace('4807.038','nan'))))

if __name__=='__main__': unittest.main()
