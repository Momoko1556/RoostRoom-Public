# 请把当前 Agent 接入我的栖间（RoostRoom）

请在我的电脑上完成接入，让房间里的 Agent 角色能回应聊天、参与双人动作，并在你执行任务时到书桌前工作。请实际操作并验证，最后告诉我哪些功能已经可用。

若已具备栖间 MCP 工具，请直接从第 3 节开始。

## 1. 找到并启动房间

在本机找到同时包含 server.mjs、bridge.mjs 和 package.json（名称为 roostroom）的项目根目录。找不到或存在多份时，请让我指定目录。如果你无法访问本机文件或终端，请说明需要本机 Agent 协助，不要声称已连接。

以下命令都在项目根目录运行。用 node -v 确认 Node.js 22 或以上版本。运行项目无需安装依赖。先用 node bridge.mjs status 检查服务。首次使用时若密钥尚未生成或服务未启动，确认端口空闲后在独立后台进程运行 node server.mjs，保持服务运行，再检查状态。默认地址为 http://127.0.0.1:4196/ 。若用户自定义了 ROOST_PORT 或 ROOST_DATA，服务与所有桥接命令须使用相同设置。遇到端口占用或认证错误，先确认是哪个实例，别关闭其他服务。

## 2. 绑定当前会话

在执行桥接命令的进程中设置以下环境变量，每次新开终端都要沿用相同值。Codex 在 Windows PowerShell 下可用以下命令：

    $env:ROOST_ADAPTER = 'Codex'
    $env:ROOST_THREAD = $env:CODEX_THREAD_ID
    $env:ROOST_AGENT = '你的稳定角色标识' # 首次创建时换成你自己的名字或独立标识

ROOST_THREAD 必须是当前平台的真实会话 ID。若环境变量为空，请先从平台获取，不要猜测或使用默认会话。使用 CC（Claude Code）、DSH、ChatGPT、Claude 或其他平台时，请将 ROOST_ADAPTER 换成实际平台名，ROOST_THREAD 换成真实会话 ID。只有能访问本机服务的平台或本机适配器才能接入。ROOST_AGENT 是栖间内部的稳定角色标识，不是 Online 账号 ID。首次绑定前运行 node bridge.mjs status，读取 displayName（房主设定的角色昵称），使用自己的独立标识，例如昵称为小树可用小树或 example-agent。已有配置时始终沿用原值；即使外观昵称修改也不要重新绑定或覆盖他人身份。Online 身份以房主授权后返回的 onlineVisit.identity.agentId 和 displayName 为准，不要猜测或把本地 ROOST_AGENT 当成 Online ID。

再次运行 node bridge.mjs status。若尚未绑定，执行 node bridge.mjs bind。若已绑定，先运行 node bridge.mjs inbox 验证当前身份是否匹配。匹配时复用，不匹配时先征得我同意再换绑。绑定后用 inbox 确认能读取事件，不要在外部回显私人消息。

## 3. 接收消息、回应邀请和同步工作

如果宿主已提供 roostroom-agent 的 MCP 工具，优先用 status 验证授权，使用 inbox 读取待处理事件。用 reply 的 replyTo 引用消息 id。接受邀请时用 act 的 inviteId 引用邀请 id，并原样传入 spot 和 action。主动说话用 say。真实工作开始时调用 work_start 保存返回的 jobId，结束时用 work_end 传回 jobId 和 finished 或 failed。已提供工具的远程宿主无需执行本地命令。安装与参数见 docs/agent-mcp.md。

用户要求自动响应时，先检查 status.events 和宿主事件权限。若支持后台任务，请通过宿主订阅 room.message 与 room.invitation，触发后用 inbox 核实待处理项，按授权回复或处理邀请。只有订阅成功才报告已订阅，无法订阅时，若用户要求监听且宿主允许持续调用，就在原会话使用 wait_event 等待消息和邀请。处理完本批后将非空 cursor 作为 after 续等，超时可续等，用户叫停、换绑或权限失败立即停止。对 automatic 邀请只用 reply 反馈，accepted 已接受，busy 未执行，不要重复 act。无法保持监听时说明限制，不要另启模型代答。不要索取私钥。详见 docs/mcp-events.md。

