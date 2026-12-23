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
// 길이는 모두 손바닥 크기의 배수라서, 웹캠과의 거리가 달라도 똑같이 적용됩니다.
const MIN_SPREAD = 0.55;   // 처음 만들 때 엄지 끝과 검지 끝이 최소 이만큼 떨어져야 함
const KEEP_SPREAD = 0.4;   // 이미 만든 네모를 유지할 때는 조금 덜 벌려도 됨
const MIN_INDEX = 0.4;     // 검지가 이보다 짧게 보이면 주먹으로 봄
const CLOSE_GAP = 1.0;     // 두 손이 이보다 가까우면 방향을 덜 따짐
const MIN_SIDE = 0.45;     // 네모 한 변의 최소 길이
const KEEP_TIME = 500;     // 인식이 끊겨도 네모를 유지하는 시간(밀리초)
const FREEZE_REWIND = 450; // 고정할 때 되돌아갈 시간(밀리초)
const FREEZE_WINDOW = 1200; // 네모가 사라진 뒤에도 고정할 수 있는 시간(밀리초)
const MAX_TILT = 40 * Math.PI / 180;  // 네모가 기울어질 수 있는 최대 각도

const sub = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const dot = (a, b) => a.x * b.x + a.y * b.y;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function unit(v) {
  const length = Math.hypot(v.x, v.y) || 1;
  return { x: v.x / length, y: v.y / length };
}

