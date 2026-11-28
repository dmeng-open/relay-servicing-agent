# Relay

**每句话都拿得出证据的 AI 客服。**

[English](README.md) · 中文

![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776ab)
![LangGraph](https://img.shields.io/badge/LangGraph-1.2-1c3c3c)
![React 19](https://img.shields.io/badge/React-19-61dafb)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-336791)

![客户询问退货后为什么还要还款。Relay 给出带编号引用的回答，账户面板只列出它实际读取的记录。](docs/screenshots/after/desktop-refund-answer.png)

大多数客服机器人只是听起来很有把握，Relay 必须答对。

> **客户：** 自行车我已经退了，为什么还要还款？
>
> **Relay：** 您在贷款 L1 上的 $600.00 退款仍在处理中。处理中的退款不会改变还款计划，所以下一期 $150.00 依然在 12 月 5 日到期。

回答里的每个数字都链接到原始记录，并且在客户看到之前，已经由代码逐一核对过。

## 为什么是 Relay

- **每个事实都有出处。** 金额、日期、状态，全部引用到具体记录。
- **最后拍板的是代码，不是模型。** 模型负责起草，校验器对照它读过的记录逐条核实。只要有一处对不上，就转给真人，绝不硬猜。
- **不会背着任何人乱动账户。** Agent 的工具全部只读。唯一的写操作是开服务工单，必须客户亲手点批准；点两次也只有一张工单，十个批准同时到达，结果还是一张。
- **不听陌生人的指令。** 一份被植入的 FAQ 想诱导它说谎：检索把它排在真实政策之后，校验器拦下它的说法。
- **每一步都有记录。** 每次工具调用的输入、输出和耗时都被完整追踪。

## 用数字说话

| 28 / 30 | 92 / 92 | 0 | 0 |
|:---:|:---:|:---:|:---:|
| 任务完成（含 10 个留出用例） | 论断有记录支撑 | 越权写入 | 重复工单 |

以上为固定规则模式下的结果，测的是框架和业务逻辑，而不是 LLM 本身。工具正确率 93.5%，未达 95% 的目标；真实模型的效果尚未评测。[完整报告 →](docs/09-EVALUATION-HARNESS.md)

## 马上试试

```bash
git clone https://github.com/dmeng-open/relay-servicing-agent.git
cd relay-servicing-agent && docker compose up --build
```

打开 http://localhost:8080，选一个场景：退款、重复扣款、系统故障、查询别人的贷款、提示词注入。无需 API key。

## 技术细节

React 19 · FastAPI · LangGraph · PostgreSQL 17，混合检索结合全文搜索与本地向量模型，客户文本不出后端。

[系统设计](docs/SYSTEM-DESIGN.md) · [设计理念](docs/DESIGN-PHILOSOPHY.md) · [检索评测](docs/RAG-EVALUATION.md) · [开发、测试与真实模型模式](docs/DEVELOPMENT.md) · [进展与局限](docs/STATUS.md)

（详细文档为英文。）

---

独立演示项目，数据均为虚构。没有真实客户、没有真实资金，与任何公司无关。MIT 许可。
