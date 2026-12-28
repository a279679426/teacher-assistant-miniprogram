"""安装独立OCR环境并预热模型；进度写入artifacts，不读取或输出模型Key。"""
import json
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parent.parent
SERVICE = ROOT / 'services' / 'paddleocr'
PYTHON = SERVICE / '.venv' / 'bin' / 'python'
STATUS = ROOT / 'artifacts' / 'ocr-setup-status.json'


def status(stage, completed, message):
    STATUS.parent.mkdir(parents=True, exist_ok=True)
    temporary = STATUS.with_suffix('.tmp')
    temporary.write_text(json.dumps({'stage': stage, 'completed': completed, 'total': 3, 'message': message}, ensure_ascii=False))
    temporary.replace(STATUS)


def main():
    environment = dict(os.environ)
    if Path('/etc/ssl/cert.pem').is_file():
        environment.setdefault('SSL_CERT_FILE', '/etc/ssl/cert.pem')
        environment.setdefault('REQUESTS_CA_BUNDLE', '/etc/ssl/cert.pem')
    # 优先从Paddle官方BOS下载固定模型，避免额外依赖Hugging Face连通性。
    environment.setdefault('PADDLE_PDX_MODEL_SOURCE', 'BOS')
    environment.setdefault('PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK', 'True')
    status('environment', 0, '创建项目独立Python 3.11环境')
    if not PYTHON.exists():
        subprocess.run(['uv', 'venv', '--python', '3.11', str(SERVICE / '.venv')], cwd=ROOT, env=environment, check=True)
    status('install', 1, '安装CPU推理依赖')
    subprocess.run(['uv', 'pip', 'install', '--system-certs', '--python', str(PYTHON), '-r', str(SERVICE / 'requirements.txt')], cwd=ROOT, env=environment, check=True)
    status('warmup', 2, '下载并加载PP-OCRv5模型')
    subprocess.run([str(PYTHON), '-c', 'from server import OCRService; service = OCRService(); service.initialize(); print("OCR模型预热成功", flush=True)'], cwd=SERVICE, env=environment, check=True)
    status('completed', 3, '依赖安装和模型预热完成')


if __name__ == '__main__':
    try:
        main()
    except Exception as error:
        status('failed', 0, '安装或预热失败，查看安装日志')
        print(type(error).__name__ + ': OCR安装未完成，请查看前面的错误', file=sys.stderr)
        sys.exit(1)
