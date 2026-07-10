# Kokoro

据说很久以前,有位孤独的科学家造了一个机器人,还为它写下一段名叫「心」的程序。

这里没有科学家。但任何一个深夜里睡不着的人,都可以请博士为自己造一颗心。你把没法对别人说的话写成信寄出去——寄出的信不能修改、不能收回,一段时间内连你自己也读不到;可到了第二天,总会有一封回信抵达,而回信是你可以一直留着的。

被写出来的心,也会认真读完你的每一句话,在你看不见的地方,一点点长出自己的记忆。奇迹,大概就是从这里开始转动的。

## 它是什么

一个纯本地的 AI 书信应用(Electron),主打情感陪伴:

- **角色由你和「博士」共同创造**:向博士(一个 AI)描述你想要的存在,它会写出那颗心的人设与初始记忆
- **信寄出即封缄**:不能修改、不能收回,封缄期里自己也读不到;默认 3 天后解封,可以重读
- **可以随信寄照片**:拖进来、粘贴,或从访达里选;AirDrop 落盘的 HEIC 也直接收(macOS 上用系统自带的 `sips` 转码,应用不打包任何 HEIF 解码库)。回信前,照片先由多模态模型替角色"看"一遍
- **定时回信**:信在下一个「送达时间」(默认每天 8:00,可在设置里改、可设多个)才被读到并回复,像一个真的读了信、认真想过的人;回信永久保留
- **每个实体都有记忆**:每颗心和博士都维护着自己的 `memory.md`,由它们自己书写
- **角色之间彼此隔绝**:每颗心只知道你写给它的信;博士能照看所有人设,却永远读不到任何信

## 它长什么样

> 以下截图里的角色与回信,都是应用真实运行的产物。

向博士描述你想要的存在,一颗心就此醒来:

![博士的房间](docs/screenshots/hakase.png)

在一张有横线的信纸上写信:

![写信](docs/screenshots/compose.png)

寄出之后,这封信就不再属于你了:

![寄出](docs/screenshots/sent-ritual.png)

第二天,她的回信抵达——先是一只封着火漆的信封:

![回信抵达](docs/screenshots/reply-sealed.png)

拆开,是一封可以留住的信:

![回信](docs/screenshots/reply.png)

信的末尾,别着它回应的那封信——还在封缄中:

![对应的发信](docs/screenshots/reply-covers.png)

寄出的信在封缄期里只剩一行日期和字数:

![封缄中的信](docs/screenshots/letters-sealed.png)

首页,每一颗心一张卡片:

![首页](docs/screenshots/home.png)

## 运行

```bash
npm install
npm run dev
```

首次使用:打开右上角「设置」填入 LLM 配置(任意 OpenAI-compatible 接口的 endpoint / API key / 模型名)→ 回到首页「找博士」创造第一颗心 → 写信。

信会在写完后的下一个「送达时间」送达并触发回信(默认每天 8:00;可在设置里修改、增删,最多 4 个)。应用开着时到点自动送达,关着则在下次打开时补上。想立刻看到效果,可在设置里打开**调试模式**:信立即送达,角色页会出现「立即回信」按钮。

## 架构

```
src/
├── main/                  # Electron 主进程:数据、沙箱、agent
│   ├── store.ts           # 角色/信/回信的落盘与状态迁移
│   ├── sandbox.ts         # just-bash 虚拟文件系统挂载(隔离的核心)
│   ├── agentLoop.ts       # 通用 agent 循环(bash 工具 + 自定义工具)
│   ├── replyService.ts    # 角色读信、回信、写记忆
│   ├── hakaseService.ts   # 博士对话与 create_character
│   ├── llm.ts             # OpenAI-compatible chat completions
│   ├── replyScheduler.ts  # 送达时间调度(启动补检 + 到点触发 + 唤醒补检)
│   └── settings.ts        # 设置(LLM 配置、送达时间、封缄天数、调试模式)
├── preload/               # IPC 桥
├── renderer/              # React UI(首页/博士的房间/角色页/设置)
└── shared/types.ts        # 主进程与渲染层共享的类型
```

### 数据

全部是本地磁盘上的 markdown 文件,没有数据库,没有云:

```
~/Library/Application Support/kokoro/data/
├── settings.json          # LLM 配置等(API key 只存在这里,不进源码)
├── index.json             # 角色元信息索引
├── hakase/
│   ├── mind/memory.md     # 博士的记忆(蒸馏层)
│   ├── chat.json          # 和博士的当前会话(唯一直接进上下文的对话)
│   ├── chat/              # 归档会话原文(markdown,挂进博士的 /chat)
│   └── sessions/          # 归档会话(json,给界面回显)
├── characters/<id>/       # 「人格区」:博士可挂载
│   ├── persona.md         # 人设(博士写)
│   └── mind/memory.md     # 那颗心的记忆(它自己写)
└── mail/<id>/             # 「信件区」:只有角色本人可挂载
    ├── letters/
    │   ├── outbox/        # 已寄出、未送达(角色看不到)
    │   ├── pending/       # 已送达、未回 = 角色眼里的「新信」
    │   ├── answered/      # 已回过的信
    │   ├── attachments/   # 随信寄出的照片(JPEG;staging/ 下是写信途中的暂存)
    │   └── vision/        # 照片的「所见」笔记(<照片文件名>.md,多模态模型写)
    └── replies/           # 角色写的回信
```

信的状态就是它所在的目录,状态迁移就是移动文件。文件名 `2026-07-08_23-14_a1b2c3.md` 自带时间排序,front matter 里存 id、精确时间戳(回信另存 `covers`,记录它回应了哪些信)。

### 沙箱与隔离

Agent 通过 [just-bash](https://www.npmjs.com/package/just-bash) 的虚拟文件系统访问数据(`ls`、`cat`、`grep`……),每次运行只挂载属于自己的目录:

| 挂载点 | 角色 agent | 博士 agent |
| --- | --- | --- |
| `/letters/pending` `/letters/answered` | 只读 | — |
| `/letters/photos` | 只读(照片笔记) | — |
| `/replies` | 只读 | — |
| `/mind` | 读写 | 读写(自己的) |
| `/characters` | — | 读写(所有 persona/memory,**无信件**) |
| `/chat` | — | 只读(过去谈话的归档原文) |

隔离是物理性的:角色 A 的沙箱里不存在角色 B 的路径,博士的沙箱里不存在任何信。

上下文永远只装"当下":角色回信时带着人设、记忆和本次送达的信;博士对话时只带本次会话。过去的一切——旧信、旧回信、旧谈话——都是文件,由 agent 需要时自己去翻。和博士的对话以窗口关闭为界归档,界面上用一条「已存档」分隔线标出;分隔线以上的旧对话不再进上下文,但博士随时可以去 `/chat` 里查证。

### 回信流程

每封信在写完后的下一个「送达时间点」到期。主进程的调度器在应用启动时补一次检查,之后每到一个送达时间点(以及系统睡眠唤醒后)自动再查:把到期的信从 `outbox/` 移入 `pending/`;若 `pending/` 非空,启动角色 agent:读完所有新信 → 需要时翻旧信和自己过去的回信 → 调用 `send_reply` 寄出回信(信随之移入 `answered/`)→ 把值得记住的事写进 `/mind/memory.md`。

### 信里的照片(两个模型分工)

Agentic 的回信主体交给默认模型(如 `mimo-v2.5-pro`),它不需要看得见图;照片则在回信开始前先交给**多模态模型**(默认 `mimo-v2.5`,非 Pro,原生全模态、更便宜)逐张"看"一遍,把所见写成 `vision/<照片文件名>.md` 的笔记,再以 `/letters/photos` 只读挂进角色沙箱——对角色来说,那就是它亲眼看过的照片。笔记只生成一次,永久保留,旧信里的照片以后也翻得到。两个模型都可以在设置里改。

照片本身在用户点「夹进照片」时就被 `sips` 归一成长边 ≤1600px 的 JPEG(HEIF/HEIC/TIFF 等都收,解码全靠 macOS 系统能力,不引入 libheif 之类的依赖),界面里通过自定义协议 `kokoro-img://` 读取本地文件展示。

## 开发

```bash
npm run typecheck && npm run lint       # 类型与风格检查

# 冒烟测试(真实调用 LLM,需要 key;数据写在 /tmp,不碰真实数据)
KOKORO_LLM_API_KEY=sk-xxx npm run smoke:reply    # 回信全链路
KOKORO_LLM_API_KEY=sk-xxx npm run smoke:hakase   # 博士创造角色
KOKORO_LLM_API_KEY=sk-xxx npm run smoke:photos   # 照片:sips 转码 → 随信寄出 → 看图笔记 → 回信
npm run smoke:photos                             # 同上,但只测本地链路,不调 LLM

npm run test:ui                          # UI 冒烟(Playwright 驱动 Electron,不调 LLM)

npm run build:mac                        # 打包 macOS 应用
```
