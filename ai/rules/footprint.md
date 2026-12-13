# footprint/ 足迹

记录值得纪念的事件足迹：读完一本书、去哪里溜达了一圈、一场有意义的饭局/沟通、线下读书会等。

- 命名：描述性名称（如 `《局外人》.md`、`读书分享会.md`）或时间戳，两种并存
- Front-matter：
  ```yaml
  ---
  title: YYYYMMDD｜事件描述
  footprint_date: YYYY-MM-DD
  footprint_type: book | movie | active | ...
  ---
  ```
- 正文通常用 embed 链回素材页，如 `![[output/book/《局外人》|《局外人》]]`

### output/book/ 书籍档案

- 每本书一个文件：`《书名》.md`
- Front-matter 只放静态档案信息：`author`、`publisher`、`comment`、`cover`、`douban`（豆瓣链接，必填，格式 `https://book.douban.com/subject/<id>/`）
- **不记阅读时间**——书可以读多次，"读完"是带时间戳的事件，记在 footprint/；每重读一次就加一条新 footprint
- 历史字段 `miletone_date` 已废弃，勿再使用
