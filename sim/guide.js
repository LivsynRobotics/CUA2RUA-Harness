// The editor and the model share the same action contract. No solution scripts here.
export const controls = [
  '右移 → right(n) 为 +X，左移 ← left(n) 为 −X。',
  '前进 ↑ forward(n) 为 +Y，后退 ↓ backward(n) 为 −Y。',
  '上升 Space up(n) 为 +Z，下降 Shift down(n) 为 −Z。',
  'n 为 1 至 60 的整数步数。步长按钮 step(mm) 可选 10、20、40 毫米。平移沿世界轴，与相机朝向无关。',
  '滚转 −/+ 对应 roll(-3) / roll(3)，绕 X 轴。',
  '俯仰 −/+ 对应 pitch(-3) / pitch(3)，绕 Y 轴。',
  '偏航 −/+ 对应 yaw(-3) / yaw(3)，绕 Z 轴。',
  '旋转参数为增量角度，非零且为 3° 的倍数。滚转、俯仰范围 ±45°，偏航 ±90°。先在高处调姿。',
  '闭合 W close() 尝试抓取，张开 Q open() 立即释放，螺丝刀入筒按落点判分，无需下降。其他任务按界面目标松手。',
  '重置 reset() 回到本任务初态，保留步长。',
  '质检任务需人工选择后自行移动。交接时 open() 会等待接收人确认。Esc 中止。',
].join('\n')
