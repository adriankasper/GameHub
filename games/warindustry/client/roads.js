// Gravel roads with tyre tracks: strips that follow the middle lines of the roads
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'
import {ROAD, clamp} from '../sim/grid.js'
import {roadLines} from './roadlines.js'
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

const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k)
const step = (a, b, v) => {
	const t = clamp((v - a) / (b - a), 0, 1)
	return t * t * (3 - 2 * t)
}

const EARTH = [139, 118, 86]
const GRAVEL = [172, 155, 122]
const RUT = [112, 93, 67]
const WEEDS = [116, 124, 74]

// tracks: with wheel marks and soft edges, or just gravel for the crossings
function gravel(tracks) {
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
			}
			data.set([...colour.map(v => v + (grain - 0.5) * 26), alpha * 255], i * 4)
		}
	}
	// Single stones. They lie anywhere but where the wheels run
	for (let n = 0; n < w * h / 90; n++) {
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
				data.set([shade * light, shade * light * 0.95, shade * light * 0.85, 255], i)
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

function strips(lines) {
	const corners = []
	const faces = []
	for (const line of lines) {
		const lengths = [0]
		for (let i = 1; i < line.length; i++) {
			lengths.push(lengths[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]))
		}
		const whole = lengths.at(-1)
		line.forEach(([x, z], i) => {
			const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]]
			const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
			const [px, pz] = [-(b[1] - a[1]) / d * WIDE / 2, (b[0] - a[0]) / d * WIDE / 2]
			const solid = clamp(Math.min(lengths[i], whole - lengths[i]) / FADE, 0, 1)
			if (i) {
				const n = corners.length
				faces.push(n - 2, n - 1, n, n - 1, n + 1, n)
			}
			corners.push([x - px, z - pz, 0, lengths[i] / LONG, solid], [x + px, z + pz, 1, lengths[i] / LONG, solid])
		})
	}
	return shape(corners, faces)
}

function patches(spots) {
	const corners = []
	const faces = []
	const parts = 20
	for (const [x, z] of spots) {
		const n = corners.length
		corners.push([x, z, x / WIDE, z / WIDE, 1])
		for (const [r, solid] of [[2.1, 1], [3.6, 0]]) {
			for (let i = 0; i < parts; i++) {
				const angle = i / parts * Math.PI * 2
				const [px, pz] = [x + Math.cos(angle) * r, z + Math.sin(angle) * r]
				corners.push([px, pz, px / WIDE, pz / WIDE, solid])
			}
		}
		for (let i = 0; i < parts; i++) {
			const [a, b] = [n + 1 + i, n + 1 + (i + 1) % parts]
			faces.push(n, b, a, a, b, a + parts, b, b + parts, a + parts)
		}
	}
	return shape(corners, faces)
}

let textures = null

export function createRoads(scene) {
	// Made once per page, it takes a moment
	textures ??= [gravel(false), gravel(true)]
	const [ground, tracks] = textures.map((map, i) => {
		const mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshLambertMaterial({
			map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 - i, polygonOffsetUnits: -1 - i
		}))
		mesh.position.y = 0.02 + i * 0.01
		mesh.renderOrder = 1 + i
		mesh.receiveShadow = true
		mesh.frustumCulled = false
		scene.add(mesh)
		return mesh
	})
	let drawn = ''

	return {
		setTerrain(known) {
			const now = known.reduce((all, type, i) => type === ROAD + 1 ? all + i + ' ' : all, '')
			if (now === drawn) {
				return
			}
			drawn = now
			const {lines, crossings} = roadLines(known)
			for (const [mesh, geometry] of [[ground, patches(crossings)], [tracks, strips(lines)]]) {
				mesh.geometry.dispose()
				mesh.geometry = geometry
			}
		}
	}
}
