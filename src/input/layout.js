// 触屏控件布局（逻辑坐标：高 720，宽随屏幕比例）。输入层与渲染层共用，保证“画的位置 = 点的位置”。
export function computeLayout(view) {
  const { w, h, insets } = view;
  const L = insets.left, R = insets.right, B = Math.max(insets.bottom, 8);
  return {
    moveRest: { x: L + 160, y: h - B - 150, r: 82 },
    moveZone: { x0: 0, x1: w * 0.45, y0: 90 },
    attack: { x: w - R - 160, y: h - B - 150, r: 80, hit: 130 },
    super: { x: w - R - 330, y: h - B - 105, r: 56, hit: 82 },
    knob: 36,
    aimDeadzone: 0.28,
    moveDeadzone: 0.12,
  };
}
