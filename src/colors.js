// The look of the box: your live video, recolored by how bright and how warm each spot is.
// Nothing is cut out and nothing moves by itself, so the colors change only when the picture does.
// One palette per side, each from dark to bright (red, green, blue, each 0 to 1). Change any color freely.
// What works: close neighbors that get steadily brighter, plus one accent in third place that outlines dark shapes.
const SIDES = {
  front: [ // electric ice
    [.05, .02, .20], [.20, .06, .58], [1., .10, .64], [.46, .12, .98], [.12, .24, 1.], [0., .50, 1.], [0., .76, 1.], [.10, .93, .98], [.86, 1., 1.]],
  back: [ // ember
    [.12, .00, .07], [.34, .00, .14], [.15, .60, 1.], [.66, .02, .16], [.93, .07, .14], [1., .26, .08], [1., .47, .04], [1., .70, .16], [1., .95, .74]],
  right: [ // sunset
    [.15, .01, .20], [.40, .03, .42], [.10, .88, 1.], [.78, .05, .56], [1., .12, .50], [1., .32, .36], [1., .52, .24], [1., .76, .26], [1., .97, .80]],
  left: [ // acid
    [.00, .08, .13], [.00, .22, .27], [1., .16, .76], [.00, .44, .42], [.00, .66, .44], [.12, .86, .38], [.46, .96, .26], [.78, 1., .28], [.97, 1., .82]],
  top: [ // ultraviolet
    [.08, .01, .22], [.24, .03, .50], [.12, 1., .84], [.44, .08, .86], [.64, .16, 1.], [.84, .27, 1.], [1., .44, .93], [1., .67, .93], [1., .94, 1.]],
  bottom: [ // lagoon
    [.00, .05, .20], [.00, .16, .40], [1., .45, .10], [.00, .34, .62], [.00, .52, .72], [.00, .70, .74], [.08, .87, .72], [.45, .98, .74], [.92, 1., .92]],
};
const all = Object.values(SIDES), n = all[0].length, vec = c => `vec3(${c.map(v => v.toFixed(3)).join()})`;

// Shader code. Needs a sampler2D named cam with mipmaps.
export const COLORS = `
const vec3 BANDS[${all.length * n}]=vec3[${all.length * n}](${all.flat().map(vec).join()});
vec3 band(float t,int side){ t=abs(mod(t+1.,2.)-1.)*${n - 1}.; int i=int(min(t,${n - 2}.)), k=side*${n}+i; return mix(BANDS[k],BANDS[k+1],smoothstep(.12,.88,t-float(i))); }
vec3 colors(vec2 u,float turn,int side,float soft){
  float k=log2(float(textureSize(cam,0).x)/1280.)+soft;        // same softness for every camera size
  vec3 c=textureLod(cam,u,.8+k).rgb*.6+textureLod(cam,u,2.2+k).rgb*.4; // slightly soft, so camera noise does not sparkle
  const vec3 light=vec3(.3,.59,.11);
  float y=dot(c,light), around=dot(textureLod(cam,u,5.+k).rgb,light), fine=(y-around)/(.2+around);
  return clamp(band(y*.98+fine*.20+(c.r-c.b)*.22-.03+turn*.08,side)*(.94+.34*fine),0.,1.); }`;
