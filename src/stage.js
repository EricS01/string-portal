// Final picture: live camera outside the portal, the same picture in color bands inside it, the glowing line on top.
import { COLORS } from './colors.js';
import { LENS } from './spin.js';
const VERT = `#version 300 es
in vec2 p; out vec2 uv; void main(){ uv=vec2(p.x*.5+.5,.5-p.y*.5); gl_Position=vec4(p,0,1);} `;
const FRAG = `#version 300 es
precision highp float;
in vec2 uv; out vec4 o;
uniform sampler2D cam, mask, fx;
const float LENS=${LENS.toFixed(3)};
uniform vec2 ctr, ax, hlf, sq; uniform vec3 box; uniform mat3 rot; uniform float asp, mir, open, shock, flash, since;
vec2 fold(vec2 s){ vec2 q=vec2(s.x/asp,s.y); q=abs(mod(q+1.,2.)-1.); if(mir>.5) q.x=1.-q.x; return q; }
${COLORS}
// Where a line of sight enters the box. Returns the distance, or -1 for a miss.
float enter(vec3 ro,vec3 rd,vec3 b,out vec3 nor){
  vec3 m=1./rd, n=m*ro, k=abs(m)*b, a=-n-k, z=-n+k; float t=max(max(a.x,a.y),a.z);
  nor=-sign(rd)*step(a.yzx,a.xyz)*step(a.zxy,a.xyz); return t>min(min(z.x,z.y),z.z)?-1.:t; }
// Color of the box at l (stage distance from its middle, along its width and height).
vec3 solid(vec2 l,float turn){
  mat3 back=transpose(rot); vec3 nor, ro=back*vec3(0,0,-LENS-box.z), rd=back*vec3(l/sq,LENS)+1e-6;
  float t=enter(ro,rd,box,nor);
  if(t<0.) t=enter(ro,rd,box*vec3(1,1.3,1),nor);          // the wobbling edges reach a little past the box
  if(t<0.) t=enter(ro,rd,box*1.4,nor);
  if(t<0.){ nor=vec3(0,0,-1); t=1.; }
  vec3 p=ro+rd*t; int side; vec2 q;                       // q = position on that side, the right way up
  if(abs(nor.z)>.5){ side=nor.z<0.?0:1; q=vec2(nor.z<0.?p.x:-p.x,p.y); }
  else if(abs(nor.x)>.5){ side=nor.x>0.?2:3; q=vec2(nor.x>0.?p.z:-p.z,p.y); }
  else { side=nor.y<0.?4:5; q=vec2(p.x,nor.y<0.?-p.z:p.z); }
  q*=sq; vec3 N=rot*nor; float face=clamp(-N.z,0.,1.);
  vec3 c=colors(fold(ctr+ax*q.x+vec2(-ax.y,ax.x)*q.y),turn,side,log2(1./max(face,.25))*.7);
  // Light from the upper left: sides turning away get darker, and a soft shine passes over them.
  vec3 eye=normalize(vec3(-l,-LENS)), H=normalize(normalize(vec3(-.5,-.55,-.7))+eye);
  float shine=pow(max(dot(N,H),0.),22.)*smoothstep(1.,.93,face);
  return c*mix(.50,1.,smoothstep(0.,.95,face))+vec3(.9,.95,1.)*shine*.22; }
void main(){
  vec2 s=vec2(uv.x*asp,uv.y), d=s-ctr, l=vec2(dot(d,ax),dot(d,vec2(-ax.y,ax.x)));
  float R=length(d), ring=exp(-pow((R-shock*1.6)*12.,2.))*exp(-shock*2.4);
  vec2 push=normalize(d+1e-4)*ring*.06;
  vec3 live=textureLod(cam,fold(s-push),0.).rgb, c=live*(1.-.30*open);
  float m=texture(mask,uv).r;
  if(m>.002){
    // The change runs down the box panel by panel: live picture below the front, colors above it.
    vec2 cell=floor(l/.034); float h=fract(sin(dot(cell,vec2(12.99,78.23)))*43758.5);
    float row=(cell.y+.5)*.034, front=mix(-hlf.y-.12,hlf.y+.14,clamp((since-.35)/1.25,0.,1.))+(h-.5)*.16;
    float done=max(step(row,front),step(1.75,since)), hot=exp(-abs(row-front)*26.)*step(since,1.75);
    vec3 q=solid(l-vec2(dot(push,ax),dot(push,vec2(-ax.y,ax.x))),2.*ax.x*ax.y); // turning the box shifts the colors a little
    c=mix(c,mix(live,q,done)+vec3(1.,.85,.95)*hot*.45,m);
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
    ['cam', 'mask', 'fx'].forEach((name, i) => gl.uniform1i(this.u[name], i));
    for (const i of [0, 1, 2]) this.texture(i);
    gl.activeTexture(gl.TEXTURE0); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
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
  }
  begin(g) {
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, g.canvas.width, g.canvas.height);
    const k = g.canvas.height; g.setTransform(k, 0, 0, k, 0, 0);
  }
  upload(i, src) {
    const gl = this.gl; gl.activeTexture(gl.TEXTURE0 + i);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    if (i === 0) gl.generateMipmap(gl.TEXTURE_2D);
  }
  draw({ box, span, size, squash, spin, open, since, shock, flash, mirror }) {
    const { gl, u } = this;
    this.upload(1, this.mask.canvas); this.upload(2, this.fx.canvas);
    gl.useProgram(this.pr); gl.viewport(0, 0, this.w, this.h);
    gl.uniform2f(u.ctr, box.c.x, box.c.y); gl.uniform2f(u.ax, box.ax.x, box.ax.y); gl.uniform2f(u.hlf, ...span);
    gl.uniform2f(u.sq, ...squash.map(v => Math.max(v, 0.001))); gl.uniform3f(u.box, ...size.map(v => Math.max(v, 0.0005)));
    gl.uniformMatrix3fv(u.rot, false, [0, 1, 2].flatMap(i => spin.map(row => row[i]))); // WebGL wants columns
    for (const [k, v] of Object.entries({ asp: this.asp, mir: mirror ? 1 : 0, open, shock, flash, since })) gl.uniform1f(u[k], v);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
