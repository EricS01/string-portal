// The digital you: a glossy green body on black, with a panel grid wrapped around your face.
// Nothing here moves by itself. The grid is locked to tracked face points, so it moves only when you do.
import { WRAP, TRIANGLES } from './face-mesh.js';
const COUNT = WRAP.length / 2;

const LOOK = `
float hash(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float soft(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
vec3 ramp(float l){ // black, bottle green, vivid green, near white
  vec3 c=mix(vec3(.0,.012,.004),vec3(.015,.20,.045),smoothstep(0.,.32,l));
  c=mix(c,vec3(.10,.68,.15),smoothstep(.28,.74,l)); return mix(c,vec3(.74,1.,.62),smoothstep(.78,1.25,l)); }
// l = brightness, g = grid position, n = surface direction, lamp = light direction, dark = share of dark panels
vec3 skin(float l,vec2 g,vec3 n,vec3 lamp,float dark){
  vec2 id=floor(g), f=abs(fract(g)-.5), aa=fwidth(g)*1.1;
  float h=hash(id), panel=smoothstep(.02,.0,dark-(h*.45+soft(id*.33+4.)*.55)) ; panel=1.-panel;
  float gloss=pow(max(dot(n,normalize(lamp+vec3(0,0,1))),0.),46.);
  float edge=max(smoothstep(.5-aa.x-.012,.5-.004,f.x),smoothstep(.5-aa.y-.012,.5-.004,f.y));
  edge*=1.-smoothstep(.35,.8,max(aa.x,aa.y));        // let the grid go quiet where it would turn to mush
  vec3 lit=ramp(l*(.90+.22*h)), glass=ramp(l*.34)*.8;
  vec3 c=mix(lit,glass,panel*.92);
  c=mix(c,mix(lit*.22,vec3(.10,.62,.16)*(.20+l),panel),edge*.72);
  return c+vec3(.62,1.,.60)*gloss*.8; }`;

const BODY_V = `#version 300 es
out vec2 uv; void main(){ vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.); uv=vec2(p.x*.5+.5,.5-p.y*.5); gl_Position=vec4(p,0,1); }`;
const COMMON = `#version 300 es
precision highp float; out vec4 o;
uniform sampler2D dep,col; uniform float asp,mir; uniform vec3 lamp;
vec2 raw(vec2 s){ return vec2(mir>.5?1.-s.x:s.x,s.y); }
float D(vec2 u){ return texture(dep,u).r; }
float Y(vec2 u,float l){ return dot(textureLod(col,u,l).rgb,vec3(.3,.59,.11)); }
// Features only: brightness compared with its surroundings, so skin tone and room light cancel out.
float detail(vec2 u){ float y=(Y(u,1.)+Y(u,2.))*.5; return (y-Y(u,6.5))/(.22+Y(u,6.5)); }
${LOOK}`;
const BODY_F = COMMON + `
in vec2 uv; uniform vec3 anchor; // nose position and size of one centimetre
void main(){
  vec2 u=raw(uv), e=vec2(.013,.013*asp); float d=0., dx=0., dy=0., wide=0.;
  for(int y=-2;y<=2;y++) for(int x=-2;x<=2;x++){ float k=D(u+vec2(x,y)*e*.6); wide+=k/25.; dx+=float(x)*k; dy+=float(y)*k; }
  d=(D(u)*2.+D(u+vec2(e.x,0)*.35)+D(u-vec2(e.x,0)*.35)+D(u+vec2(0,e.y)*.35)+D(u-vec2(0,e.y)*.35))/6.;
  float m=smoothstep(.44,.56,d);
  // Never let the cliff between body and wall count as shape: it would tear the grid at the outline.
  float cliff=min(1.,.30/(abs(dx)+abs(dy)+1e-4)); dx*=cliff; dy*=cliff;
  vec3 n=normalize(vec3(-dx*5.5*(mir>.5?-1.:1.),-dy*5.5,1.)); float rim=pow(1.-n.z,1.3);
  vec2 s=vec2(uv.x*asp,uv.y); float near=0.; vec2 q=raw(vec2(anchor.x/asp,anchor.y));
  for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++) near+=max(D(q+vec2(x,y)*e*2.),.62)/9.; // depth counts relative to the face, so overall drift cancels
  float form=max(wide,.62);
  vec2 g=((s-anchor.xy)/anchor.z+vec2(form-near,near-form)*4.5)/.78;  // depth bends the lines around the form
  float diff=max(dot(n,lamp),0.);
  float l=.10+detail(u)*.30+.52*diff*diff+rim*.85;
  vec3 c=skin(clamp(l,.04,1.2),g,n,lamp,.46)*m;
  float v=length((uv-.5)*vec2(asp,1.)); c+=vec3(.0,.030,.010)*(1.-m)*smoothstep(1.,.1,v);
  o=vec4(c,1.);
}`;
const FACE_V = `#version 300 es
in vec3 pos; in vec3 nor; in vec2 wrap; uniform float asp; out vec2 uv; out vec2 g; out vec3 n; out float fade;
void main(){ uv=vec2(pos.x/asp,pos.y); g=wrap/vec2(4.6,.60); n=nor;
  fade=(1.-smoothstep(50.,86.,abs(wrap.x)))*smoothstep(-9.4,-7.0,wrap.y)*(1.-smoothstep(5.2,8.2,wrap.y));
  gl_Position=vec4(uv.x*2.-1.,1.-uv.y*2.,0.,1.); }`;
