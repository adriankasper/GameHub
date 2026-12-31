// Gravel roads with tyre tracks: strips that follow the middle lines of the roads
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'
import {clamp} from '../sim/grid.js'
import {tileNoise} from './noise.js'

// The strip is a little wider than the road, for the loose stones beside it. Length: until the texture repeats
const WIDE = 6.4
const LONG = 25.6
const PER_METRE = 40
// Where the wheels run, from the middle
const TRACK = 1.05
const TYRE = 0.34
// Strips fade in where they begin
const FADE = 3
// Into how many pieces the curve between two points is cut
const CUTS = 4
// The gravel of a crossing: metres across, and pieces along each side
const PATCH = {size: 20, parts: 32}

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k)
const step = (a, b, v) => {
	const t = clamp((v - a) / (b - a), 0, 1)
	return t * t * (3 - 2 * t)
}

const EARTH = [139, 118, 86]
const GRAVEL = [172, 155, 122]
const RUT = [112, 93, 67]
const WEEDS = [116, 124, 74]

// kind: a whole 'road', only the wheel marks as 'tracks', or just 'gravel' for the crossings
function paint(kind) {
	const tracks = kind !== 'gravel'
	const w = WIDE * PER_METRE
	const h = tracks ? LONG * PER_METRE : w
	const data = new Uint8Array(w * h * 4)
	const large = tileNoise(w, h, [6, 14], 1)
	const small = tileNoise(w, h, [40, 90], 2)
	const wander = tileNoise(1, h, [5, 11], 3)
	for (let y = 0; y < h; y++) {
		for (let x = 0; x < w; x++) {
			const i = y * w + x
			const across = (x + 0.5) / PER_METRE - WIDE / 2 + (wander[y] - 0.5) * 0.35
			const n = large[i]
			const grain = small[i]
			let colour = mix(EARTH, GRAVEL, clamp(0.25 + n * 0.7 + (grain - 0.5) * 0.6, 0, 1))
			let alpha = 1
			if (tracks) {
				const side = Math.abs(across)
				const off = Math.abs(side - TRACK)
				// Weeds grow where no wheel goes, in the middle
				colour = mix(colour, WEEDS, (1 - step(0.1, 0.5, side + (n - 0.5) * 0.7)) * 0.55)
				const rut = 1 - step(TYRE * 0.75, TYRE * 1.25, off + (grain - 0.5) * 0.12)
				// Slanted bars pressed in by the tyres, both ways from the middle of each
				const along = y / PER_METRE + off * 0.7
				const bar = step(0.35, 0.5, Math.abs(along / 0.4 % 1 - 0.5) * 2)
				colour = mix(colour, RUT, rut * (0.5 + 0.38 * bar))
				// Earth pushed up beside the wheels
				colour = mix(colour, GRAVEL, (1 - step(0, 0.13, Math.abs(off - TYRE * 1.45))) * 0.6)
				alpha = 1 - step(2.05, 2.75, side + (n - 0.5) * 1.1 + (grain - 0.5) * 0.7)
				if (kind === 'tracks') {
					colour = mix(GRAVEL, RUT, step(0.1, 0.5, rut))
					alpha = Math.max(rut * (0.45 + 0.4 * bar), (1 - step(0, 0.13, Math.abs(off - TYRE * 1.45))) * 0.4) * (0.75 + 0.5 * grain)
				}
			} else {
				// How easily the grass comes through where the crossing ends, see createRoads
				alpha = clamp(0.5 + (n - 0.5) * 1.1 + (grain - 0.5) * 0.7, 0, 1)
			}
			data.set([...colour.map(v => v + (grain - 0.5) * 26), alpha * 255], i * 4)
		}
	}
	// Single stones. They lie anywhere but where the wheels run
	for (let n = 0; n < (kind === 'tracks' ? 0 : w * h / 90); n++) {
		const [cx, cy, r] = [Math.random() * w, Math.random() * h, 0.7 + Math.random() ** 3 * 2.8]
		const across = Math.abs(cx / PER_METRE - WIDE / 2)
		if (tracks && (Math.abs(across - TRACK) < TYRE && Math.random() < 0.85 || Math.random() < step(1.6, 3.1, across))) {
			continue
		}
		const shade = 120 + Math.random() * 90
		for (let dy = -4; dy <= 4; dy++) {
			for (let dx = -4; dx <= 4; dx++) {
				const x = Math.floor(cx) + dx
				const d = Math.hypot(dx, dy * 1.2)
				if (d > r + 0.6 || tracks && (x < 0 || x >= w)) {
					continue
				}
				const i = ((Math.floor(cy) + dy + h) % h * w + (x + w) % w) * 4
				// Darker around the edge, so each one stands out
				const light = d > r - 0.3 ? 0.62 : 1
				data.set([shade * light, shade * light * 0.95, shade * light * 0.85], i)
				if (tracks) {
					data[i + 3] = 255
				}
			}
		}
	}
	const texture = new THREE.DataTexture(data, w, h)
	Object.assign(texture, {
		colorSpace: THREE.SRGBColorSpace, wrapS: tracks ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping,
		magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 8, needsUpdate: true
	})
	return texture
}

