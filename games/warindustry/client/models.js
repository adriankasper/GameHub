// Simple shapes for everything on the map. Vehicles face +z
import {THREE} from './scene.js'

export const MINE = 0x3f86e8
export const ENEMY = 0xd9443f

const materials = new Map()
const shapes = new Map()

// Shared, because an army is made of the same few pieces
function material(colour) {
	if (!materials.has(colour)) {
		materials.set(colour, new THREE.MeshLambertMaterial({color: colour}))
	}
	return materials.get(colour)
}

function shape(type, args) {
	const key = type + args
	if (!shapes.has(key)) {
		shapes.set(key, new THREE[type](...args))
	}
	return shapes.get(key)
}

function part(parent, geometry, colour, x, y, z) {
	const m = new THREE.Mesh(geometry, material(colour))
	m.position.set(x, y, z)
	m.castShadow = true
	m.receiveShadow = true
	parent.add(m)
	return m
}

// Many pieces as one shape: [geometry, x, y, z, turn]. Drawing each sandbag on its own would be slow
function merged(name, list) {
	if (!shapes.has(name)) {
		const points = []
		const normals = []
		for (const [geometry, x, y, z, turn] of list()) {
			const piece = geometry.toNonIndexed().rotateY(turn).translate(x, y, z)
			points.push(...piece.attributes.position.array)
			normals.push(...piece.attributes.normal.array)
			piece.dispose()
		}
		const whole = new THREE.BufferGeometry()
		whole.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
		whole.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
		shapes.set(name, whole)
	}
	return shapes.get(name)
}

// Two curved walls towards both bases, with a way in from the other sides. Every second row is shifted like bricks
function sandbags(even) {
	const bag = new THREE.CapsuleGeometry(0.27, 0.5, 3, 8).rotateX(Math.PI / 2).scale(1.15, 0.85, 1)
	const list = []
	for (const middle of [0, Math.PI]) {
		for (let row = 0; row < 3; row++) {
			const bags = 9 - row
			for (let i = 0; i < bags; i++) {
				if ((i + row) % 2 === (even ? 0 : 1)) {
					const angle = middle + (i - (bags - 1) / 2) * 0.27
					const r = 3.15 - row * 0.06
					list.push([bag, Math.cos(angle) * r, 0.24 + row * 0.4, Math.sin(angle) * r, -angle])
				}
			}
		}
	}
	return list
}

function crate(parent, colour, w, h, d, x, y, z, turn) {
	const g = new THREE.Group()
	g.position.set(x, y, z)
	g.rotation.y = turn
	parent.add(g)
	box(g, colour, w, h, d, 0, h / 2, 0)
	// Lid and straps
	box(g, 0x3c4430, w + 0.08, 0.1, d + 0.08, 0, h * 0.78, 0)
	for (const side of [-0.3, 0.3]) {
		box(g, 0x2e3327, 0.1, h + 0.04, d + 0.06, side * w, h / 2, 0)
	}
}

const box = (parent, colour, w, h, d, x, y, z) => part(parent, shape('BoxGeometry', [w, h, d]), colour, x, y, z)
const tube = (parent, colour, top, bottom, h, x, y, z) => part(parent, shape('CylinderGeometry', [top, bottom, h, 14]), colour, x, y, z)

function barrel(parent, colour, r, length, y, z) {
	tube(parent, colour, r, r, length, 0, y, z + length / 2).rotation.x = Math.PI / 2
}

function wheels(parent, width, spots) {
	for (const z of spots) {
		for (const side of [-1, 1]) {
			tube(parent, 0x1f2020, 0.45, 0.45, 0.35, side * width, 0.45, z).rotation.z = Math.PI / 2
		}
	}
}

// Lamps glow, so they are easy to see from above
export const LAMPS = Object.fromEntries(Object.entries({working: 0x5dff7a, waiting: 0xffd23d, stopped: 0xff4b3e, idle: 0x3a3f3b})
	.map(([state, color]) => [state, new THREE.MeshBasicMaterial({color})]))

