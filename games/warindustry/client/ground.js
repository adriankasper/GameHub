// The ground of the battlefield: grass, forest floor, beaches and lakes in one material.
// The cells of the map only say roughly where things are. They are blurred, and the borders drawn along the blur are smooth curves
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'
import {MAP} from '../data.js'
import {CELLS, DEPTH, FOREST, LAKE, WIDTH, clamp} from '../sim/grid.js'
import {tileNoise} from './noise.js'

const {cols, rows} = MAP
const NOISE = 256
const SOFT = [1, 4, 6, 4, 1].map(w => w / 16)
// Wide enough to tell the middle of a lake from its shore
const WIDE = Array(9).fill(1 / 9)

function blur(from, weights) {
	const reach = (weights.length - 1) / 2
	const across = new Float32Array(CELLS)
	const to = new Float32Array(CELLS)
	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < cols; c++) {
			let sum = 0
			for (let n = -reach; n <= reach; n++) {
				sum += from[r * cols + clamp(c + n, 0, cols - 1)] * weights[n + reach]
			}
			across[r * cols + c] = sum
		}
	}
	for (let r = 0; r < rows; r++) {
		for (let c = 0; c < cols; c++) {
			let sum = 0
			for (let n = -reach; n <= reach; n++) {
				sum += across[clamp(r + n, 0, rows - 1) * cols + c] * weights[n + reach]
			}
			to[r * cols + c] = sum
		}
	}
	return to
}

// Land goes on a little into the unknown, or every lake would have a beach where the explored part ends
function extend(known) {
	let land = known
	for (let n = 0; n < 4; n++) {
		const next = land.slice()
		for (let i = 0; i < CELLS; i++) {
			if (!land[i]) {
				const c = i % cols
				next[i] = c && land[i - 1] || c < cols - 1 && land[i + 1] || land[i - cols] || land[i + cols] || 0
			}
		}
		land = next
	}
	return land
}

const colour = hex => {
	const {r, g, b} = new THREE.Color(hex)
	return `vec3(${[r, g, b].map(v => v.toFixed(4)).join(', ')})`
}

const PARS = `
	varying vec2 place;
	uniform sampler2D land;
	uniform sampler2D noises;
	uniform float time;
	const vec2 SIZE = vec2(${cols}.0, ${rows}.0);
	const vec3 SUN = vec3(-0.39, 0.87, -0.30);
	vec3 shine = vec3(0.0);

	// Smoother than what the graphics card does on its own, which would show the cells as corners
	vec4 landAt(vec2 at) {
		vec2 p = (at / vec2(${WIDTH}.0, ${DEPTH}.0) + 0.5) * SIZE - 0.5;
		vec2 f = fract(p);
		p -= f;
		vec2 a = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0;
		vec2 b = (4.0 - 6.0 * f * f + 3.0 * f * f * f) / 6.0;
		vec2 d = f * f * f / 6.0;
		vec2 c = 1.0 - a - b - d;
		vec2 low = (p - 0.5 + b / (a + b)) / SIZE;
		vec2 high = (p + 1.5 + d / (c + d)) / SIZE;
		vec2 k = c + d;
		return mix(mix(texture2D(land, low), texture2D(land, vec2(high.x, low.y)), k.x), mix(texture2D(land, vec2(low.x, high.y)), texture2D(land, high), k.x), k.y);
	}

	float swell(vec2 p) {
		return texture2D(noises, p / 17.0 + time * vec2(0.012, 0.007)).r + texture2D(noises, p / 11.0 - time * vec2(0.009, 0.014)).b * 0.7;
	}`

