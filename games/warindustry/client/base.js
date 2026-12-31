// The military bases around both factories. Only for looks: they stand outside the battlefield, where no unit gets
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'
import {FACTORY} from '../data.js'
import {WIDTH} from '../sim/grid.js'
import {ENEMY, MINE} from './models.js'

// Built for the left side, the other base is turned around. x grows towards the battlefield
const EDGE = -WIDTH / 2
const MIDDLE = EDGE - 5 - FACTORY.rows * FACTORY.cell / 2
// From the middle of the factory to its walls. The floor inside stays free
const WALL = {x: FACTORY.rows * FACTORY.cell / 2 + 1.4, z: FACTORY.cols * FACTORY.cell / 2 + 1.6}
// Towers stand outside the corners, low enough to hide nothing of the factory
const TOWER = {x: WALL.x - 1.8, z: WALL.z + 4.4}
const YARD = {near: EDGE - 1.5, far: EDGE - 64, z: 66}

const CONCRETE = 0xa3a398
const DARK = 0x3b3f3c
const STEEL = 0x767c7c
const OLIVE = 0x5a6644
const TENT = 0x6f7750
const ASPHALT = 0x55575a
const YELLOW = 0xe6b72e
const SAND = 0xb9a575

const hash = n => (Math.sin(n * 127.1) * 43758.5453 % 1 + 1) % 1

// Collects coloured pieces and turns them into one mesh, because drawing hundreds of small ones would be slow
function createKit() {
	const positions = []
	const normals = []
	const colours = []
	const shapes = new Map()
	const colour = new THREE.Color()
	let place = new THREE.Matrix4()

	function shape(type, ...args) {
		const key = type + args
		if (!shapes.has(key)) {
			shapes.set(key, new THREE[type](...args))
		}
		return shapes.get(key)
	}

	const matrix = (x, y, z, turn = 0, tilt = 0, roll = 0) =>
		new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, turn, roll, 'YXZ')).setPosition(x, y, z)

	function add(geometry, hex, x, y, z, turn, tilt, roll) {
		const piece = geometry.index ? geometry.toNonIndexed() : geometry.clone()
		piece.applyMatrix4(matrix(x, y, z, turn, tilt, roll).premultiply(place))
		const {position, normal} = piece.attributes
		colour.set(hex)
		for (let i = 0; i < position.count; i++) {
			positions.push(position.getX(i), position.getY(i), position.getZ(i))
			normals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
			colours.push(colour.r, colour.g, colour.b)
		}
		piece.dispose()
	}

	return {
		shape, add,
		// y is where a box or tube stands
		box: (hex, w, h, d, x, y, z, turn, tilt, roll) => add(shape('BoxGeometry', w, h, d), hex, x, y + h / 2, z, turn, tilt, roll),
		tube: (hex, top, bottom, h, x, y, z, turn, tilt, roll) => add(shape('CylinderGeometry', top, bottom, h, 14), hex, x, y + h / 2, z, turn, tilt, roll),
		// Everything build() adds is moved and turned together
		at(x, y, z, turn, build) {
			const before = place
			place = before.clone().multiply(matrix(x, y, z, turn))
			build()
			place = before
		},
		mesh(material) {
			const g = new THREE.BufferGeometry()
			g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
			g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
			g.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
			shapes.forEach(s => s.dispose())
			const m = new THREE.Mesh(g, material)
			m.castShadow = true
			m.receiveShadow = true
			return m
		}
	}
}

// Stains and dirt, so big surfaces don't look like plastic
const GRIME = `
	varying vec3 place;
	float hash(vec2 p) {
		return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
	}
	float cloud(vec2 p) {
		vec2 f = fract(p);
		p -= f;
		f = f * f * (3.0 - 2.0 * f);
		return mix(mix(hash(p), hash(p + vec2(1.0, 0.0)), f.x), mix(hash(p + vec2(0.0, 1.0)), hash(p + 1.0), f.x), f.y);
	}`

