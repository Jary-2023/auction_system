# Config

本目录存放后端运行配置相关代码。

主要内容：

- `env.js`：环境变量加载与默认值
- `database.js`：数据库连接创建
- `llm.js`：智能助手相关配置读取
- `sellerRuleCatalog.json`：商家规则目录

说明：

- `.env`、本地密钥和本地 LLM 配置不应提交
- 生产、测试、本地环境都通过这里统一收口