// 한 손의 엄지와 검지가 벌어져 있는지 확인하고, 맞으면 필요한 정보를 뽑습니다.
function readHand(hand, minSpread) {
  const palm = Math.max(
    dist(hand[WRIST], hand[MIDDLE_BASE]),
    dist(hand[INDEX_BASE], hand[PINKY_BASE]),
  );
  if (dist(hand[INDEX_BASE], hand[INDEX_TIP]) < palm * MIN_INDEX) return null;
  if (dist(hand[THUMB_TIP], hand[INDEX_TIP]) < palm * minSpread) return null;

  const corner = mid(hand[THUMB_BASE], hand[INDEX_BASE]);
  return {
    palm,
    corner,
    thumb: unit(sub(hand[THUMB_TIP], hand[THUMB_BASE])),
    index: unit(sub(hand[INDEX_TIP], hand[INDEX_BASE])),
    // 엄지와 검지 사이가 열린 방향: 손가락 뿌리에서 두 손끝의 가운데로
    opening: unit(sub(mid(hand[THUMB_TIP], hand[INDEX_TIP]), corner)),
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

// 여러 방향의 평균 기울기(-45~45도, 라디안)를 구합니다. 목록은 [방향, 비중]입니다.
// 각도에 4를 곱하면 가로 방향과 세로 방향이 같은 방향으로 취급됩니다.
function averageTilt(directions) {
  let x = 0;
  let y = 0;
  for (const [d, weight] of directions) {
    const angle = Math.atan2(d.y, d.x) * 4;
    x += Math.cos(angle) * weight;
    y += Math.sin(angle) * weight;
  }
  return Math.atan2(y, x) / 4;
}

function tiltOf(a, b, previousTilt) {
  // ㄱ, ㄴ 모양 손: 손가락이 네모의 변과 나란합니다.
  // 엄지는 90도까지 벌리기 어려워 비스듬하므로 검지를 3배 더 믿습니다.
  const byFingers = averageTilt([[a.thumb, 1], [a.index, 3], [b.thumb, 1], [b.index, 3]]);
  // < > 모양 손: 손가락은 비스듬하고, 열린 방향이 네모의 변과 나란합니다.
  const byOpening = averageTilt([[a.opening, 1], [b.opening, 1]]);

  const candidates = [byFingers, byOpening];

  // 거울처럼 나란히 든 두 손: 열린 방향을 더하면 좌우는 상쇄되고 위쪽만 남습니다.
  const together = { x: a.opening.x + b.opening.x, y: a.opening.y + b.opening.y };
  if (Math.hypot(together.x, together.y) > 0.5) candidates.push(averageTilt([[together, 1]]));

  // 이미 만든 네모가 있으면 그 기울기에 가장 가까운 후보를 골라 갑자기 돌아가지 않게 하고,
  // 처음 만드는 네모는 가장 덜 기울어진 후보를 고릅니다.
  const allowed = candidates.filter((tilt) => Math.abs(tilt) < MAX_TILT);
  const [pool, goal] = previousTilt !== null && allowed.length
    ? [allowed, previousTilt]
    : [candidates, 0];
  return pool.reduce((best, tilt) => (
    Math.abs(tilt - goal) < Math.abs(best - goal) ? tilt : best
  ));
}

// hands: 손마다 관절 21개가 든 배열
// previousTilt: 직전에 네모가 있었다면 그 기울기, 없었다면 null
// 네모를 찾으면 { corners: 꼭짓점 4개, tilt: 기울기 }를, 아니면 null을 돌려줍니다.
export function findFrame(hands, previousTilt = null) {
  if (hands.length !== 2) return null;
  const wasFramed = previousTilt !== null;
  const minSpread = wasFramed ? KEEP_SPREAD : MIN_SPREAD;
  const a = readHand(hands[0], minSpread);
  const b = readHand(hands[1], minSpread);
  if (!a || !b) return null;

  const palm = (a.palm + b.palm) / 2;

  // 두 손이 나란히 같은 쪽을 향하면 그냥 손을 든 것일 수 있어 제외합니다.
  // 내적이 -1이면 정반대 방향, 0이면 직각, 1이면 같은 방향입니다.
  const facing = dot(a.opening, b.opening) < (wasFramed ? 0.65 : 0.5);
  if (!facing && gapBetween(a, b) > palm * CLOSE_GAP) return null;

  const tilt = tiltOf(a, b, previousTilt);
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

  // 두 손의 엄지와 검지가 모두 네모 안쪽을 향해 열려 있어야 합니다.
  const center = at(left + width / 2, top + height / 2);
  for (const hand of [a, b]) {
    if (dot(hand.opening, unit(sub(center, hand.corner))) < 0.4) return null;
  }

  const corners = [
    at(left, top),
    at(left + width, top),
    at(left + width, top + height),
    at(left, top + height),
  ];
  return { corners, tilt };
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
    this.tilt = 0;
    this.seenCount = 0;
    this.lastSeen = 0;
    this.history = [];    // 최근 1초 동안 인식한 네모들
  }

  // 손 인식 결과가 새로 나올 때마다 부릅니다. now는 밀리초입니다.
  observe(hands, now) {
    const found = findFrame(hands, this.active ? this.tilt : null);
    if (found) {
      this.target = this.corners ? matchOrder(found.corners, this.corners) : found.corners;
      this.tilt = found.tilt;
      this.lastSeen = now;
      this.history = this.history.filter((past) => now - past.time < 1000);
      this.history.push({ time: now, corners: this.target });
      this.seenCount++;
      // 우연히 한 번 스친 모양은 무시하고, 3번 연속 보여야 네모로 인정합니다.
      if (this.seenCount >= 3) this.active = true;
    } else {
      this.seenCount = 0;
      if (now - this.lastSeen > KEEP_TIME) this.active = false;
    }
  }

  // 방금까지 네모가 있었으면 true. 주먹을 천천히 쥐어 네모가 먼저 사라져도 고정할 수 있게 합니다.
  canFreeze(now) {
    return this.history.length >= 3 && now - this.lastSeen < FREEZE_WINDOW;
  }

  // 지금 네모를 그 자리에 고정합니다. 주먹을 쥐는 동안 손가락이 오므라들며
  // 네모가 찌그러지므로, 조금 전(FREEZE_REWIND)의 온전한 네모로 되돌립니다.
  freeze(now) {
    const before = this.history.findLast((past) => now - past.time >= FREEZE_REWIND);
    const past = before ?? this.history[0];
    this.target = matchOrder(past.corners, this.corners ?? past.corners);
    this.active = true;
  }

  // 네모를 서서히 사라지게 하지 않고 바로 지웁니다.
  clear() {
    this.active = false;
    this.corners = null;
    this.opacity = 0;
    this.seenCount = 0;
    this.history = [];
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
