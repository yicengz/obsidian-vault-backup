---
title: 播客转录 Bot 自研指南（Grok Bot × 火山引擎豆包 ASR）
description: 从苹果播客链接到 Obsidian 笔记的全链路实现文档，ASR 环节替换为火山引擎录音文件识别 API
tags:
  - podcast
  - ASR
  - 火山引擎
  - 工程实现
created: 2026-11-25
---

# 播客转录 Bot 自研指南（Grok Bot × 火山引擎豆包 ASR）

> 目标：给一个 Grok Bot（或任意自建后端）实现「输入播客单集链接 → 输出带说话人与时间戳的逐字稿 → 组装 Obsidian 笔记」的能力。
> 本文档对应人工流水线见同目录《播客转录流程图.html》，本地命令行方案见 `ai/skill/podcast-asr/SKILL.md`。

## 0. 全链路总览

```
苹果播客/小宇宙链接
        │
  ① 发现音频地址（iTunes Lookup → RSS enclosure／小宇宙内嵌 JSON）
        ▼
  CDN 直链（m4a，公网可匿名下载）
        │
  ② curl 下载 → ③ ffmpeg 转 64kbps 单声道 mp3
        ▼
  ④ 取得公网可访问的音频 URL（直链原样用，或上传火山 TOS）
        │
  ⑤ 火山录音文件识别：submit 提交 → 轮询 query → result.json
        ▼
  ⑥ 渲染成 transcript.txt（Speaker N + 毫秒时间戳，对齐现有组装器契约）
        │
  ⑦ 说话人内证、写 cfg、build_note.py 组装、校验 → 写入 vault
```

Bot 内部建议拆成五个无状态模块 + 一张任务表：

| 模块 | 输入 | 输出 |
| --- | --- | --- |
| discover | 单集 URL | 音频直链、标题、发布时间、时长、shownotes |
| media | 音频直链 | 本地压缩后 mp3 + 公网可拉取 URL |
| asr | 音频 URL | 火山原始 result.json |
| render | result.json | `transcript.txt`（现有契约格式） |
| assemble | transcript.txt + cfg | Obsidian Markdown |

## 1. 阶段一：发现音频地址

### 路径 A：苹果链接 → iTunes Lookup → RSS（标准路径）

苹果单集页 URL 形如 `https://podcasts.apple.com/cn/podcast/…/id1552904790`，页面本身不含 RSS，需要先用路径里的节目数字 ID 调 Apple 公开接口：

```bash
curl "https://itunes.apple.com/lookup?id=1552904790&entity=podcast"
```

返回 JSON 的 `results[0].feedUrl` 即 RSS 地址。拿到 RSS 后解析 XML：每个单集是一个 `<item>`，音频在 `<enclosure url="…m4a" length="…" type="audio/x-m4a"/>`，同时可取 `<pubDate>` 和 `<itunes:duration>`。

### 路径 B：小宇宙单集页内嵌 JSON（实测稳定的兜底路径）

部分自建 RSS 有访问控制（本仓库踩过七牛 Tengine IP 白名单 403、`/rss/<id>` 404）。小宇宙单集页可匿名抓取，音频地址直接嵌在页面 JSON 里：

```bash
curl -s -A "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15" \
  "https://www.xiaoyuzhoufm.com/episode/<24位hex>" -o episode.html
```

解析 `<script id="__NEXT_DATA__" type="application/json">` 内的 JSON，递归找到含目标 `eid` 的对象，读取：

- `enclosure.url`：音频 CDN 直链（域名为 `media.xyzcdn.net`）
- `media.size`、`mimeType`、`duration`（秒）、`pubDate`、`shownotes`

### 302 跳转必须跟到最终地址

小宇宙、fireside 等 enclosure 常见 302。火山服务端自己拉取音频，拿到中间地址会报 `45000006 The audio could not be downloaded`。提交前先确认最终地址：

```bash
curl -sIL -A "Mozilla/5.0" "<enclosure url>" | grep -i "^location"
```

本仓库实测 `media.xyzcdn.net` 直链匿名 HTTP 200、可全量下载，无需 cookie。

## 2. 阶段二：下载与本地转码

