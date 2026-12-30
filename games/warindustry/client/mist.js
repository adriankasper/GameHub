// Draws the picture with the fog of war as a volume: thick clouds over unexplored land, thin haze over land out of sight.
// The scene is drawn first, then the fog is marched through at half size using the depth of the scene, then both are put together.
// With the simple fog setting the clouds are left out and the ground is only tinted.
// Marks such as health bars come last, so they stay readable. This is only looks: what is hidden never reaches this browser
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'
import {MAP} from '../data.js'
import {DEPTH, WIDTH} from '../sim/grid.js'
import {settings} from './settings.js'

// Things with this renderOrder or more are drawn above the fog
export const ABOVE_FOG = 5
const NOISE = 48

// Cloudy noise that repeats without a seam. Made once, it takes a moment
let clouds = null
function cloudNoise() {
	if (clouds) {
		return clouds
	}
	const data = new Float32Array(NOISE ** 3)
	let low = Infinity
	let high = -Infinity
	for (const [cells, weight] of [[4, 0.55], [8, 0.28], [16, 0.17]]) {
		const lattice = Float32Array.from({length: cells ** 3}, Math.random)
		// Where each voxel lies between the lattice points, the same along every axis
		const axis = Array.from({length: NOISE}, (_, i) => {
			const at = i / NOISE * cells
			const a = Math.floor(at)
			const t = at - a
			return [a, (a + 1) % cells, t * t * (3 - 2 * t)]
		})
		let n = 0
		for (const [z1, z2, w] of axis) {
			for (const [y1, y2, v] of axis) {
				const [a, b, c, d] = [[z1, y1], [z1, y2], [z2, y1], [z2, y2]].map(([z, y]) => (z * cells + y) * cells)
				for (const [x1, x2, u] of axis) {
					const row = start => lattice[start + x1] * (1 - u) + lattice[start + x2] * u
					data[n++] += weight * ((row(a) * (1 - v) + row(b) * v) * (1 - w) + (row(c) * (1 - v) + row(d) * v) * w)
				}
			}
		}
	}
	for (const v of data) {
		low = Math.min(low, v)
		high = Math.max(high, v)
	}
	return clouds = Uint8Array.from(data, v => (v - low) / (high - low) * 255)
}

const VERTEX = `
	varying vec2 spot;
	void main() {
		spot = uv;
		gl_Position = vec4(position.xy, 0.0, 1.0);
	}`

const SHARED = `
	precision highp float;
	precision highp sampler3D;
	varying vec2 spot;
	uniform sampler2D depthMap;
	uniform sampler2D cover;
	uniform mat4 toWorld;
	const vec2 HALF = vec2(${(WIDTH / 2).toFixed(1)}, ${(DEPTH / 2).toFixed(1)});

	vec3 worldAt(vec2 at, float depth) {
		vec4 p = toWorld * vec4(vec3(at, depth) * 2.0 - 1.0, 1.0);
		return p.xyz / p.w;
	}

	// x: out of sight, y: never explored
	vec2 coverAt(vec2 at) {
		return texture2D(cover, at / (2.0 * HALF) + 0.5).xy;
	}`

