// 웹캠 영상을 "겨울밤 필름 사진"으로 바꾸는 파일입니다.
// 픽셀 수십만 개를 매번 계산해야 해서, 그래픽 카드에서 도는 작은 프로그램(셰이더)을 씁니다.

import { FaceMask } from './faces.js';
import { LUT_SIZE, lutColors } from './lut.js';
import { makeCanvas } from './sprites.js';

// 보정 세기. 0이면 꺼지고, 1이 가장 셉니다.
const LOOK = {
  color: 1,       // 색 변환표
  smooth: 0.6,    // 피부결 부드럽게
  bright: 0.22,   // 얼굴 화사하게
  blush: 0.35,    // 볼 혈색
  lips: 0.4,      // 입술색
  eyes: 0.5,      // 눈동자 또렷하게
  contour: 0.7,   // 코와 눈의 음영
  glow: 0.7,      // 콧대와 광대의 윤광
  liner: 0.85,    // 아이라인
  grain: 0.3,     // 필름 알갱이
};

const VERTEX = `#version 300 es
in vec2 spot;
void main() { gl_Position = vec4(spot, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D video, mask, makeup;
uniform highp sampler3D lut;
uniform vec2 size;          // 영상 크기(픽셀)
uniform vec2 center, axis;  // 네모의 가운데와 가로 방향
uniform vec2 halfSize;      // 네모 가로, 세로의 절반
uniform float faceWidth, time;
uniform float color_, smooth_, bright, blush, lips, eyes, contour, glow, liner, grain;
out vec4 color;

// p는 거울처럼 뒤집은 화면의 픽셀 위치입니다.
vec3 at(vec2 p) { return texture(video, vec2(1.0 - p.x / size.x, p.y / size.y)).rgb; }
vec3 blurred(vec2 p, float level) {
  // 작게 줄여 둔 영상(밉맵)을 조금씩 어긋나게 네 번 읽으면 부드럽게 흐려집니다.
  vec2 uv = vec2(1.0 - p.x / size.x, p.y / size.y);
  vec2 d = exp2(level) * 0.5 / size;
  return (textureLod(video, uv + d, level) + textureLod(video, uv - d, level)
    + textureLod(video, uv + vec2(d.x, -d.y), level) + textureLod(video, uv + vec2(-d.x, d.y), level)).rgb / 4.0;
}
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float random(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

// 주변 색을 평균 내되, 색이 많이 다른 점은 빼서 윤곽은 남기고 잡티만 지웁니다.
vec3 smoothSkin(vec2 p, vec3 here) {
  vec3 sum = here;
  float total = 1.0;
  for (int i = 0; i < 28; i++) {
    float turn = float(i) * 2.39996;                      // 해바라기 씨앗처럼 고르게 퍼진 점들
    float away = sqrt((float(i) + 0.5) / 28.0) * faceWidth * 0.045;
    vec3 near = at(p + vec2(cos(turn), sin(turn)) * away);
    vec3 gap = near - here;
    float weight = exp(-dot(gap, gap) / 0.012);
    sum += near * weight;
    total += weight;
  }
  return sum / total;
}

// 색 변환표에서 바뀔 색을 찾습니다. 표에 없는 중간 색은 그래픽 카드가 섞어 줍니다.
vec3 recolor(vec3 c) {
  float cells = float(textureSize(lut, 0).x);
  return mix(c, texture(lut, c * (cells - 1.0) / cells + 0.5 / cells).rgb, color_);
}

vec3 retouch(vec2 p, vec3 c) {
  vec3 part = texture(mask, p / size).rgb;
  float skin = part.r;
  if (skin > 0.01) {
    vec3 soft = smoothSkin(p, c);
    c = mix(c, soft, skin * smooth_);
    // 어두운 곳을 더 많이 밝혀 그늘을 걷어 냅니다.
    vec3 lit = pow(c, vec3(0.68));
    // 노란 기를 빼고 분홍빛을 살짝 더해 맑은 피부색으로 만듭니다.
    lit = mix(vec3(luma(lit)), lit, 0.88) * vec3(1.015, 0.99, 1.02);
    c = mix(c, lit, skin * bright);
    vec3 rosy = c * vec3(1.06, 0.84, 0.86) + vec3(0.03, 0.0, 0.01);
    c = mix(c, rosy, part.b * skin * blush);
  }
  vec3 tint = mix(vec3(luma(c)), c, 1.15) * vec3(1.02, 0.76, 0.8);
  c = mix(c, tint, part.g * lips);
  // 피부가 아닌 곳(눈, 머리카락, 옷)은 흐린 영상과의 차이를 더해 또렷하게 만듭니다.
  c += (c - blurred(p, 1.0)) * 0.5 * (1.0 - skin);
  vec3 clear = (c - 0.5) * 1.18 + 0.56;
  c = mix(c, clear, part.b * (1.0 - skin) * eyes);

  // 고개를 돌리면 메이크업이 머리카락으로 삐져나올 수 있어 얼굴 안에만 남깁니다.
  float inside = clamp(skin + part.g + part.b, 0.0, 1.0);
  vec3 line = texture(makeup, p / size).rgb * vec3(inside, inside, 1.0);
  c = mix(c, c * vec3(0.8, 0.62, 0.6), line.r * contour);
  c = 1.0 - (1.0 - c) * (1.0 - vec3(1.0, 0.95, 0.93) * line.g * glow * 0.42);
  return mix(c, c * vec3(0.3, 0.22, 0.2), line.b * liner);
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  // 네모를 똑바로 세웠을 때의 위치. 왼쪽 위가 (-halfSize)입니다.
  vec2 q = vec2(dot(p - center, axis), dot(p - center, vec2(-axis.y, axis.x)));
  float side = min(halfSize.x, halfSize.y) * 2.0;
  vec2 edge = halfSize - abs(q);
  if (min(edge.x, edge.y) < -side * 0.1) discard;

  vec3 c = retouch(p, at(p));
  c = recolor(c);

  // 1. 밝은 곳의 빛이 뽀얗게 번집니다.
  vec3 bloom = blurred(p, 4.0) * 0.6 + blurred(p, 5.5) * 0.4;
  c = 1.0 - (1.0 - c) * (1.0 - bloom * bloom * 0.2);

  // 2. 어두운 곳에 남색을 살짝 섞고, 필름처럼 완전한 검정을 없앱니다.
  c += vec3(-0.008, 0.0, 0.03) * (1.0 - smoothstep(0.05, 0.4, luma(c)));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.14);
  c = c * 0.95 + 0.02;

  // 3. 가장자리가 어둠 속으로 흐려집니다.
  vec2 fade = smoothstep(vec2(0.0), vec2(side * 0.17), edge);
  float corner = 1.0 - 0.4 * smoothstep(0.55, 1.35, length(q / halfSize));
  c = mix(vec3(0.028, 0.032, 0.045), c, fade.x * fade.y * corner);
  float bottom = smoothstep(side * 0.34, side * 0.06, halfSize.y - q.y);
  c *= 1.0 - 0.62 * bottom;

  // 4. 오른쪽 위에서 푸른 빛이 새어 들어옵니다.
  vec2 leak = q - vec2(halfSize.x - side * 0.15, -halfSize.y + side * 0.13);
  float blue = exp(-dot(leak, leak) / (side * side * 0.022));
  c = 1.0 - (1.0 - c) * (1.0 - vec3(0.32, 0.56, 1.0) * blue * 0.75);

  // 5. 필름 알갱이. 중간 밝기에서 가장 잘 보입니다.
  float noise = random(floor(p) + fract(time) * 91.7) - 0.5;
  c += noise * 0.13 * grain * (1.0 - abs(luma(c) - 0.45));
  color = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

const UNIFORMS = ['video', 'mask', 'makeup', 'lut', 'size', 'center', 'axis', 'halfSize', 'faceWidth', 'time',
  'color_', 'smooth_', 'bright', 'blush', 'lips', 'eyes', 'contour', 'glow', 'liner', 'grain'];

export class Film {
  constructor() {
    this.canvas = makeCanvas(1, 1);
    this.faces = new FaceMask();
    this.uploadedMask = -1;
    this.gl = this.canvas.getContext('webgl2', { antialias: false, alpha: true });
    if (this.gl) this.prepare();
  }

  prepare() {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const reason = gl.getAttachedShaders(program).map((s) => gl.getShaderInfoLog(s)).join('\n');
      console.warn('필름 효과를 쓸 수 없어 원래 영상을 보여줍니다.', reason);
      this.gl = null;
      return;
    }
    gl.useProgram(program);
    this.at = Object.fromEntries(UNIFORMS.map((name) => [name, gl.getUniformLocation(program, name)]));

    // 화면을 통째로 덮는 큰 삼각형 하나
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const spot = gl.getAttribLocation(program, 'spot');
    gl.enableVertexAttribArray(spot);
    gl.vertexAttribPointer(spot, 2, gl.FLOAT, false, 0, 0);

    this.videoTexture = this.makeTexture(gl.LINEAR_MIPMAP_LINEAR);
    this.maskTexture = this.makeTexture(gl.LINEAR);
    this.makeupTexture = this.makeTexture(gl.LINEAR);
    gl.uniform1i(this.at.video, 0);
    gl.uniform1i(this.at.mask, 1);
    gl.uniform1i(this.at.makeup, 2);
    gl.uniform1i(this.at.lut, 3);
    this.uploadLut();
    // color와 smooth는 셰이더에서 이미 쓰는 이름이라 뒤에 _를 붙였습니다.
    for (const [name, value] of Object.entries(LOOK)) gl.uniform1f(this.at[name] ?? this.at[`${name}_`], value);
  }

  // 색 변환표를 가로, 세로, 깊이가 17칸인 정육면체 그림으로 올립니다.
  uploadLut() {
    const { gl } = this;
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_3D, gl.createTexture());
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) {
      gl.texParameteri(gl.TEXTURE_3D, side, gl.CLAMP_TO_EDGE);
    }
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGB8, LUT_SIZE, LUT_SIZE, LUT_SIZE, 0, gl.RGB, gl.UNSIGNED_BYTE, lutColors);
  }

  makeTexture(shrinkFilter) {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, shrinkFilter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  setFaces(faces, video) {
    this.faces.update(faces, video.videoWidth, video.videoHeight);
  }

  // 네모 안을 필름 사진처럼 바꾼 캔버스를 돌려줍니다. 쓸 수 없는 컴퓨터면 null입니다.
  render(video, box, now) {
    const { gl, at } = this;
    if (!gl || gl.isContextLost()) return null;
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
      gl.viewport(0, 0, width, height);
    }

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.videoTexture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.generateMipmap(gl.TEXTURE_2D);
    if (this.uploadedMask !== this.faces.version) {
      this.uploadedMask = this.faces.version;
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.maskTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.faces.canvas);
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, this.makeupTexture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.faces.makeup);
    }

    gl.uniform2f(at.size, width, height);
    gl.uniform2f(at.center, box.center.x, box.center.y);
    gl.uniform2f(at.axis, Math.cos(box.angle), Math.sin(box.angle));
    gl.uniform2f(at.halfSize, box.width / 2, box.height / 2);
    gl.uniform1f(at.faceWidth, this.faces.faceWidth);
    gl.uniform1f(at.time, now / 1000);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.canvas;
  }
}
