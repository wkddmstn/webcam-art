// 양손의 관절 위치를 받아 "손가락 네모"를 찾는 계산만 모아 둔 파일입니다.
// 점은 모두 화면 픽셀 좌표 { x, y } 입니다.

// MediaPipe가 알려주는 손 관절 21개 중 여기서 쓰는 번호
const WRIST = 0;
const THUMB_BASE = 2;
const THUMB_TIP = 4;
const INDEX_BASE = 5;
const INDEX_TIP = 8;
const MIDDLE_BASE = 9;
const PINKY_BASE = 17;
const FRAME_FINGERS = [2, 3, 4, 5, 6, 7, 8];

// 인식이 너무 까다롭거나 너무 쉬우면 이 숫자들을 바꿔 보세요.
const MIN_L_ANGLE = 40;    // 처음 만들 때 엄지와 검지가 최소 이만큼(도) 벌어져야 함
const KEEP_L_ANGLE = 30;   // 이미 만든 네모를 유지할 때는 조금 덜 벌어져도 됨
const MAX_L_ANGLE = 145;
const CLOSE_GAP = 1.0;     // 두 손이 이보다 가까우면 ㄱ, ㄴ이 아니어도 인정 (손바닥 크기의 배수)
const MIN_SIDE = 0.45;     // 네모 한 변의 최소 길이 (손바닥 크기의 배수)

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function unit(v) {
  const length = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / length, y: v.y / length };
}

// [직접 짜보기] 엄지와 검지가 ㄱ, ㄴ 모양으로 벌어졌는지 판단합니다.
//
// thumb, index: 엄지와 검지가 가리키는 방향 { x, y }. 둘 다 길이가 1입니다.
// minAngle: 최소 각도(도). 최대 각도는 위에 있는 MAX_L_ANGLE입니다.
// 돌려줄 값: 두 방향 사이의 각도가 최소와 최대 사이면 true, 아니면 false
export function isLShape(thumb, index, minAngle) {
  // 1. dot(thumb, index)로 두 방향의 내적을 구합니다. 길이가 1이라 이 값이 cos(각도)입니다.
  // 2. Math.acos로 각도를 구합니다. 결과가 라디안이니 도로 바꿉니다.
  // 3. 각도가 minAngle 이상, MAX_L_ANGLE 이하인지 돌려줍니다.
  return false;
}

// 한 손이 ㄱ, ㄴ 모양인지 확인하고, 맞으면 필요한 정보를 뽑습니다.
function readL(hand, minAngle) {
  const thumb = unit(sub(hand[THUMB_TIP], hand[THUMB_BASE]));
  const index = unit(sub(hand[INDEX_TIP], hand[INDEX_BASE]));
  if (!isLShape(thumb, index, minAngle)) return null;

  const palm = Math.max(
    dist(hand[WRIST], hand[MIDDLE_BASE]),
    dist(hand[INDEX_BASE], hand[PINKY_BASE]),
  );
  // 굽힌 검지는 뿌리에서 끝까지의 거리가 짧아집니다.
  if (dist(hand[INDEX_BASE], hand[INDEX_TIP]) < palm * 0.5) return null;

  return {
    thumb,
    index,
    palm,
    corner: mid(hand[THUMB_BASE], hand[INDEX_BASE]),
    opening: unit({ x: thumb.x + index.x, y: thumb.y + index.y }),
    tips: [hand[THUMB_TIP], hand[INDEX_TIP]],
    fingers: FRAME_FINGERS.map((i) => hand[i]),
  };
}

function gapBetween(a, b) {
  let smallest = Infinity;
  for (const p of a.fingers) {
    for (const q of b.fingers) smallest = Math.min(smallest, dist(p, q));
  }
  return smallest;
}

// 손가락의 방향을 평균 내어 네모의 기울기(-45~45도)를 구합니다.
// 각도에 4를 곱하면 가로 손가락과 세로 손가락이 같은 방향으로 취급됩니다.
// 엄지는 90도까지 벌리기 어려워 비스듬하므로 검지를 3배 더 믿습니다.
function tiltOf(hands) {
  let x = 0;
  let y = 0;
  for (const { thumb, index } of hands) {
    for (const [d, weight] of [[thumb, 1], [index, 3]]) {
      const angle = Math.atan2(d.y, d.x) * 4;
      x += Math.cos(angle) * weight;
      y += Math.sin(angle) * weight;
    }
  }
  return Math.atan2(y, x) / 4;
}