function lamp(g, x, y, z) {
	tube(g, 0x33383a, 0.12, 0.12, 0.8, x, y + 0.4, z)
	g.userData.lamp = part(g, shape('SphereGeometry', [0.42, 10, 8]), 0, x, y + 1, z)
	g.userData.lamp.material = LAMPS.idle
}

// Parts that turn (radians per second) or go up and down (metres) while a machine is working
const spins = (g, object, speed) => g.userData.spins.push({object, speed})
const pumps = (g, object, height) => g.userData.pumps.push({object, height, y: object.position.y})

function fan(g, x, y, z, r) {
	tube(g, 0x3b403f, r, r, 0.3, x, y, z)
	const blades = new THREE.Group()
	blades.position.set(x, y + 0.25, z)
	box(blades, 0xe8eae2, r * 1.8, 0.1, r * 0.4, 0, 0, 0)
	box(blades, 0xe8eae2, r * 0.4, 0.1, r * 1.8, 0, 0, 0)
	g.add(blades)
	spins(g, blades, 7)
}

// Where smoke comes out, and how dark it is
function chimney(g, x, y, z, h, r, shade) {
	tube(g, 0x6b6f6a, r * 0.8, r, h, x, y + h / 2, z)
	tube(g, 0xb5533c, r * 0.95, r * 0.95, h * 0.18, x, y + h * 0.85, z)
	g.userData.smoke.push({x, y: y + h, z, size: r * 1.7, shade})
}

function gun(parent, y, z = 0) {
	const turret = new THREE.Group()
	turret.position.set(0, y, z)
	parent.add(turret)
	return turret
}

