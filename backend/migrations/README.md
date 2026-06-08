# Migrations

本目录存放数据库迁移文件。

作用：

- 建表
- 加字段
- 做历史数据兼容迁移
- 让 SQLite / PostgreSQL 演进路径可追踪

说明：

- 关键资金和权限相关变更都应优先走 migration
- 新环境初始化和 PG 测试库准备都会依赖这里