```bash
# 下载原始 m4a
curl -s -A "Mozilla/5.0" -o ep.m4a "<最终 CDN 直链>"

# 转单声道 64kbps 48kHz mp3，人声访谈足够，体积约减半
ffmpeg -y -i ep.m4a -ac 1 -codec:a libmp3lame -b:a 64k ep_64k.mp3
```

火山标准版约束：文件 ≤ 512 MB、时长 ≤ 5 小时、容器支持 wav / mp3 / ogg（提交参数 `format` 仅接受这几种与 raw）。超长音频先切片：

```bash
ffmpeg -i ep_64k.mp3 -ss 00:00:00 -to 04:30:00 -c copy part1.mp3
```

## 3. 阶段三：给音频一个公网 URL

火山录音文件识别是异步接口，`audio.url` 要求服务端能直接 GET 到，Bot 有两个选择：

1. **直接传 CDN 直链**：最简单，前提是链接无时效签名或签名有效期覆盖整个转写窗口。先本地 `curl -L` 验证能下到非 0 文件。
2. **上传火山引擎对象存储 TOS（推荐生产用法）**：Bot 把压缩后的 mp3 上传到自己的 TOS bucket，用 TOS 对象 URL 提交，可控、可设生命周期自动清理，也避免第三方 CDN 防盗链和过期问题。

## 4. 阶段四：火山引擎豆包录音文件识别（核心）

### 4.1 产品选型

| 版本 | 接口后缀 | 适用 | SLA / 特点 |
| --- | --- | --- | --- |
| 标准版 AUC | `/api/v3/auc/bigmodel/submit`、`/query` | 长音频播客主力，≤5h、≤512MB | submit + 轮询，通常数分钟到数十分钟 |
| 极速版 Flash | `/api/v3/auc/bigmodel/recognize/flash` | 短音频、近实时 | 单接口快速返回，不适合 1 小时以上播客 |
| 闲时版 Idle | `/api/v3/auc/bigmodel/idle/submit`、`/query` | 批量、可等待的离线任务 | 进闲时队列，24h 内完成，适合囤稿降本 |

### 4.2 鉴权头

新版控制台只用两个核心头，外加客户端生成的任务 ID：

| Header | 取值 |
| --- | --- |
| `X-Api-Key` | 控制台获取的 APP Key |
| `X-Api-Resource-Id` | 模型 1.0：`volc.bigasr.auc`；模型 2.0：`volc.seedasr.auc` |
| `X-Api-Request-Id` | 客户端生成的 UUID，即任务 ID，submit 和 query 复用同一个 |
| `X-Api-Sequence` | 固定 `-1` |

旧版控制台用 `X-Api-App-Key` + `X-Api-Access-Key` 一对头，以你控制台「快速入门」页为准。密钥只放环境变量或密钥管理，不要写进代码仓库和笔记。

### 4.3 提交任务

`POST https://openspeech.bytedance.com/api/v3/auc/bigmodel/submit`

```json
{
  "user": { "uid": "podcast-bot-001" },
  "audio": {
    "format": "mp3",
    "url": "https://your-bucket.tos-cn-beijing.volces.com/ep_64k.mp3",
    "channel": 1
  },
  "request": {
    "model_name": "bigmodel",
    "show_utterances": true,
    "enable_speaker_info": true,
    "ssd_version": "200",
    "ssd_mode": 1,
    "enable_itn": true,
    "enable_punc": true,
    "enable_ddc": false,
    "corpus": "{\"hotwords\":[{\"word\":\"辜朝明\"},{\"word\":\"鲍曼\"},{\"word\":\"张庆燮\"}]}"
  }
}
```

关键参数说明：

- `show_utterances: true` 必开，否则没有分句、时间戳和说话人字段。
- `enable_speaker_info: true` 开启说话人聚类分离，10 人以内效果较好；仅在 language 为空或 `zh-CN` 时生效。
- `ssd_version`：`"200"` 是非会议场景，建议 ≤5 人，播客两人对谈选它；`"300"` 走声纹匹配，适合多人会议。`ssd_mode: 1` 是聚类模式，适配 3 分钟以上长音频。
- `enable_ddc`（语义顺滑）建议关闭：它会删停顿词和重复词，转录底稿要保留口语原貌。
- `corpus.hotwords` 放人名、专业术语热词，能显著降低嘉宾名字和金融词汇的错字率。
- 也可在顶层传 `callback` / `callback_data`，完成后由火山回调你的服务，省掉轮询。

