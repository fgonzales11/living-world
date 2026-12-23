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
// Near the eye a second map, eight times as fine, takes the place of the first: that of a second light in the sun's own place that gives no light itself. Towards its rim the one
// passes into the other. The taps are turned round a little with every frame (`turned` in the hundredths of the radius), which the averaging over time makes into an even edge.
export const twoMaps = source => source.replace('interleavedGradientNoise( gl_FragCoord.xy ) * PI2', '( interleavedGradientNoise( gl_FragCoord.xy ) + fract( shadowRadius * 32.0 ) ) * PI2') + `
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1
	float sunShade() {
		vec2 off = abs( vDirectionalShadowCoord[ 1 ].xy / vDirectionalShadowCoord[ 1 ].w - 0.5 ); float fine = 1.0 - smoothstep( 0.42, 0.49, max( off.x, off.y ) ), shade = 1.0; DirectionalLightShadow s = directionalLightShadows[ 0 ];
		if ( fine < 1.0 ) shade = getShadow( directionalShadowMap[ 0 ], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, vDirectionalShadowCoord[ 0 ] );
		if ( fine > 0.0 ) { s = directionalLightShadows[ 1 ]; shade = mix( shade, getShadow( directionalShadowMap[ 1 ], s.shadowMapSize, s.shadowIntensity, s.shadowBias, s.shadowRadius, vDirectionalShadowCoord[ 1 ] ), fine ); }
		return shade;
	}
#endif`;
const LOOP = /(getDirectionalLightInfo\([^;]*;)([\s\S]*?)(directLight\.color \*= [^;]*getShadow\( directionalShadowMap[^;]*;)([\s\S]*?)(RE_Direct\([^;]*;)/;
export const oneSun = source => source.replace(LOOP, `$1$2
		#if NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 0
			directLight.color *= ( directLight.visible && receiveShadow ) ? sunShade() : 1.0;
		#else
			$3
		#endif$4
		#if ! ( defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 1 && UNROLLED_LOOP_INDEX == 1 )
		$5
		#endif`);
if (!from.includes('leeway')) { THREE.ShaderChunk.shadowmap_pars_fragment = twoMaps(planeShadow(from)); THREE.ShaderChunk.lights_fragment_begin = oneSun(THREE.ShaderChunk.lights_fragment_begin); }
/** Allowances left for the sun (a share of the 700 m between its near and far planes, and metres along the normal): rounding, and curved things made of flat faces. The taps may now lie
 *  further apart without shading the surface itself, which rounds off the teeth along the edge of a shadow that falls at a slant. */
export const SUN_BIAS = { bias: -0.00005, normalBias: 0.03, radius: 1.7 };
/** Metres each way that the fine map covers, and what it needs of the allowances. */
export const FINE = { reach: 25, bias: -0.00002, normalBias: 0.008, radius: 1.7 };
