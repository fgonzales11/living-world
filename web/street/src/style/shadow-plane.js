import * as THREE from 'three';
// How a sunlit surface asks the shadow map whether it is in shade. A texel of the map is 6 to 18 cm of town (world.js: reach over size) and holds one depth, so on ground lit
// at a slant the surface lies in front of its own depth on one side of the texel and behind it on the other: stripes of false shade, wider the lower the sun, that crawl as
// one walks. A fixed allowance large enough for a low sun (it was 42 cm along the ray) lifts the shadows of kerbs and doorsteps off their feet, and was still too small for
// the coarser maps. Here each of the five taps is compared with the surface's own plane at that tap, and the only allowance is what one texel of that slope needs.
const from = THREE.ShaderChunk.shadowmap_pars_fragment, call = i => `texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( ${i}, 5, phi ) * radius, shadowCoord.z ) )`;
export const planeShadow = source => {
  let s = source.replace('bool inFrustum =', `vec3 alongX = dFdx( shadowCoord.xyz ), alongY = dFdy( shadowCoord.xyz ); float turned = alongX.x * alongY.y - alongX.y * alongY.x;
			vec2 rise = abs( turned ) > 1e-14 ? vec2( alongY.y * alongX.z - alongX.y * alongY.z, alongX.x * alongY.z - alongY.x * alongX.z ) / turned : vec2( 0.0 );
			vec2 most = 0.0035 * shadowMapSize; rise = clamp( rise, - most, most ); float leeway = dot( abs( rise ), 1.0 / shadowMapSize );
			#ifdef USE_REVERSED_DEPTH_BUFFER
				shadowCoord.z += leeway;
			#else
				shadowCoord.z -= leeway;
			#endif
			bool inFrustum =`);
  for (let i = 0; i < 5; i++) s = s.replace(call(i), `texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( ${i}, 5, phi ) * radius, shadowCoord.z + dot( rise, vogelDiskSample( ${i}, 5, phi ) * radius ) ) )`);
  return s;
};
if (!from.includes('leeway')) THREE.ShaderChunk.shadowmap_pars_fragment = planeShadow(from);
/** Allowances left for the sun (a share of the 700 m between its near and far planes, and metres along the normal): rounding, and curved things made of flat faces. The taps may now lie
 *  further apart without shading the surface itself, which rounds off the teeth along the edge of a shadow that falls at a slant. */
export const SUN_BIAS = { bias: -0.00005, normalBias: 0.03, radius: 1.7 };
