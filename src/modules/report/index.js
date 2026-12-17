#!/usr/bin/env node

const { execFileSync, spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const os = require("os");
const chalk = require("chalk");

/**
 * 配置文件路径
 */
const CONFIG_FILE = path.join(os.homedir(), ".fanrc");

/**
 * 默认配置
 */
const DEFAULT_CONFIG = {
  scanDirs: [],
  repos: [],
  author: "",
};

/**
 * 读取配置文件
 */
function readConfig() {
  const fileExists = fs.existsSync(CONFIG_FILE);

  if (fileExists) {
    try {
      const content = fs.readFileSync(CONFIG_FILE, "utf-8");
      return { ...DEFAULT_CONFIG, ...JSON.parse(content) };
    } catch (error) {
      console.warn(chalk.yellow(`配置文件解析失败，使用默认配置: ${error.message}`));
      return DEFAULT_CONFIG;
    }
  }

  return DEFAULT_CONFIG;
}

/**
 * 创建示例配置文件
 */
function createExampleConfig() {
  const exampleConfig = {
    // 父级项目目录（自动扫描其下的所有 Git 子仓库）
    scanDirs: ["D:/projects"],
    // 具体单独仓库列表
    repos: ["D:/other/special-project"],
    author: "your-name",
  };

  try {
    fs.writeFileSync(
      CONFIG_FILE,
      JSON.stringify(exampleConfig, null, 2),
      "utf-8"
    );
    console.log(chalk.green(`配置文件已创建: ${CONFIG_FILE}`));
    console.log(chalk.gray("可以在 scanDirs 中配置你的 projects 父目录，无需逐个配置子仓库"));
  } catch (error) {
    console.warn(chalk.yellow(`创建配置文件失败: ${error.message}`));
  }
}

/**
 * 尝试从 Git 获取默认作者名
 */
function getDefaultGitAuthor(cwd = process.cwd()) {
  try {
    const author = execFileSync("git", ["-c", "safe.directory=*", "config", "user.name"], {
      cwd,
      encoding: "utf-8",
      stdio: ["pipe", "pipe", "ignore"],
    });
    return author.trim();
  } catch (e) {
    return "";
  }
}

/**
 * 获取默认时间范围（最近 10 天）
 */
function getDefaultDateRange() {
  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(endDate.getDate() - 10);

  return {
    startDate: startDate.toISOString().split("T")[0],
    endDate: endDate.toISOString().split("T")[0],
  };
}

/**
 * 计算两个日期之间的天数（含起止两天）
 */
function daysBetween(start, end) {
  const diffDays = Math.round(
    (new Date(end).getTime() - new Date(start).getTime()) / (1000 * 60 * 60 * 24)
  );
  return diffDays + 1;
}

/**
 * 解析命令行参数
 */
function parseArgs(options = {}) {
  const params = {};

  if (options.startDate) params.startDate = options.startDate;
  if (options.endDate) params.endDate = options.endDate;
  if (options.author) params.author = options.author;
  if (options.output) params.output = options.output;
  if (options.dir) params.dir = options.dir;
  if (options.copy) params.copy = Boolean(options.copy);
  if (options.group) params.group = Boolean(options.group);

  return params;
}

/**
 * 递归扫描指定目录下的 Git 仓库（默认搜索深度 2 层）
 * @param {string} dirPath 目录路径
 * @param {number} maxDepth 最大搜索深度
 * @param {number} currentDepth 当前深度
 * @returns {string[]} 找到的 Git 仓库路径
 */
function scanGitRepos(dirPath, maxDepth = 2, currentDepth = 1) {
  const found = [];
  if (!fs.existsSync(dirPath)) return found;

  try {
    const stat = fs.statSync(dirPath);
    if (!stat.isDirectory()) return found;

    // 当前目录本身就是 git 仓库
    if (checkRepoExists(dirPath)) {
      return [path.resolve(dirPath)];
    }

    if (currentDepth > maxDepth) return found;

    const items = fs.readdirSync(dirPath, { withFileTypes: true });
    for (const item of items) {
      if (!item.isDirectory()) continue;
      // 忽略隐藏目录与常见依赖缓存目录
      if (
        item.name.startsWith(".") ||
        item.name === "node_modules" ||
        item.name === "dist" ||
        item.name === "build" ||
        item.name === ".git"
      ) {
        continue;
      }

      const subPath = path.join(dirPath, item.name);
      if (checkRepoExists(subPath)) {
        found.push(path.resolve(subPath));
      } else if (currentDepth < maxDepth) {
        // 子目录不是仓库时，继续向下探测一层（例如 projects/group/repo）
        found.push(...scanGitRepos(subPath, maxDepth, currentDepth + 1));
      }
    }
  } catch (e) {
    // 忽略受限权限或访问异常目录
  }

  return found;
}

/**
 * 统一解析并发现所有 Git 仓库
 * 优先级: 命令行 -d 参数 > 配置文件 scanDirs / repos > 当前目录自动探测
 */
function resolveAllRepos(CONFIG, args) {
  const rawPaths = [];

  // 1. 命令行参数 -d, --dir
  if (args.dir) {
    rawPaths.push(args.dir);
  } else {
    // 2. 配置文件中的 scanDirs 和 repos
    if (Array.isArray(CONFIG.scanDirs)) {
      rawPaths.push(...CONFIG.scanDirs);
    }
    if (Array.isArray(CONFIG.repos)) {
      rawPaths.push(...CONFIG.repos);
    }
  }

  const finalRepos = new Set();

  for (const rawPath of rawPaths) {
    if (!rawPath) continue;
    // 去除路径末尾通配符如 /*
    const cleanPath = rawPath.replace(/[/\\]\*+$/, "");

    if (checkRepoExists(cleanPath)) {
      finalRepos.add(path.resolve(cleanPath));
    } else if (fs.existsSync(cleanPath) && fs.statSync(cleanPath).isDirectory()) {
      // 是普通目录，自动扫描子仓库
      const subRepos = scanGitRepos(cleanPath, 2);
      if (subRepos.length > 0) {
        console.log(chalk.cyan(`ℹ 扫描目录 ${cleanPath}，自动发现 ${subRepos.length} 个 Git 仓库`));
        subRepos.forEach((r) => finalRepos.add(r));
      } else {
        console.log(chalk.yellow(`! 目录 ${cleanPath} 下未发现有效 Git 仓库`));
      }
    } else {
      // 路径不存在或非目录，加入集合以便后续提示具体失败信息
      finalRepos.add(cleanPath);
    }
  }

  // 3. 若仍无仓库，尝试自动探测当前工作目录
  if (finalRepos.size === 0) {
    const currentDir = process.cwd();
    if (checkRepoExists(currentDir)) {
      finalRepos.add(path.resolve(currentDir));
      console.log(chalk.cyan(`ℹ 未配置仓库，自动使用当前 Git 仓库: ${currentDir}`));
    } else {
      const subRepos = scanGitRepos(currentDir, 2);
      if (subRepos.length > 0) {
        console.log(chalk.cyan(`ℹ 未配置仓库，自动发现当前目录下 ${subRepos.length} 个 Git 仓库`));
        subRepos.forEach((r) => finalRepos.add(r));
      }
    }
  }

  return Array.from(finalRepos);
}

/**
 * 检查仓库路径是否存在且包含 .git 目录
 */
function checkRepoExists(repoPath) {
  return fs.existsSync(repoPath) && fs.existsSync(path.join(repoPath, ".git"));
}

/**
 * 执行 Git 命令获取提交记录
 * 修复前：--before 只匹配到当天 00:00，导致最后一天提交被漏掉
 * 修复后：涵盖截至日期的 23:59:59
 */
function getGitLogs(repoPath, startDate, endDate, author) {
  try {
    const output = execFileSync(
      "git",
      [
        "-c",
        "safe.directory=*",
        "log",
        "--pretty=format:%cd : %s",
        "--date=short",
        "--no-merges",
        `--after=${startDate} 00:00:00`,
        `--before=${endDate} 23:59:59`,
        `--author=${author}`,
        "--encoding=utf-8",
      ],
      {
        cwd: repoPath,
        encoding: "utf-8",
        maxBuffer: 1024 * 1024 * 10,
      }
    );
    return output.trim();
  } catch (error) {
    throw new Error(`Git 命令执行失败: ${error.message}`);
  }
}

/**
 * 解析 Git 输出，按日期聚合提交信息
 */
function parseGitOutput(output, repoName) {
  const aggregated = {};

  if (!output) {
    return aggregated;
  }

  const lines = output.split("\n").filter((line) => line.trim());

  lines.forEach((line) => {
    // 格式: "2024-09-01 : feat: 添加用户登录功能"
    const match = line.match(/^(\d{4}-\d{2}-\d{2})\s*:\s*(.+)$/);
    if (match) {
      const [, date, message] = match;
      if (!aggregated[date]) {
        aggregated[date] = {};
      }
      if (!aggregated[date][repoName]) {
        aggregated[date][repoName] = [];
      }
      aggregated[date][repoName].push(message.trim());
    }
  });

  return aggregated;
}

/**
 * 根据日期跨度决定报告标题
 */
function reportTitle(startDate, endDate) {
  const days = daysBetween(startDate, endDate);
  if (days <= 1) return "工作日报";
  if (days <= 7) return "工作周报";
  return "工作报告";
}

/**
 * Conventional Commits 分组类别定义
 */
const COMMIT_GROUPS = [
  { key: "feat", label: "✨ 新增功能 (Features)", reg: /^feat(\(.*\))?:/i },
  { key: "fix", label: "🐛 缺陷修复 (Bug Fixes)", reg: /^(fix|bugfix)(\(.*\))?:/i },
  { key: "docs", label: "📝 文档更新 (Documentation)", reg: /^docs(\(.*\))?:/i },
  { key: "style", label: "💄 样式美化 (Styles)", reg: /^style(\(.*\))?:/i },
  { key: "refactor", label: "♻️ 代码重构 (Refactoring)", reg: /^refactor(\(.*\))?:/i },
  { key: "perf", label: "⚡ 性能优化 (Performance)", reg: /^perf(\(.*\))?:/i },
  { key: "chore", label: "🔧 工程与构建 (Chore/Build/Test)", reg: /^(chore|test|ci|build)(\(.*\))?:/i },
  { key: "other", label: "📌 其他提交 (Others)", reg: /.*/ },
];

/**
 * 将 commits 列表按 Conventional Commits 分类
 */
function categorizeCommits(commits) {
  const categorized = {};

  commits.forEach((msg) => {
    let matchedGroup = COMMIT_GROUPS.find((g) => g.reg.test(msg));
    if (!matchedGroup) {
      matchedGroup = COMMIT_GROUPS[COMMIT_GROUPS.length - 1]; // other
    }
    if (!categorized[matchedGroup.label]) {
      categorized[matchedGroup.label] = [];
    }
    categorized[matchedGroup.label].push(msg);
  });

  return categorized;
}

/**
 * 生成 Markdown 格式的工作报告
 */
function generateReport(aggregatedData, startDate, endDate, options = {}) {
  const title = reportTitle(startDate, endDate);
  let report = `# ${title} (${startDate} 至 ${endDate})\n\n`;

  const dates = Object.keys(aggregatedData).sort();

  if (dates.length === 0) {
    report += "暂无工作记录。\n";
    return report;
  }

  dates.forEach((date) => {
    report += `## ${date}\n\n`;

    const projects = aggregatedData[date];
    const projectNames = Object.keys(projects).sort();

    projectNames.forEach((projectName) => {
      report += `- **${projectName}**\n`;
      const commits = projects[projectName];

      if (options.group) {
        // 分组展示
        const groups = categorizeCommits(commits);
        Object.entries(groups).forEach(([groupLabel, groupCommits]) => {
          report += `  - *${groupLabel}*\n`;
          groupCommits.forEach((commit) => {
            report += `    - ${commit}\n`;
          });
        });
      } else {
        // 普通列表展示
        commits.forEach((commit) => {
          report += `  - ${commit}\n`;
        });
      }
      report += "\n";
    });
  });

  return report;
}

/**
 * 跨平台剪贴板写入
 */
function copyToClipboard(text) {
  const platform = os.platform();
  try {
    let command;
    let args = [];
    if (platform === "win32") {
      command = "clip";
    } else if (platform === "darwin") {
      command = "pbcopy";
    } else {
      command = "xclip";
      args = ["-selection", "clipboard"];
    }

    const proc = spawn(command, args, { stdio: ["pipe", "ignore", "ignore"] });
    proc.stdin.write(text, "utf-8");
    proc.stdin.end();
    return true;
  } catch (e) {
    return false;
  }
}

/**
 * 主函数
 */
function main(options = {}) {
  try {
    const CONFIG = readConfig();
    const args = parseArgs(options);

    // 仓库列表自动解析（支持父目录扫描、单仓配置、当前目录发现）
    const repos = resolveAllRepos(CONFIG, args);
    if (repos.length === 0) {
      console.log(chalk.yellow("未找到任何 Git 仓库！请使用 -d <目录> 指定，或在 ~/.fanrc 中配置 scanDirs / repos"));
      createExampleConfig();
      process.exit(0);
    }

    // 作者自动探测（命令行参数 -> 配置文件 -> Git config user.name）
    const { startDate, endDate } = { ...getDefaultDateRange(), ...args };
    const author = args.author || CONFIG.author || getDefaultGitAuthor(repos[0]);

    if (!author) {
      console.error(chalk.red("错误: 未检测到作者，请通过 -a, --author 参数指定，或在 Git/配置文件中设置"));
      process.exit(1);
    }

    console.log(chalk.bold(`\n📊 生成工作报告: ${chalk.cyan(startDate)} 至 ${chalk.cyan(endDate)}`));
    console.log(`作者: ${chalk.green(author)}`);
    console.log(`仓库数量: ${chalk.yellow(repos.length)}\n`);

    const aggregatedData = {};
    const results = [];

    repos.forEach((repoPath) => {
      const repoName = path.basename(repoPath);

      if (!checkRepoExists(repoPath)) {
        const error = `仓库路径不存在或不是有效 Git 仓库: ${repoPath}`;
        console.error(chalk.red(`✗ ${error}`));
        results.push({ repoName, ok: false, error });
        return;
      }

      try {
        const gitOutput = getGitLogs(repoPath, startDate, endDate, author);
        const repoData = parseGitOutput(gitOutput, repoName);

        // 合并数据：避免同名仓库或重复合并时数组被覆盖
        Object.entries(repoData).forEach(([date, projects]) => {
          if (!aggregatedData[date]) {
            aggregatedData[date] = {};
          }
          Object.entries(projects).forEach(([projectKey, commits]) => {
            if (!aggregatedData[date][projectKey]) {
              aggregatedData[date][projectKey] = [];
            }
            aggregatedData[date][projectKey].push(...commits);
          });
        });

        console.log(chalk.green(`✓ ${repoName}: 记录收集完成`));
        results.push({ repoName, ok: true });
      } catch (error) {
        const errorMsg = `处理仓库 ${repoName} 时出错: ${error.message}`;
        console.error(chalk.red(`✗ ${errorMsg}`));
        results.push({ repoName, ok: false, error: errorMsg });
      }
    });

    // 生成 Markdown 报告
    const report = generateReport(aggregatedData, startDate, endDate, {
      group: args.group,
    });

    console.log("\n" + chalk.gray("=".repeat(50)));
    console.log(report);
    console.log(chalk.gray("=".repeat(50)));

    // 状态汇总
    console.log(chalk.bold("\n任务处理状态:"));
    results.forEach(({ repoName, ok, error }) => {
      console.log(`  ${ok ? chalk.green("✓") : chalk.red("✗")} ${repoName}${error ? chalk.red(` (${error})`) : ""}`);
    });

    // 保存到文件
    if (args.output) {
      const outputPath = path.resolve(process.cwd(), args.output);
      try {
        fs.writeFileSync(outputPath, report, "utf-8");
        console.log(chalk.green(`\n✓ 报告已成功导出到文件: ${outputPath}`));
      } catch (err) {
        console.error(chalk.red(`\n✗ 导出文件失败: ${err.message}`));
      }
    }

    // 复制到剪贴板
    if (args.copy) {
      const copied = copyToClipboard(report);
      if (copied) {
        console.log(chalk.green("✓ 报告已成功复制到系统剪贴板！可以直接进行粘贴。"));
      } else {
        console.log(chalk.yellow("! 自动复制剪贴板未成功，请手动复制终端内容。"));
      }
    }
  } catch (error) {
    console.error(chalk.red(`程序执行出错: ${error.message}`));
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  getDefaultDateRange,
  parseArgs,
  daysBetween,
  checkRepoExists,
  scanGitRepos,
  resolveAllRepos,
  getGitLogs,
  parseGitOutput,
  reportTitle,
  categorizeCommits,
  generateReport,
  main,
};
