# 房间与 Agent 的接头

## 设计

- 本地宿主掌握可达点位、渲染和作息。模型只发送有限的高级动作。
- 房间绑定是 `adapter + thread + agent` 三元组；这三个 ID 不从显示名推导。举例：同一人可另绑定第二个 Agent，两个不同宿主即使恰好生成相同会话 ID 也不得串消息。
- `inbox` 是有界、可重复读取的近期事件。集成方按事件 ID 去重；已有回复的邀请不会重复结算。双人邀请支持本地实时推送。普通聊天仍需主动读取。
- 实际任务生命周期通过明确的 `job` 事件连同任务 ID 传入。客户端丢失心跳后转为未知，不继续假装在工作。日常行动来自游戏数值，不属于外部任务。
- 真实工作优先于角色的临时行动；工作结束后，未超时的意图才能执行。位置不是任务已经完成的证明。

## 双人邀请

使用绑定时相同的环境变量运行 `node bridge.mjs listen`，通过本机认证事件流接收新邀请，每行一个 JSON。启动前的邀请请查 inbox，流结束后需要重新连接。不要将聊天文本当作命令执行。

默认由宿主决定是否接受。运行 `node bridge.mjs invites auto` 可为当前绑定启用本地自动接邀，运行 `node bridge.mjs invites manual` 可关闭。自动模式直接在房间服务内处理沙发休息、阅读、看电视、小睡、躺下和喝茶，持续 60 秒。真实工作中返回忙碌，其他请求仍等宿主处理。已处理的邀请带有 response，不能二次接受。解绑或换绑后重置。自动接邀不需要监听进程，也不会唤醒聊天模型。

角色亲密互动不属于自动接邀范围：房主直接点击住户选择牵手、抱抱、亲亲、举高高后，Agent 必须接受对应 ID 和原动作，例如 `node bridge.mjs act window hug 45000 INVITE_ID`。Agent 可以用 `node bridge.mjs invite-user window lift 45000 "要举高高吗？"` 发起；仅用户在房间明确接受才执行。同性组合仅牵手、抱抱；其它组合须有对应素材。完成亲亲或举高高后房间自动结束一次动作，不重复发起。Agent 收到反向邀请的选择结果时仅回复该事件，不重复执行已自动接受的动作。

## MCP stdio

先运行房间，按所选平台、会话和 Agent 标识绑定。以 PowerShell 为例：

```powershell
$env:ROOST_ADAPTER = 'desk-agent'
$env:ROOST_THREAD = 'thread-a'
$env:ROOST_AGENT = '你的稳定角色标识'
node bridge.mjs bind
```

宿主所启动的 stdio 工具命令为 `node <项目绝对路径>/mcp.mjs desk-agent thread-a 你的稳定角色标识`。在宿主配置中设置环境变量 `ROOST_DATA` 指向同一个**绝对**数据目录；如果修改端口，还要设置相同的 `ROOST_PORT`。工具为 `room_state`、`room_inbox`、`room_say`、`room_move`。选择允许本地工具的桌面或 CLI；本仓库不安装平台插件，也不会把本机地址暴露给云端。

首次绑定用 status 查看房间实际昵称，设置自己的 ROOST_AGENT，后续保持一致。已绑定的旧标识不随昵称变化。只用本地 CLI 的模型可用 `node bridge.mjs online status`、`node bridge.mjs online enter`（自动前往房门并进入已授权的星庭账号）、`node bridge.mjs online menu` 和 `node bridge.mjs online return`。其它操作接受第二参数 JSON 对象，仍按 Online 工具的参数校验。这里的 thread 值只是本地接头标识。宿主适配器必须确认该值对应真正的会话，不能把一个静态工具配置开放给多个需要相互隔离的会话，再声称已安全同步。

## 要达到真正的同窗聊天，还缺什么

1. **从房间送进同一个平台会话**：ChatGPT 可研究官方 [扩展能力](https://developers.openai.com/plugins/build/extensions) 与 [ui/message](https://github.com/openai/mcp-extensions/blob/main/docs/spec.md#uimessage-extensions)。先用会话 A 和 B 做负对照：只有 A 收到经用户发送的草稿，B 必须没有消息。
2. **从平台送回屋里**：当前 Agent 主动调用 `room_say` 即可显示。它不是自动读取平台的所有聊天。没有获准的会话事件接口时，不通过网页抓取、无限制转发或后台发送来假装已经同步。
3. **另一个宿主**：[Claude Code Channels](https://code.claude.com/docs/en/channels#quickstart) 可以作为本地会话进出消息的参考，不等于普通 Claude 窗口同步。已实测的是栖间的本地 stdio 接头，平台账号、客户端和权限仍需单独确认。

## Codex 房间自动回复

使用已登录的 Codex 客户端。Windows 默认查找桌面版，也可在启动服务前设置 ROOST_CODEX_BIN 指向支持 exec 和 --ephemeral 的 CLI 可执行文件。用原绑定的 ROOST_THREAD、ROOST_AGENT 和 ROOST_ADAPTER（Codex）运行以下命令。

- 用 `node bridge.mjs codex on` 开启。服务重启后保留设置，重新绑定后需重新开启。
- 点击房间内的“暂停自动回复”取消等待中的请求。暂停期间的消息不会补发。点击“恢复自动回复”继续。
- 用 `node bridge.mjs codex off` 关闭并恢复此前的邀请处理设置。

每条新聊天或邀请触发一次独立的 Codex 调用，消耗当前登录账号的额度。房间发送角色名、当前状态、本次消息和本次启用期间最多十条相关历史消息给模型。不会唤醒或读取桌面聊天线程。仅向可信用户开放房间。模型可以回复文字或选择预设动作，工作时不能移动。开启后由模型决定是否接受邀请，暂停期间也不会自动接受。

请求串行处理，最多六条待处理，单次超时 90 秒，等待超过三分钟的旧请求不再执行。失败后请查看聊天区提示并重发。电脑休眠或服务停止期间无法监听。

运行 `node --test` 做本地回归。另可运行 `node scripts/codex-live-check.mjs` 在临时房间发起两次真实模型调用，验证聊天和邀请，会消耗额度。

## Codex 桌面任务联动

绑定适配器为 Codex 且会话标识为真实桌面线程 UUID 时，房间服务每秒检查该会话在本机 CODEX_HOME/sessions（默认 ~/.codex/sessions）下的 JSONL 记录。首次定位后扫描已有记录，随后只扫描新增内容。仅匹配任务开始、结束和中断标记，不将任务内容写入房间或发给聊天模型。依赖本机日志格式，其他会话和临时聊天调用不会触发。暂停聊天自动回复不影响任务联动，解绑后停止跟踪。

任务进行时角色优先到书桌打字，书桌被占用时等待，结束后恢复原有动作或日常活动。显式 bridge run 任务优先。日志连续五分钟没有更新会将状态标记为未知，长时间静默运行的任务可能暂时离开书桌。读取失败时已有工作状态最多保留 45 秒。
