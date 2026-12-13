---
name: podcast-asr
description: 把播客/会议音频转成带说话人和时间戳的逐字稿。当用户说"转录这期播客""把这期播客转成文字""跑一下 ASR""语音识别成文字"时使用。底层是火山引擎豆包录音文件识别 2.0，本机命令 volc-asr。
---

# podcast-asr Skill

用本机已配置好的 `volc-asr` 命令调用火山引擎豆包录音文件识别 2.0，输出符合《播客转录 SOP》体例的逐字稿。

## 关键路径

- 命令：`~/.local/bin/volc-asr`（`~/.zshrc` 已把 `~/.local/bin` 加入 PATH；若非登录 shell 找不到，直接用绝对路径）
- 凭据：`~/.config/volc-asr/credentials.json`（权限 600，含 API Key / App ID / Resource ID）
- 转录体例规范：`raw/podcast/播客转录 SOP（Prompt 可复用）.md`
- 逐字稿与笔记落库：`raw/podcast/<节目名>/<EXX 标题>.md`

## 何时使用

- "转录这期播客""把这期播客转成文字""跑一下 ASR"
- 需要带**说话人区分**的逐字稿，用于后续 A/B 套笔记组装

不适用：实时语音、视频字幕（那两条走别的接口）。

## 执行流程

1. **定位单集音频**
   - 按 SOP 第 2 节：iTunes Lookup/Search 拿 feedUrl，或直接用已知 RSS。
   - 从 `<item><enclosure url>` 取音频直链，同时记下 `pubDate` 和 `itunes:duration`。
   - **重要**：如果该 URL 会 302 跳转（小宇宙、fireside 常见），必须先取到跳转后的**最终 CDN 地址**再交给 ASR，否则服务返回 `45000006 The audio could not be downloaded`。
     ```bash
     curl -sIL -A "Mozilla/5.0" "<enclosure url>" | grep -i "^location"
     ```

2. **跑转写**
   ```bash
   volc-asr run --url "<最终CDN地址>" --out "<临时输出目录>" --format mp3
   ```
   - 默认 `--speakers 200 --mode 1`（长音频聚类）：实测同一期 80 分钟访谈分出 4 人，比 300 档的 6 人更贴近实际人数
   - 人数多（4 人以上圆桌）或分不干净时，换 `--speakers 300`（会议多人档）
   - 产出：`transcript.txt`（`Speaker N HH:MM:SS.mmm` + 正文，段间空行）、`result.json`（原始结果，含 utterances）
   - 长时间任务可先用 `submit` 拿 `request_id`，之后 `query --task-id` 续取

3. **改格式不重跑**
   ```bash
   volc-asr render --result-json <目录>/result.json
   ```

4. **按 SOP 组装笔记**
   - 先读目标节目文件夹里已有 1–2 篇，照它的体例写，不要自创格式。
   - A 套（技术/资讯类）：章节与摘要可直接复用，或由 LLM 依据逐字稿生成。
   - B 套（人物访谈类）：通读全文后自己写导读、重拟 15–26 个章节标题。
   - 说话人编号要映射成主播/嘉宾（靠读开场判断），多余的编号按上下文并回；同音错字只在 frontmatter 和说话人标签上纠正，正文不动。
   - 自检：章节速览条目数 = 正文 `##` 数；正文发言段数 = 逐字稿 `Speaker N` 行数。

## 常用命令

```bash
volc-asr auth-check                                   # 检查凭据
volc-asr submit --url <URL> --speakers 300            # 只提交
volc-asr query  --task-id <request-id>                # 查结果
volc-asr run    --url <URL> --out <dir> --speakers 300 # 一条龙
volc-asr render --result-json <dir>/result.json       # 重出逐字稿
```

## 约束与坑

- 单文件 ≤ 4 小时、≤ 512MB；超长先切片（`ffmpeg -ss/-to`）。
- 说话人分离要求 `language` 不指定或为 `zh-CN`；命令已固定传 `zh-CN`，需要别的语种时显式改。
- 输出给的是 `Speaker 1/2/3` 聚类编号，不是真实姓名；认名字靠上下文，不靠模型。
- 计费：0.8 元/小时音频，当前仍有免费额度；批量跑之前先 `auth-check`。
- 不要外借 `credentials.json`，不要把 Key 写进笔记或脚本明文。

## 排错

- `45000006`：音频下载失败 → 换最终 CDN 地址，或确认该 URL 公网可直连（本地 `curl -L` 能下到非 0 字节）。
- `45000001`：半小时内提交总时长超限 → 降低并发/分批。
- 查询一直 `20000001/20000002`：仍在处理，继续轮询；`run` 默认等 900 秒。
