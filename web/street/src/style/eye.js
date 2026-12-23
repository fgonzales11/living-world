// The eye gets used to a dark street: by day the shade between towers has a tenth of the light of a sunlit square, and with one exposure for both it looked like dusk. How bright
// the middle of the picture is (its mean by the logarithm, without the sky) gives the exposure a factor within bounds. It is worked out and kept on the graphics card, in a
// picture of one point; it follows within about a second, and not at all while the difference is small, so that nobody who walks past changes the light.
import * as T from 'three';
const W = 32, H = 18;
const MEASURE = /* glsl */`
precision highp float; uniform sampler2D tColor, tDepth; varying vec2 vUv;
void main() {
  vec2 cell = 1.0 / vec2(${W}.0, ${H}.0); float sum = 0.0, n = 0.0;
  for (int i = 0; i < 16; i++) { vec2 uv = vUv + (vec2(float(i % 4), float(i / 4)) / 4.0 - 0.375) * cell; if (isSky(texture2D(tDepth, uv).x)) continue; sum += log2(clamp(dot(texture2D(tColor, uv).rgb, vec3(0.2126, 0.7152, 0.0722)), 0.004, 4.0)); n += 1.0; }
  gl_FragColor = vec4(sum / max(n, 1.0), n / 16.0, 0.0, 1.0);
}`;
const SETTLE = /* glsl */`
precision highp float; uniform sampler2D tNow, tWas; uniform float seconds, fresh, key, least, most; varying vec2 vUv;
void main() {
  float sum = 0.0, n = 0.0;
  for (int y = 0; y < ${H}; y++) for (int x = 0; x < ${W}; x++) { vec4 c = texelFetch(tNow, ivec2(x, y), 0); vec2 q = (vec2(float(x), float(y)) + 0.5) / vec2(${W}.0, ${H}.0) - vec2(0.5, 0.46); float w = c.g * exp(-dot(q, q) * 7.0); sum += c.r * w; n += w; }
  float seen = n > 2.0 ? sum / n : log2(key), short_ = log2(key) - seen, want = clamp(1.05 * max(short_ - 0.25, 0.0) + 0.7 * min(short_ + 0.45, 0.0), log2(least), log2(most)), was = texelFetch(tWas, ivec2(0), 0).r, off = want - was;
  gl_FragColor = vec4(fresh > 0.5 ? want : was + off * (1.0 - exp(-seconds * 2.6 * smoothstep(0.06, 0.3, abs(off)))), seen, 0.0, 1.0);
}`;
/** How far the exposure may go, by the look of the town, and the mean brightness about which it stays as it is (a street in the sun: 0.15 to 0.19; one in the shade: 0.05 to 0.08): [least, most, key]. */
export const EYE = { sunny: [0.85, 2.2, 0.155], rain: [0.9, 1.7, 0.11], snow: [0.85, 1.5, 0.2], night: [0.92, 1.15, 0.045] };
export function createEye(pass, target, draw, depth) {
  const o = { type: T.FloatType, magFilter: T.NearestFilter, minFilter: T.NearestFilter }, field = target(W, H, o); let points = [target(1, 1, o), target(1, 1, o)], fresh = true;
  const measure = pass(MEASURE, { tColor: { value: null }, tDepth: { value: null } }, depth), settle = pass(SETTLE, { tNow: { value: field.texture }, tWas: { value: null }, seconds: { value: 0 }, fresh: { value: 1 }, key: { value: 0.155 }, least: { value: 1 }, most: { value: 1 } });
  return {
    forget() { fresh = true; }, get point() { return points[0]; },
    /** The factor's logarithm (base 2), as a picture of one point. */
    see(color, depthTexture, look, seconds) {
      measure.uniforms.tColor.value = color; measure.uniforms.tDepth.value = depthTexture; draw(measure, field); const u = settle.uniforms, [a, b, key] = look.eye ?? [1, 1, 0.155];
      u.tWas.value = points[0].texture; u.seconds.value = seconds; u.fresh.value = fresh ? 1 : 0; u.least.value = a; u.most.value = b; u.key.value = key; draw(settle, points[1]); points = [points[1], points[0]]; fresh = false; return points[0].texture;
    },
    dispose() { for (const t of [field, ...points]) t.dispose(); measure.dispose(); settle.dispose(); },
  };
}
