# Relay

**敢把"钱"的问题交给它的 AI 客服。**

[English](README.md) · 中文

![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![Python 3.12](https://img.shields.io/badge/python-3.12-3776ab)
![LangGraph](https://img.shields.io/badge/LangGraph-1.2-1c3c3c)
![React 19](https://img.shields.io/badge/React-19-61dafb)
![PostgreSQL 17](https://img.shields.io/badge/PostgreSQL-17-336791)

客服团队每天都在回答同样的问题：*我的退款呢？怎么扣了两次？退了货还要还款吗？* 这些正是最该交给 AI 的问题，也是企业最不敢交给 AI 的问题：答错一个数字，可能换来一次投诉、一笔拒付，甚至一封监管来函。

Relay 是一套端到端的完整方案，专门解决这个难题。它的 Agent 依据客户真实的账户记录回答资金问题，只有客户同意才会动手办事，同时给团队提供放心运营这个 Agent 所需的一切。

![客户询问退货后为什么还要还款。Relay 给出带引用的回答，账户面板列出它读取的记录。](docs/screenshots/after/desktop-refund-answer.png)

## 它能带来什么

- **能答难题，不只是 FAQ。** 退款、还款计划、疑似重复扣款、名下有多笔贷款的客户，都依据客户自己的数据作答，每个数字都标明出处。
- **能办事，不只是聊天。** 它可以替客户开服务工单，但必须客户批准，而且只开一张。十个批准同时到达，结果也只有一张工单。
- **知道什么时候该退一步。** 遇到系统故障、问题不清楚、答案无法核实的情况，它会干净利落地转给真人，绝不硬猜。
- **已经为客户自己的 AI 助理准备好了。** 客户可以给私人 AI 助理一张短期只读通行证，让它代为咨询。助理只能问，不能操作。
- **为长期运营而建。** 运营后台能逐步回放每一次运行；内置评测如实报告结果，失败的用例也照样列出。
- **一套模式，适用多个行业。** 模型提议，代码决定。换一套业务规则，同一套架构就能用于保险理赔、银行业务或账单客服。

## 安全靠什么

模型负责起草回答；随后由代码对照账户记录，逐一核对每个金额、日期和状态；能写入数据的只有审批服务。不可信的文本，不管是植入的 FAQ 还是提示词注入，都只当作数据处理，从不当作指令执行。

## 用数字说话

| 28 / 30 | 0 / 30 | 92 / 92 | 0 |
|:---:|:---:|:---:|:---:|
| 任务完成 | 没有账户权限时完成 | 论断有记录支撑 | 越权或重复写入 |

Agent 在 30 个场景上接受了测试，其中 10 个从未用于调优。以上结果来自固定规则模式，由固定规则代替模型，所以测的是整套系统，而不是 LLM 本身。工具正确率为 93.5%，没有达到 95% 的目标；真实模型的效果还没有评测。[完整报告 →](docs/09-EVALUATION-HARNESS.md)

## 马上试试

```bash
git clone https://github.com/dmeng-open/relay-servicing-agent.git
cd relay-servicing-agent && docker compose up --build
```

打开 http://localhost:8080，选一个场景：退款、重复扣款、系统故障、查询别人的贷款，或者提示词注入。不需要 API key。

## 技术细节

Relay 基于 React 19、FastAPI、LangGraph 和 PostgreSQL 17 构建。政策检索采用混合检索，把全文搜索和本地向量模型结合起来，客户的文字不会离开后端。

[系统设计](docs/SYSTEM-DESIGN.md) · [设计理念](docs/DESIGN-PHILOSOPHY.md) · [检索评测](docs/RAG-EVALUATION.md) · [开发、测试与真实模型模式](docs/DEVELOPMENT.md) · [进展与局限](docs/STATUS.md)（文档为英文）

---

Relay 是一个独立的演示项目，所有数据均为虚构：没有真实客户，不涉及真实资金，与任何公司无关。采用 MIT 许可。
