"""PaddleOCR CPU 服务。原始图片只在本机内存和临时文件中处理。"""
import argparse
import base64
import binascii
import hmac
import io
import json
import math
import os
from pathlib import Path
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_IMAGE = 3 * 1024 * 1024
MAX_BODY = 4 * 1024 * 1024 + 4096
MAX_TEXT = 16000


def load_environment():
    path = Path(__file__).with_name('.env.local')
    if path.is_file():
        for line in path.read_text(encoding='utf-8').splitlines():
            line = line.strip()
            if not line or line.startswith('#') or '=' not in line:
                continue
            key, value = line.split('=', 1)
            key, value = key.strip(), value.strip()
            if key in {'OCR_API_TOKEN', 'OCR_HOST', 'OCR_PORT', 'OCR_LANGUAGE'}:
                os.environ.setdefault(key, value.strip('\"\''))


def decode_image(payload):
    value = payload.get('imageBase64')
    if not isinstance(value, str) or len(value) > 4 * MAX_IMAGE // 3 + 4:
        raise ValueError('图片为空或超过3MB')
    try:
        raw = base64.b64decode(value, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise ValueError('图片编码无效') from exc
    if not raw or len(raw) > MAX_IMAGE:
        raise ValueError('图片为空或超过3MB')
    if not (raw.startswith(b'\x89PNG\r\n\x1a\n') or raw.startswith(b'\xff\xd8\xff')):
        raise ValueError('请使用PNG或JPEG截图')
    # 解码前校验像素数量，拒绝巨幅图片及损坏文件。
    from PIL import Image
    Image.MAX_IMAGE_PIXELS = 16000000
    try:
        with Image.open(io.BytesIO(raw)) as image:
            if image.width * image.height > 16000000 or image.format not in {'PNG', 'JPEG'}:
                raise ValueError('图片尺寸过大或格式无效')
            image.verify()
    except Exception as exc:
        raise ValueError('图片无法解码，请换一张清晰截图') from exc
    return raw


def extract_lines(results):
    lines = []
    for result in results:
        data = result.json if hasattr(result, 'json') else result
        if callable(data):
            data = data()
        if isinstance(data, str):
            data = json.loads(data)
        if not isinstance(data, dict):
            raise ValueError('PaddleOCR返回格式不兼容')
        data = data.get('res', data)
        texts, scores = data.get('rec_texts'), data.get('rec_scores', [])
        if not isinstance(texts, (list, tuple)):
            raise ValueError('PaddleOCR未返回文字行')
        for index, value in enumerate(texts):
            if not isinstance(value, str) or not value.strip():
                continue
            try:
                score = float(scores[index]) if index < len(scores) else None
            except (TypeError, ValueError):
                score = None
            if score is not None and (not math.isfinite(score) or not 0 <= score <= 1):
                score = None
            lines.append({'text': value.strip(), 'confidence': score})
    text = '\n'.join(line['text'] for line in lines)
    if len(text) > MAX_TEXT:
        raise ValueError('识别文字超过16000字，请裁切截图分次识别')
    return {'text': text, 'lines': lines, 'engine': 'PaddleOCR / PP-OCRv5'}


class OCRService:
    def __init__(self):
        self.engine = None
        self.lock = threading.Lock()

    def initialize(self):
        if self.engine is None:
            from paddleocr import PaddleOCR
            self.engine = PaddleOCR(
                ocr_version='PP-OCRv5',
                text_detection_model_name='PP-OCRv5_mobile_det',
                text_recognition_model_name='PP-OCRv5_mobile_rec',
                use_doc_orientation_classify=False,
                use_doc_unwarping=False,
                use_textline_orientation=False,
                lang=os.environ.get('OCR_LANGUAGE', 'ch'),
                device='cpu',
            )

    def recognize(self, raw):
        # 不并发使用同一个推理实例；服务忙时让客户端稍后重试。
        if not self.lock.acquire(blocking=False):
            raise BlockingIOError('OCR正在处理其他截图，请稍后重试')
        try:
            self.initialize()
            with tempfile.TemporaryDirectory(prefix='teacher-ocr-') as directory:
                file = Path(directory) / ('input.png' if raw.startswith(b'\x89PNG') else 'input.jpg')
                file.write_bytes(raw)
                return extract_lines(self.engine.predict(input=str(file)))
        finally:
            self.lock.release()


def handler_type(service, token):
    class Handler(BaseHTTPRequestHandler):
        # 不记录原始请求、图片、识别结果或Authorization。
        def log_message(self, *_args):
            pass

        def respond(self, status, body):
            content = json.dumps(body, ensure_ascii=False, allow_nan=False).encode('utf-8')
            self.send_response(status)
            self.send_header('Content-Type', 'application/json; charset=utf-8')
            self.send_header('Content-Length', str(len(content)))
            self.send_header('Cache-Control', 'no-store')
            self.end_headers()
            self.wfile.write(content)

        def authorized(self):
            expected = ('Bearer ' + token).encode('utf-8')
            return hmac.compare_digest(self.headers.get('Authorization', '').encode('utf-8'), expected)

        def do_GET(self):
            if not self.authorized():
                return self.respond(401, {'ok': False, 'message': '未获得OCR访问授权'})
            if self.path != '/health':
                return self.respond(404, {'ok': False, 'message': '接口不存在'})
            self.respond(200, {'ok': True, 'ready': service.engine is not None, 'engine': 'PaddleOCR'})

        def do_POST(self):
            if not self.authorized():
                return self.respond(401, {'ok': False, 'message': '未获得OCR访问授权'})
            if self.path != '/ocr':
                return self.respond(404, {'ok': False, 'message': '接口不存在'})
            if self.headers.get('Transfer-Encoding'):
                return self.respond(400, {'ok': False, 'message': '请求编码不受支持'})
            try:
                size = int(self.headers.get('Content-Length', '0'))
                if size <= 0 or size > MAX_BODY:
                    return self.respond(413, {'ok': False, 'message': '截图请求过大或为空'})
                self.connection.settimeout(20)
                data = json.loads(self.rfile.read(size))
                if not isinstance(data, dict):
                    raise ValueError('请求必须为JSON对象')
                raw = decode_image(data)
                result = service.recognize(raw)
                self.respond(200, {'ok': True, 'data': result})
            except BlockingIOError:
                self.respond(429, {'ok': False, 'message': 'OCR正在处理其他截图，请稍后重试'})
            except (ValueError, json.JSONDecodeError):
                self.respond(400, {'ok': False, 'message': '截图或请求格式无效，请使用3MB以内的清晰PNG/JPEG截图'})
            except Exception:
                self.respond(503, {'ok': False, 'message': 'OCR暂时不可用，请检查模型是否已下载及服务日志'})

    return Handler


def main():
    load_environment()
    parser = argparse.ArgumentParser()
    parser.add_argument('--warmup', action='store_true', help='启动前加载模型；首次需要下载模型文件')
    args = parser.parse_args()
    token = os.environ.get('OCR_API_TOKEN', '')
    if len(token) < 24:
        raise SystemExit('请先在服务端.env.local中配置至少24位的OCR_API_TOKEN')
    service = OCRService()
    if args.warmup:
        service.initialize()
    address = (os.environ.get('OCR_HOST', '127.0.0.1'), int(os.environ.get('OCR_PORT', '8866')))
    server = ThreadingHTTPServer(address, handler_type(service, token))
    server.daemon_threads = True
    print('PaddleOCR服务已启动；日志不记录图片和识别文字。', flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == '__main__':
    main()
