// 네모 안에 겨울밤 필름 사진 같은 분위기를 입히는 파일입니다.
// 사람과 배경의 색은 건드리지 않고, 가장자리 어둠, 푸른 빛샘, 필름 알갱이만 더합니다.
// 픽셀 수십만 개를 매번 계산해야 해서, 그래픽 카드에서 도는 작은 프로그램(셰이더)을 씁니다.

import { makeCanvas } from './sprites.js';

const GRAIN = 0.3;   // 필름 알갱이 세기. 0이면 꺼지고, 1이 가장 셉니다.

const VERTEX = `#version 300 es
in vec2 spot;
void main() { gl_Position = vec4(spot, 0.0, 1.0); }`;

const FRAGMENT = `#version 300 es
precision highp float;
uniform sampler2D video;
uniform vec2 size;          // 영상 크기(픽셀)
uniform vec2 center, axis;  // 네모의 가운데와 가로 방향
uniform vec2 halfSize;      // 네모 가로, 세로의 절반
uniform float time, grain;
out vec4 color;

float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float random(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  // 네모를 똑바로 세웠을 때의 위치. 왼쪽 위가 (-halfSize)입니다.
  vec2 q = vec2(dot(p - center, axis), dot(p - center, vec2(-axis.y, axis.x)));
  float side = min(halfSize.x, halfSize.y) * 2.0;
  vec2 edge = halfSize - abs(q);
  if (min(edge.x, edge.y) < -side * 0.1) discard;

  // 거울처럼 좌우를 뒤집어 읽습니다.
  vec3 c = texture(video, vec2(1.0 - p.x / size.x, p.y / size.y)).rgb;

  // 1. 가장자리가 어둠 속으로 흐려집니다.
  vec2 fade = smoothstep(vec2(0.0), vec2(side * 0.17), edge);
  float corner = 1.0 - 0.4 * smoothstep(0.55, 1.35, length(q / halfSize));
  c = mix(vec3(0.028, 0.032, 0.045), c, fade.x * fade.y * corner);
  float bottom = smoothstep(side * 0.34, side * 0.06, halfSize.y - q.y);
  c *= 1.0 - 0.62 * bottom;

  // 2. 오른쪽 위에서 푸른 빛이 새어 들어옵니다.
  vec2 leak = q - vec2(halfSize.x - side * 0.15, -halfSize.y + side * 0.13);
  float blue = exp(-dot(leak, leak) / (side * side * 0.022));
  c = 1.0 - (1.0 - c) * (1.0 - vec3(0.32, 0.56, 1.0) * blue * 0.75);

  // 3. 필름 알갱이. 중간 밝기에서 가장 잘 보입니다.
  float noise = random(floor(p) + fract(time) * 91.7) - 0.5;
  c += noise * 0.13 * grain * (1.0 - abs(luma(c) - 0.45));
  color = vec4(clamp(c, 0.0, 1.0), 1.0);
}`;

const UNIFORMS = ['video', 'size', 'center', 'axis', 'halfSize', 'time', 'grain'];

export class Film {
  constructor() {
    this.canvas = makeCanvas(1, 1);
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

    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.uniform1i(this.at.video, 0);
    gl.uniform1f(this.at.grain, GRAIN);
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

    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
    gl.uniform2f(at.size, width, height);
    gl.uniform2f(at.center, box.center.x, box.center.y);
    gl.uniform2f(at.axis, Math.cos(box.angle), Math.sin(box.angle));
    gl.uniform2f(at.halfSize, box.width / 2, box.height / 2);
    gl.uniform1f(at.time, now / 1000);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return this.canvas;
  }
}