### 4.4 轮询结果

`POST https://openspeech.bytedance.com/api/v3/auc/bigmodel/query`，body 为空 JSON `{}`，任务 ID 放在请求头 `X-Api-Request-Id`。

状态看响应头 `X-Api-Status-Code`：

| 状态码 | 含义 | Bot 动作 |
| --- | --- | --- |
| `20000000` | 成功 | 解析 body |
| `20000001` | 处理中 | 退避后继续轮询 |
| `20000002` | 队列中 | 继续等 |
| `20000003` | 静音音频 | 标记失败，人工检查源文件 |
| `45000001` | 参数无效 / 重复请求 | 不重试，修参数 |
| `45000131` | 半小时提交总时长超限 | 降并发、分批 |
| `45000132` | 超 512MB | 重新压缩或切片 |
| `55000031` | 服务繁忙 | 指数退避重试 |

每次响应头里的 `X-Tt-Logid` 要落日志，工单排查全靠它。

### 4.5 返回结构

```json
{
  "audio_info": { "duration": 6325000 },
  "result": {
    "text": "整段音频的纯文本……",
    "utterances": [
      {
        "definite": true,
        "start_time": 16830,
        "end_time": 21450,
        "text": "这一句的文本……",
        "additions": { "speaker": "1" },
        "words": [ { "start_time": 16830, "end_time": 17210, "text": "这" } ]
      }
    ]
  }
}
```

- `start_time` / `end_time` 单位是毫秒。
- 说话人编号在 `utterances[].additions.speaker`（字段名以你实际拿到的 result.json 为准，先打印一份样本核对）。
- 原始 result.json 要原样落盘，改渲染格式时直接重放，不必重新计费转写。

## 5. 阶段五：渲染成现有 transcript.txt 契约

现有组装器 `build_note.py` 的段头正则为：

```
^Speaker (\d+) (\d{2}:\d{2}:\d{2}\.\d{3})\s*$
```

即每段一行 `Speaker N HH:MM:SS.mmm`，空一行后接正文，段间再空行。参考渲染逻辑：

```python
import json

def ms_to_ts(ms: int) -> str:
    h, rem = divmod(ms, 3600_000)
    m, rem = divmod(rem, 60_000)
    s, milli = divmod(rem, 1000)
    return f"{h:02d}:{m:02d}:{s:02d}.{milli:03d}"

def render(result_json_path: str, out_path: str) -> None:
    data = json.load(open(result_json_path, encoding="utf-8"))
    lines = []
    for u in data["result"]["utterances"]:
        speaker = u.get("additions", {}).get("speaker", "1")
        lines.append(f"Speaker {speaker} {ms_to_ts(u['start_time'])}")
        lines.append(u["text"].strip())
        lines.append("")
    open(out_path, "w", encoding="utf-8").write("\n".join(lines))
```

Python 参考骨架（submit + 轮询）：

```python
import time, uuid, requests

BASE = "https://openspeech.bytedance.com/api/v3/auc/bigmodel"

def _headers(task_id: str) -> dict:
    return {
        "X-Api-Key": API_KEY,
        "X-Api-Resource-Id": "volc.seedasr.auc",
        "X-Api-Request-Id": task_id,
        "X-Api-Sequence": "-1",
        "Content-Type": "application/json",
    }

def submit(audio_url: str) -> str:
    task_id = str(uuid.uuid4())
    body = {
        "user": {"uid": "podcast-bot"},
        "audio": {"format": "mp3", "url": audio_url, "channel": 1},
        "request": {
            "model_name": "bigmodel",
            "show_utterances": True,
            "enable_speaker_info": True,
            "ssd_version": "200",
            "ssd_mode": 1,
            "enable_punc": True,
            "enable_itn": True,
            "enable_ddc": False,
        },
    }
    r = requests.post(f"{BASE}/submit", headers=_headers(task_id), json=body, timeout=30)
    assert r.headers.get("X-Api-Status-Code") == "20000000", r.headers
    return task_id

def query_until_done(task_id: str, interval: int = 10, max_wait: int = 1800) -> dict:
    deadline = time.time() + max_wait
    while time.time() < deadline:
        r = requests.post(f"{BASE}/query", headers=_headers(task_id), json={}, timeout=30)
        code = r.headers.get("X-Api-Status-Code")
        if code == "20000000":
            return r.json()
        if code not in ("20000001", "20000002"):
            raise RuntimeError(f"ASR failed {code} {r.headers.get('X-Api-Message')}")
        time.sleep(interval)
    raise TimeoutError(task_id)
```