// Corners with a place, a spot on the texture and how solid they are
function shape(corners, faces) {
	const g = new THREE.BufferGeometry()
	g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(([x, z]) => [x, 0, z]), 3))
	g.setAttribute('normal', new THREE.Float32BufferAttribute(corners.flatMap(() => [0, 1, 0]), 3))
	g.setAttribute('uv', new THREE.Float32BufferAttribute(corners.flatMap(([, , u, v]) => [u, v]), 2))
	g.setAttribute('color', new THREE.Float32BufferAttribute(corners.flatMap(([, , , , a]) => [1, 1, 1, a]), 4))
	g.setIndex(faces)
	return g
}

// A piece of road between two places, each [angle, length, solid, x, z]. angle: where the road goes from there.
// pull: how far it goes straight on at both ends before it turns
function ribbon(corners, faces, cuts, [angle, length, solid, x, z], [angle2, length2, solid2, x2, z2], pull) {
	const [ax, az, bx, bz] = [Math.cos(angle) * pull, Math.sin(angle) * pull, Math.cos(angle2) * pull, Math.sin(angle2) * pull]
	for (let i = 0; i <= cuts; i++) {
		const t = i / cuts
		// A curve through both ends that leaves and arrives in the right direction
		const at = (p, a, q, b) => (2 * t ** 3 - 3 * t * t + 1) * p + (t ** 3 - 2 * t * t + t) * a + (3 * t * t - 2 * t ** 3) * q + (t ** 3 - t * t) * b
		const way = (p, a, q, b) => (6 * t * t - 6 * t) * (p - q) + (3 * t * t - 4 * t + 1) * a + (3 * t * t - 2 * t) * b
		const [px, pz, dx, dz] = [at(x, ax, x2, bx), at(z, az, z2, bz), way(x, ax, x2, bx), way(z, az, z2, bz)]
		const d = Math.hypot(dx, dz) || 1
		const [sx, sz] = [-dz / d * WIDE / 2, dx / d * WIDE / 2]
		const along = (length + (length2 - length) * t) / LONG
		const share = typeof solid === 'function' ? solid(t) : clamp(solid + (solid2 - solid) * t, 0, 1)
		if (i) {
			const n = corners.length
			faces.push(n - 2, n - 1, n, n - 1, n + 1, n)
		}
		corners.push([px - sx, pz - sz, 0, along, share], [px + sx, pz + sz, 1, along, share])
	}
}

// Each stretch depends on nothing but its two ends. So it looks the same however much of the road is explored
function strips(points) {
	const corners = []
	const faces = []
	for (const [line, number, angle, length, left, x, z] of points.values()) {
		const next = points.get(`${line},${number + 1}`)
		if (next) {
			const [, , angle2, length2, left2, x2, z2] = next
			const solid = t => clamp(Math.min(length + (length2 - length) * t, left + (left2 - left) * t) / FADE, 0, 1)
			ribbon(corners, faces, CUTS, [angle, length, solid, x, z], [angle2, length2, 0, x2, z2], Math.hypot(x2 - x, z2 - z))
		}
	}
	return shape(corners, faces)
}

// A crossing is [angle, x, z of each road that leaves, x, z], a point of a road has seven numbers
export const isCrossing = point => point.length !== 7

