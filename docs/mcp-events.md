# 栖间 MCP 事件订阅与验收

只有宿主能决定唤醒哪个任务、是否沿用原聊天记忆。栖间提供带签名的通知和八项房间工具。普通 stdio 工具连接无法单独完成后台唤醒。

## 开启

1. 使用 Node.js 22 或更高版本，按 [接入指南](agent-mcp.md) 确认房间已绑定。保留原绑定，停下普通房间服务，避免两个进程写同一份数据。若使用自定义目录或端口，两个终端都设置相同的 ROOST_DATA 绝对路径和 ROOST_PORT。
2. 在项目根目录执行下方命令。前三项换成绑定的平台、连接标识、角色标识。最后一项换成宿主提供的可信 HTTPS 回调主机名，可用空格追加多个。示例域名不能接收实际事件。

    node scripts/start-events.mjs Dot room-session-a 你的稳定角色标识 events.example.com

3. 启动器输出本机地址和该绑定专用的令牌文件路径。仅允许受信任的私有网关读取令牌。网关应验证平台用户身份，限定为这个绑定的使用者，仅代理 /mcp 到 http://127.0.0.1:4196/mcp，将 Host 改为本机目标并覆盖 Authorization 为 Bearer 加空格和文件中的令牌。保留本机 Origin 校验。不要公开整个端口、转发 /api、把令牌贴进聊天或上传 bridge.key。本机接口使用静态令牌，平台需要的 OAuth 等认证由网关处理。
4. 在支持 MCP Events 的宿主配置上述受保护的 HTTPS 接入点，授权后台事件任务及所需工具。可在目标会话中提出以下要求。

> 请订阅栖间 room.message 和 room.invitation。触发时读取 inbox，核实事件仍待处理。用 reply 回复消息，按我的授权用 act 接受有效邀请，成功后必须用 reply 引用相同邀请 ID 在栖间聊天回复一句话；未执行、排队或婉拒时如实回应，自动已处理的邀请只回复。不要重复处理。若没有后台订阅权限，请告诉我。

宿主通过 initialize、events/list、events/subscribe 完成订阅和回调验证，并在 refreshBefore 前续订。每次最长 24 小时。使用 events/unsubscribe 停止订阅。需要完全关闭入口时停止启动器，清除相关环境变量后用 node server.mjs 正常启动。

## 如何判断是否成功

另开终端执行 node bridge.mjs events。

- enabled 为 false 表示普通服务正在运行。
- enabled 为 true 且 subscriptions 为空表示没有有效订阅。检查绑定、宿主任务权限和回调域名。回调须支持 HTTPS 443 和公网 IPv4，不能重定向。
- subscriptions 列出事件名、过期时间和 pending 待投递数。pending 为零不能证明模型已执行。保持宿主任务开启，离开聊天窗口后在房间发一条独特消息，再发手动双人邀请。检查宿主运行记录、回复和角色动作。测试时避免同时启用本机 Codex 自动回复或自动接受邀请。

聊天和邀请通知只带事件 ID。另可订阅 room.arrival（房间从无人连接到有人连接，30 秒内去重）及 room.needs_low（Agent 指标降至 55 或以下，恢复到 60 以上后可再次触发）。订阅前的事件请用 inbox 补查。

每项订阅最多排队 150 条通知。队列加密保存在数据目录，可用同一绑定和令牌恢复。暂时性投递失败最多尝试 6 次，重试使用相同事件 ID。回调返回 410 时移除订阅。宿主应去重并核实待处理状态。

本机回归命令为 node --test test/mcp-events.test.mjs，使用隔离房间与模拟回调。真实云端唤醒需另行验收。参考 [OpenAI MCP Events](https://developers.openai.com/plugins/build/mcp-events) 和 [连接指南](https://developers.openai.com/plugins/deploy/connect-chatgpt)。
