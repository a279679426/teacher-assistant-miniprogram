# Agnes AI 与 PaddleOCR 配置

## 先填 Key

2026-10-24按用户要求增加了**临时手机直连测试**，当前已启用。测试包中的Key可被提取；该方式只在开发版与体验版执行，正式版禁用调用，但正式发布前仍须移除Key并更新代码包。

- 临时配置：`miniprogram/config.ai-test.js`，字段`apiKey`。脚本已从既有后端配置复制，不在聊天、日志中输出。此文件被Git忽略，但会进入微信测试包。
- 开启：`npm run ai:test:on`；关闭并移除包内Key：`npm run ai:test:off`。关闭不能让已分发旧包中的Key失效，撤销需在Agnes后台完成。
- 新电脑先执行`npm run config:init`，会创建默认关闭的测试配置。
- 微信公众平台 → 开发管理 → 开发设置 → 服务器域名：将`https://apihub.agnes-ai.com`加入**request合法域名**。若微信后台拒绝该域名，需使用符合要求的自有HTTPS后端或云开发；嵌入Key不能绕过域名校验。
- 重新上传并设置体验版后，在“随手记”应显示`agnes-3.0-flash · 直连测试`。当前支持文字语义整理和成长小结；手机PaddleOCR与微信提醒仍需部署服务。
- `npm run test:direct-ai`使用虚构记录经小程序API入口真实请求，不经过电脑本机后端；这不代表真机微信域名检查已通过。

