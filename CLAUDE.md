# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 项目概述

brotherfan 是一个前端工具箱 CLI 项目，提供日常开发中常用的工具命令。

**入口命令**: `fan`（通过 npm 安装后的 bin 命令）

## 常用命令

```bash
# 开发调试
node index.js --help
node index.js sh --help
node index.js gr --help

# 运行 CLI（需全局安装或 npm link）
fan <command>
```

## CLI 命令架构

项目使用 `commander.js` 实现命令行入口，命令配置集中在 `commandConfig.js`。

**命令定义方式**:
```javascript
// commandConfig.js
module.exports = [
  {
    command: "sethost [domain]",
    alias: "sh",
    description: "描述",
    options: [
      ['-r, --restore', '恢复备份并清除 hosts 记录']
    ],
    action: (...args) => { require("./src/modules/xxx/index.js")(options); }
  },
];
```

**内置命令**:
| 命令 | 别名 | 功能 | 常用选项 |
|------|------|------|----------|
| `sethost [domain]` | `sh` | 多源获取 GitHub 最新 DNS 并更新本地 hosts（自动备份、跨平台刷新 DNS） | `-t, --test` 测试访问延迟, `-r, --restore` 恢复并清除 hosts |
| `speed` | `sp` | 测试 GitHub 核心服务（官网、API、Raw、CDN、Release等）的访问延迟与解析 IP | - |
| `generateReport` | `gr` | 根据 Git log 生成工作报告（支持自动扫描父目录子仓库、免配置当前仓库、自动识别作者） | `-d, --dir`, `-s, --start-date`, `-e, --end-date`, `-a, --author`, `-o, --output`, `-c, --copy`, `-g, --group` |

## 目录结构

```
src/modules/          # 各命令的独立实现
  ├── sethost/index.js           # GitHub hosts 智能更新与备份还原 (axios + chalk)
  ├── speed/index.js             # GitHub 核心服务访问延迟测速与 DNS 解析探测
  └── report/index.js            # Git 工作报告生成、Conventional Commits 分组与导出
```

## 配置文件

报告生成器支持读取 `~/.fanrc` 配置文件（支持通过 `scanDirs` 配置父目录批量扫描，或直接在 `repos` 中配置目录）：
```json
{
  "scanDirs": [
    "D:/wangfan/projects"
  ],
  "repos": [
    "/path/to/another-repo"
  ],
  "author": "your-name"
}
```
> **提示**：若大部分仓库集中在某目录（如 `D:/projects`），只需在 `scanDirs` 或 `repos` 中填写该父目录即可自动递归识别其下的所有 Git 子仓库，无需逐一列举。也可通过 `fan gr -d D:/projects` 临时指定。

## 关键依赖

- **commander** - CLI 参数解析
- **axios** - HTTP 请求（带超时、多源容灾）
- **chalk** - 命令行彩色高亮输出
