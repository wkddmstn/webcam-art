// 눈송이와 서리 그림을 만드는 파일입니다.
// 처음에 한 번만 그려 두고 계속 찍어 쓰기 때문에 화면이 끊기지 않습니다.

export function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}

// 둥글고 부드러운 눈송이
export function makeDot() {
  const size = 64;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  glow.addColorStop(0, 'rgb(255 255 255 / 100%)');
  glow.addColorStop(0.4, 'rgb(255 255 255 / 85%)');
  glow.addColorStop(1, 'rgb(255 255 255 / 0%)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

// 육각 눈 결정: 가지 하나를 60도씩 돌려 여섯 번 그립니다.
export function makeCrystal() {
  const size = 128;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.translate(size / 2, size / 2);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  for (let arm = 0; arm < 6; arm++) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -58);
    for (const [at, length] of [[22, 13], [38, 15]]) {
      ctx.moveTo(-length, -at - length * 0.6);
      ctx.lineTo(0, -at);
      ctx.lineTo(length, -at - length * 0.6);
    }
    ctx.stroke();
    ctx.rotate(Math.PI / 3);
  }
  return canvas;
}

// 유리창 모서리에 낀 서리. 왼쪽 위 모서리용이고, 나머지는 뒤집어 씁니다.
export function makeFrost() {
  const size = 512;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#fff';

  // 고사리 잎처럼, 가지에서 같은 모양의 작은 가지가 계속 갈라집니다(프랙털).
  function fern(x, y, angle, length, depth) {
    const steps = 9;
    for (let i = 1; i <= steps; i++) {
      const nx = x + Math.cos(angle) * length / steps;
      const ny = y + Math.sin(angle) * length / steps;
      ctx.globalAlpha = 0.75 - 0.4 * (i / steps);
      ctx.lineWidth = 0.7 + depth * 0.9 * (1 - i / steps);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(nx, ny);
      ctx.stroke();
      if (depth > 0 && i < steps) {
        const branch = length * 0.42 * (1 - i / steps) + 4;
        fern(nx, ny, angle - Math.PI / 3, branch, depth - 1);
        fern(nx, ny, angle + Math.PI / 3, branch, depth - 1);
      }
      x = nx;
      y = ny;
      angle += (Math.random() - 0.5) * 0.16;
    }
  }

  const haze = ctx.createRadialGradient(0, 0, 0, 0, 0, size * 0.9);
  haze.addColorStop(0, 'rgb(235 246 255 / 75%)');
  haze.addColorStop(0.45, 'rgb(235 246 255 / 22%)');
  haze.addColorStop(1, 'rgb(235 246 255 / 0%)');
  ctx.fillStyle = haze;
  ctx.fillRect(0, 0, size, size);

  // 모서리에서 멀어질수록 짧은 잎을, 두 변을 따라 안쪽으로 자라게 합니다.
  fern(0, 0, Math.PI / 4, size * 0.62, 2);
  for (let i = 0; i < 6; i++) {
    const at = 30 + i * 72;
    const length = size * (0.42 - i * 0.055);
    fern(at, 0, Math.PI / 2 - 0.35 + Math.random() * 0.3, length, 2);
    fern(0, at, 0.35 - Math.random() * 0.3, length, 2);
  }
  return canvas;
}