## 6. 阶段六：说话人考证与笔记组装

ASR 给的永远是聚类编号，不是真名。后续环节保持现有 SOP 不变：

1. 通读逐字稿，靠开场白、自我介绍、互相称呼内证每个 Speaker 编号对应的真人，留意是否出现第三位发言人。
2. 写 cfg：`title / podcast / transcribed_at / publish_date / intro / keywords / summary / speaker_summaries / qa / chapters / name_map`。
3. 章节 `ts` 必须是逐字稿里真实存在的段时间戳，首章强制等于第一段，全部升序。
4. `build_note.py` 组装，校验脚本核对：正文段数 = 源段数、章节数一致、无 `Speaker ` 残留、导读不碰黑名单用语。
5. 铁律：逐字稿正文一字不改，ASR 错字错名（如把「学姐」识成「齐雪」）原样保留，只在 `name_map` 和导读里用真名。

Grok Bot 可以把第 1–3 步交给 LLM 自动生成 cfg 初稿，但章节时间戳命中校验、段数一致性这类硬检查必须留给脚本，不要让模型自由发挥。

## 7. 工程化清单

- **任务表**：每条单集一行，持久化 `episode_id / 音频 URL / task_id(X-Api-Request-Id) / 状态 / result.json 路径 / 重试次数`，进程重启可续跑。
- **幂等**：`X-Api-Request-Id` 用确定性 UUID（例如对 episode 音频 URL 做 uuid5），同一集重试复用同一 ID，避免重复计费。
- **轮询 vs 回调**：自用 Bot 轮询即可（10 秒间隔、指数退避、封顶 30 分钟）；要做服务化就接 `callback`。
- **限流**：`45000131` 是半小时提交音频总时长超限，批量入库走队列限流，囤稿优先用闲时版。
- **密钥**：`X-Api-Key` 走环境变量/密钥管理，TOS 桶设过期生命周期，日志脱敏。
- **可观测**：记录每次请求的 `X-Tt-Logid`、音频时长、计费版本、各阶段耗时。
- **失败兜底**：CDN 拉取失败换 TOS 中转；分离人数不准时 `ssd_version` 在 200/300 之间切换重跑；超长切片后按时间偏移拼接段头时间戳。

## 8. 与旧妙记方案的映射

| 旧链路（飞书妙记） | 新链路（火山豆包 ASR） |
| --- | --- |
| lark-cli drive 上传换 file_token | TOS 上传或直接给公网 CDN URL |
| minutes +upload 创建妙记 | `auc/bigmodel/submit` |
| minutes +detail --wait-ready 轮询 | `auc/bigmodel/query` + 状态码判断 |
| 妙记云端 ASR、说话人分离 | 豆包 bigmodel + `enable_speaker_info` + SSD 200 |
| 导出 transcript.txt | 自研 render：utterances → Speaker 段格式 |
| 之后的 cfg / build_note / 校验 | 完全复用，不改 |

## 9. 参考文档（火山引擎官方）

- 大模型录音文件识别标准版 API：https://www.volcengine.com/docs/6561/1354868
- 任务提交参数（模型名、SSD、限制）：https://docs.volcengine.com/docs/6561/2606791
- 大模型录音文件极速版：https://www.volcengine.com/docs/6561/1631584
- 大模型录音文件闲时版：https://docs.volcengine.com/docs/6561/1840838
- 说话人分离最佳实践：https://docs.volcengine.com/docs/doubao-voice/speaker-separation
- 语音妙记（含总结/章节等附加能力，可选）：https://docs.volcengine.com/docs/6561/1798094

## 10. 开工前需要你自己确认的四件事

1. 控制台是新版还是旧版鉴权（决定用 `X-Api-Key` 还是 App-Key/Access-Key 一对头）。
2. 开通的资源 ID 是 `volc.bigasr.auc`（1.0）还是 `volc.seedasr.auc`（2.0）。
3. 是否开 TOS bucket 做音频中转；不开就只提交验证过的长效公网直链。
4. 先用一集 10 分钟样片跑通 submit → query → render，再上 1 小时以上的完整播客。
