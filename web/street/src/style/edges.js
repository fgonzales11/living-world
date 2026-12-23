// The last pass: evens out edges that are still stepped. The scene has four samples to a pixel, but they are averaged as light, before the picture is brought down to what a
// screen can show, so along a sunlit sill or a wire against a bright sky one bright sample wins and the edge jumps by a whole pixel as one walks. This finds such edges in
// the finished picture by brightness, follows each to both ends and moves the sample across it by the share of the pixel that the edge covers (after FXAA 3, T. Lottes).
export const EDGE_FRAG = /* glsl */`
uniform sampler2D tColor; uniform vec2 texel; varying vec2 vUv;
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
float at(vec2 p) { return luma(texture2D(tColor, p).rgb); }
void main() {
  vec3 here = texture2D(tColor, vUv).rgb; float m = luma(here);
  float n = at(vUv + vec2(0.0, texel.y)), s = at(vUv - vec2(0.0, texel.y)), e = at(vUv + vec2(texel.x, 0.0)), w = at(vUv - vec2(texel.x, 0.0));
  float top = max(m, max(max(n, s), max(e, w))), low = min(m, min(min(n, s), min(e, w))), range = top - low;
  gl_FragColor = vec4(here, 1.0);
  if (range < max(0.045, top * 0.12)) return;
  float ne = at(vUv + texel), sw = at(vUv - texel), nw = at(vUv + vec2(-texel.x, texel.y)), se = at(vUv + vec2(texel.x, -texel.y));
  float across = abs(nw + ne - 2.0 * n) + 2.0 * abs(w + e - 2.0 * m) + abs(sw + se - 2.0 * s), down = abs(nw + sw - 2.0 * w) + 2.0 * abs(n + s - 2.0 * m) + abs(ne + se - 2.0 * e);
  bool upright = across >= down;                                                     // the edge runs up the picture: its two sides are left and right
  float a = upright ? w : s, b = upright ? e : n, ga = abs(a - m), gb = abs(b - m); vec2 side = upright ? vec2(texel.x, 0.0) : vec2(0.0, texel.y); if (ga > gb) side = -side;
  float mean = 0.5 * (m + (ga > gb ? a : b)), steep = max(ga, gb) * 0.25; vec2 run = upright ? vec2(0.0, texel.y) : vec2(texel.x, 0.0), on = vUv + side * 0.5, p = on, q = on; float dp = 0.0, dq = 0.0, lp = 0.0, lq = 0.0; bool fp = false, fq = false;
  for (int i = 0; i < 9; i++) { float hop = i < 4 ? 1.0 : i < 7 ? 2.0 : 5.0;
    if (!fp) { dp += hop; lp = at(on + run * dp) - mean; fp = abs(lp) >= steep; }
    if (!fq) { dq += hop; lq = at(on - run * dq) - mean; fq = abs(lq) >= steep; }
    if (fp && fq) break; }
  float shorter = min(dp, dq), end = dp < dq ? lp : lq; bool right = (end < 0.0) != (m - mean < 0.0);
  float byEdge = right ? 0.5 - shorter / (dp + dq) : 0.0;
  float around = (2.0 * (n + s + e + w) + ne + nw + se + sw) / 12.0, lone = smoothstep(0.0, 1.0, clamp(abs(around - m) / range, 0.0, 1.0));     // a speck or a line thinner than a pixel
  gl_FragColor.rgb = texture2D(tColor, vUv + side * max(byEdge, lone * lone * 0.6)).rgb;
}`;
