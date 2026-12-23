// The last pass: evens out edges that are still stepped. The scene has four samples to a pixel, but they are averaged as light, before the picture is brought down to what a
// screen can show, so along a sunlit sill or a wire against a bright sky one bright sample wins and the edge jumps by a whole pixel as one walks. In the finished picture each
// pixel takes a share of its neighbours, more where they differ more. Nothing is chosen (which way an edge runs, which side a pixel belongs to, as FXAA does): each choice falls
// the other way from one frame to the next somewhere, and those pixels blinked.
export const EDGE_FRAG = /* glsl */`
uniform sampler2D tColor; uniform vec2 texel; varying vec2 vUv;
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
void main() {
  vec3 here = texture2D(tColor, vUv).rgb, n = texture2D(tColor, vUv + vec2(0.0, texel.y)).rgb, s = texture2D(tColor, vUv - vec2(0.0, texel.y)).rgb, e = texture2D(tColor, vUv + vec2(texel.x, 0.0)).rgb, w = texture2D(tColor, vUv - vec2(texel.x, 0.0)).rgb;
  vec3 corners = texture2D(tColor, vUv + texel).rgb + texture2D(tColor, vUv - texel).rgb + texture2D(tColor, vUv + vec2(texel.x, -texel.y)).rgb + texture2D(tColor, vUv + vec2(-texel.x, texel.y)).rgb;
  float a = luma(n), b = luma(s), c = luma(e), d = luma(w), m = luma(here), range = max(m, max(max(a, b), max(c, d))) - min(m, min(min(a, b), min(c, d)));
  gl_FragColor = vec4(mix(here, (2.0 * (n + s + e + w) + corners) / 12.0, 0.5 * smoothstep(0.08, 0.4, range)), 1.0);
}`;
