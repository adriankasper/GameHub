// The buildings in the factory. Each fills a footprint of w by d metres, seen from +z
import {THREE} from './scene.js'
import {CONCRETE, DARK, GLASS, OLIVE, PALE, STEEL, TYRE, WOOD, YELLOW, crate, drum, dye, glow, lattice, soldier, stripes} from './pieces.js'

const BRICK = 0xb5533c
const SPARK = 0xd6f0ff

// Lamps glow, so they are easy to see from above
export const LAMPS = Object.fromEntries(Object.entries({working: 0x5dff7a, waiting: 0xffd23d, stopped: 0xff4b3e, idle: 0x3a3f3b})
	.map(([state, color]) => [state, new THREE.MeshBasicMaterial({color})]))
// Somebody is in while the machine works
export const WINDOWS = {on: new THREE.MeshBasicMaterial({color: 0xffd98a}), off: new THREE.MeshBasicMaterial({color: 0x25363f})}

function lamp(rig, x, y, z) {
	rig.solid('post', kit => {
		kit.tube(DARK, 0.1, 0.14, 0.75, 0, 0, 0)
		kit.tube(DARK, 0.34, 0.34, 0.1, 0, 0.7, 0)
	}, x, y, z)
	const bulb = rig.solid('lamp', kit => kit.ball(0xffffff, 0.4, 0, 0, 0), x, y + 1.1, z)
	bulb.material = LAMPS.idle
	rig.group.userData.lamp = bulb
}

function fan(rig, x, y, z, r) {
	rig.solid('cage', kit => {
		kit.tube(DARK, r, r * 1.05, 0.34, 0, 0, 0)
		kit.tube(0x191c1c, r * 0.88, r * 0.88, 0.02, 0, 0.34, 0)
	}, x, y, z)
	const blades = rig.solid('blades', kit => {
		for (let i = 0; i < 4; i++) {
			kit.at(0, 0, 0, i * Math.PI / 2, () => kit.box(0xe8eae2, r * 0.7, 0.05, r * 0.34, r * 0.45, 0, 0, 0, 0.35))
		}
		kit.tube(YELLOW, r * 0.18, r * 0.18, 0.12, 0, 0, 0)
	}, x, y + 0.42, z)
	rig.move(({work}) => blades.rotation.y = work * 7)
}

// Where smoke comes out, and how dark it is
function chimney(rig, kit, x, y, z, h, r, shade) {
	kit.tube(STEEL, r * 1.15, r * 1.25, h * 0.14, x, y, z)
	kit.tube(0x7c807a, r * 0.8, r, h, x, y, z)
	for (const [k, size] of [[0.68, 0.9], [0.86, 0.87]]) {
		kit.tube(BRICK, r * size, r * (size + 0.03), h * 0.1, x, y + h * k, z)
	}
	kit.tube(DARK, r * 0.95, r * 0.88, h * 0.05, x, y + h * 0.97, z)
	kit.tube(0x141616, r * 0.7, r * 0.7, 0.02, x, y + h * 1.02, z)
	// Ladder
	for (let i = 0; i < 7; i++) {
		kit.box(DARK, 0.3, 0.04, 0.05, x, y + h * (0.12 + i * 0.12), z + r * 1.02)
	}
	rig.group.userData.smoke.push({x, y: y + h, z, size: r * 1.7, shade})
}

// Calls draw for each of the four sides, with +z facing out. length: how long that wall is
function walls(kit, w, d, draw) {
	for (let n = 0; n < 4; n++) {
		const [length, away] = n % 2 ? [d, w / 2] : [w, d / 2]
		kit.at(0, 0, 0, n * Math.PI / 2, () => draw(length, away, n))
	}
}

const pipe = (kit, hex, r, points) => points.slice(1).forEach((p, i) => {
	kit.beam(hex, r, points[i], p)
	kit.ball(hex, r * 1.25, ...p)
})