const BUILD = {
	jeep(g, colour) {
		wheels(g, 0.85, [-0.95, 0.95])
		box(g, colour, 1.5, 0.55, 3, 0, 0.8, 0)
		box(g, 0x2b3032, 1.35, 0.5, 1.1, 0, 1.3, -0.1)
		const turret = gun(g, 1.7, -0.2)
		box(turret, 0x33383a, 0.4, 0.3, 0.5, 0, 0, 0)
		barrel(turret, 0x1c1f20, 0.09, 1.3, 0.05, 0.1)
		return turret
	},
	truck(g, colour) {
		wheels(g, 0.95, [-1.4, -0.3, 1.4])
		box(g, colour, 1.8, 1.4, 1.1, 0, 1.3, 1.3)
		box(g, 0x4b4f45, 1.9, 0.3, 2.7, 0, 0.8, -0.6)
		box(g, 0xb08a4c, 1.6, 1.1, 1.1, 0, 1.5, -0.1)
		box(g, 0x9a7740, 1.6, 0.9, 1.1, 0, 1.4, -1.3)
	},
	tank(g, colour) {
		for (const side of [-1, 1]) {
			box(g, 0x2a2c2b, 0.7, 0.9, 4, side * 1.15, 0.5, 0)
		}
		box(g, colour, 2, 0.8, 3.7, 0, 0.95, 0)
		const turret = gun(g, 1.7)
		box(turret, colour, 1.7, 0.75, 1.9, 0, 0, -0.1)
		barrel(turret, 0x2e3231, 0.17, 2.5, 0.05, 0.8)
		return turret
	},
	artillery(g, colour) {
		for (const side of [-1, 1]) {
			box(g, 0x2a2c2b, 0.6, 0.8, 3.8, side * 1.1, 0.45, 0)
		}
		box(g, colour, 1.9, 0.6, 3.5, 0, 0.9, 0)
		box(g, 0x4b4f45, 1.5, 0.9, 1.2, 0, 1.5, -0.7)
		const arm = new THREE.Group()
		arm.position.set(0, 1.7, -0.5)
		arm.rotation.x = -0.6
		g.add(arm)
		barrel(arm, 0x2e3231, 0.22, 4.4, 0, 0)
	},
	recon(g, colour) {
		box(g, colour, 0.8, 0.7, 4.6, 0, 0, 0)
		box(g, colour, 7.5, 0.15, 1.2, 0, 0.35, 0.5)
		box(g, colour, 2.4, 0.12, 0.7, 0, 0.2, -2)
		box(g, colour, 0.12, 1, 0.8, 0, 0.6, -2)
		box(g, 0x1c1f20, 1.8, 0.1, 0.12, 0, 0, 2.4)
	},
	bomber(g, colour) {
		box(g, 0x4c5358, 1.2, 1.1, 6.6, 0, 0, 0)
		box(g, colour, 11, 0.2, 1.9, 0, 0.35, 0.6)
		box(g, colour, 4, 0.15, 0.9, 0, 0.3, -2.9)
		box(g, colour, 0.15, 1.5, 1.1, 0, 0.9, -2.9)
		for (const x of [-2.6, 2.6]) {
			tube(g, 0x2e3231, 0.45, 0.45, 1.8, x, 0.3, 1.3).rotation.x = Math.PI / 2
			box(g, 0x1c1f20, 1.9, 0.1, 0.1, x, 0.3, 2.3)
		}
	},
	// Marks a rally point
	flag(g, colour) {
		tube(g, 0x55594f, 0.7, 0.9, 0.3, 0, 0.15, 0)
		tube(g, 0xe8eae2, 0.13, 0.13, 6, 0, 3, 0)
		box(g, colour, 2.8, 1.6, 0.12, 1.45, 5.1, 0)
	},
	hq(g, colour) {
		box(g, 0x777b72, 11, 0.6, 11, 0, 0.3, 0)
		box(g, 0x9a9d92, 7.5, 3.4, 7.5, 0, 2.2, 0)
		box(g, colour, 7.8, 0.5, 7.8, 0, 4.1, 0)
		box(g, 0x85897f, 3.8, 2, 3.8, -1, 5.3, -1)
		tube(g, 0x55594f, 0.12, 0.12, 6, 2.5, 7, 2.5)
		box(g, colour, 2.2, 1.2, 0.1, 3.6, 9.2, 2.5)
		const turret = gun(g, 4.9, 0)
		tube(turret, 0x55594f, 1, 1.1, 0.8, 1.6, 0, 0)
		barrel(turret, 0x2e3231, 0.16, 2.2, 0.2, 0.5)
		return turret
	},
	turret(g, colour) {
		tube(g, 0x8a8d82, 2.6, 3, 1.4, 0, 0.7, 0)
		const turret = gun(g, 1.9)
		box(turret, colour, 2, 1, 2.2, 0, 0, 0)
		for (const side of [-0.45, 0.45]) {
			const pipe = new THREE.Group()
			pipe.position.x = side
			turret.add(pipe)
			barrel(pipe, 0x2e3231, 0.15, 2.4, 0.1, 0.8)
		}
		return turret
	},
	radio(g, colour) {
		box(g, 0x8a8d82, 4.4, 1.6, 3.2, 0, 0.8, 0)
		box(g, colour, 4.6, 0.3, 3.4, 0, 1.7, 0)
		tube(g, 0xb9bcb2, 0.12, 0.4, 8, 0, 5.5, 0)
		const dish = tube(g, 0xe2e4dc, 1.3, 0.2, 0.6, 0, 7.6, 0.6)
		dish.rotation.x = 1.1
	},
	depot(g, colour) {
		box(g, 0x777b72, 5.6, 0.3, 5.6, 0, 0.15, 0)
		box(g, 0x9a9d92, 5, 2.2, 3.4, 0, 1.3, -0.9)
		box(g, colour, 5.3, 0.4, 3.7, 0, 2.6, -0.9)
		box(g, 0x2b3032, 2.6, 1.6, 0.1, 0, 1, 0.85)
	},
	// An abandoned defence, waiting for someone to build here
	pad(g) {
		tube(g, 0x8f8460, 3.5, 3.7, 0.12, 0, 0.06, 0)
		part(g, merged('sandbags', () => sandbags(true)), 0xc9b483, 0, 0, 0)
		part(g, merged('sandbags2', () => sandbags(false)), 0xb39d6c, 0, 0, 0)
		crate(g, 0x5f6b43, 1.5, 0.8, 0.9, -1, 0.1, -0.9, 0.25)
		crate(g, 0x6b7a4b, 1.1, 0.65, 0.75, -0.95, 0.9, -0.85, -0.15)
		crate(g, 0x5f6b43, 1.2, 0.7, 0.8, 1.2, 0.1, 0.9, 1.2)
		crate(g, 0x9a7740, 0.8, 0.5, 0.5, -0.6, 0.1, 1.2, -0.5)
		tube(g, 0x4c5a3a, 0.32, 0.32, 0.9, 1.35, 0.55, -0.9)
		tube(g, 0x7a4038, 0.32, 0.32, 0.9, 0.65, 0.55, -1.35)
	},
	works(g, colour) {
		tube(g, 0xa9a48c, 3, 3.2, 0.2, 0, 0.1, 0)
		for (const [x, z] of [[-1.6, -1.6], [1.6, -1.6], [-1.6, 1.6], [1.6, 1.6]]) {
			box(g, 0xd5a63a, 0.2, 3, 0.2, x, 1.5, z)
		}
		box(g, colour, 3.4, 0.2, 3.4, 0, 1.6, 0)
		box(g, 0xb08a4c, 1.2, 1, 1.2, 0, 0.7, 0)
	}
}

