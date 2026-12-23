// How far away a thing is, as the graphics card keeps it. Depth runs backwards here where the card can (EXT_clip_control; three.js: reversedDepthBuffer): 1 at the near
// plane and 0 at infinity, in floating point, which is as fine at a kilometre as at arm's length. The usual way round it had 3 mm at 100 m, 1 cm at 200 m and 70 cm at
// 1500 m, so a window and the wall it hangs on took turns. Every pass that reads the depth goes through these functions and never looks at the number itself.
export const depthGLSL = renderer => renderer.capabilities.reversedDepthBuffer ? /* glsl */`
bool isSky(float d) { return d < 0.00001; }
float clipDepth(float d) { return d; }
float metresAway(float d, float n, float f) { return n * f / (n + d * (f - n)); }
bool nearer(float a, float b) { return a > b; }
` : /* glsl */`
bool isSky(float d) { return d >= 0.99999; }
float clipDepth(float d) { return d * 2.0 - 1.0; }
float metresAway(float d, float n, float f) { return n * f / (f - d * (f - n)); }
bool nearer(float a, float b) { return a < b; }
`;
/** three.js turns a camera round when it first draws with it, one frame late for a camera whose matrix is set by hand. This does it beforehand. */
export function turnDepth(renderer, ...cameras) { if (renderer.capabilities.reversedDepthBuffer) for (const c of cameras) if (!c.reversedDepth) { c._reversedDepth = true; c.updateProjectionMatrix(); } }
/** What lies flat on another surface a finger's breadth in front of it: nudged forward by a few of the smallest steps depth has, never by its slope. (By slope, a pane seen
 *  at a slant came forward by a metre, through its own frame and whatever else stood before it, and went back with the next step.) */
export const OVER = { polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: -4 };