const MARCH = `${SHARED}
	uniform sampler3D clouds;
	uniform vec3 eye;
	uniform float time;
	const float TOP = 11.0;
	// The fog spills a little over the edge of the map
	const float SPILL = 4.0;
	const int STEPS = 26;
	const vec3 SUN = vec3(-0.39, 0.87, -0.30);

	// x: how thick it is here, y: how much of that is unexplored
	vec2 fogAt(vec3 p) {
		vec3 q = vec3(p.x, p.y * 1.7 - time * 0.25, p.z);
		float big = texture(clouds, q / 83.0 + vec3(time * 0.006, 0.0, time * 0.003)).r;
		float small = texture(clouds, q / 27.0 - vec3(time * 0.008, 0.0, time * 0.005)).r;
		float n = big * 0.62 + small * 0.38;
		vec2 c = clamp((coverAt(p.xz + (vec2(small, big) - 0.5) * 5.0) - 0.35) / 0.5, 0.0, 1.0);
		float top = max(c.x * mix(0.5, 6.0, n), c.y * mix(4.0, TOP + 1.0, n));
		float body = clamp((top - p.y) / 2.2, 0.0, 1.0);
		vec2 over = max(abs(p.xz) - HALF, 0.0);
		body *= clamp(1.0 - max(over.x, over.y) / SPILL, 0.0, 1.0);
		return vec2(body * mix(0.12 * smoothstep(0.3, 0.7, n), 0.9, c.y), c.y);
	}

	void main() {
		float depth = texelFetch(depthMap, ivec2(gl_FragCoord.xy) * 2, 0).r;
		vec3 way = worldAt(spot, depth) - eye;
		float far = length(way);
		way /= far;
		// Where the ray is inside the box that holds the fog
		vec3 inverse = 1.0 / (way + vec3(equal(way, vec3(0.0))) * 1e-5);
		vec3 a = (vec3(-HALF.x - SPILL, 0.0, -HALF.y - SPILL) - eye) * inverse;
		vec3 b = (vec3(HALF.x + SPILL, TOP, HALF.y + SPILL) - eye) * inverse;
		vec3 near3 = min(a, b);
		vec3 far3 = max(a, b);
		float from = max(max(near3.x, near3.y), max(near3.z, 0.0));
		float to = min(min(far3.x, far3.y), min(far3.z, far));
		vec3 light = vec3(0.0);
		float clear = 1.0;
		// Seen from above, clouds in front must not hide an enemy at the edge of sight
		float thin = 1.0;
		if (way.y < 0.0) {
			vec2 ground = eye.xz - way.xz * eye.y / way.y;
			thin = mix(1.0, smoothstep(0.45, 0.95, coverAt(ground).x), smoothstep(0.5, 0.65, -way.y));
		}
		if (to > from && thin > 0.0) {
			// Uneven starts hide the steps
			float shift = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
			float size = (to - from) / float(STEPS);
			for (int i = 0; i < STEPS && clear > 0.01; i++) {
				vec3 p = eye + way * (from + (float(i) + shift) * size);
				vec2 fog = fogAt(p);
				fog.x *= thin;
				if (fog.x < 0.002) {
					continue;
				}
				// Thicker fog towards the sun means shade
				float lit = exp(-fogAt(p + SUN * 2.6).x * 2.4) * (0.45 + 0.55 * p.y / TOP);
				vec3 colour = mix(mix(vec3(0.075, 0.095, 0.10), vec3(0.24, 0.29, 0.30), lit), mix(vec3(0.012, 0.018, 0.021), vec3(0.125, 0.16, 0.175), lit), fog.y);
				float through = exp(-fog.x * size);
				light += clear * (1.0 - through) * colour;
				clear *= through;
			}
		}
		gl_FragColor = vec4(light, clear);
	}`

