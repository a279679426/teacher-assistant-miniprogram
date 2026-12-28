import base64
import io
import json
from pathlib import Path
import threading
import unittest
from http.client import HTTPConnection
from http.server import ThreadingHTTPServer
from PIL import Image
import server


def png():
    stream = io.BytesIO()
    Image.new('RGB', (24, 24), 'white').save(stream, format='PNG')
    return stream.getvalue()


class ServiceTests(unittest.TestCase):
    def test_image_validation(self):
        raw = png()
        self.assertEqual(server.decode_image({'imageBase64': base64.b64encode(raw).decode()}), raw)
        for value in ['not-base64', base64.b64encode(b'not an image').decode(), base64.b64encode(b'\x89PNG\r\n\x1a\ninvalid').decode()]:
            with self.assertRaises(ValueError):
                server.decode_image({'imageBase64': value})

    def test_paddle_result_shapes_and_empty_text(self):
        class Result:
            json = {'res': {'rec_texts': ['明天下午三点', '班主任会', ' '], 'rec_scores': [0.98, float('nan'), 1]}}
        result = server.extract_lines([Result()])
        self.assertEqual(result['text'], '明天下午三点\n班主任会')
        self.assertIsNone(result['lines'][1]['confidence'])
        self.assertEqual(server.extract_lines([{'rec_texts': [], 'rec_scores': []}])['text'], '')

    def test_temp_files_removed_and_lock_released_after_inference_error(self):
        service = server.OCRService()
        paths = []
        class Engine:
            def predict(self, input):
                paths.append(Path(input))
                raise RuntimeError('test error')
        service.engine = Engine()
        with self.assertRaises(RuntimeError):
            service.recognize(png())
        self.assertFalse(paths[0].exists())
        self.assertFalse(service.lock.locked())

    def test_busy_is_rejected(self):
        service = server.OCRService()
        service.lock.acquire()
        try:
            with self.assertRaises(BlockingIOError):
                service.recognize(png())
        finally:
            service.lock.release()

    def test_http_authentication_and_contract(self):
        class Service:
            engine = object()
            def recognize(self, raw):
                return {'text': '明天开会', 'lines': [], 'engine': 'PaddleOCR'}
        httpd = ThreadingHTTPServer(('127.0.0.1', 0), server.handler_type(Service(), 'test-only-long-authentication-token'))
        worker = threading.Thread(target=httpd.serve_forever, daemon=True)
        worker.start()
        def request(method, path, body=None, token='test-only-long-authentication-token'):
            connection = HTTPConnection('127.0.0.1', httpd.server_port, timeout=3)
            connection.request(method, path, body, {'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json'})
            response = connection.getresponse()
            status, value = response.status, json.loads(response.read())
            connection.close()
            return status, value
        try:
            self.assertEqual(request('GET', '/health', token='wrong')[0], 401)
            self.assertTrue(request('GET', '/health')[1]['ready'])
            body = json.dumps({'imageBase64': base64.b64encode(png()).decode()})
            status, value = request('POST', '/ocr', body)
            self.assertEqual(status, 200)
            self.assertEqual(value['data']['text'], '明天开会')
            self.assertEqual(request('POST', '/ocr', '{bad')[0], 400)
            self.assertEqual(request('POST', '/ocr', '[]')[0], 400)
        finally:
            httpd.shutdown()
            httpd.server_close()
            worker.join(timeout=2)


if __name__ == '__main__':
    unittest.main()