// hands: 손마다 관절 21개가 든 배열, wasFramed: 직전에 네모가 있었는지
// 네모를 찾으면 꼭짓점 4개를, 아니면 null을 돌려줍니다.
export function findFrame(hands, wasFramed = false) {
  if (hands.length !== 2) return null;
  const minAngle = wasFramed ? KEEP_L_ANGLE : MIN_L_ANGLE;
  const a = readL(hands[0], minAngle);
  const b = readL(hands[1], minAngle);
  if (!a || !b) return null;

  const palm = (a.palm + b.palm) / 2;

  // ㄱ과 ㄴ처럼 서로 마주 보고 열린 손은 아무리 떨어져 있어도 괜찮습니다.
  // 그 밖의 모양(양손을 나란히 든 모양 등)은 손끝이 가까울 때만 인정합니다.
  const facing = dot(a.opening, b.opening) < (wasFramed ? -0.3 : -0.5);
  if (!facing && gapBetween(a, b) > palm * CLOSE_GAP) return null;

  const tilt = tiltOf([a, b]);
  const right = { x: Math.cos(tilt), y: Math.sin(tilt) };
  const down = { x: -right.y, y: right.x };

  // 기울어진 축을 기준으로 두 손의 모서리와 손끝을 모두 감싸는 네모
  const points = [a.corner, ...a.tips, b.corner, ...b.tips];
  const xs = points.map((p) => dot(p, right));
  const ys = points.map((p) => dot(p, down));
  const left = Math.min(...xs);
  const top = Math.min(...ys);
  const width = Math.max(...xs) - left;
  const height = Math.max(...ys) - top;
  if (Math.min(width, height) < palm * MIN_SIDE) return null;

  const at = (u, v) => ({
    x: right.x * u + down.x * v,
    y: right.y * u + down.y * v,
  });

  // 두 손의 ㄴ 모양이 모두 네모 안쪽을 향해 열려 있어야 합니다.
  const center = at(left + width / 2, top + height / 2);
  for (const hand of [a, b]) {
    if (dot(hand.opening, unit(sub(center, hand.corner))) < 0.4) return null;
  }

  return [
    at(left, top),
    at(left + width, top),
    at(left + width, top + height),
    at(left, top + height),
  ];
}

// 네모가 45도 넘게 기울면 "첫 번째 꼭짓점"이 바뀝니다.
// 이전 네모와 가장 가까운 순서로 돌려서 꼭짓점이 튀지 않게 합니다.
function matchOrder(corners, previous) {
  let best = corners;
  let bestTotal = Infinity;
  for (let shift = 0; shift < 4; shift++) {
    const turned = corners.map((_, i) => corners[(i + shift) % 4]);
    const total = turned.reduce((sum, p, i) => sum + dist(p, previous[i]), 0);
    if (total < bestTotal) {
      best = turned;
      bestTotal = total;
    }
  }
  return best;
}

// 손떨림을 줄이고, 인식이 잠깐 끊겨도 네모를 유지합니다.
export class FrameTracker {
  constructor() {
    this.corners = null;  // 화면에 그릴 꼭짓점 4개
    this.opacity = 0;     // 0(안 보임) ~ 1(보임)
    this.active = false;  // 지금 네모가 만들어져 있는지
    this.target = null;
    this.seenCount = 0;
    this.lastSeen = 0;
  }

  // 손 인식 결과가 새로 나올 때마다 부릅니다. now는 밀리초입니다.
  observe(hands, now) {
    const found = findFrame(hands, this.active);
    if (found) {
      this.target = this.corners ? matchOrder(found, this.corners) : found;
      this.lastSeen = now;
      this.seenCount++;
      // 우연히 한 번 스친 모양은 무시하고, 3번 연속 보여야 네모로 인정합니다.
      if (this.seenCount >= 3) this.active = true;
    } else {
      this.seenCount = 0;
      if (now - this.lastSeen > 300) this.active = false;
    }
  }

  // 화면을 그릴 때마다 부릅니다. dt는 지난 화면 이후 흐른 시간(밀리초)입니다.
  update(dt) {
    if (this.active) {
      if (!this.corners) this.corners = this.target.map((p) => ({ ...p }));
      const size = dist(this.target[0], this.target[2]);
      this.corners.forEach((corner, i) => {
        const goal = this.target[i];
        // 조금 움직이면 떨림으로 보고 천천히, 크게 움직이면 빠르게 따라갑니다.
        const move = Math.min(1, dist(corner, goal) / (size * 0.12));
        const follow = 1 - Math.exp(-dt / (110 - 80 * move));
        corner.x += (goal.x - corner.x) * follow;
        corner.y += (goal.y - corner.y) * follow;
      });
    }
    const step = dt / (this.active ? 180 : 260);
    this.opacity = Math.max(0, Math.min(1, this.opacity + (this.active ? step : -step)));
    if (this.opacity === 0 && !this.active) this.corners = null;
  }
}
