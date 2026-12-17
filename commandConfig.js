module.exports = [
  {
    command: 'sethost [domain]',
    alias: 'sh',
    description: '获取 GitHub 最新 DNS 并更新本地 hosts',
    options: [
      ['-r, --restore', '恢复并清除之前由 sethost 设置的 GitHub hosts 记录'],
      ['-t, --test', '测试 GitHub 核心域名的当前访问延迟与解析 IP'],
    ],
    action: (...args) => {
      try {
        const options = (typeof args[0] === 'object' && args[0] !== null) ? args[0] : (args[1] || {});
        require('./src/modules/sethost/index.js')(options);
      } catch (err) {
        console.error('执行失败:', err);
        process.exit(1);
      }
    },
  },
  {
    command: 'generateReport',
    alias: 'gr',
    description: '根据 git log 生成工作报告 (周报/日报)',
    options: [
      ['-s, --start-date <date>', '开始日期 (YYYY-MM-DD)'],
      ['-e, --end-date <date>', '结束日期 (YYYY-MM-DD)'],
      ['-a, --author <author>', '作者名称 (默认自动获取 git config 或 ~/.fanrc)'],
      ['-d, --dir <dir>', '指定父级项目目录（自动扫描所有 Git 子仓库）或单个仓库路径'],
      ['-o, --output <file>', '将生成的报告导出保存为指定 Markdown 文件'],
      ['-c, --copy', '将报告直接复制到系统剪贴板'],
      ['-g, --group', '按 Conventional Commits 规范智能分组展示'],
    ],
    action: (options) => {
      try {
        require('./src/modules/report/index.js').main(options);
      } catch (err) {
        console.error('执行失败:', err);
        process.exit(1);
      }
    },
  },
  {
    command: 'speed',
    alias: 'sp',
    description: '测试 GitHub 各项核心服务的连接速度与解析 IP',
    action: () => {
      try {
        require('./src/modules/speed/index.js')();
      } catch (err) {
        console.error('执行失败:', err);
        process.exit(1);
      }
    },
  },
];