// gate: how wide the door is
function hall(rig, w, d, h, colour, chimneys, gate) {
	const door = Math.min(gate, w - 1.6)
	rig.solid('body', kit => {
		kit.box(0x6d7068, w, 0.25, d, 0, 0, 0)
		kit.box(CONCRETE, w - 0.3, h, d - 0.3, 0, 0, 0)
		walls(kit, w, d, (length, away, side) => {
			// Pillars with panels between them
			const parts = Math.round(length / 1.45)
			for (let i = 0; i <= parts; i++) {
				kit.taper(PALE, 0.34, 0.3, 0.26, 0.2, h, (i / parts - 0.5) * (length - 0.34), 0, away - 0.14, -0.03)
			}
			kit.box(dye(CONCRETE, 0.72), length - 0.2, 0.5, 0.06, 0, 0.2, away - 0.12)
			kit.box(colour, length - 0.1, 0.34, 0.12, 0, h - 0.42, away - 0.08)
			// Edge of the roof
			kit.box(PALE, length + 0.06, 0.4, 0.26, 0, h, away - 0.1)
			if (side === 0) {
				kit.box(DARK, door + 0.3, h * 0.62 + 0.14, 0.1, 0, 0.1, away - 0.02)
				kit.box(STEEL, door, h * 0.62, 0.1, 0, 0.1, away + 0.02)
				for (let i = 1; i < 6; i++) {
					kit.box(DARK, door, 0.04, 0.12, 0, 0.1 + i * h * 0.1, away + 0.02)
				}
				stripes(kit, door + 0.3, 0.24, 0, h * 0.62 + 0.26, away + 0.04)
			}
		})
		kit.box(dye(colour, 0.92), w - 0.4, 0.14, d - 0.4, 0, h, 0)
		for (let n = 0; n < chimneys; n++) {
			chimney(rig, kit, -w / 2 + 1 + n * 1.7, h + 0.1, -d / 2 + 1, 2.4, 0.6, 0.5)
		}
		// Pipes, vents and a hatch along the back of the roof
		pipe(kit, STEEL, 0.11, [[-w / 2 + 1 + (chimneys - 1) * 1.7, h + 0.35, -d / 2 + 0.75], [w / 2 - 1.3, h + 0.35, -d / 2 + 0.45], [w / 2 - 0.2, h + 0.35, -d / 2 + 0.45], [w / 2 - 0.02, 0.4, -d / 2 + 0.45]])
		kit.box(STEEL, 0.7, 0.45, 0.55, w / 2 - 2.6, h + 0.1, -d / 2 + 0.85)
		kit.box(DARK, 0.5, 0.05, 0.6, w / 2 - 2.6, h + 0.3, -d / 2 + 0.86)
	})
	const windows = rig.solid('windows', kit => walls(kit, w, d, (length, away, side) => {
		const parts = Math.round(length / 1.45)
		for (let i = 0; i < parts; i++) {
			const x = ((i + 0.5) / parts - 0.5) * (length - 0.34)
			if (side || Math.abs(x) > door / 2 + 0.5) {
				kit.box(0xffffff, length / parts * 0.56, h * 0.24, 0.05, x, h * 0.46, away - 0.14)
			}
		}
	}))
	windows.material = WINDOWS.off
	rig.group.userData.windows = windows
	fan(rig, w / 2 - 1.2, h + 0.1, -d / 2 + 1.2, 0.8)
	lamp(rig, w / 2 - 0.5, h + 0.1, d / 2 - 0.5)
}

