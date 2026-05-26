# 西汉西域外交知识图谱

**Han Dynasty Diplomacy Atlas**

围绕西汉与西域外交网络构建的交互式历史知识系统。研究入口人物：**冯嫽**（Feng Liao）。

## 项目定位

- 历史外交网络与知识结构
- 可查证、学术克制的公开数字人文展示
- 静态站点，适合 [GitHub Pages](https://pages.github.com/) 部署

## 核心模块（规划）

| 模块         | 状态                                     |
| ------------ | ---------------------------------------- |
| 历史地图系统 | [map.html](map.html) 可用（初版）           |
| 人物关系图谱 | [graph.html](graph.html) 可用               |
| 时间线系统   | [timeline.html](timeline.html) 可用（初版） |
| 史料卡片系统 | 数据层已起步                             |
| 地点知识系统 | 数据层已起步                             |
| 事件关联系统 | 数据层已起步                             |
| AI 辅助检索  | 规划中                                   |

## 目录结构

```
├── index.html          # 站点入口
├── graph.html          # 关系图谱（SVG）
├── timeline.html       # 历史时间线
├── map.html            # 历史地图（SVG）
├── css/
│   ├── style.css
│   ├── graph.css
│   ├── timeline.css
│   └── map.css
├── js/
│   ├── app.js          # 首页逻辑
│   ├── graph.js        # 关系图谱渲染与交互
│   ├── graph-layout.js # 力导向布局
│   ├── timeline.js     # 时间线渲染与交互
│   ├── map.js          # 地图渲染与交互
│   └── data-loader.js  # JSON 数据加载
├── data/               # 知识图谱数据（手工维护）
│   ├── schema.json     # 字段说明
│   ├── persons.json
│   ├── places.json
│   ├── events.json
│   ├── relations.json
│   └── sources.json
└── .nojekyll           # GitHub Pages 静态资源
```

## 本地预览

任意静态服务器即可，例如：

```bash
npx --yes serve .
```

浏览器打开提示的地址即可。

## 内容原则

- 条目需可对应史料或学界通行叙述
- 避免夸张、小说化措辞
- 关系类型使用受控词表（见 `data/schema.json`）

## 许可与引用

史料与学术观点请在使用界面中标注出处；扩展数据时请同步更新 `sources.json` 中的对应条目。
