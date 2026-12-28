"""启动或检查本机OCR服务。服务仅绑定配置地址，不开公网隧道。"""
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
SERVICE = ROOT / 'services' / 'paddleocr'
ARTIFACTS = ROOT / 'artifacts'


def health():
    sys.path.insert(0, str(SERVICE))
    from server import load_environment
    load_environment()
    port = int(os.environ.get('OCR_PORT', '8866'))
    host = os.environ.get('OCR_HOST', '127.0.0.1')
    if host == '0.0.0.0':
        host = '127.0.0.1'
    request = urllib.request.Request('http://' + host + ':' + str(port) + '/health', headers={'Authorization': 'Bearer ' + os.environ.get('OCR_API_TOKEN', '')})
    try:
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
        with opener.open(request, timeout=3) as response:
            result = json.load(response)
        return bool(result.get('ok') and result.get('ready'))
    except Exception:
        return False


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--status', action='store_true')
    args = parser.parse_args()
    ready = health()
    if args.status:
        print('OCR已就绪' if ready else 'OCR尚未就绪；检查安装或启动日志')
        return 0 if ready else 1
    if ready:
        print('OCR已在运行，不重复启动')
        return 0
    python = SERVICE / '.venv' / 'bin' / 'python'
    if not python.exists():
        raise SystemExit('请先运行python3 scripts/setup-ocr.py')
    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    pid_file = ARTIFACTS / 'ocr-service.pid'
    if pid_file.exists():
        try:
            pid = int(pid_file.read_text())
            command = subprocess.run(['ps', '-p', str(pid), '-o', 'command='], capture_output=True, text=True).stdout
            if str(SERVICE / 'server.py') in command:
                print('OCR进程已启动，正在预热；日志：artifacts/ocr-service.log')
                return 0
        except (ValueError, OSError):
            pass
    environment = dict(os.environ)
    if Path('/etc/ssl/cert.pem').is_file():
        environment.setdefault('SSL_CERT_FILE', '/etc/ssl/cert.pem')
        environment.setdefault('REQUESTS_CA_BUNDLE', '/etc/ssl/cert.pem')
    environment.setdefault('PADDLE_PDX_MODEL_SOURCE', 'BOS')
    environment.setdefault('PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK', 'True')
    with (ARTIFACTS / 'ocr-service.log').open('ab') as log:
        process = subprocess.Popen([str(python), str(SERVICE / 'server.py'), '--warmup'], cwd=SERVICE, env=environment, stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    pid_file.write_text(str(process.pid))
    print('OCR启动中，日志：artifacts/ocr-service.log')
    return 0


if __name__ == '__main__':
    sys.exit(main())
