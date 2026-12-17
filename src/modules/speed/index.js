const dns = require("dns").promises;
const axios = require("axios");
const chalk = require("chalk");

/**
 * 测速目标域名列表（涵盖 GitHub 核心交互场景）
 */
const SPEED_TARGETS = [
  { name: "GitHub 官网/网页", domain: "github.com", path: "/" },
  { name: "GitHub API 接口", domain: "api.github.com", path: "/" },
  { name: "Raw 文件/脚本下载", domain: "raw.githubusercontent.com", path: "/" },
  { name: "静态资源 CDN", domain: "github.githubassets.com", path: "/" },
  { name: "Release 附件下载", domain: "objects.githubusercontent.com", path: "/" },
  { name: "源码包下载服务", domain: "codeload.github.com", path: "/" },
  { name: "Gist 代码片段", domain: "gist.github.com", path: "/" },
];

/**
 * 计算包含中文字符的视觉显示宽度
 */
function getVisualWidth(str) {
  let width = 0;
  for (const char of str) {
    // 中文、全角字符占 2 宽
    if (/[\u4e00-\u9fa5\u3000-\u303f\uff01-\uff5e]/.test(char)) {
      width += 2;
    } else {
      width += 1;
    }
  }
  return width;
}

/**
 * 视觉对齐填充
 */
function padVisualEnd(str, targetWidth) {
  const currentWidth = getVisualWidth(str);
  if (currentWidth >= targetWidth) return str;
  return str + " ".repeat(targetWidth - currentWidth);
}

/**
 * 测试单个域名的当前 DNS 解析与 HTTPS 响应延迟
 */
async function testSingleTarget(target) {
  const result = {
    name: target.name,
    domain: target.domain,
    ip: "-",
    latency: -1,
    ok: false,
    rating: "超时",
    errorMsg: "",
  };

  // 1. 获取本地当前实际解析到的 IP
  try {
    const lookupResult = await dns.lookup(target.domain);
    result.ip = lookupResult.address;
  } catch (e) {
    result.ip = "解析失败";
  }

  // 2. 发起 HTTPS 请求测量往返延迟 (RTT)
  const startTime = Date.now();
  try {
    const response = await axios.get(`https://${target.domain}${target.path}`, {
      timeout: 5000,
      headers: {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
        Accept: "*/*",
      },
      // 允许任意 HTTP 状态码（200/301/302/404 等均代表服务可达且握手成功）
      validateStatus: () => true,
    });

    result.latency = Date.now() - startTime;
    result.ok = true;

    // 评级划分
    if (result.latency < 120) {
      result.rating = "极佳";
    } else if (result.latency < 280) {
      result.rating = "良好";
    } else if (result.latency < 500) {
      result.rating = "一般";
    } else {
      result.rating = "较慢";
    }
  } catch (err) {
    result.latency = Date.now() - startTime;
    result.ok = false;
    if (err.code === "ECONNABORTED" || err.message.includes("timeout")) {
      result.rating = "超时";
      result.errorMsg = "连接超时 (>5s)";
    } else if (err.code === "ENOTFOUND") {
      result.rating = "阻断";
      result.errorMsg = "DNS 无法解析";
    } else {
      result.rating = "异常";
      result.errorMsg = err.code || "连接受阻";
    }
  }

  return result;
}

/**
 * 格式化输出评级文字带颜色
 */
function formatRating(rating) {
  switch (rating) {
    case "极佳":
      return chalk.green.bold("✓ 极佳");
    case "良好":
      return chalk.cyan("✓ 良好");
    case "一般":
      return chalk.yellow("! 一般");
    case "较慢":
      return chalk.magenta("! 较慢");
    case "超时":
    case "阻断":
    case "异常":
    default:
      return chalk.red(`✗ ${rating}`);
  }
}

/**
 * 执行 GitHub 测速
 */
async function runSpeedTest() {
  console.log(chalk.bold("\n🚀 正在测试 GitHub 各核心节点连通性与访问延迟...\n"));

  // 并发测试所有节点
  const results = await Promise.all(
    SPEED_TARGETS.map((target) => testSingleTarget(target))
  );

  // 表头定义
  const colName = 22;
  const colDomain = 32;
  const colIp = 18;
  const colLatency = 12;
  const colRating = 12;

  const header =
    padVisualEnd("服务场景", colName) +
    padVisualEnd("测试域名", colDomain) +
    padVisualEnd("当前解析 IP", colIp) +
    padVisualEnd("响应延迟", colLatency) +
    "状态评级";

  const divider = "-".repeat(getVisualWidth(header) + 4);

  console.log(chalk.gray(divider));
  console.log(chalk.bold(header));
  console.log(chalk.gray(divider));

  let successCount = 0;
  let totalLatency = 0;

  results.forEach((item) => {
    const latencyStr = item.ok ? `${item.latency} ms` : "-";
    const coloredLatency = item.ok
      ? item.latency < 200
        ? chalk.green(latencyStr)
        : chalk.yellow(latencyStr)
      : chalk.red(latencyStr);

    if (item.ok) {
      successCount++;
      totalLatency += item.latency;
    }

    const row =
      padVisualEnd(item.name, colName) +
      padVisualEnd(item.domain, colDomain) +
      padVisualEnd(item.ip, colIp) +
      padVisualEnd(item.ok ? `${item.latency} ms` : "-", colLatency) +
      formatRating(item.rating);

    console.log(row);
  });

  console.log(chalk.gray(divider));

  // 统计概览
  const avgLatency = successCount > 0 ? Math.round(totalLatency / successCount) : 0;
  const successRate = Math.round((successCount / results.length) * 100);

  console.log(chalk.bold("\n📊 测速分析总结:"));
  console.log(
    `  - 节点通畅率: ${
      successRate === 100
        ? chalk.green(`${successCount}/${results.length} (${successRate}%)`)
        : chalk.yellow(`${successCount}/${results.length} (${successRate}%)`)
    }`
  );

  if (successCount > 0) {
    console.log(`  - 可达节点平均延迟: ${chalk.cyan(`${avgLatency} ms`)}`);
  }

  // 给出智能诊断建议
  if (successRate === 100 && avgLatency < 250) {
    console.log(chalk.green("  - 当前状态: 🟢 优秀！GitHub 网页浏览、API 及 Git 拉取推送非常流畅。"));
  } else if (successRate >= 70) {
    console.log(chalk.yellow("  - 当前状态: 🟡 尚可。部分节点连接偏慢，建议运行 `fan sh` 刷新最新 hosts 加速。"));
  } else {
    console.log(chalk.red("  - 当前状态: 🔴 较差。多数节点连接超时或阻断，建议以管理员权限运行 `fan sh` 注入高速 DNS 解析。"));
  }
  console.log("");

  return results;
}

module.exports = runSpeedTest;
module.exports.testSingleTarget = testSingleTarget;