function grimy(material, paint) {
	material.onBeforeCompile = shader => {
		shader.vertexShader = shader.vertexShader
			.replace('#include <common>', '#include <common>\nvarying vec3 place;')
			.replace('#include <begin_vertex>', '#include <begin_vertex>\nplace = (modelMatrix * vec4(position, 1.0)).xyz;')
		shader.fragmentShader = shader.fragmentShader
			.replace('#include <common>', `#include <common>${GRIME}`)
			.replace('#include <color_fragment>', `#include <color_fragment>\n${paint}`)
	}
	// Different code for the same kind of material
	material.customProgramCacheKey = () => paint
	return material
}

const wallShape = () => new THREE.ExtrudeGeometry(
	new THREE.Shape([[-0.5, 0], [0.5, 0], [0.5, 0.3], [0.24, 0.75], [0.16, 3.2], [-0.16, 3.2], [-0.24, 0.75], [-0.5, 0.3]].map(p => new THREE.Vector2(...p))),
	{depth: 2.86, bevelEnabled: false}).translate(0, 0, -1.43)

// A row of concrete blocks with razor wire on top
function wall(kit, block, team, x1, z1, x2, z2) {
	const length = Math.hypot(x2 - x1, z2 - z1)
	const turn = Math.atan2(x2 - x1, z2 - z1)
	const parts = Math.round(length / 3)
	kit.at((x1 + x2) / 2, 0, (z1 + z2) / 2, turn, () => {
		for (let i = 0; i < parts; i++) {
			const z = (i + 0.5) / parts * length - length / 2
			const shade = 0.9 + hash(x1 + z1 * 3 + i) * 0.16
			kit.add(block, new THREE.Color(CONCRETE).multiplyScalar(shade), 0, 0, z)
			if (i % 4 === 1) {
				for (const side of [-1, 1]) {
					kit.box(team, 0.04, 0.7, 1.5, side * 0.21, 1.9, z)
				}
			}
			kit.box(DARK, 0.06, 0.75, 0.06, 0, 3.2, z - length / parts / 2)
		}
		for (const y of [3.45, 3.85]) {
			kit.box(STEEL, 0.03, 0.03, length, 0, y, 0)
		}
		const coil = kit.shape('TorusGeometry', 0.3, 0.022, 3, 10)
		for (let z = -length / 2; z <= length / 2; z += 0.45) {
			kit.add(coil, 0x9aa0a0, 0, 3.55, z, 0.35)
		}
	})
}

function gate(kit, team, x, z, turn) {
	kit.at(x, 0, z, turn, () => {
		for (const side of [-1, 1]) {
			kit.box(CONCRETE, 1.1, 4.3, 1.1, 0, 0, side * 4)
			kit.box(DARK, 1.3, 0.25, 1.3, 0, 4.3, side * 4)
			kit.box(0x5c6464, 0.25, 3.3, 3.4, 0, 0.1, side * 1.72)
			kit.box(team, 0.3, 0.6, 3.4, 0, 2.3, side * 1.72)
			for (let i = 0; i < 4; i++) {
				kit.box(i % 2 ? YELLOW : 0x26282a, 0.3, 0.45, 0.85, 0, 0.1, side * (0.45 + i * 0.85))
			}
			for (const p of [0.9, 2.5]) {
				kit.box(0x474e4e, 0.36, 3.3, 0.12, 0, 0.1, side * p)
			}
		}
	})
}

