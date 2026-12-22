// Final picture: live camera outside the portal, the digital you inside it, the glowing line on top.
import { Digital } from './digital.js';
const VERT = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv=vec2(p.x*.5+.5,.5-p.y*.5); gl_Position=vec4(p,0,1);} `;
const FRAG = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D cam, mask, fx, twin;
uniform vec2 ctr, ax, hlf; uniform float asp, mir, open, shock, flash, since;
vec2 fold(vec2 s){ vec2 q=vec2(s.x/asp,s.y); q=abs(mod(q+1.,2.)-1.); if(mir>.5) q.x=1.-q.x; return q; }
vec3 T(vec2 s,float l){ return textureLod(twin,vec2(s.x/asp,1.-s.y),l).rgb; }
void main(){
  vec2 s=vec2(uv.x*asp,uv.y), d=s-ctr, l=vec2(dot(d,ax),dot(d,vec2(-ax.y,ax.x)));
  float R=length(d), ring=exp(-pow((R-shock*1.6)*12.,2.))*exp(-shock*2.4);
  vec2 push=normalize(d+1e-4)*ring*.06;
  vec3 live=texture(cam,fold(s-push)).rgb, c=live*(1.-.30*open);
  float m=texture(mask,uv).r;
  if(m>.002){
    // The change runs down the box panel by panel: live picture below the front, digital above it.
    vec2 k=s-push, cell=floor(l/.034); float h=fract(sin(dot(cell,vec2(12.99,78.23)))*43758.5);
    float row=(cell.y+.5)*.034, front=mix(-hlf.y-.12,hlf.y+.14,clamp((since-.35)/1.25,0.,1.))+(h-.5)*.16;
    float done=step(row,front), hot=exp(-abs(row-front)*26.)*step(since,1.75);
    vec3 q=T(k,0.)+T(k,3.)*.13+T(k,5.)*.12;
    c=mix(c,mix(live,q,done)+vec3(.25,1.,.32)*hot*.55,m);
  }
  vec4 g=texture(fx,uv); c=mix(c,g.rgb,g.a)+g.rgb*g.a*.18;
  c+=vec3(ring*.10)+flash*.35*exp(-abs(l.y)*14.)*smoothstep(hlf.x*1.2,hlf.x*.7,abs(l.x));
  o=vec4(c,1);
}`;

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const gl = this.gl = canvas.getContext('webgl2', { alpha: false, preserveDrawingBuffer: true });
    if (!gl) throw new Error('This browser has no WebGL 2.');
    this.pr = this.compile(VERT, FRAG); gl.useProgram(this.pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    this.u = new Proxy({}, { get: (c, k) => (c[k] ??= gl.getUniformLocation(this.pr, k)) });
    ['cam', 'mask', 'fx', 'twin'].forEach((name, i) => gl.uniform1i(this.u[name], i));
    for (const i of [0, 1, 2]) this.texture(i);
    this.digital = new Digital(gl, (v, f) => this.compile(v, f), i => this.texture(i));
    this.mask = document.createElement('canvas').getContext('2d');
    this.fx = document.createElement('canvas').getContext('2d');
    this.resize(1280, 720);
  }
  compile(vert, frag) {
    const gl = this.gl, pr = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, vert], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(pr, s);
    }
    gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr);
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr));
    return pr;
  }
  texture(unit) {
    const gl = this.gl, x = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, p, gl.CLAMP_TO_EDGE);
    return x;
  }
  // The stage is always exactly the shape of the source video.
  resize(w, h) {
    if (this.w === w && this.h === h) return;
    this.w = w; this.h = h; this.asp = w / h; this.canvas.width = w; this.canvas.height = h;
    for (const [g, k] of [[this.mask, 0.5], [this.fx, 1]]) { g.canvas.width = Math.round(w * k); g.canvas.height = Math.round(h * k); }
    this.digital.resize(w, h);
  }
  begin(g) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    const k = g.canvas.height; g.setTransform(k, 0, 0, k, 0, 0);
  }
  upload(i, src) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + i);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
  }
  draw({ box, open, since, shock, flash, mirror }) {
    const { gl, u } = this;
    this.upload(1, this.mask.canvas); this.upload(2, this.fx.canvas);
    if (open) { // turning the portal carries the light across the face
      const tilt = Math.atan(box.ax.y / (box.ax.x || 1e-4)), x = -0.45 + Math.sin(tilt) * 1.3, y = -0.55, z = 0.75, k = Math.hypot(x, y, z);
      this.digital.draw({ asp: this.asp, mirror, lamp: [x / k, y / k, z / k] });
    }
    gl.useProgram(this.pr); gl.viewport(0, 0, this.w, this.h);
    gl.uniform2f(u.ctr, box.c.x, box.c.y); gl.uniform2f(u.ax, box.ax.x, box.ax.y); gl.uniform2f(u.hlf, box.half.x, box.half.y);
    for (const [k, v] of Object.entries({ asp: this.asp, mir: mirror ? 1 : 0, open, shock, flash, since })) gl.uniform1f(u[k], v);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