// Machines are drawn on a footprint of w by d metres
const MACHINE = {
	generator(g, w, d) {
		box(g, 0x4f5a63, w, 1.6, d, 0, 0.8, 0)
		for (const x of [-w / 4, w / 4]) {
			chimney(g, x, 1.6, -d * 0.18, 2.6, 0.8, 0.95)
		}
		fan(g, 0, 1.75, d * 0.25, 1)
		box(g, 0xf2c230, w * 0.9, 0.3, 0.3, 0, 1.7, d * 0.46)
		lamp(g, w * 0.4, 1.6, d * 0.2)
	},
	extractor(g, w, d) {
		box(g, 0x6b5a45, w, 1.1, d, 0, 0.55, 0)
		for (const x of [-1.1, 1.1]) {
			box(g, 0x3b3f3c, 0.35, 3.6, 0.35, x, 2.6, 0)
		}
		box(g, 0x3b3f3c, 2.9, 0.4, 0.6, 0, 4.4, 0)
		const drill = new THREE.Group()
		drill.position.set(0, 2.6, 0)
		tube(drill, 0xd5a63a, 0.55, 0.1, 2.6, 0, 0, 0)
		box(drill, 0xe8eae2, 2, 0.25, 0.5, 0, 1, 0)
		box(drill, 0xe8eae2, 0.5, 0.25, 2, 0, 1, 0)
		g.add(drill)
		spins(g, drill, 5)
		pumps(g, drill, 0.6)
		box(g, 0xb08a4c, w * 0.35, 0.9, d * 0.28, w * 0.28, 1.5, d * 0.32)
		chimney(g, -w * 0.33, 1.1, -d * 0.33, 1.8, 0.4, 0.8)
		lamp(g, -w * 0.36, 1.1, d * 0.36)
	},
	storage(g, w, d) {
		box(g, 0x6d7068, w, 0.4, d, 0, 0.2, 0)
		const r = Math.min(w, d) * 0.42
		tube(g, 0xb9bcb2, r, r, 3.2, 0, 1.9, 0)
		tube(g, 0x8d9088, 0.3, r, 0.8, 0, 3.8, 0)
	},
	// A shelter with vehicles parked under it
	pool(g, w, d) {
		box(g, 0x6d7068, w, 0.3, d, 0, 0.15, 0)
		for (const x of [-w * 0.24, w * 0.24]) {
			box(g, 0x4a5a3c, w * 0.3, 0.8, d * 0.62, x, 0.8, d * 0.1)
			box(g, 0x2b3032, w * 0.24, 0.6, d * 0.24, x, 1.4, 0)
			box(g, 0xf2c230, w * 0.3, 0.04, 0.2, x, 0.32, d * 0.46)
		}
		for (const [x, z] of [[-1, -1], [1, -1], [-1, 0.1], [1, 0.1]]) {
			box(g, 0x3b3f3c, 0.3, 3, 0.3, x * w * 0.45, 1.7, z * d * 0.44)
		}
		box(g, 0x5f7a4a, w, 0.3, d * 0.6, 0, 3.3, -d * 0.2)
		for (const x of [-0.25, 0, 0.25]) {
			box(g, 0xf2c230, 0.35, 0.05, d * 0.45, x * w, 3.48, -d * 0.2)
		}
	},
	light(g, w, d) {
		hall(g, w, d, 2.6, 0x3f86e8, 1)
		logo(g, 'light', 2.85, d * 0.12, 4.2)
	},
	heavy(g, w, d) {
		hall(g, w, d, 4, 0x7a4f9e, 2)
		logo(g, 'heavy', 4.25, d * 0.12, 6)
	},
	aircraft(g, w, d) {
		hall(g, w, d, 3, 0x3aa17e, 1)
		logo(g, 'aircraft', 3.25, d * 0.08, 4.8)
	}
}