const FACE_F = COMMON + `
in vec2 uv,g; in vec3 n; in float fade;
void main(){
  vec2 u=raw(uv); vec3 k=normalize(n);
  float side=pow(1.-clamp(k.z,0.,1.),1.5);
  float diff=max(dot(k,lamp),0.), l=.22+detail(u)*.80+.42*diff*diff+side*.50;
  o=vec4(skin(clamp(l,.03,1.2),g+.5,k,lamp,.50),fade);
}`;

export class Digital {
  constructor(gl, compile, texture) {
    this.gl = gl; this.at = new Map();
    this.body = compile(BODY_V, BODY_F); this.face = compile(FACE_V, FACE_F);
    this.out = texture(3); this.dep = texture(4); this.col = texture(5);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const p of [this.body, this.face]) { gl.useProgram(p); gl.uniform1i(this.loc(p, 'dep'), 4); gl.uniform1i(this.loc(p, 'col'), 5); }
    this.empty = gl.createVertexArray(); this.vao = gl.createVertexArray(); this.live = gl.createBuffer();
    this.data = new Float32Array(COUNT * 6);
    gl.bindVertexArray(this.vao);
    const attr = (name, size, stride, at) => { const i = gl.getAttribLocation(this.face, name); gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride, at); };
    gl.bindBuffer(gl.ARRAY_BUFFER, this.live); gl.bufferData(gl.ARRAY_BUFFER, this.data, gl.DYNAMIC_DRAW);
    attr('pos', 3, 24, 0); attr('nor', 3, 24, 12);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(WRAP), gl.STATIC_DRAW);
    attr('wrap', 2, 0, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(TRIANGLES), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    this.fbo = gl.createFramebuffer(); this.ready = false; this.hasFace = false; this.anchor = [0.89, 0.45, 0.022];
  }
  loc(p, k) { const id = this.at.get(p) ?? this.at.set(p, {}).get(p); return (id[k] ??= this.gl.getUniformLocation(p, k)); }
  resize(w, h) {
    const gl = this.gl; this.w = w; this.h = h;
    gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, this.out);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.out, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  // Depth, picture and face points always come from the same instant.
  set({ d, w, h, picture, face, mirror }) {
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE4); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R16F, w, h, 0, gl.RED, gl.FLOAT, d);
    gl.activeTexture(gl.TEXTURE5); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, picture); gl.generateMipmap(gl.TEXTURE_2D);
    this.ready = true; this.hasFace = !!face; if (face) this.shape(this.steady(face), mirror); else this.held = null;
  }
  // Hold the points still against camera noise; let go the moment the face really moves.
  steady(face) {
    const old = this.held;
    if (old) {
      let move = 0; for (let i = 0; i < COUNT; i++) move += Math.hypot(face[i].x - old[i].x, face[i].y - old[i].y) / COUNT;
      const k = Math.min(1, Math.max(0.06, (move - 0.0008) / 0.0035));
      face = face.map((p, i) => { // single points may break free too, so blinks and speech come through
        const j = Math.max(k, Math.min(1, (Math.hypot(p.x - old[i].x, p.y - old[i].y) - 0.002) / 0.003));
        return { x: old[i].x + (p.x - old[i].x) * j, y: old[i].y + (p.y - old[i].y) * j, z: old[i].z + (p.z - old[i].z) * j };
      });
    }
    return (this.held = face);
  }
  shape(face, mirror) {
    const v = this.data, asp = this.w / this.h; v.fill(0);
    for (let i = 0; i < COUNT; i++) { const p = face[i]; v[i * 6] = (mirror ? 1 - p.x : p.x) * asp; v[i * 6 + 1] = p.y; v[i * 6 + 2] = -p.z * asp; }
    for (let t = 0; t < TRIANGLES.length; t += 3) {
      const [a, b, c] = [TRIANGLES[t] * 6, TRIANGLES[t + 1] * 6, TRIANGLES[t + 2] * 6];
      const x1 = v[b] - v[a], y1 = v[b + 1] - v[a + 1], z1 = v[b + 2] - v[a + 2], x2 = v[c] - v[a], y2 = v[c + 1] - v[a + 1], z2 = v[c + 2] - v[a + 2];
      let nx = y1 * z2 - z1 * y2, ny = z1 * x2 - x1 * z2, nz = x1 * y2 - y1 * x2; if (nz < 0) { nx = -nx; ny = -ny; nz = -nz; }
      for (const k of [a, b, c]) { v[k + 3] += nx; v[k + 4] += ny; v[k + 5] += nz; }
    }
    const nose = 1 * 6, top = 10 * 6, chin = 152 * 6;
    this.anchor = [v[nose], v[nose + 1], Math.hypot(v[top] - v[chin], v[top + 1] - v[chin + 1], v[top + 2] - v[chin + 2]) / 17.1];
    const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.live); gl.bufferSubData(gl.ARRAY_BUFFER, 0, v);
  }
  draw({ asp, mirror, lamp }) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo); gl.viewport(0, 0, this.w, this.h); gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    const use = p => { gl.useProgram(p); gl.uniform1f(this.loc(p, 'asp'), asp); gl.uniform1f(this.loc(p, 'mir'), mirror ? 1 : 0); gl.uniform3f(this.loc(p, 'lamp'), ...lamp); };
    if (this.ready) {
      use(this.body); gl.uniform3f(this.loc(this.body, 'anchor'), ...this.anchor);
      gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (this.hasFace) {
        use(this.face); gl.bindVertexArray(this.vao); gl.enable(gl.BLEND); gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
        gl.drawElements(gl.TRIANGLES, TRIANGLES.length, gl.UNSIGNED_SHORT, 0); gl.disable(gl.BLEND);
      }
      gl.bindVertexArray(null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.activeTexture(gl.TEXTURE3); gl.generateMipmap(gl.TEXTURE_2D);
  }
}