const PAINT = `
	// Turned, or the patches would line up with the edges of the map
	vec4 wide = texture2D(noises, mat2(0.8, 0.6, -0.6, 0.8) * place / 71.0);
	vec4 mid = texture2D(noises, mat2(0.92, -0.39, 0.39, 0.92) * place / 19.0);
	vec4 near = texture2D(noises, place / 5.3);
	// x: forest, y: lake, z: how far from the shore
	vec3 here = landAt(place + (mid.rb - 0.5) * 1.6).xyz;

	vec3 grass = mix(${colour(0x788d4e)}, ${colour(0x98a866)}, smoothstep(0.25, 0.75, wide.r * 0.6 + mid.b * 0.4));
	grass = mix(grass, ${colour(0xa9a46c)}, smoothstep(0.58, 0.8, wide.b) * 0.45);
	grass *= 0.8 + 0.4 * near.g + 0.22 * (near.r - 0.5);
	vec3 moss = mix(${colour(0x4c5f34)}, ${colour(0x6a6a42)}, mid.r) * (0.75 + 0.5 * near.g);
	vec3 paint = mix(grass, moss, smoothstep(0.3, 0.62, here.x + (near.r - 0.5) * 0.3));

	float shore = here.y;
	vec3 sand = mix(${colour(0xc9b98a)}, ${colour(0xb09c6c)}, near.r) * (0.88 + 0.24 * near.g);
	sand = mix(sand, ${colour(0x7d6f4c)}, smoothstep(0.36, 0.5, shore));
	paint = mix(paint, sand, smoothstep(0.1, 0.27, shore + (near.r - 0.5) * 0.12));

	float water = clamp((shore - 0.5) / max(fwidth(shore), 0.0005) + 0.5, 0.0, 1.0);
	if (water > 0.0) {
		float deep = smoothstep(0.45, 0.95, here.z);
		float shallow = smoothstep(0.5, 0.85, shore);
		vec3 lake = mix(${colour(0x7fa79a)}, ${colour(0x3d8391)}, shallow);
		lake = mix(lake, ${colour(0x1d5470)}, deep);

		vec2 slope = vec2(swell(place + vec2(0.35, 0.0)) - swell(place - vec2(0.35, 0.0)), swell(place + vec2(0.0, 0.35)) - swell(place - vec2(0.0, 0.35)));
		vec3 up = normalize(vec3(-slope.x * 0.8, 1.0, -slope.y * 0.8));
		vec3 eye = normalize(cameraPosition - vec3(place.x, 0.0, place.y));
		lake *= 0.95 + 0.28 * (slope.x + slope.y);
		// The sky mirrors more the flatter one looks at it
		float mirror = 0.05 + 0.75 * pow(1.0 - max(dot(up, eye), 0.0), 3.0);
		float glint = pow(max(dot(up, normalize(SUN + eye)), 0.0), 700.0);
		shine = (vec3(0.55, 0.68, 0.78) * mirror + vec3(1.0, 0.93, 0.78) * glint * 0.15) * water * (0.35 + 0.65 * shallow);

		// Small waves run up the beach and fade out
		float run = fract((shore - 0.5) * 5.0 + time * 0.13 + mid.r * 0.8);
		float foam = smoothstep(0.75, 0.97, run) * (1.0 - smoothstep(0.52, 0.7, shore)) + 1.0 - smoothstep(0.5, 0.525, shore);
		lake = mix(lake, ${colour(0xe4ebe4)}, clamp(foam, 0.0, 1.0) * (0.3 + 0.5 * near.g));
		paint = mix(paint, lake, water);
	}
	diffuseColor.rgb = paint;`

export function createGround(scene) {
	const values = new Uint8Array(CELLS * 4)
	const land = new THREE.DataTexture(values, cols, rows)
	Object.assign(land, {minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, needsUpdate: true})

	// Two kinds of clouds, and grain in the middle
	const layers = [[[5, 11, 23], 1], [[120], 2], [[7, 15, 31], 3]].map(([cells, seed]) => tileNoise(NOISE, NOISE, cells, seed))
	const grain = new Uint8Array(NOISE * NOISE * 4)
	for (let i = 0; i < NOISE * NOISE; i++) {
		// Spread out, because averages gather in the middle
		grain.set([...layers.map(l => clamp((l[i] - 0.5) * 1.5 + 0.5, 0, 1) * 255), 255], i * 4)
	}
	const noises = new THREE.DataTexture(grain, NOISE, NOISE)
	Object.assign(noises, {wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4, needsUpdate: true})

	const uniforms = {land: {value: land}, noises: {value: noises}, time: {value: 0}}
	const material = new THREE.MeshLambertMaterial()
	// Built into a normal material, so light and shadows still work
	material.onBeforeCompile = shader => {
		Object.assign(shader.uniforms, uniforms)
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nvarying vec2 place;')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nplace = (modelMatrix * vec4(position, 1.0)).xz;')
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>${PARS}`)
			.replace('#include <map_fragment>', PAINT)
			.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += shine;')
	}
	const mesh = new THREE.Mesh(new THREE.PlaneGeometry(WIDTH, DEPTH), material)
	mesh.rotation.x = -Math.PI / 2
	mesh.receiveShadow = true
	scene.add(mesh)

	return {
		setTerrain(known) {
			const all = extend(known)
			const only = type => Float32Array.from(all, v => v === type + 1 ? 1 : 0)
			const lake = only(LAKE)
			const [forest, shore, middle] = [blur(only(FOREST), SOFT), blur(lake, SOFT), blur(blur(lake, WIDE), SOFT)]
			for (let i = 0; i < CELLS; i++) {
				values[i * 4] = forest[i] * 255
				values[i * 4 + 1] = shore[i] * 255
				values[i * 4 + 2] = middle[i] * 255
			}
			land.needsUpdate = true
		},
		draw: dt => uniforms.time.value += dt,
		destroy() {
			land.dispose()
			noises.dispose()
		}
	}
}