function hall(g, w, d, h, colour, chimneys) {
	box(g, 0x9a9d92, w, h, d, 0, h / 2, 0)
	box(g, colour, w + 0.1, 0.4, d + 0.1, 0, h, 0)
	for (let n = 0; n < chimneys; n++) {
		chimney(g, -w / 2 + 1 + n * 1.7, h, -d / 2 + 1, 2.4, 0.6, 0.5)
	}
	fan(g, w / 2 - 1.2, h + 0.3, -d / 2 + 1.2, 0.85)
	lamp(g, w / 2 - 0.6, h + 0.2, d / 2 - 0.6)
}

// Flat signs painted on the roofs, one unit wide: outlines, then circles as [x, y, radius]
const LOGOS = {
	light: {
		outlines: [[[-0.5, -0.12], [0.5, -0.12], [0.5, 0.06], [0.24, 0.1], [0.1, 0.28], [-0.24, 0.28], [-0.32, 0.08], [-0.5, 0.06]]],
		circles: [[-0.27, -0.15, 0.13], [0.27, -0.15, 0.13]]
	},
	heavy: {
		outlines: [
			[[-0.42, -0.25], [0.3, -0.25], [0.42, -0.12], [0.36, 0], [-0.46, 0], [-0.5, -0.12]],
			[[-0.24, 0.03], [0.16, 0.03], [0.12, 0.22], [-0.18, 0.22]],
			[[0.15, 0.1], [0.5, 0.1], [0.5, 0.17], [0.13, 0.17]]
		],
		circles: []
	},
	aircraft: {
		outlines: [[
			[0, 0.5], [0.07, 0.38], [0.07, 0.16], [0.5, -0.06], [0.5, -0.17], [0.07, -0.06], [0.05, -0.32], [0.18, -0.42], [0.18, -0.5],
			[0, -0.45], [-0.18, -0.5], [-0.18, -0.42], [-0.05, -0.32], [-0.07, -0.06], [-0.5, -0.17], [-0.5, -0.06], [-0.07, 0.16], [-0.07, 0.38]
		]],
		circles: []
	}
}

function logo(g, type, y, z, size) {
	if (!shapes.has(`logo ${type}`)) {
		const {outlines, circles} = LOGOS[type]
		shapes.set(`logo ${type}`, new THREE.ShapeGeometry([
			...outlines.map(points => new THREE.Shape(points.map(p => new THREE.Vector2(...p)))),
			...circles.map(([x, y, r]) => new THREE.Shape().absarc(x, y, r, 0, Math.PI * 2))
		]))
	}
	const sign = part(g, shapes.get(`logo ${type}`), 0xf4f6ee, 0, y, z)
	sign.castShadow = false
	sign.rotation.x = -Math.PI / 2
	sign.scale.setScalar(size)
	g.userData.logo = sign
}

// Returns {group, turret}
export function model(type, mine) {
	const group = new THREE.Group()
	return {group, turret: BUILD[type](group, mine ? MINE : ENEMY) ?? null}
}

