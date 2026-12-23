// What a window shows of the town and sky across from it, where no picture of them is taken (pane-light.js traces the nearest ones, play.js draws one wall's worth).
// No two panes hang quite alike: each leans by a degree or two and bellies a little, so along a wall of glass the roofs across the way break from pane to pane.
export const paneVertex = `attribute vec3 roomTan; attribute vec2 roomSize; varying vec3 vLean; varying vec2 vBelly;
`;
export const paneVertexMain = `#include <project_vertex>
  { vec3 anchor=position-roomTan*uv.x*roomSize.x-vec3(0.,uv.y*roomSize.y,0.);
    vec2 lean=sin(vec2(dot(anchor,vec3(12.9,7.3,9.1)),dot(anchor,vec3(5.7,13.1,3.3))));
    vLean=roomTan*lean.x*.03+vec3(0.,lean.y*.034,0.); vBelly=roomTan.xz; }`;
export const paneFragment = `varying vec3 vLean; varying vec2 vBelly;
float paneNoise(float x){ float i=floor(x),f=fract(x); f=f*f*(3.-2.*f); return mix(fract(sin(i*127.1)*43758.5),fract(sin((i+1.)*127.1)*43758.5),f); }
// Roofs across the way as a line of uneven heights, storeys under it, and over it a sky that pales towards the roofs.
vec3 acrossTheWay(vec3 ray,float day){
  float flat_=max(length(ray.xz),.001), up=ray.y/flat_, way=(ray.x/flat_)*(ray.z>0.?1.:-1.)+(ray.z>0.?0.:4.);
  float line=.13+.24*floor(paneNoise(way*9.)*5.)/5.+.05*paneNoise(way*41.), soft=max(.012,fwidth(up)*1.2);
  float open=smoothstep(line-soft,line+soft,up), storey=fract(up*17.), rows=smoothstep(.0,.12,storey)*(1.-smoothstep(.55,.67,storey));
  vec3 wall=mix(vec3(.15,.14,.13),vec3(.36,.335,.30),paneNoise(way*9.+3.7))*(1.-.42*rows*(1.-smoothstep(.02,.2,fwidth(up)*17.)));
  wall=mix(vec3(.085,.088,.092),wall,smoothstep(-.12,.03,up));
  vec3 sky=mix(vec3(.60,.68,.76),vec3(.27,.41,.62),smoothstep(.1,1.6,up));
  sky=mix(sky,vec3(.74,.77,.80),.55*smoothstep(.5,.8,paneNoise(way*5.+up*2.3)*.6+.4*paneNoise(up*7.+way*3.)));
  return mix(wall,sky,open)*day;
}
`;
