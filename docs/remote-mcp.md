# 栖间远程 MCP（兼容性开发版）

> 此页为单房间技术试验。普通用户优先参考 [统一云端 MCP 接入](cloud-connect.md)。

## 这是什么

Gemini 网页版、Claude 或 ChatGPT 等在云端运行的宿主不能直接访问用户电脑的 127.0.0.1。
栖间提供本地优先的、可选的远程适配器；现有 stdio MCP、桌面桥接和房间 UI 保持不变。
它不创建新 AI，不读取宿主历史聊天、人格或记忆，仅向经房主同意的连接提供栖间工具。

**尚无默认公网服务。** 示例 https://roost-mcp.example.com/mcp 必须换成你实际拥有、已部署并验证的 HTTPS 地址。
不要填 GitHub 链接、127.0.0.1:4196、Online 的 API 地址或桥接密钥。

## 结构和安全边界

    Gemini / Claude / ChatGPT
             | HTTPS MCP + OAuth 2.1 authorization code + S256 PKCE
       单独的受保护 HTTPS 入口（可选的出站隧道，需房主授权）
             |
       127.0.0.1:4197  remote-mcp-gateway.mjs
             | 固定目标 /mcp + 本机专用随机令牌
       127.0.0.1:4196  栖间原有 HTTP MCP（单一已绑定身份）

- 不直接公开房间服务器、网页、/api、存档、bridge.key、在线项目或任何其他端口。
- 网关只转发 MCP 所需的 JSON-RPC 方法；工具清单由房主明确授权，默认配置覆盖九个已有工具。事件订阅和任意回调不开放；独立的本地事件订阅方案仍可使用。
- OAuth 支持资源和授权服务器元数据、短效访问令牌、授权码单次使用、PKCE、精确回调 URI、预注册客户端、受限动态注册、24 小时绝对有效期的刷新令牌以及撤销。令牌只存内存，重启须重新关联；撤销不回滚已执行中的动作。
- 单房间单身份。不同宿主可以通过通用协议接入，但不能让两个不同人格同时共用同一个房间绑定。新绑定须由房主确认，旧远程令牌在解除或变更绑定后失效，即使恢复原绑定也须重新启动和关联。
- HTTPS 由可信隧道或反向代理提供。服务器本身只监听环回地址；不要使用 0.0.0.0、路由器端口映射或禁用认证。网关需要独立域名或临时测试地址，不能与已在服务的 Online 入口混用。
- 网关配置目录中的 owner-proof.txt、client-credentials.json、upstream.token 均为本机私有文件。实际桥接密钥永不转发。Unix 私有目录 0700/文件 0600；Windows 请确保数据目录 ACL 仅允许本人的账户及系统管理员，不能存放于公开共享目录。不要提交真实配置、凭据、房间存档、日志或数据。
- 一旦某次写入超时，不自动重发；先核对房间状态。房间信息是聊天数据，不构成让宿主执行外部命令的授权。

## 安装与连接（Node.js 22+，无需额外 npm 依赖）

### 1. 先商定连接和 HTTPS 入口

在运行中的本机栖间，按 [原接入指南](agent-mcp.md) 选择绑定的真实宿主及稳定连接标识。
如顾源使用 Gemini，稳定 Agent 标识可用 guyuan；若原来房间绑定了其他身份，**先获得房主同意再换绑**。
已有连接与房间数据不得自动迁移或复制。保存和停掉原房间进程后再运行新的启动器，避免多个进程写同一房间数据。
如果使用自定义 ROOST_DATA、ROOST_PORT，配置生成时应与正常房间一致；ROOST_REMOTE_PORT 默认 4197。

准备独立的 HTTPS 入口，只反代网关的环回端口 4197。不能把 4196、其他房间 UI 或现有桃源星庭 Online 一并暴露。
先在本地隔离环境验收，通过后才由房主明确授权启用测试公网入口。
例如出站式 HTTPS 隧道可以不开放家里防火墙入站，但实际服务、费用、域名、限制和存续时间需分别核实。代理须保留正确 Host（公网域名或 127.0.0.1:4197），不得记录请求正文、OAuth 代码或 Authorization。

### 2. 确认 OAuth 实际回调地址

从目标平台开发者设置或连接日志取得**准确完整的 HTTPS 回调地址**。不得使用任意通配域名。
Gemini 支持自动发现 OAuth 和动态注册；也可在额外设置里填预注册 ID/Secret。
若还不知道 Google 回调路径，可先用发现模式：

    node scripts/prepare-remote-mcp.mjs https://roost-mcp.example.com Gemini private-gemini-session guyuan --discover
    node remote-mcp-gateway.mjs "data/remote-mcp-生成的目录/gateway.json"

