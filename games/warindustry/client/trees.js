// Trees and bushes. Painted from dark at the bottom to light at the top, so they look round without any textures
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'
import {MAP} from '../data.js'
import {CELLS, DEPTH, WIDTH, clamp, eachCellNear} from '../sim/grid.js'

const BARK = 0x5a4632
// Always the same "random" numbers, so every tree of a kind is the same shape
const hash = n => (Math.sin(n * 127.1 + 3.7) * 43758.5453 % 1 + 1) % 1

// Collects painted pieces and makes one shape of them
function builder() {
	const points = []
	const normals = []
	const colours = []
	const colour = new THREE.Color()
	const [dark, light] = [new THREE.Color(), new THREE.Color()]
	return {
		// round: middle of a ball, the light falls on the piece as if it was that. fast: how early the upper colour starts
		add(geometry, low, high, round = null, fast = 1.3) {
			const piece = geometry.index ? geometry.toNonIndexed() : geometry
			const {position, normal} = piece.attributes
			piece.computeBoundingBox()
			const {min, max} = piece.boundingBox
			dark.set(low)
			light.set(high)
			for (let i = 0; i < position.count; i++) {
				const [x, y, z] = [position.getX(i), position.getY(i), position.getZ(i)]
				points.push(x, y, z)
				if (round) {
					const n = new THREE.Vector3(x - round[0], y - round[1], z - round[2]).normalize()
					normals.push(n.x, n.y, n.z)
				} else {
					normals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
				}
				colour.copy(dark).lerp(light, ((y - min.y) / (max.y - min.y || 1)) ** fast)
				colours.push(colour.r, colour.g, colour.b)
			}
			return this
		},
		done() {
			const g = new THREE.BufferGeometry()
			g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
			g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
			g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
			return g
		}
	}
}

const trunk = (height, r) => new THREE.CylinderGeometry(r * 0.7, r, height, 5, 1, true).translate(0, height / 2, 0)

// Branches in layers, each one a skirt with an uneven edge
function conifer() {
	const all = builder().add(trunk(0.7, 0.16), BARK, BARK)
	const layers = [[0.4, 1.05, 1.1], [1.05, 0.82, 1], [1.7, 0.58, 0.95], [2.3, 0.36, 0.95]]
	layers.forEach(([y, r, height], n) => {
		const skirt = new THREE.ConeGeometry(r, height, 12, 1, true)
		const {position} = skirt.attributes
		for (let i = 0; i < position.count; i++) {
			if (position.getY(i) < 0) {
				// Every second corner hangs lower and further out. The seam has the same corner twice
				const k = i % 13 % 12
				const out = 1 + (k % 2 ? 0.07 : -0.1) + (hash(k + n * 11) - 0.5) * 0.08
				position.setXYZ(i, position.getX(i) * out, position.getY(i) - (k % 2 ? 0.1 : -0.06), position.getZ(i) * out)
			}
		}
		skirt.rotateY(n * 1.3).translate(0, y + height / 2, 0)
		skirt.computeVertexNormals()
		// Light at the tips of the branches and dark below the next layer, which shows the layers from above
		all.add(skirt, 0x7d9c50, n === 3 ? 0x9db765 : 0x22361c, null, n === 3 ? 1.3 : 0.7)
	})
	return all.done()
}

// Clumps of leaves, slim and not wider at the top, so vehicles below can be seen
function leafy() {
	const all = builder().add(trunk(1, 0.14), BARK, BARK)
	const clumps = [[0.05, 1.3, 0, 0.66], [0.3, 1.65, 0.16, 0.47], [-0.27, 1.75, -0.14, 0.48], [0.02, 2.25, 0.03, 0.46], [-0.02, 2.7, 0, 0.29]]
	clumps.forEach(([x, y, z, r], n) => {
		const ball = new THREE.IcosahedronGeometry(r, 1)
		const {position} = ball.attributes
		for (let i = 0; i < position.count; i++) {
			const [px, py, pz] = [position.getX(i), position.getY(i), position.getZ(i)]
			// The same corner belongs to several faces and has to move the same way in each
			const bump = 0.9 + 0.22 * hash(Math.round(px * 50) + Math.round(py * 50) * 1.7 + Math.round(pz * 50) * 3.1 + n)
			position.setXYZ(i, px * bump, py * bump * 0.88, pz * bump)
		}
		all.add(ball.translate(x, y, z), 0x55702f, 0xa9b965, [x * 0.5, y - 0.3, z * 0.5])
	})
	return all.done()
}