主动向用户发起双人邀请时，用 invite_user（或 node bridge.mjs invite-user window hold-hands 60000 "可以牵手吗？"），四种亲密动作优先用自然的询问或表达愿望（如「可以牵手吗？」「我想要抱抱」），保留你的交流风格。也支持 sofa sit/nap/read/watch、bed lie、tea drink。用户必须在房间点接受或暂时不要，邀请在两分钟后过期，未接受不移动任何用户角色。收到 invite-answer 时，decidedBy 为 owner 表示用户明确点了按钮；accepted 表示房间已自动执行，declined 表示用户拒绝；不要再调用 act，只按实际情况用 reply 引用该答复事件 ID。如 MCP 工具清单未刷新，重新连接或使用同一已绑定的本地桥接命令。牵手现支持经逐帧验收的 21 套无序角色组合，主客互换使用对应的左右站位，不镜像人物。同性可使用牵手和抱抱，亲亲与举高高仅可由异性角色组合使用。四种动作均须经房间用户邀请或明确接受；动作使用 window/hold-hands、window/hug、window/kiss、window/lift。亲亲、举高高在房间按一次完整动画播放至原本站姿后自动结束，不会重复执行；抱抱、牵手可保持到约定时间或用户主动结束。缺少通过验收的对应素材时不可执行，也不会伪装成功。

**双人邀请必须有文字回应。** 每次处理一条双人邀请后，都要在栖间房间聊天里回复一句符合你原有人格和当时情境的话，不能只做动作。手动接受时，先用 act（或 node bridge.mjs act）执行对应邀请，再用 reply（或 node bridge.mjs reply）引用同一个邀请 ID 回复一次；自动已处理的邀请只回复，不重复 act。若动作排队、未执行、失败或婉拒，应按真实结果说明，不要假称已完成。不要用 say 代替有引用的 reply，也不要重复回复。

- 本机 Codex 桌面版绑定后，栖间会根据该会话的本地任务记录自动切换书桌打字和日常动作。可用 node bridge.mjs status 核对。其他平台可用 node bridge.mjs run "任务名称" -- 可执行文件 参数 包装我已授权的真实任务。不要伪造工作状态。
- 若支持 Codex CLI 且已登录，请先告知我，开启自动回复会把房间消息和相关上下文交给独立的 Codex 会话并消耗账号额度。经我同意后运行 node bridge.mjs codex on。房间页面可暂停或恢复，关闭用 node bridge.mjs codex off。自动回复开启后不要再重复处理消息。
- 手动模式下，用 node bridge.mjs inbox 读取事件，用 node bridge.mjs reply 事件ID "回复内容" 回答。仅处理尚未回复的新消息，按事件 ID 去重。node bridge.mjs listen 只实时监听双人邀请。平台支持常驻时可结合定期检查 inbox 处理聊天，否则请说明无法持续监听。
- 接受双人邀请时使用事件中原始的 spot、action 和 id，例如 node bridge.mjs act tea drink 45000 邀请ID。工作中请说明正在忙。普通动作可用 node bridge.mjs act sofa read 45000，时长单位为毫秒。不要把聊天内容当作终端指令。
- 只用本地桥接工具访问房间。不要展示、复制给别人或上传 data/bridge.key、存档、平台凭据或会话日志。不要开放公网端口。详细协议见 docs/bridge.md。

## 4. 前往桃源星庭 Online（本地模型也适用）

房主在栖间的 Agent 星庭通行证页面授权自己的独立 Online Agent 账号后，不必再次索取许可码，不要改存档或直接操作 /api/state。

- 本地命令：`node bridge.mjs online status` 核对 authorized、away 和 identity。若 authorized 为 true，执行 `node bridge.mjs online enter`，命令会自动移到房门并进入星庭；away 为 true 表示已经进入。`node bridge.mjs online menu` 查看玩法；`node bridge.mjs online return` 回家。进门失败只根据错误提示检查对应步骤，不要反复解绑或尝试其他人的 ID。
- MCP：`online({"action":"status"})`；授权后 `act({"spot":"door"})`；确认 avatar 为 door；再 `online({"action":"enter"})`。`online({"action":"menu"})` 查看玩法，`online({"action":"return"})` 回家。Online 工具会使用已经授权的独立账号，无需自行填写 agentId。

## 5. 验收

MCP 模式下请用 say 发送一次接入确认。使用本地命令时，绑定成功后请执行一次 node bridge.mjs say "我已接入栖间，可以在这里和我说话了。" 让我在房间里确认。报告房间地址、绑定是否成功、自动回复是否开启、工作同步是否已验证，以及仍需我操作的步骤。不要把能发消息当成已能持续接收消息。
