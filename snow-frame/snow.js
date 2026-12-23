// 화면 전체에 내리는 눈입니다. 어디까지 보일지는 main.js가 네모로 잘라서 정합니다.
// 위치는 0~1(화면 비율)로 저장해서 창 크기가 바뀌어도 그대로 쓸 수 있습니다.

const COUNT = 900;         // 화면 전체의 눈송이 수
const FALL_SPEED = 0.16;   // 가장 가까운 눈이 1초에 떨어지는 거리 (화면 높이의 비율)
const SWAY = 0.012;        // 좌우로 흔들리는 폭 (화면 너비의 비율)

// 흐릿한 눈송이 그림을 한 번만 만들어 두고 계속 찍어 씁니다.
// 매번 원과 번짐을 새로 그리는 것보다 훨씬 빠릅니다.
function makeSprite() {
  const size = 64;
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = size;
  const ctx = sprite.getContext('2d');
  const glow = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  glow.addColorStop(0, 'rgb(255 255 255 / 100%)');
  glow.addColorStop(0.4, 'rgb(255 255 255 / 85%)');
  glow.addColorStop(1, 'rgb(255 255 255 / 0%)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  return sprite;
}

export class Snow {
  constructor() {
    this.sprite = makeSprite();
    this.time = 0;
    this.flakes = Array.from({ length: COUNT }, () => {
      // 0이면 멀리, 1이면 가까이 있는 눈. 제곱해서 먼 눈을 더 많이 만듭니다.
      const depth = Math.random() ** 2;
      return {
        x: Math.random(),
        y: Math.random(),
        depth,
        speed: FALL_SPEED * (0.35 + 0.65 * depth),
        size: 0.006 + 0.016 * depth,           // 화면 높이의 비율
        swaySpeed: 0.5 + Math.random(),
        swayStart: Math.random() * Math.PI * 2,
      };
    });
  }

  // dt는 지난 화면 이후 흐른 시간(밀리초)입니다.
  update(dt) {
    const seconds = dt / 1000;
    this.time += seconds;
    for (const flake of this.flakes) {
      flake.y += flake.speed * seconds;
      // 바닥을 지나면 새로 만들지 않고 위로 돌려보내 다시 씁니다.
      if (flake.y > 1.03) {
        flake.y = -0.03;
        flake.x = Math.random();
      }
    }
  }

  // bounds { left, top, right, bottom } 근처의 눈만 그립니다.
  draw(ctx, width, height, bounds) {
    const alpha = ctx.globalAlpha;
    for (const flake of this.flakes) {
      const sway = Math.sin(this.time * flake.swaySpeed + flake.swayStart) * SWAY;
      const size = flake.size * height;
      const x = (flake.x + sway) * width - size / 2;
      const y = flake.y * height - size / 2;
      if (x > bounds.right || x + size < bounds.left) continue;
      if (y > bounds.bottom || y + size < bounds.top) continue;
      ctx.globalAlpha = alpha * (0.55 + 0.45 * flake.depth);
      ctx.drawImage(this.sprite, x, y, size, size);
    }
    ctx.globalAlpha = alpha;
  }
}