export const MACHINE_MODELS = {
	generator(rig, w, d) {
		const back = -d * 0.2
		rig.solid('body', kit => {
			kit.box(0x6d7068, w, 0.25, d, 0, 0, 0)
			// Boiler house with gills
			kit.box(0x4f5a63, w * 0.92, 1.75, d * 0.5, 0, 0.2, back)
			kit.box(0x3f484f, w * 0.96, 0.16, d * 0.54, 0, 1.9, back)
			for (const side of [-1, 1]) {
				for (let i = 0; i < 6; i++) {
					kit.box(DARK, 0.06, 0.09, d * 0.36, side * w * 0.46, 0.55 + i * 0.2, back)
				}
			}
			for (const x of [-w / 4, w / 4]) {
				chimney(rig, kit, x, 1.9, back - 0.2, 2.5, 0.75, 0.95)
			}
			// The turbine in front, with pipes from the boiler
			kit.rod(0x7f8a8f, 0.72, 0.72, w * 0.42, -w * 0.04, 1.02, d * 0.24, 'x', 14)
			for (const k of [-0.22, -0.02, 0.17]) {
				kit.rod(STEEL, 0.8, 0.8, 0.14, w * k, 1.02, d * 0.24, 'x', 14)
			}
			kit.box(DARK, w * 0.4, 0.45, 0.9, -w * 0.04, 0.2, d * 0.24)
			for (const x of [-0.75, 0.15]) {
				pipe(kit, 0xc4472f, 0.13, [[x, 1.75, back + d * 0.2], [x, 2.15, back + d * 0.3], [x, 2.05, d * 0.2], [x, 1.6, d * 0.24]])
			}
			// Switch cabinet and insulators
			kit.box(0x5f6b70, 1.35, 1.5, 1.5, w * 0.34, 0.2, d * 0.28)
			kit.box(YELLOW, 0.5, 0.5, 0.04, w * 0.34, 0.85, d * 0.28 + 0.76)
			kit.box(DARK, 0.1, 0.32, 0.05, w * 0.34, 0.94, d * 0.28 + 0.77, 0, 0, 0.35)
			for (const z of [-0.5, 0, 0.5]) {
				for (let i = 0; i < 3; i++) {
					kit.tube(0xd8d2c0, 0.13, 0.13, 0.08, w * 0.46, 1.98 + i * 0.13, back + z * 1.5)
				}
				kit.tube(DARK, 0.06, 0.06, 0.5, w * 0.46, 1.98, back + z * 1.5)
			}
			stripes(kit, w * 0.94, 0.26, 0, 0.02, d / 2)
		})
		fan(rig, w * 0.34, 1.7, d * 0.28, 0.6)
		const wheel = rig.solid('flywheel', kit => {
			kit.add(kit.shape('TorusGeometry', 0.86, 0.12, 6, 20), YELLOW, 0, 0, 0, Math.PI / 2)
			kit.rod(DARK, 0.2, 0.2, 0.4, 0, 0, 0, 'x')
			for (let i = 0; i < 3; i++) {
				kit.box(STEEL, 0.1, 1.7, 0.16, 0, -0.85, 0, 0, i * Math.PI / 3)
			}
		}, -w * 0.33, 1.05, d * 0.24)
		wheel.rotation.order = 'YXZ'
		rig.move(({work}) => wheel.rotation.x = work * 6)
		const spark = glow(rig, SPARK, 0.17, w * 0.46, 2.5, back)
		spark.visible = false
		rig.move(({work, pace}) => {
			spark.visible = pace > 0.5 && Math.sin(work * 31) * Math.sin(work * 4.1) > 0.55
			spark.position.z = back + Math.sign(Math.sin(work * 3)) * 0.75
		})
		lamp(rig, w * 0.44, 1.95, back + d * 0.19)
	},
	extractor(rig, w, d) {
		const z = -d * 0.1
		rig.solid('body', kit => {
			kit.box(0x6b5a45, w, 0.5, d, 0, 0, 0)
			kit.box(0x6d7068, w * 0.62, 0.62, d * 0.62, -w * 0.08, 0, z)
			// The hole, and what came out of it
			kit.tube(0x1d1814, 0.9, 0.9, 0.03, -w * 0.08, 0.62, z)
			kit.tube(STEEL, 1.05, 1.15, 0.14, -w * 0.08, 0.56, z)
			for (const [x, pz, r] of [[-w * 0.36, d * 0.34, 0.75], [-w * 0.18, d * 0.4, 0.5], [w * 0.4, -d * 0.36, 0.6]]) {
				kit.add(kit.shape('DodecahedronGeometry', r, 0), 0x8a6d3f, x, 0.5, pz, r * 7)
				kit.add(kit.shape('DodecahedronGeometry', r * 0.6, 0), 0xb08a4c, x + r * 0.7, 0.5, pz + 0.1, r * 4)
			}
			kit.at(-w * 0.08, 0.6, z, 0, () => {
				lattice(kit, 0x4a504d, 0, 0, 0, 1.45, 0.65, 4, 3)
				kit.box(DARK, 1.6, 0.18, 1.6, 0, 4, 0)
				kit.box(YELLOW, 1.64, 0.1, 1.64, 0, 4.18, 0)
				kit.rod(STEEL, 0.34, 0.34, 0.6, 0, 4.55, 0, 'x', 12)
				kit.box(DARK, 0.15, 0.6, 0.5, -0.4, 4.25, 0)
				kit.box(DARK, 0.15, 0.6, 0.5, 0.4, 4.25, 0)
			})
			// Winch house
			kit.box(0x7a6a4e, 1.2, 1.1, 1.5, -w * 0.37, 0.5, -d * 0.3)
			chimney(rig, kit, -w * 0.37, 1.6, -d * 0.33, 1.7, 0.36, 0.8)
			// Conveyor up to the bin
			kit.beam(DARK, 0.09, [0.55, 0.8, d * 0.14], [w * 0.31, 2, d * 0.27])
			kit.box(DARK, 0.1, 1.4, 0.1, w * 0.2, 0.4, d * 0.2)
			for (const side of [-0.55, 0.55]) {
				for (const s of [-0.5, 0.5]) {
					kit.box(DARK, 0.12, 1, 0.12, w * 0.36 + side, 0.4, d * 0.32 + s)
				}
			}
			kit.taper(0x6b6f6a, 0.7, 0.7, 1.5, 1.4, 0.8, w * 0.36, 0.9, d * 0.32)
			kit.taper(0xb08a4c, 1.35, 1.25, 0.5, 0.4, 0.35, w * 0.36, 1.62, d * 0.32)
			stripes(kit, w * 0.5, 0.24, -w * 0.22, 0.12, d / 2)
		})
		const drill = rig.solid('drill', kit => {
			kit.add(kit.shape('ConeGeometry', 0.5, 1.4, 12).clone().rotateX(Math.PI), YELLOW, 0, -0.9, 0)
			for (let i = 0; i < 4; i++) {
				kit.box(DARK, 0.95 - i * 0.2, 0.08, 0.2, 0, -0.45 - i * 0.28, 0, i * 0.9, 0.25)
			}
			kit.tube(STEEL, 0.14, 0.14, 2.5, 0, -0.3, 0)
			kit.box(0xe8eae2, 1.1, 0.24, 0.4, 0, 0.5, 0)
			kit.box(0xe8eae2, 0.4, 0.24, 1.1, 0, 0.5, 0)
		}, -w * 0.08, 2.5, z)
		rig.move(({work}) => {
			drill.rotation.y = work * 5
			drill.position.y = 2.5 + Math.sin(work * 4) * 0.55
		})
		// Ore riding up the conveyor
		const [from, to] = [new THREE.Vector3(0.55, 0.98, d * 0.14), new THREE.Vector3(w * 0.31, 2.18, d * 0.27)]
		const lumps = [0, 1, 2].map(n => {
			const lump = rig.solid('ore', kit => kit.add(kit.shape('DodecahedronGeometry', 0.2, 0), 0xb08a4c, 0, 0, 0))
			lump.position.lerpVectors(from, to, n / 3)
			return lump
		})
		rig.move(({work}) => lumps.forEach((lump, n) => lump.position.lerpVectors(from, to, (work * 0.35 + n / 3) % 1)))
		lamp(rig, w * 0.42, 0.5, -d * 0.02)
	},
	storage(rig, w, d) {
		rig.solid('body', kit => {
			kit.box(0x6d7068, w, 0.3, d, 0, 0, 0)
			const r = Math.min(w, d) * 0.31
			const [x, z] = [-w * 0.13, -d * 0.13]
			const round = (hex, top, bottom, h, y) => kit.add(kit.shape('CylinderGeometry', top, bottom, h, 24), hex, x, y + h / 2, z)
			round(0xb9bcb2, r, r, 3.6, 0.3)
			for (const y of [0.3, 1.45, 2.6]) {
				round(0x8d9088, r + 0.06, r + 0.06, 0.12, y)
			}
			round(YELLOW, r + 0.03, r + 0.03, 0.35, 3.1)
			round(0x9da097, 0.45, r + 0.12, 0.75, 3.9)
			round(DARK, 0.4, 0.45, 0.25, 4.6)
			// Railing and a ladder
			for (let i = 0; i < 12; i++) {
				const a = i / 12 * Math.PI * 2
				kit.box(DARK, 0.05, 0.5, 0.05, x + Math.cos(a) * r, 3.95, z + Math.sin(a) * r)
			}
			kit.add(kit.shape('TorusGeometry', r, 0.035, 4, 24), DARK, x, 4.42, z, 0, Math.PI / 2)
			for (let i = 0; i < 10; i++) {
				kit.box(DARK, 0.5, 0.05, 0.06, x, 0.6 + i * 0.35, z + r + 0.12)
			}
			for (const side of [-0.25, 0.25]) {
				kit.box(DARK, 0.05, 3.9, 0.05, x + side, 0.3, z + r + 0.12)
			}
			// A small tank and pipes
			kit.tube(0x9aa79a, 0.75, 0.75, 2, w * 0.33, 0.3, -d * 0.3)
			kit.tube(0x7d897d, 0.15, 0.75, 0.35, w * 0.33, 2.3, -d * 0.3)
			kit.tube(BRICK, 0.77, 0.77, 0.2, w * 0.33, 1.7, -d * 0.3)
			pipe(kit, STEEL, 0.1, [[w * 0.33, 0.8, -d * 0.3], [w * 0.33, 0.8, d * 0.02], [0.4, 0.8, d * 0.02]])
			// Goods on pallets
			for (const [px, pz, n] of [[w * 0.3, d * 0.16, 2], [w * 0.32, d * 0.37, 1], [w * 0.06, d * 0.38, 2]]) {
				kit.box(WOOD, 1.3, 0.12, 1, px, 0.3, pz)
				for (let i = 0; i < n; i++) {
					crate(kit, i ? 0x6b7a4b : 0xb08a4c, 1.1 - i * 0.15, 0.62, 0.85, px, 0.42 + i * 0.66, pz, i * 0.15)
				}
			}
			for (const px of [-0.42, -0.29, -0.16]) {
				drum(kit, px === -0.29 ? 0x4c5a3a : 0x7a4038, w * px, 0.3, d * 0.42)
			}
			stripes(kit, w * 0.94, 0.22, 0, 0.04, d / 2)
		})
	},
	// A shelter with vehicles parked under it
	pool(rig, w, d, vehicle) {
		rig.solid('body', kit => {
			kit.box(0x6d7068, w, 0.25, d, 0, 0, 0)
			for (const x of [-0.47, 0, 0.47]) {
				kit.box(YELLOW, 0.12, 0.02, d * 0.9, x * w, 0.25, 0)
			}
			for (const x of [-0.46, 0.46]) {
				for (const z of [-0.44, 0.06]) {
					kit.box(DARK, 0.24, 3, 0.24, x * w, 0.2, z * d)
					kit.beam(DARK, 0.05, [x * w, 2.4, z * d], [x * w * 0.8, 3.15, z * d])
				}
			}
			kit.box(0x5a5f58, w * 0.94, 1.5, 0.15, 0, 0.2, -d * 0.46)
			// Corrugated roof
			kit.box(0x5f7a4a, w, 0.14, d * 0.62, 0, 3.2, -d * 0.19)
			for (let i = 0; i <= 13; i++) {
				kit.box(dye(0x5f7a4a, 0.82), 0.14, 0.1, d * 0.62, (i / 13 - 0.5) * (w - 0.2), 3.32, -d * 0.19)
			}
			for (const x of [-0.25, 0, 0.25]) {
				kit.box(YELLOW, 0.32, 0.03, d * 0.45, x * w, 3.42, -d * 0.19)
			}
			// Petrol pump, tyres and a mechanic between the vehicles
			kit.box(0xc4472f, 0.45, 1.1, 0.4, w * 0.44, 0.25, d * 0.36)
			kit.box(GLASS, 0.3, 0.25, 0.42, w * 0.44, 0.95, d * 0.36)
			for (let i = 0; i < 3; i++) {
				kit.tube(TYRE, 0.36, 0.36, 0.2, -w * 0.44, 0.25 + i * 0.22, d * 0.4)
			}
			kit.beam(OLIVE, 0.1, [0, 0.25, d * 0.36], [0, 0.85, d * 0.36])
			soldier(kit, 0, 0.75, d * 0.36, 0.6)
		})
		for (const [type, x, scale] of [['tank', -w * 0.235, 0.74], ['jeep', w * 0.22, 0.92]]) {
			const parked = vehicle(type)
			parked.position.set(x, 0.25, d * 0.06)
			parked.scale.setScalar(scale)
			rig.group.add(parked)
		}
	},
	light(rig, w, d) {
		hall(rig, w, d, 2.6, 0x3f86e8, 1, 3.2)
		return {y: 2.78, z: d * 0.12, size: 4.2}
	},
	heavy(rig, w, d) {
		hall(rig, w, d, 4, 0x7a4f9e, 2, 4.6)
		return {y: 4.18, z: d * 0.12, size: 6}
	},
	aircraft(rig, w, d) {
		hall(rig, w, d, 3, 0x3aa17e, 1, 9)
		return {y: 3.18, z: d * 0.08, size: 4.8}
	}
}
