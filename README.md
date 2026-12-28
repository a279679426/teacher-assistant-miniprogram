# 教师助手小程序

**简体中文** · [English](README.en.md) · [项目详情](https://a279679426.github.io/teacher-assistant-miniprogram.html)

## 老师怎么把班级群通知截图整理成日程？

把老师收到的班级通知整理成待办和日程。可以先用虚构班级熟悉操作，再为截图识别和语义整理配置服务。

```mermaid
flowchart LR
  A["班级通知"] --> B["文字或 OCR"] --> C["草稿确认"] --> D["日程与待办"]
```

## 快速开始

在项目根目录用 Node.js 初始化缺失的本地配置，再运行模拟微信环境的流程测试。

```sh
npm run config:init
npm run test:flows
```

15 项流程测试通过后，用微信开发者工具导入仓库根目录，进入「今天」查看示例。创建一条下周的活动，在日程中查找并返回今天。

## 使用说明

初始化配置后，15 项模拟流程测试通过。

模拟测试使用固定草稿。真机上的 AI 整理、OCR 和订阅提醒需要独立配置服务。密钥放在服务端，示例中不要使用真实学生资料。

## 相关文件

[project.config.json](project.config.json) · [miniprogram/pages](miniprogram/pages) · [tests/flows.test.js](tests/flows.test.js) · [docs/云开发部署说明.md](docs/%E4%BA%91%E5%BC%80%E5%8F%91%E9%83%A8%E7%BD%B2%E8%AF%B4%E6%98%8E.md)
