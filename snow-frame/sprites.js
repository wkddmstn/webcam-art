// 눈송이와 글씨 그림을 만드는 파일입니다.
// 처음에 한 번만 그려 두고 계속 찍어 쓰기 때문에 화면이 끊기지 않습니다.

export function makeCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  return canvas;
}

// 둥근 눈송이. edge가 1에 가까울수록 가장자리가 또렷합니다.
export function makeDot(edge) {
  const size = 64;
  const canvas = makeCanvas(size, size);
  const ctx = canvas.getContext('2d');
  const glow = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  glow.addColorStop(0, 'rgb(255 255 255 / 100%)');
  glow.addColorStop(edge, 'rgb(255 255 255 / 88%)');
  glow.addColorStop(1, 'rgb(255 255 255 / 0%)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

// 푸른빛이 은은하게 도는 손글씨 제목
export function makeTitle(text) {
  const size = 300;
  const pad = 90;   // 글씨 획과 빛 번짐이 잘리지 않을 여백
  const font = `${size}px "Imperial Script", cursive`;
  const ruler = makeCanvas(1, 1).getContext('2d');
  ruler.font = font;
  const box = ruler.measureText(text);
  const canvas = makeCanvas(
    box.actualBoundingBoxLeft + box.actualBoundingBoxRight + pad * 2,
    box.actualBoundingBoxAscent + box.actualBoundingBoxDescent + pad * 2,
  );
  const ctx = canvas.getContext('2d');
  const x = pad + box.actualBoundingBoxLeft;
  const y = pad + box.actualBoundingBoxAscent;
  ctx.font = font;
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgb(165 200 255 / 75%)';
  ctx.shadowBlur = 40;
  ctx.fillText(text, x, y);
  ctx.shadowBlur = 0;
  ctx.fillText(text, x, y);
  return { canvas, pad, width: canvas.width - pad * 2, height: canvas.height - pad * 2 };
}