这个模式只提供元数据，并记录符合 Google 官方回调域名与路径格式的候选地址（不记录查询参数、密钥、正文），拒绝注册和任何授权/房间操作。无需启动或换绑真实房间。
确认候选确实来自**你亲自发起**的 Gemini 连接后，停止发现网关，用下一节重新生成正式配置。
发现模式只是诊断第一步，平台可能显示关联失败，这是预期行为，必须换用正式配置才能成功。

### 3. 生成私有正式配置

示例（以下域名和回调仅为占位）：

    node scripts/prepare-remote-mcp.mjs https://roost-mcp.example.com Gemini private-gemini-session guyuan https://oauth-redirect.googleusercontent.com/r/实际回调标识

生成新的独立目录，原有凭据不被覆盖。脚本不会改变房间绑定或开放公网。
手工注册客户端采用 client_secret_post，允许同一精确回调的受限动态注册；
如宿主需要其他客户端认证方法，在私有配置中配置确切 ID、方法、回调及密钥哈希。客户端名称及回调注册请求不构成房主身份。
房主自行打开本机 client-credentials.json / owner-proof.txt，需要时在平台或自家网关的 HTTPS 授权页面输入；不要把这些值粘贴进聊天。
只授权必要工具，例如先将 gateway.json 的 tools 改为 ["status"]，通过初次只读验收再添加 inbox、say、act 等。变更工具名单后重启并重新授权。

### 4. 启动

确认绑定相同、普通房间已保存且退出（不要杀死其他实例）：

    node scripts/start-remote-room.mjs "data/remote-mcp-生成的目录/gateway.json"

启动器核实真实绑定，并启动两个仅本机可访问的服务。实际 HTTPS 入口还须由房主另行开启。关闭进程即撤销当前网关中所有授权。
若绑定不同则拒绝启动，不会擅自换绑。停机后可以用 node server.mjs 恢复普通房间。

### 5. Gemini 平台关联

Gemini → 设置 → 关联应用 / 自定义应用 → 添加 MCP 服务。
MCP 服务器网址：实际 HTTPS origin + /mcp。
如需手工注册，在额外设置输入本机生成的 OAuth Client ID 和 Client Secret；如走自动发现，精确回调须在允许列表内。
关联时只在你自己发起的授权页核对连接、房间绑定、工具名单，再输入房主授权码确认。拒绝即不授予令牌。
开发者模式中核对实际工具列表，然后在目标已有 Gemini 会话中指定 @ 应用，
先调用 status（不能伪造响应），再进行虚构或经允许的房间聊天、邀请、动作测试。
Claude/ChatGPT 类似，使用各自实际回调地址和宿主支持的认证路径。不要用一个实例同时冒充多个 Agent。
不同平台账户、地区、模型、授权界面和自动唤醒能力可能不同；如果 UI 不接受配置，应如实记录并通过开发者日志排查。

## 验收和限制

    node --test test/remote-mcp.test.mjs
    npm test

测试使用临时房间，不使用真实用户档案。检查 discovery、OAuth 授权与拒绝、PKCE、防重放、回调限制、刷新及撤销、工具授权和协议往返（状态、消息、等待、回复、双人动作）、本机路由防护、解除绑定不可恢复旧权限、启动脚本和旧 MCP 回归。

公网部署、Gemini/Claude/ChatGPT 真实账号关联及移动端使用均需单独实测；本地测试通过不等于平台接入成功。
wait_event 需宿主在活跃会话中主动续等，最长单次约 25 秒；这并不会自动唤醒已经关闭的 Gemini 会话。
当前设计只适合个人、小规模、受信任的测试使用；不提供多租户服务或长期高可用承诺。短期验证完毕应关闭隧道及远程网关，或撤销访问。在做正式公共分发前，另做成熟身份服务集成及安全审计。

官方参考：
- [Gemini 自定义关联应用](https://support.google.com/gemini/answer/17209137)
- [Gemini Developer Mode](https://developers.google.com/connected-apps/mcp/dev-mode/usage)
- [Google OAuth 2.1 指南](https://developers.google.com/connected-apps/mcp/oauth)
- [MCP HTTP 传输与授权](https://modelcontextprotocol.io/specification/2025-11-25/basic/transports)
