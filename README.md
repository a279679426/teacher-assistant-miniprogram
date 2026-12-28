# 教师助手小程序 / teacher-assistant-miniprogram

简体中文 · [English](README.en.md)

**把录入、OCR 和常用班级工作流做成微信小程序。**

WeChat teacher assistant with OCR and cloud functions.

适合用虚构班级和练习图片演示，并配套云函数与 OCR 服务。

## 项目入口

[project.config.json](project.config.json)

## 当前范围

云服务及 OCR 连接需要环境配置。

---

<!-- catalog-intro-end -->
## 教师助手

本目录是“教师助手”项目的源文件夹，后续需求、设计、代码和项目资料统一在这里维护。

- 项目根目录：`/Users/root1/Desktop/ai街头采访/教师助手`
- 建立日期：2026-10-21
- 当前阶段：v0.1 本地可运行版，云函数已准备，尚未开通或部署云开发。

## 项目文档

- [项目方案](项目方案.md)：产品定位、载体选择、功能流程、首版范围、技术思路和试用计划。
- [原始需求记录](docs/原始需求记录.md)：用户提供的需求及与教师的聊天素材。
- [本地运行与试用](docs/本地运行与试用.md)：如何在微信开发者工具中体验和测试。
- [模型与OCR配置](docs/模型与OCR配置.md)：Agnes AI Key填写位置、模型核验和PaddleOCR部署。
- [云开发部署说明](docs/云开发部署说明.md)：模型、截图识别、订阅提醒和数据权限的配置步骤。
- [开发与验证记录](docs/开发与验证记录.md)：本版完成范围、检查结果和待真机验证项目。
- [小程序名称、简称、介绍及头像](发布资料/小程序信息.md)：可用于填写微信后台的基础信息。

## 当前方案建议

以微信小程序作为首版正式入口，围绕一个统一输入框提供智能提醒和学生成长记录；后续补充电脑网页，有稳定使用需求后再评估独立 App。

这是当前方案建议，技术框架、提醒通道和具体排期尚待验证后确定。

## 当前可以使用

- “今天、随手记、学生、我的”四个主页面，以及班级管理、学生详情和事项详情。
- 通知/观察的AI语义整理、多人归档确认、任务完成、事项修改与撤销。
- 学生时间线、照片持久保存、记录检索、阶段小结和本机生成的成长录 PDF。
- 班级名单导入、完整照片备份与恢复、数据清空及可关闭的学生观察提示。

初次进入提供虚构示例；建立自己的班级后移除示例资料。默认资料仅保存在本机。AI语义整理默认经本机后端（开发者工具）或微信云函数调用Agnes，连接失败不退回规则。手机端、微信订阅提醒仍需完成云开发部署。

## 工程结构

```text
教师助手/
├── miniprogram/                 # 小程序代码根目录，无前端第三方依赖
│   ├── app.js / app.json / app.wxss
│   ├── config.js                # 云环境ID、模板ID、测试配置入口
│   ├── config.ai-test.js        # 临时直连Key，Git忽略；测试包会包含
│   ├── pages/                   # 四个主页面及详情页
│   ├── lib/                     # 日期、解析、存储、附件、备份、PDF
│   └── assets/                  # 导航图标
├── cloudfunctions/teacherAssistant/  # Agnes聊天接口、OCR转发与提醒调度
├── services/paddleocr/          # 自建PaddleOCR CPU服务
├── scripts/                    # 静态检查、共享模块同步
├── tests/                      # Node内置测试，无需安装依赖
├── docs/
└── project.config.json         # 保留原AppID；声明小程序与云函数目录
```

微信开发者工具继续打开当前项目根目录即可，代码目录已在 `project.config.json` 中指向 `miniprogram/`，无需重新导入子目录，也不需要构建 npm。

```bash
npm run check
npm test
```

修改共享日期工具后运行 `npm run sync:shared`，再测试和部署云函数。

学生真实姓名、成绩、照片、视频和访问密钥不应提交到未来的代码仓库。需求验证优先使用虚构或脱敏样例。本地 PDF 为页面图像式导出，当前不支持文本搜索和无障碍文本读取。

## 模型与截图识别

目标模型改为 Agnes AI 3.0 Flash，截图走自建 PaddleOCR 后回填文字供老师核对。模型只接收文字与学生编号；成长照片继续作为本机附件。

本机填 Key：`cloudfunctions/teacherAssistant/.env.local` 的 `AI_API_KEY`。模型 ID 和接口地址在同一文件；已验证账号模型列表包含该 ID，虚构样例真实调用通过；当前仍不是已上线服务。开通云开发后还需将这些字段配置到云函数环境变量。

```bash
npm run config:init  # 仅创建不存在的配置，不覆盖已有Key
npm run models      # 手动联网查看账号模型列表
npm run test:model  # 手动调用虚构样例，可能消耗平台额度
```

PaddleOCR 需要另外部署 Python 服务；详见[模型与OCR配置](docs/模型与OCR配置.md)。

本机 PaddleOCR 已安装并启动，真实虚构通知截图识别通过。重启电脑后使用 `npm run ocr:start` 启动，`npm run ocr:status` 检查。它目前只监听本机；手机和远程云函数仍需完成相应部署。

## 2026-10-24：默认使用真实模型

此前小程序默认本地规则，虽已测通模型后端，入口没有接通。现已移除该默认分支和开关：点击整理均调用模型，由模型决定事件边界，失败保留原文并显示错误。

未开通云开发时，可用`npm run dev`启动本机后端；开发者工具通过`localApiUrl`连接。2026-10-24按用户要求另加临时手机直连，目前已启用：`npm run ai:test:on`从后端配置复制Key至`miniprogram/config.ai-test.js`，开发版/体验版直接请求Agnes，云环境优先。需要在微信后台添加`https://apihub.agnes-ai.com`为request合法域名，并重新上传体验版；手机无需连接电脑后端。文字整理与成长小结可直连，PaddleOCR和微信提醒仍需部署。

`npm run ai:test:off`关闭临时直连并移除当前小程序配置中的Key。测试包中的Key可提取，关闭无法撤销旧包中已分发的Key；正式发布前须清理测试配置、更新包并在平台撤销旧测试Key。新电脑先执行`npm run config:init`创建默认关闭的测试配置。`npm run test:direct-ai`用虚构资料真实验证小程序直连调用；不代表真机域名校验已通过。

`npm run test:semantic` 会从小程序API入口实际调用模型，用虚构样例验证同一事件跨标点合并、不同事件分开；会消耗模型额度。