云开发一旦配置，优先使用云端，不使用临时直连。[Agnes接口文档](https://www.agnes-ai.com/zh-Hans/docs/overview)说明了Bearer认证及Key保管要求。

本机已经创建：`cloudfunctions/teacherAssistant/.env.local`。

只把 Agnes AI 的 Key 填到这一行等号后面，不需要加引号：

```dotenv
AI_API_KEY=你的实际Key
```

接口和目标模型已预填；模型请求默认最多等待45秒（`AI_TIMEOUT_MS`可在5000—50000毫秒内配置）：

```dotenv
AI_API_URL=https://apihub.agnes-ai.com/v1/chat/completions
AI_MODEL=agnes-3.0-flash
```

按需求选择 3.0 Flash，不自动回退其他模型。2026-10-21 核对时，官网展示 3.0 Flash，但公开快速开始和模型详情页仍主要列出 `agnes-2.5-flash`，随后已用你的账号完成核验：模型列表包含 `agnes-3.0-flash`，虚构通知和学生观察的实际调用、结构校验通过。补充调用曾遇到一次网络连接失败；再次测试时，基础提取和成长小结均实际调用成功，小结日期与来源引用校验通过。更全面效果和网络稳定性仍需试用。在项目根目录可执行：

```bash
npm run models
npm run test:model
```

第一个命令尝试读取平台模型列表；第二个会调用一次实际模型，仅发送内置虚构的会议和学生观察样例，可能消耗平台额度。若平台列表不支持读取，在后台核对模型 ID，修改 `AI_MODEL`；不会静默替换模型。测试仅核验连通性、结构和基本提取，不证明真实教学场景效果。

`.env.local` 已被 Git 忽略。脚本不打印 Key；环境变量优先于文件。新电脑可运行 `npm run config:init` 生成配置，已有文件不会覆盖。实际部署时，将文件里的字段配置到**云函数控制台环境变量**，不要依赖上传隐藏文件。不要把 Key 填进 `miniprogram/config.js`。

## 截图识别的路径

```text
老师点“识别通知截图” → 临时云存储 → 云函数校验身份及凭证
  → 自建 PaddleOCR → 文字回填输入框 → 老师核对日期和学号
  → 点“整理一下” → Agnes AI → 核对并保存
```

成长录照片只作为记录附件保存在本机；模型请求仅包含文字与学生编号。OCR 不调用 Agnes AI；OCR 服务与文字模型可以分别配置和排查。每次识别一张 PNG/JPEG，单张不超过 3MB，文字不超过 4000 字。

PaddleOCR 使用开源 CPU 推理，没有商业 OCR 按次调用的接口费；机器、内存、模型下载和服务器资源仍有成本。它需要运行一个 Python 服务，不能直接把 Python 推理库塞进小程序或当前 Node 云函数。

## 本机启动 PaddleOCR

服务代码位于 `services/paddleocr/`。使用 Python 3.11；建议 Linux x86_64 服务器或支持相应 PaddlePaddle 安装包的开发环境。项目提供固定版本配置，已在本机 Apple Silicon macOS / Python 3.11 实际安装、预热和识别；其他机器仍需验证。

项目提供自动安装和后台启动命令（需要已安装 `uv`；创建项目自己的 Python 3.11 环境）：

```bash
npm run ocr:setup
npm run ocr:start
npm run ocr:status
```

如官方 PyPI 下载超时，可仅对这一次安装使用清华镜像，不修改全局配置：

```bash
UV_DEFAULT_INDEX=https://pypi.tuna.tsinghua.edu.cn/simple npm run ocr:setup
```

启动日志位于 `artifacts/ocr-service.log`。开发环境服务只监听本机地址，不自动开公网访问。

也可从项目根目录进入服务目录手动运行：

```bash
cd services/paddleocr
python3.11 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python server.py --warmup
```

首次启动需要下载 PP-OCRv5 模型。使用 mobile 检测和识别模型，关闭文档矫正及方向分类；旋转、模糊或复杂排版截图可能识别不准，请先裁切并保持文字正向。模型加载完成后再联调，避免首次下载超时。

本机 OCR 口令已经自动生成，并同时写入：

- `cloudfunctions/teacherAssistant/.env.local` 的 `OCR_API_TOKEN`
- `services/paddleocr/.env.local` 的 `OCR_API_TOKEN`

两处必须一致。这是自己服务的访问口令，不是要去购买的 OCR Key。

本机服务默认监听 `127.0.0.1:8866`。云函数**本地调试**可使用已预填的 `http://127.0.0.1:8866/ocr`；远程微信云函数无法访问你电脑的 localhost。

## 真实截图验收

用项目独立 Python 生成虚构通知截图，再检测识别结果：

```bash
services/paddleocr/.venv/bin/python scripts/make-ocr-fixture.py
npm run test:ocr
npm run test:ocr-model
```

字体默认使用本机 macOS 的黑体；其他系统将中文字体路径作为 `make-ocr-fixture.py` 的第一个参数传入。`test:ocr-model` 会把虚构截图的识别文字发给 Agnes AI，验证会议时间和多人归档，可能消耗模型额度。测试报告保存在 `artifacts/verification/paddleocr-live-test.json`。

## Docker 方式

在项目根目录构建并运行：

```bash
docker build -t teacher-paddleocr services/paddleocr
docker run --name teacher-paddleocr --env-file services/paddleocr/.env.local -e OCR_HOST=0.0.0.0 -p 127.0.0.1:8866:8866 teacher-paddleocr
```

服务以非 root 用户运行。容器首次启动仍需下载模型；尚未在本机进行镜像构建和实际推理验证。仅监听宿主机回环地址时，需要服务器上的反向代理提供外部 HTTPS。

## 部署到服务器和微信云函数

1. 将 OCR 服务部署到自己的服务器或容器平台，运行依赖安装与模型预热，配置 HTTPS 反向代理；请求体上限至少 5MB，推理超时至少 60 秒。
2. 在云函数控制台填写 `OCR_API_URL=https://你的OCR域名/ocr`，以及与 OCR 服务一致的 `OCR_API_TOKEN`。客户端不接触这个口令。
3. 配置 `AI_API_URL`、`AI_API_KEY`、`AI_MODEL`，上传部署 `teacherAssistant` 云函数；设置函数超时至少 60 秒。
4. 按《云开发部署说明》建立集合、存储权限，在 `miniprogram/config.js` 填云环境 ID。
5. 先使用虚构通知截图测试，确认文字回填可修改、日期正确；再测试 AI 文字整理。

服务仅提供带 Bearer 认证的 `GET /health` 和 `POST /ocr`。图片校验格式、体积、像素数量，识别临时文件在结束时清理；单实例串行推理，忙时返回 429。云端临时上传在前后端处理结束后均尝试删除，仍需配置 `analysis/` 存储生命周期应对异常退出。服务不记录请求图片、识别文字或认证头；部署的反向代理也应避免记录请求正文及认证头。

## 已验证与待验证

已通过 Node 自动化、Python HTTP/图片校验/临时文件清理测试及微信模板编译。真实 Agnes 模型的通知提取与成长小结均已通过虚构样例调用；PaddleOCR已实际安装、下载模型并在本机启动，虚构通知截图识别通过，首次实测约1.3秒。

仍需：更多模型效果和网络稳定性验证、开通云环境、将 OCR 部署为云函数可访问的 HTTPS 服务、部署云函数、手机真机联调。目前OCR监听电脑回环地址，微信远程云函数不能直接访问。

## 官方文档

- [Agnes AI 概述](https://www.agnes-ai.com/zh-Hans/docs/overview)
- [Agnes AI 快速开始](https://www.agnes-ai.com/zh-Hans/docs/quickstart)
- [当前公开的 2.5 Flash 接口说明](https://www.agnes-ai.com/zh-Hans/docs/agnes-25-flash)
- [PaddleOCR 3.3 通用 OCR 用法](https://github.com/PaddlePaddle/PaddleOCR/blob/release/3.3/docs/version3.x/pipeline_usage/OCR.en.md)

## 小程序真正使用模型的入口

2026-10-24起，“整理一下”默认调用模型，不再提供默认为关闭的AI开关，也不在失败时回退至本地规则。开发者工具里通过 `npm run dev` 启动本机后端，读取同一个后端配置；微信云环境部署后通过 `wx.cloud.callFunction` 使用相同的AI服务逻辑。名单姓名尽量在前端替换为学号，照片不随文字发送。

若微信开发者工具拦截回环地址，需要账号使用者同意本项目的开发域名设置调整。该设置不会改变Agnes的HTTPS证书验证。真机需配置云环境，不能访问电脑的localhost。
