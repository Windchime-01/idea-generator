# 灵感织场

一个可本地运行的全栈灵感生成器。前端使用原生 HTML、CSS 和 JavaScript；后端使用 Node.js 内置模块，不需要第三方运行依赖。

## 运行

需要 Node.js 20 或更新版本。

    npm start

打开 http://127.0.0.1:4173。开发模式可使用 npm run dev。

## 功能

- 四种创作方向：小工具、微型故事、原创内容和身边观察
- 按时间预算生成结构化点子与下一步行动
- 保存、搜索、分类筛选、收藏、备注和删除点子
- 分页浏览与 JSON 导出
- JSON 文件持久化、请求校验、统一错误响应、请求频率限制和基础安全响应头

## 结构

- index.html、styles.css、app.js：浏览器界面与交互
- server.js：静态文件服务、REST API、安全策略和请求限制
- idea-service.js、catalog.js：输入规范化、点子生成和分类内容
- store.js：串行写入与原子替换的 JSON 持久化

## API

- GET /api/v1/health
- GET /api/v1/catalog
- POST /api/v1/ideas/generate
- GET /api/v1/ideas?q=&mode=&favorite=&limit=&offset=
- GET /api/v1/ideas/:id
- POST /api/v1/ideas
- PATCH /api/v1/ideas/:id，只接受 favorite 和 note
- DELETE /api/v1/ideas/:id

所有 API 返回 JSON。错误使用统一的 error、code 和 message 字段。

## 配置与边界

- PORT 默认 4173，HOST 默认 127.0.0.1。
- DATA_FILE 可指定数据文件位置，默认写入 data/ideas.json。
- 数据目录、环境文件和临时文件已加入忽略规则。
- 当前版本是单实例本地服务，没有用户登录或多用户隔离。默认只监听本机；不要在没有身份认证和持久化存储配置的情况下公开暴露到互联网。