function bush() {
	const all = builder()
	for (const [x, z, r] of [[0, 0, 0.55], [0.45, 0.2, 0.4], [-0.3, 0.38, 0.42]]) {
		all.add(new THREE.IcosahedronGeometry(r, 0).scale(1, 0.8, 1).translate(x, r * 0.5, z), 0x4f6530, 0x94a655, [x, 0, z])
	}
	return all.done()
}

const KINDS = {conifer, leafy, bush}
const shapes = {}
const material = new THREE.MeshLambertMaterial({vertexColors: true, shadowSide: THREE.DoubleSide})

// How solid the trees around a vehicle stay
const FAINT = 0.2

// Trees near vehicles become see-through. A little map says where, with one point for each cell
export function createClearings() {
	const levels = new Float32Array(CELLS)
	const data = new Uint8Array(CELLS)
	const map = new THREE.DataTexture(data, MAP.cols, MAP.rows, THREE.RedFormat)
	map.magFilter = map.minFilter = THREE.LinearFilter
	map.unpackAlignment = 1
	map.needsUpdate = true
	let active = new Set()

	const material = new THREE.MeshLambertMaterial({
		vertexColors: true, shadowSide: THREE.DoubleSide,
		// Not "transparent", that would draw them after the roads and the smoke
		blending: THREE.CustomBlending, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor
	})
	material.onBeforeCompile = shader => {
		shader.uniforms.clearings = {value: map}
		shader.vertexShader = `uniform sampler2D clearings;\nvarying float vOpen;\n${shader.vertexShader}`
			// The whole tree at once, but the trunk stays, so it still looks like a forest
			.replace('#include <begin_vertex>', `#include <begin_vertex>
				vOpen = texture2D(clearings, instanceMatrix[3].xz / vec2(${WIDTH}., ${DEPTH}.) + 0.5).r * smoothstep(0.2, 0.8, position.y);`)
		shader.fragmentShader = `varying float vOpen;\n${shader.fragmentShader}`
			.replace('#include <color_fragment>', `#include <color_fragment>\ndiffuseColor.a = 1.0 - vOpen * ${1 - FAINT};`)
	}

	return {
		material,
		// spots: {x, z, r} of what should be seen
		open(spots, dt) {
			const wanted = new Map()
			for (const {x, z, r} of spots) {
				eachCellNear(x, z, r + 3, (i, d) => wanted.set(i, Math.max(wanted.get(i) ?? 0, clamp((r + 3 - d) / 2.5, 0, 1))))
			}
			const next = new Set()
			for (const i of new Set([...active, ...wanted.keys()])) {
				const goal = wanted.get(i) ?? 0
				levels[i] += clamp(goal - levels[i], -dt * 2.5, dt * 2.5)
				const value = Math.round(levels[i] * 255)
				if (value !== data[i]) {
					data[i] = value
					map.needsUpdate = true
				}
				if (levels[i] > 0 || goal) {
					next.add(i)
				}
			}
			active = next
		},
		destroy: () => map.dispose()
	}
}

// Many trees at once. Fill it with setMatrixAt and setColorAt, the colour only shades the painted one
export function treeMesh(kind, most, look = material) {
	shapes[kind] ??= KINDS[kind]()
	const mesh = new THREE.InstancedMesh(shapes[kind], look, most)
	mesh.castShadow = true
	mesh.receiveShadow = true
	mesh.frustumCulled = false
	mesh.count = 0
	return mesh
}
