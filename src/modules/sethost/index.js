/**
 * name: 一键更新本地 hosts 文件，加速访问 GitHub
 * auth: wangfan
 * email: orange29233@126.com
 */

const fs = require("fs");
const fsp = fs.promises;
const os = require("os");
const path = require("path");
const { execSync } = require("child_process");
const axios = require("axios");
const chalk = require("chalk");

// GitHub hosts 标记
const START_MARKER = "# GitHub Host Start by sethost";
const END_MARKER = "# GitHub Host End by sethost";

// 多源容灾列表（按优先级尝试）
const DNS_SOURCES = [
  "https://gitlab.com/ineo6/hosts/-/raw/master/next-hosts",
  "https://fastly.jsdelivr.net/gh/ineo6/hosts@master/next-hosts",
  "https://cdn.jsdelivr.net/gh/ineo6/hosts@master/next-hosts",
  "https://raw.githubusercontent.com/ineo6/hosts/master/next-hosts",
];

/**
 * 获取 hosts 文件路径（跨平台，Windows 支持自定义盘符）
 */
function getHostsPath() {
  if (os.platform() === "win32") {
    const systemRoot = process.env.SystemRoot || "C:\\Windows";
    return path.join(systemRoot, "System32", "drivers", "etc", "hosts");
  }
  return "/etc/hosts";
}

/**
 * 获取备份文件路径
 */
function getBackupPath() {
  return `${getHostsPath()}.fan.bak`;
}

/**
 * 构造匹配 GitHub hosts 区块的正则
 * @param {boolean} withNewlines 是否包含区块前后的换行符
 */
function buildBlockRegex(withNewlines) {
  const body = `${START_MARKER}[\\s\\S]*?${END_MARKER}`;
  return new RegExp(withNewlines ? `\\n?${body}\\n?` : body, "g");
}

/**
 * 读取 hosts 文件内容
 */
async function readHostsFile(hostPath) {
  return fsp.readFile(hostPath, "utf-8");
}

/**
 * 写入 hosts 文件内容
 */
async function writeHostsFile(hostPath, content) {
  await fsp.writeFile(hostPath, content, "utf-8");
}

/**
 * 获取 GitHub 最新 DNS 信息（带多源容灾与超时机制）
 */
async function getGitHubDNS() {
  for (const url of DNS_SOURCES) {
    try {
      const response = await axios.get(url, {
        timeout: 8000,
        headers: {
          "User-Agent": "brotherfan-cli/1.4",
        },
      });

      if (response.status === 200 && typeof response.data === "string" && response.data.trim().length > 0) {
        console.log(chalk.green(`✓ 从数据源获取 GitHub DNS 成功`));
        console.log(chalk.gray(`  来源: ${url}`));
        return response.data;
      }
    } catch (err) {
      console.warn(chalk.yellow(`! 数据源访问失败 (${url})，正在尝试备用源...`));
    }
  }

  throw new Error("所有 GitHub hosts 数据源均访问失败，请检查网络连接");
}

/**
 * 刷新系统 DNS 缓存（跨平台支持 Windows / macOS / Linux）
 */
function flushDnsCache() {
  const platform = os.platform();
  try {
    if (platform === "win32") {
      execSync("ipconfig /flushdns", { stdio: "ignore" });
    } else if (platform === "darwin") {
      execSync("dscacheutil -flushcache; killall -HUP mDNSResponder", { stdio: "ignore" });
    } else {
      // Linux 优先使用 resolvectl，失败则回退 systemd-resolve
      try {
        execSync("resolvectl flush-caches", { stdio: "ignore" });
      } catch (e) {
        execSync("systemd-resolve --flush-caches", { stdio: "ignore" });
      }
    }
    console.log(chalk.green("✓ 系统 DNS 缓存已成功刷新"));
  } catch (e) {
    console.log(chalk.yellow("! 自动刷新 DNS 缓存未成功，系统可能会稍后自动生效"));
  }
}

/**
 * 恢复并清除 hosts 中的 GitHub 配置
 */
async function restoreHostsFile() {
  const hostPath = getHostsPath();
  const backupPath = getBackupPath();

  try {
    const data = await readHostsFile(hostPath);
    const regex = buildBlockRegex(true);

    if (regex.test(data)) {
      const cleanedContent = data.replace(regex, "\n").trim() + "\n";
      await writeHostsFile(hostPath, cleanedContent);
      console.log(chalk.green("✓ 已成功清除本地 hosts 中的 GitHub 配置区块"));
    } else if (fs.existsSync(backupPath)) {
      const backupData = await fsp.readFile(backupPath, "utf-8");
      await writeHostsFile(hostPath, backupData);
      console.log(chalk.green("✓ 已从备份文件成功还原 hosts"));
    } else {
      console.log(chalk.yellow("! 本地 hosts 文件中未发现 sethost 设置的 GitHub 配置区块"));
    }

    flushDnsCache();
  } catch (error) {
    if (error.code === "EACCES") {
      throw new Error("权限不足，请以管理员/root 权限运行此命令");
    }
    throw new Error(`恢复 hosts 文件失败: ${error.message}`);
  }
}

/**
 * 读取并更新本地 hosts 文件
 */
async function updateHostsFile(githubDns) {
  const hostPath = getHostsPath();
  const backupPath = getBackupPath();

  try {
    const data = await readHostsFile(hostPath);

    // 自动备份原始文件（如果备份不存在或内容不同）
    try {
      await fsp.writeFile(backupPath, data, "utf-8");
      console.log(chalk.gray(`  已备份原有配置至: ${backupPath}`));
    } catch {
      // 备份失败不阻塞主流程
    }

    let newContent;
    const regex = buildBlockRegex(false);
    const matched = data.match(regex);

    if (matched) {
      // 替换现有区块
      newContent = data.replace(regex, `${START_MARKER}\n${githubDns.trim()}\n${END_MARKER}`);
    } else {
      // 首次追加
      newContent = data.trim() + "\n\n" + START_MARKER + "\n" + githubDns.trim() + "\n" + END_MARKER + "\n";
    }

    await writeHostsFile(hostPath, newContent);
    console.log(chalk.green("✓ hosts 文件更新成功"));
    console.log(chalk.gray(`  文件路径: ${hostPath}`));

    flushDnsCache();
    console.log(chalk.cyan("💡 提示: 可运行 fan sh -t 或 fan speed 测试当前实际访问延迟"));
  } catch (error) {
    if (error.code === "EACCES") {
      throw new Error("权限不足，请以管理员/root 权限运行此命令");
    }
    throw new Error(`更新 hosts 文件失败: ${error.message}`);
  }
}

module.exports = async function (options = {}) {
  try {
    if (options.test) {
      const runSpeedTest = require("../speed/index.js");
      await runSpeedTest();
      return;
    }

    if (options.restore) {
      await restoreHostsFile();
      return;
    }

    const githubDns = await getGitHubDNS();
    await updateHostsFile(githubDns);
  } catch (error) {
    console.error(chalk.red(`✗ ${error.message}`));
    process.exit(1);
  }
};