function guardTower(kit, team, x, z, turn, base = 4) {
	kit.at(x, 0, z, turn, () => {
		kit.box(0x8a8b82, 2.6, 0.4, 2.6, 0, 0, 0)
		kit.box(CONCRETE, 2.1, base, 2.1, 0, 0, 0)
		kit.box(DARK, 0.06, 1.7, 0.9, 1.06, 0.4, 0)
		kit.box(0x8f9087, 3.2, 0.3, 3.2, 0, base, 0)
		// A breastwork with slits, then the roof on posts
		for (const [w, d, px, pz] of [[3.2, 0.2, 0, 1.5], [3.2, 0.2, 0, -1.5], [0.2, 3.2, 1.5, 0], [0.2, 3.2, -1.5, 0]]) {
			kit.box(CONCRETE, w, 0.85, d, px, base + 0.3, pz)
			kit.box(team, w * 0.98 + 0.04, 0.2, d * 0.98 + 0.04, px, base + 0.75, pz)
		}
		for (const [px, pz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
			kit.box(DARK, 0.16, 1.1, 0.16, px * 1.45, base + 1.1, pz * 1.45)
		}
		kit.add(kit.shape('CylinderGeometry', 0.5, 2.6, 0.7, 4), OLIVE, 0, base + 2.5, 0, Math.PI / 4)
		// The searchlight
		kit.tube(STEEL, 0.32, 0.22, 0.5, 1.5, base + 1.2, 0, 0, 0, -1.3)
		kit.tube(0xfff2c0, 0.27, 0.27, 0.06, 1.8, base + 1.5, 0, 0, 0, -1.3)
	})
}

function tent(kit, x, z, turn, hex = TENT) {
	kit.at(x, 0, z, turn, () => {
		const roof = new THREE.ExtrudeGeometry(new THREE.Shape([[-2.6, 0], [2.6, 0], [2.4, 1.3], [0, 2.7], [-2.4, 1.3]].map(p => new THREE.Vector2(...p))), {depth: 7, bevelEnabled: false}).translate(0, 0, -3.5)
		kit.add(roof, hex, 0, 0, 0)
		roof.dispose()
		kit.box(DARK, 1.5, 1.7, 0.1, 0, 0, 3.5)
		for (const s of [-1, 1]) {
			for (const p of [-2, 0, 2]) {
				kit.box(0x4b5138, 0.05, 0.7, 0.9, s * 2.52, 0.4, p)
			}
			kit.box(SAND, 0.7, 0.5, 6.4, s * 3, 0, 0)
		}
	})
}

function hangar(kit, team, x, z, turn) {
	kit.at(x, 0, z, turn, () => {
		kit.add(kit.shape('CylinderGeometry', 5, 5, 14, 20, 1, false, -Math.PI / 2, Math.PI), 0x7d857e, 0, 0, 0, 0, -Math.PI / 2)
		for (let i = -3; i <= 3; i++) {
			kit.add(kit.shape('TorusGeometry', 5.03, 0.1, 4, 20, Math.PI), 0x666e68, 0, 0, i * 2.3)
		}
		kit.box(DARK, 6.4, 3.4, 0.15, 0, 0, 7)
		for (let i = 0; i < 4; i++) {
			kit.box(0x596160, 1.5, 3.3, 0.12, -2.4 + i * 1.6, 0, 7.08)
		}
		kit.box(team, 6.6, 0.35, 0.25, 0, 3.4, 7.05)
	})
}

function helicopter(kit, x, z, turn) {
	kit.at(x, 0, z, turn, () => {
		const body = kit.shape('SphereGeometry', 1, 12, 8).clone().scale(1.15, 1.15, 2.4)
		kit.add(body, OLIVE, 0, 1.7, 0.6)
		body.dispose()
		kit.box(0x24343c, 1.5, 0.8, 1.1, 0, 1.7, 2)
		kit.box(OLIVE, 0.45, 0.5, 4.6, 0, 1.8, -3.4)
		kit.box(OLIVE, 0.15, 1.6, 0.9, 0, 1.9, -5.6)
		kit.tube(DARK, 0.15, 0.2, 0.7, 0, 2.7, 0.4)
		for (const a of [0.4, 0.4 + Math.PI / 2]) {
			kit.box(DARK, 0.28, 0.06, 9.6, 0, 3.4, 0.4, a)
		}
		kit.box(DARK, 0.05, 1.7, 0.18, 0.18, 1.9, -5.7, 0, 0.6)
		for (const s of [-1, 1]) {
			kit.box(DARK, 0.12, 0.12, 3.6, s * 1, 0.05, 0.6)
			kit.box(DARK, 0.1, 0.8, 0.1, s * 0.95, 0.1, 1.5)
			kit.box(DARK, 0.1, 0.8, 0.1, s * 0.95, 0.1, -0.3)
		}
	})
}

function container(kit, hex, x, y, z, turn) {
	kit.at(x, y, z, turn, () => {
		kit.box(hex, 2.3, 2.3, 5.8, 0, 0, 0)
		for (let i = -5; i <= 5; i++) {
			kit.box(new THREE.Color(hex).multiplyScalar(0.8), 2.38, 2.1, 0.14, 0, 0.1, i * 0.52)
		}
	})
}

function lorry(kit, x, z, turn) {
	kit.at(x, 0, z, turn, () => {
		kit.box(DARK, 1.9, 0.3, 6, 0, 0.7, 0)
		kit.box(OLIVE, 2.1, 1.5, 1.6, 0, 0.9, 2.2)
		kit.box(0x24343c, 1.9, 0.6, 0.1, 0, 1.6, 3)
		kit.box(TENT, 2.2, 1.8, 3.9, 0, 1, -0.9)
		for (const s of [-1, 1]) {
			for (const p of [2.1, -0.9, -2.1]) {
				kit.tube(0x1f2020, 0.5, 0.5, 0.4, s * 0.95, 0.3, p, 0, 0, Math.PI / 2)
			}
		}
	})
}

function lightMast(kit, x, z, turn) {
	kit.at(x, 0, z, turn, () => {
		kit.box(CONCRETE, 0.8, 0.5, 0.8, 0, 0, 0)
		kit.tube(STEEL, 0.1, 0.17, 9, 0, 0, 0)
		kit.box(DARK, 0.2, 0.2, 2.6, 0, 9, 0)
		for (const p of [-0.9, 0, 0.9]) {
			kit.box(0xfff2c0, 0.3, 0.5, 0.6, 0.2, 8.9, p, 0, 0, -0.5)
		}
	})
}

function pile(kit, x, z, turn) {
	kit.at(x, 0, z, turn, () => {
		for (const [w, h, d, px, y, pz, hex] of [[1.6, 1, 1.2, 0, 0, 0, OLIVE], [1.4, 0.9, 1.1, 0.1, 1, 0, 0x6d7550], [1.2, 0.9, 1.2, 1.7, 0, 0.2, 0x8a6d3f], [1.5, 0.8, 1, -0.2, 0, 1.6, 0x8a6d3f]]) {
			kit.box(hex, w, h, d, px, y, pz)
			kit.box(DARK, w + 0.04, 0.08, d + 0.04, px, y + h * 0.7, pz)
		}
		for (const [px, pz] of [[1.5, 1.6], [2.2, 1.8], [1.9, 2.4]]) {
			kit.tube(0x4c5a3c, 0.32, 0.32, 0.95, px, 0, pz)
		}
	})
}

function fence(kit, x1, z1, x2, z2) {
	const length = Math.hypot(x2 - x1, z2 - z1)
	const parts = Math.round(length / 4)
	kit.at((x1 + x2) / 2, 0, (z1 + z2) / 2, Math.atan2(x2 - x1, z2 - z1), () => {
		for (let i = 0; i <= parts; i++) {
			kit.box(DARK, 0.12, 2.7, 0.12, 0, 0, (i / parts - 0.5) * length)
		}
		for (const y of [0.3, 0.8, 1.3, 1.8, 2.3, 2.65]) {
			kit.box(STEEL, 0.035, 0.035, length, 0, y, 0)
		}
	})
}

// A road from one place to another with a dashed line. Slightly above the dirt
function road(kit, x1, z1, x2, z2, width) {
	const length = Math.hypot(x2 - x1, z2 - z1)
	kit.at((x1 + x2) / 2, -0.25, (z1 + z2) / 2, Math.atan2(x2 - x1, z2 - z1), () => {
		kit.box(ASPHALT, width, 0.3, length + width, 0, 0, 0)
		for (let z = -length / 2 + 1; z < length / 2 - 1; z += 4) {
			kit.box(0xd9d6c4, 0.16, 0.02, 1.8, 0, 0.3, z + 1)
		}
	})
}

function helipad(kit, x, z) {
	kit.tube(ASPHALT, 7.2, 7.2, 0.3, x, -0.22, z)
	const ring = new THREE.RingGeometry(5.7, 6.1, 40)
	kit.add(ring, 0xf0eee2, x, 0.1, z, 0, -Math.PI / 2)
	ring.dispose()
	for (const [w, d, px] of [[0.6, 4.4, -1.4], [0.6, 4.4, 1.4], [2.4, 0.6, 0]]) {
		kit.box(0xf0eee2, w, 0.02, d, x + px, 0.08, z)
	}
}

function headquarters(kit, team, x, z) {
	kit.at(x, 0, z, 0, () => {
		kit.box(CONCRETE, 8, 4, 16, 0, 0, 0)
		kit.box(0x8b8c82, 8.5, 0.35, 16.5, 0, 4, 0)
		kit.box(CONCRETE, 6, 2.8, 7, -0.6, 4.35, -3)
		kit.box(0x8b8c82, 6.5, 0.3, 7.5, -0.6, 7.15, -3)
		kit.box(team, 8.1, 0.45, 16.1, 0, 3.4, 0)
		for (let i = -3; i <= 3; i++) {
			if (i) {
				kit.box(0x26343b, 8.08, 0.9, 1.2, 0, 1.7, i * 2.1)
			}
		}
		kit.box(0x26343b, 6.1, 0.9, 5.6, -0.6, 5.4, -3)
		kit.box(DARK, 0.2, 2.3, 1.8, 4, 0, 0)
		kit.box(0x8b8c82, 1.8, 0.2, 3, 4.6, 2.5, 0)
		for (const [w, d, px, pz] of [[1.5, 2, 1, 3], [1.5, 2, 1, 6]]) {
			kit.box(STEEL, w, 0.9, d, px, 4.35, pz)
		}
		// Masts
		kit.tube(STEEL, 0.05, 0.1, 6, -2.8, 7.4, -5.6)
		kit.tube(STEEL, 0.05, 0.1, 4, -2.8, 7.4, -0.6)
	})
}

function layOut(kit, team) {
	const {x, z} = WALL
	const block = wallShape()
	const [left, right] = [MIDDLE - x, MIDDLE + x]

	// The factory: walls with a gate towards the battlefield and one into the base, short stubs lead to the towers
	wall(kit, block, team, left, -z, right, -z)
	wall(kit, block, team, left, z, right, z)
	for (const side of [left, right]) {
		wall(kit, block, team, side, -z - 2.6, side, -4.6)
		wall(kit, block, team, side, 4.6, side, z + 2.6)
		gate(kit, team, side, 0, 0)
	}
	block.dispose()
	for (const sx of [-1, 1]) {
		for (const sz of [-1, 1]) {
			guardTower(kit, team, MIDDLE + sx * TOWER.x, sz * TOWER.z, sx > 0 ? 0 : Math.PI)
		}
	}

	// Roads
	road(kit, left - 6, -32, left - 6, 32, 5)
	road(kit, left - 6, -32, EDGE - 5, -32, 5)
	road(kit, left - 6, 32, EDGE - 5, 32, 5)
	road(kit, left - 1, 0, left - 6, 0, 5)

	// Behind the factory
	headquarters(kit, team, EDGE - 48, -8)
	for (const p of [12, 20]) {
		kit.tube(0x9b9f97, 3, 3, 4, EDGE - 48, 0, p)
		kit.tube(0x82877f, 0.4, 3, 0.8, EDGE - 48, 4, p)
		kit.tube(team, 3.03, 3.03, 0.4, EDGE - 48, 2.8, p)
	}
	kit.box(STEEL, 0.2, 0.2, 12, EDGE - 44.4, 0.4, 16)
	kit.box(SAND, 0.8, 0.7, 17, EDGE - 43.6, 0, 16)
	pile(kit, EDGE - 42, -24, 0.3)

	// Above on the screen: aircraft
	helipad(kit, EDGE - 17, -46)
	helicopter(kit, EDGE - 17, -46, 2.4)
	hangar(kit, team, EDGE - 36, -48, 0)
	hangar(kit, team, EDGE - 48.5, -48, 0)
	container(kit, 0x6b7a55, EDGE - 6, 0, -42, 0)
	container(kit, 0x8a5a3c, EDGE - 6, 2.3, -42.4, 0.05)
	container(kit, 0x56707c, EDGE - 6, 0, -49, 0.04)
	pile(kit, EDGE - 7, -56, 1.2)
	pile(kit, EDGE - 26, -57, 0.4)

	// Below: tents and lorries
	for (let i = 0; i < 4; i++) {
		tent(kit, EDGE - 8 - i * 7.5, 43, 0, i % 2 ? TENT : 0x66704c)
	}
	for (let i = 0; i < 3; i++) {
		lorry(kit, EDGE - 41 - i * 4.4, 44, Math.PI)
	}
	tent(kit, EDGE - 12, 55.5, Math.PI / 2, 0x7d8060)
	pile(kit, EDGE - 23, 55, 2)
	container(kit, 0x56707c, EDGE - 34, 0, 56, Math.PI / 2)
	container(kit, 0x6b7a55, EDGE - 42, 0, 56, Math.PI / 2 + 0.05)

	for (const [px, pz, turn] of [[EDGE - 38, -28, 0], [EDGE - 38, 28, 0], [EDGE - 4, -37, 0], [EDGE - 4, 37, 0]]) {
		lightMast(kit, px, pz, turn)
	}

	// The flag
	kit.tube(0xd8dad4, 0.07, 0.1, 9, EDGE - 41, 0, -4)
	kit.box(CONCRETE, 1.6, 0.4, 1.6, EDGE - 41, 0, -4)

	// Around everything. The side to the battlefield is open
	const [far, end] = [EDGE - 60, 63]
	fence(kit, YARD.near - 1, -end, far, -end)
	fence(kit, far, -end, far, end)
	fence(kit, far, end, YARD.near - 1, end)
	guardTower(kit, team, far + 3, -end + 3, Math.PI, 5.5)
	guardTower(kit, team, far + 3, end - 3, Math.PI, 5.5)
}

export function createBases(scene, side) {
	const material = grimy(new THREE.MeshLambertMaterial({vertexColors: true}), `
		float dirt = cloud(place.xz * 0.7 + place.y * vec2(0.9, 0.5)) * 0.6 + cloud(place.zx * 2.3 + place.y * 1.7) * 0.4;
		diffuseColor.rgb *= 0.84 + 0.3 * dirt;
		diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.23, 0.18, 0.11), (1.0 - smoothstep(0.1, 1.1, place.y + dirt * 0.5)) * step(0.12, place.y) * 0.4);`)
	// Trodden earth with frayed edges
	const middle = (YARD.near + YARD.far) / 2
	const earth = grimy(new THREE.MeshLambertMaterial({color: 0x9a8a68, transparent: true, depthWrite: false}), `
		float large = cloud(place.xz * 0.11) * 0.6 + cloud(place.zx * 0.37) * 0.4;
		float small = cloud(place.xz * 2.1) * 0.5 + cloud(place.zx * 6.3) * 0.5;
		diffuseColor.rgb *= 0.72 + 0.35 * large + 0.22 * small;
		diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.15, 0.06), smoothstep(0.55, 0.75, large) * 0.6);
		vec2 inside = vec2(${(YARD.near - middle).toFixed(1)}, ${YARD.z}.0) - abs(vec2(abs(place.x) - ${Math.abs(middle).toFixed(1)}, place.z));
		diffuseColor.a = smoothstep(0.0, 3.0, min(inside.x + 1.5, inside.y) + (small - 0.5) * 2.0 - large * 2.0);`)
	const red = new THREE.MeshBasicMaterial({color: 0xff3b2e})
	const bulb = new THREE.SphereGeometry(0.22, 8, 6)
	const dishes = []
	const flags = []

	for (const owner of [0, 1]) {
		const colour = owner === (side === 1 ? 1 : 0) ? MINE : ENEMY
		const base = new THREE.Group()
		base.rotation.y = owner ? Math.PI : 0
		const kit = createKit()
		layOut(kit, colour)
		base.add(kit.mesh(material))

		const yard = new THREE.Mesh(new THREE.PlaneGeometry(YARD.near - YARD.far, YARD.z * 2), earth)
		yard.rotation.x = -Math.PI / 2
		yard.position.set(middle, -0.14, 0)
		yard.receiveShadow = true
		base.add(yard)

		// The radar on the roof turns
		const radar = createKit()
		radar.tube(STEEL, 0.2, 0.3, 1.2, 0, 0, 0)
		const bowl = new THREE.SphereGeometry(2.4, 16, 5, 0, Math.PI * 2, 0, 0.75)
		radar.add(bowl.translate(0, -2.4, 0), 0xd4d6ce, 0, 2.2, 0.4, 0, -1.2)
		radar.add(bowl.scale(0.98, -1, 0.98).translate(0, -1.75, 0), 0xb4b7ae, 0, 2.2, 0.4, 0, -1.2)
		radar.tube(DARK, 0.05, 0.05, 1.8, 0, 1.6, -0.5, 0, -1.2)
		bowl.dispose()
		const dish = radar.mesh(material)
		dish.position.set(EDGE - 48, 7.45, -11)
		base.add(dish)
		dishes.push(dish)

		const cloth = new THREE.PlaneGeometry(3.4, 2, 10, 1).translate(1.7, 0, 0)
		const flag = new THREE.Mesh(cloth, new THREE.MeshLambertMaterial({color: colour, side: THREE.DoubleSide}))
		flag.position.set(EDGE - 41, 7.8, -4)
		flag.castShadow = true
		base.add(flag)
		flags.push(flag)

		for (const [x, y, z] of [[EDGE - 50.8, 13.5, -13.6], [EDGE - 50.8, 11.5, -8.6], ...[-1, 1].flatMap(sx => [-1, 1].map(sz => [MIDDLE + sx * TOWER.x, 7.3, sz * TOWER.z]))]) {
			const lamp = new THREE.Mesh(bulb, red)
			lamp.position.set(x, y, z)
			base.add(lamp)
		}
		scene.add(base)
	}

	let time = 0
	return {
		draw(dt) {
			time += dt
			dishes.forEach(d => d.rotation.y = time * 0.8)
			red.color.setHex(time % 1.6 < 0.8 ? 0xff3b2e : 0x5a1a16)
			for (const {geometry} of flags) {
				const {position} = geometry.attributes
				for (let i = 0; i < position.count; i++) {
					const x = position.getX(i)
					position.setZ(i, Math.sin(x * 2.2 - time * 5) * 0.12 * x)
				}
				position.needsUpdate = true
				geometry.computeVertexNormals()
			}
		}
	}
}