// userData tells what moves, smokes and glows while it works.
// flipped: seen from the other side, so the logo has to be turned around
export function machineModel(type, w, d, flipped = false) {
	const group = new THREE.Group()
	Object.assign(group.userData, {spins: [], pumps: [], smoke: [], lamp: null})
	MACHINE[type](group, w - 0.4, d - 0.4)
	if (flipped && group.userData.logo) {
		group.userData.logo.rotation.z = Math.PI
	}
	return group
}

// How big vehicles are on a roof
const ON_ROOF = {jeep: 1.5, truck: 1.3, tank: 1.2, artillery: 1.1, recon: 0.95, bomber: 0.75}
// Finished a little early, so the whole vehicle can be seen before it leaves
const COMPLETE = 0.94

// The vehicle a factory of w by d metres is making. show(progress) lowers its parts into place one after the other
export function assembly(type, mine, w, d) {
	const group = new THREE.Group()
	const flies = type === 'recon' || type === 'bomber'
	// Vehicles point along the longer side of the roof, planes have their wings there
	group.rotation.y = w >= d !== flies ? Math.PI / 2 : 0
	const [across, along] = flies ? [9, 5.2] : [3.8, 5.6]
	box(group, 0xf2c230, across, 0.1, along, 0, 0.05, 0)
	box(group, 0x33383a, across - 0.3, 0.1, along - 0.3, 0, 0.1, 0)
	const vehicle = model(type, mine).group
	vehicle.scale.setScalar(ON_ROOF[type])
	vehicle.position.y = flies ? 0.7 : 0.15
	group.add(vehicle)
	const pieces = []
	vehicle.traverse(o => o.isMesh && pieces.push({mesh: o, y: o.position.y}))
	return {
		group,
		show(progress) {
			pieces.forEach(({mesh, y}, i) => {
				const k = Math.min(1, progress / COMPLETE * pieces.length - i)
				mesh.visible = k > 0
				if (mesh.visible) {
					mesh.position.y = y + (1 - k) ** 2 * 3
					mesh.scale.setScalar(Math.min(1, 0.2 + k * 5))
				}
			})
		}
	}
}

// A burnt out vehicle as a single shape, because after a long fight there are many of them
export function wreckModel(type, paint) {
	const name = `wreck ${type}`
	if (!shapes.has(name)) {
		const {group} = model(type, true)
		group.updateMatrixWorld(true)
		const points = []
		const normals = []
		group.traverse(o => {
			if (o.isMesh) {
				const piece = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld)
				for (const n of piece.attributes.position.array) {
					points.push(n)
				}
				for (const n of piece.attributes.normal.array) {
					normals.push(n)
				}
				piece.dispose()
			}
		})
		const whole = new THREE.BufferGeometry()
		whole.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
		whole.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3))
		shapes.set(name, whole)
	}
	const mesh = new THREE.Mesh(shapes.get(name), paint)
	mesh.castShadow = true
	mesh.receiveShadow = true
	const group = new THREE.Group()
	group.add(mesh)
	return {group, turret: null}
}

const shades = new Map()

// The same material in the shadow of trees. dark: from 0 to 1. Kept, because all vehicles share them
function shaded(material, dark) {
	const key = `${material.uuid} ${dark}`
	if (!shades.has(key)) {
		const copy = material.clone()
		// Blue lasts longest, like in real shade
		copy.color.multiply(new THREE.Color(1 - 0.78 * dark, 1 - 0.73 * dark, 1 - 0.7 * dark))
		shades.set(key, copy)
	}
	return shades.get(key)
}

export function shade(group, dark) {
	group.traverse(o => {
		if (o.isMesh) {
			o.userData.lit ??= o.material
			o.material = dark ? shaded(o.userData.lit, dark) : o.userData.lit
		}
	})
}

// Replaces every material, for ghosts and landmarks
export function tint(group, replacement) {
	group.traverse(o => {
		if (o.isMesh) {
			o.material = replacement
		}
	})
	return group
}
