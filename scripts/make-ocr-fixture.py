"""生成虚构通知截图，便于重复验证识别，不使用真实学生资料。"""
from pathlib import Path
import sys
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
font_path = Path(sys.argv[1]) if len(sys.argv) > 1 else Path('/System/Library/Fonts/STHeiti Medium.ttc')
if not font_path.is_file():
    raise SystemExit('请传入一个支持中文的字体文件路径')
font = ImageFont.truetype(str(font_path), 48)
heading = ImageFont.truetype(str(font_path), 62)
image = Image.new('RGB', (1300, 820), '#ffffff')
draw = ImageDraw.Draw(image)
draw.text((70, 50), '学校通知（虚构测试）', font=heading, fill='#222222')
lines = [
    '会议时间：2026年10月22日下午3:00',
    '会议地点：二楼会议室',
    '会议内容：班主任会议，请携带考勤表。',
    '学生观察：2026年10月21日',
    '5号、10号作业优秀。',
    '11号主动发言两次。',
]
for index, line in enumerate(lines):
    draw.text((70, 175 + index * 94), line, font=font, fill='#222222')
target = ROOT / 'artifacts' / 'verification' / 'ocr-notice-fixture.png'
target.parent.mkdir(parents=True, exist_ok=True)
image.save(target)
print('已生成虚构通知测试图：artifacts/verification/ocr-notice-fixture.png')
