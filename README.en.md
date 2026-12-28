# Teacher Assistant for WeChat

[简体中文](README.md) · **English** · [Project details](https://a279679426.github.io/en/teacher-assistant-miniprogram.html)

## How can teachers turn a class notice into calendar tasks in a WeChat Mini Program?

Turn classroom notices into tasks and calendar entries in WeChat. Explore a fictional class first, then connect OCR and language services.

```mermaid
flowchart LR
  A["Class notice"] --> B["Text or OCR"] --> C["Review draft"] --> D["Calendar and tasks"]
```

## Quick start

Use Node.js at the project root to initialize missing configuration and run the workflow tests in a simulated WeChat environment.

```sh
npm run config:init
npm run test:flows
```

After the 15 workflow tests pass, import the repository root in WeChat DevTools. Open Today, add an event for next week and find it in the calendar before returning to today.

## Usage notes

15 simulated tests passed after initializing the configuration.

The tests use fixed drafts. On-device AI extraction, OCR and subscription reminders require separate service setup. Keep keys on the server and use fictional student records.

## Files and resources

[project.config.json](project.config.json) · [miniprogram/pages](miniprogram/pages) · [tests/flows.test.js](tests/flows.test.js) · [docs/云开发部署说明.md](docs/%E4%BA%91%E5%BC%80%E5%8F%91%E9%83%A8%E7%BD%B2%E8%AF%B4%E6%98%8E.md)
