# 冰箱交互

- `{kind:"fixture",fixture:"fridge",on:true}` 打开冰箱。没有移动、拿取动作或营养变化。
- `on:false` 立即关门；25 秒未选择会自动关门，重启依照保存的到期时间。
- 打开后提交 `{kind:"interact",spot:"fridge",action:"eat",food:"pastry",id:"unique-event-id"}`。直接开始吃并关门，不额外播放拿取动作。若 Agent 正在使用，返回明确的占用提示。
- `fridgeFoods` 列出当前有点心，画面与选择一致。用户自由进食，不再结算用户饱腹，也不会修改 Agent 的 `needs.food`。重用成功事件 ID 不会重复执行。食物没有库存限制。
- `fixtures.fridge` 表示门是否开启；`playerFoodChoice` 是当前吃东西动画对应的食物，动作结束和离开时清空。
- Agent 已有的自主吃东西和带绑定的 `intent` 路径仍可直接运行，不依赖主人开门，只恢复 Agent 的饱腹值。