function readCrossing(point) {
	const [x, z] = point.slice(-2)
	const arms = []
	for (let i = 0; i + 2 < point.length - 1; i += 3) {
		arms.push({angle: point[i], x: point[i + 1], z: point[i + 2]})
	}
	return {x, z, arms}
}

// Wheels have been everywhere in a crossing, so there is only gravel, with round corners between the roads.
// A fine grid that says how much gravel there is. The texture makes the edge rough
function patches(crossings) {
	const corners = []
	const faces = []
	for (const {x, z, arms} of crossings) {
		for (let r = 0; r <= PATCH.parts; r++) {
			for (let c = 0; c <= PATCH.parts; c++) {
				const [dx, dz] = [(c / PATCH.parts - 0.5) * PATCH.size, (r / PATCH.parts - 0.5) * PATCH.size]
				let amount = 0
				for (const arm of arms) {
					// From the middle to where the road leaves
					const [ax, az] = [arm.x - x, arm.z - z]
					const t = clamp((dx * ax + dz * az) / (ax * ax + az * az), 0, 1)
					const off = Math.hypot(dx - ax * t, dz - az * t)
					// Added up, which fills the corners where two roads are near
					amount += Math.exp(-((off / 2.1) ** 2)) * (1 - step(0.45, 1, t))
				}
				const edge = 1 - step(0.7, 1, Math.hypot(dx, dz) / PATCH.size * 2)
				corners.push([x + dx, z + dz, (x + dx) / WIDE, (z + dz) / WIDE, clamp(amount * 0.95, 0, 1) * edge])
				if (r && c) {
					const n = corners.length - 1
					const up = n - PATCH.parts - 1
					faces.push(up - 1, n - 1, up, up, n - 1, n)
				}
			}
		}
	}
	return shape(corners, faces)
}

// Wheel marks from every road into every other, so they cross and curve around the corners
function turns(crossings) {
	const corners = []
	const faces = []
	for (const {arms} of crossings) {
		arms.forEach((a, i) => arms.slice(i + 1).forEach((b, k) => {
			const straight = Math.cos(a.angle - b.angle) < -0.7
			const far = Math.hypot(b.x - a.x, b.z - a.z)
			const most = straight ? 0.95 : 0.62
			const solid = t => most * step(0, 0.22, t) * step(0, 0.22, 1 - t)
			// Not all start at the same place of the pattern
			const start = i * 3.1 + k * 1.7
			ribbon(corners, faces, 14, [a.angle + Math.PI, start, solid, a.x, a.z], [b.angle, start + far, 0, b.x, b.z], far * (straight ? 1 : 1.15))
		}))
	}
	return shape(corners, faces)
}

let textures = null

export function createRoads(scene) {
	// Made once per page, it takes a moment
	textures ??= ['road', 'gravel', 'tracks'].map(paint)
	const layers = textures.map((map, i) => {
		const material = new THREE.MeshLambertMaterial({
			map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 - i, polygonOffsetUnits: -1 - i
		})
		if (i === 1) {
			// Here the corners say how much gravel there is, and the texture where it is thinnest
			material.onBeforeCompile = shader => {
				shader.fragmentShader = shader.fragmentShader
					.replace('#include <map_fragment>', 'vec4 stones = texture2D(map, vMapUv);\ndiffuseColor.rgb *= stones.rgb;')
					.replace('#include <color_fragment>', 'diffuseColor.a = smoothstep(0.38, 0.6, vColor.a + (stones.a - 0.5) * 0.42);')
			}
		}
		// Not just an empty geometry: the shader needs to know about the transparent colours from the start
		const mesh = new THREE.Mesh(shape([], []), material)
		mesh.position.y = 0.02 + i * 0.01
		mesh.renderOrder = 1 + i
		mesh.receiveShadow = true
		mesh.frustumCulled = false
		scene.add(mesh)
		return mesh
	})

	return {
		// Points of roads by line and number, and crossings, see roadPoints in sim/roadlines.js
		setPoints(points) {
			const crossings = [...points.values()].filter(isCrossing).map(readCrossing).filter(c => c.arms.length)
			const shapes = [strips(new Map([...points].filter(([, p]) => !isCrossing(p)))), patches(crossings), turns(crossings)]
			layers.forEach((mesh, i) => {
				mesh.geometry.dispose()
				mesh.geometry = shapes[i]
			})
		}
	}
}
