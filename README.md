# 网页钢琴 · Web Piano

纯前端的网页钢琴：触摸或鼠标点键演奏，电脑键盘也能弹，还支持导入 `.mid` 文件自动演奏。
没有构建步骤、没有依赖，直接把整个目录丢到 GitHub Pages 就能用。

## 部署到 GitHub Pages

```bash
# 在本目录里
git init
git add .
git commit -m "web piano"
git branch -M main
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

然后到仓库页面 **Settings → Pages**：

- Source 选 **Deploy from a branch**
- Branch 选 **main**，目录选 **/ (root)**
- 保存，等一两分钟

访问 `https://<你的用户名>.github.io/<仓库名>/` 即可。

> 如果你的仓库根目录不是这个文件夹（比如想放在 `docs/` 子目录里），把 Branch 目录改成 `/docs`，
> 或者把这个目录里的内容直接放到仓库根目录。

## 文件结构

```
.
├── index.html            页面结构（只有标记，没有内联脚本）
├── css/
│   └── style.css         全部样式，按区块注释分区
└── js/
    ├── main.js           入口：把各模块接起来、绑定设置面板
    ├── notes.js          音高换算（音名 / 频率 / 黑白键）
    ├── audio.js          声音引擎：泛音合成 + 算法混响 + 软削波
    ├── performer.js      演奏调度：发声 + 琴键高亮，同音引用计数
    ├── keyboard.js       键盘视图：渲染、排版、缩放、触摸/鼠标交互
    ├── computer-keys.js  电脑键盘映射（A–K 演奏，Z / X 换八度）
    ├── midi.js           MIDI 文件解析（tempo map、running status）
    ├── player.js         自动演奏：事件调度、进度与时间显示
    └── settings.js       设置读写与 localStorage 持久化
```

模块之间是单向依赖：`main.js` 依赖所有模块，其它模块只依赖 `notes.js`（以及构造函数注入的对象）。
所以想改音色就只看 `audio.js`，想改键盘外观就看 `keyboard.js` + `style.css`。

## 功能

- **弹奏**：点 / 滑手指，或电脑键盘 `A W S E D F T G Y H U J K…`，`Z` `X` 换八度
- **延音**：像踏板一样，松手后继续响
- **混响**：关掉可以听干声
- **音名**：在所有白键上标出音名
- **键盘大小**：从「自动」一屏 18 键放大到约 5 键
- **导入 MIDI**：解析后自动播放，底栏有播放 / 停止、进度条和时长
- **跟随琴键**：播放时键盘是否自动滚动到当前音符
- 所有设置自动保存在浏览器本地

## 本地预览

`index.html` 用的是 ES 模块，**不能**直接双击用 `file://` 打开（浏览器的同源策略会拦住模块加载）。本地想预览的话，在项目目录里起个静态服务器：

```bash
python3 -m http.server 8000
# 然后访问 http://localhost:8000
```

部署到 GitHub Pages（https）之后没有这个限制。

## 浏览器要求

需要支持 Web Audio API 与 ES 模块的现代浏览器（Chrome / Edge / Safari / Firefox 近几年的版本都行）。
移动端浏览器要求先有一次点击才允许发声音，所以第一次点琴键时才会有声。