const COMBINE = `${SHARED}
	uniform sampler2D picture;
	uniform sampler2D fog;
	uniform bool simple;

	void main() {
		ivec2 at = ivec2(gl_FragCoord.xy);
		float depth = texelFetch(depthMap, at, 0).r;
		vec3 colour = texelFetch(picture, at, 0).rgb;
		vec3 p = worldAt(spot, depth);

		// The ground itself, so the borders of sight stay clear however the clouds move
		vec2 over = step(abs(p.xz), HALF);
		vec2 c = smoothstep(0.3, 0.7, coverAt(p.xz)) * over.x * over.y * (1.0 - smoothstep(9.0, 12.0, p.y));
		float grey = dot(colour, vec3(0.2126, 0.7152, 0.0722));
		colour = mix(colour, mix(vec3(grey), colour, 0.5) * vec3(0.36, 0.41, 0.43), c.x);
		colour = mix(colour, simple ? vec3(0.05, 0.066, 0.072) : vec3(0.012, 0.018, 0.021), c.y);

		if (!simple) {
			// Smooths the half size fog, but not across the edges of things
			ivec2 most = textureSize(fog, 0) - 1;
			float distance = 1.0 / (1.0001 - depth);
			vec4 sum = vec4(0.0);
			float total = 0.0;
			for (int y = -1; y <= 1; y++) {
				for (int x = -1; x <= 1; x++) {
					ivec2 there = clamp(at / 2 + ivec2(x, y), ivec2(0), most);
					float other = 1.0 / (1.0001 - texelFetch(depthMap, there * 2, 0).r);
					float weight = 1.0 / (0.02 + abs(other - distance) / distance);
					sum += texelFetch(fog, there, 0) * weight;
					total += weight;
				}
			}
			sum /= total;
			colour = colour * sum.a + sum.rgb;
		}
		gl_FragColor = vec4(colour, 1.0);
		gl_FragDepth = depth;
		#include <colorspace_fragment>
	}`

export function createMist(renderer, scene, camera) {
	const picture = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType)})
	const fog = new THREE.WebGLRenderTarget(1, 1, {type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter})
	const noise = new THREE.Data3DTexture(cloudNoise(), NOISE, NOISE, NOISE)
	Object.assign(noise, {format: THREE.RedFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, wrapR: THREE.RepeatWrapping, unpackAlignment: 1, needsUpdate: true})
	const cover = new THREE.DataTexture(new Uint8Array(MAP.cols * MAP.rows * 2).fill(255), MAP.cols, MAP.rows, THREE.RGFormat)
	Object.assign(cover, {minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, unpackAlignment: 1, needsUpdate: true})

	const shared = {depthMap: {value: picture.depthTexture}, cover: {value: cover}, toWorld: {value: new THREE.Matrix4()}}
	const material = (fragmentShader, uniforms, options) => new THREE.ShaderMaterial({vertexShader: VERTEX, fragmentShader, uniforms: {...shared, ...uniforms}, toneMapped: false, ...options})
	const march = material(MARCH, {clouds: {value: noise}, eye: {value: camera.position}, time: {value: 0}}, {depthTest: false, depthWrite: false})
	// Hands on the depth as well, so explosions can still be behind things
	const combine = material(COMBINE, {picture: {value: picture.texture}, fog: {value: fog.texture}, simple: {value: false}}, {depthFunc: THREE.AlwaysDepth})
	const screen = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), march)
	screen.frustumCulled = false
	const stage = new THREE.Scene()
	stage.add(screen)

	function pass(shader, target) {
		screen.material = shader
		renderer.setRenderTarget(target)
		renderer.render(stage, camera)
	}

	return {
		resize() {
			const {x, y} = renderer.getDrawingBufferSize(new THREE.Vector2())
			picture.setSize(x, y)
			fog.setSize(Math.ceil(x / 2), Math.ceil(y / 2))
		},
		// values: two bytes per cell of the map, out of sight and never explored
		setCover(values) {
			cover.image.data.set(values)
			cover.needsUpdate = true
		},
		render(dt) {
			march.uniforms.time.value += dt
			scene.traverse(o => o.layers.set(o.renderOrder >= ABOVE_FOG ? 1 : 0))
			camera.layers.set(0)
			renderer.setRenderTarget(picture)
			renderer.render(scene, camera)
			shared.toWorld.value.multiplyMatrices(camera.matrixWorld, camera.projectionMatrixInverse)
			combine.uniforms.simple.value = settings.simpleFog
			if (!settings.simpleFog) {
				pass(march, fog)
			}
			pass(combine, null)
			camera.layers.set(1)
			renderer.autoClear = false
			renderer.render(scene, camera)
			renderer.autoClear = true
			camera.layers.set(0)
		},
		destroy() {
			for (const thing of [picture.depthTexture, picture, fog, noise, cover, march, combine, screen.geometry]) {
				thing.dispose()
			}
		}
	}
}
