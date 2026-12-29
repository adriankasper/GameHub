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
	pad(g) {
		tube(g, 0xa9a48c, 3, 3.2, 0.2, 0, 0.1, 0)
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
			tube(g, 0xdadcd3, 0.7, 0.9, 3, x, 2.6, 0)
		}
		box(g, 0xf2c230, w * 0.9, 0.3, 0.4, 0, 1.7, d * 0.35)
	},
	extractor(g, w, d) {
		box(g, 0x6b5a45, w, 1.1, d, 0, 0.55, 0)
		tube(g, 0x3b3f3c, 0.5, 1.5, 4.2, 0, 3, 0)
		box(g, 0xb08a4c, w * 0.4, 0.9, d * 0.3, w * 0.25, 1.5, d * 0.3)
	},
	storage(g, w, d) {
		box(g, 0x6d7068, w, 0.4, d, 0, 0.2, 0)
		const r = Math.min(w, d) * 0.42
		tube(g, 0xb9bcb2, r, r, 3.2, 0, 1.9, 0)
		tube(g, 0x8d9088, 0.3, r, 0.8, 0, 3.8, 0)
	},
	light: (g, w, d) => hall(g, w, d, 2.6, 0x3f86e8),
	heavy: (g, w, d) => hall(g, w, d, 4, 0x7a4f9e),
	aircraft: (g, w, d) => hall(g, w, d, 3, 0x3aa17e)
}

function hall(g, w, d, h, colour) {
	box(g, 0x9a9d92, w, h, d, 0, h / 2, 0)
	box(g, colour, w + 0.1, 0.4, d + 0.1, 0, h, 0)
	for (let x = -w / 2 + 1; x < w / 2; x += 2) {
		box(g, 0x6d7068, 0.8, 0.6, d * 0.8, x, h + 0.4, 0)
	}
}

// Returns {group, turret}
export function model(type, mine) {
	const group = new THREE.Group()
	return {group, turret: BUILD[type](group, mine ? MINE : ENEMY) ?? null}
}

export function machineModel(type, w, d) {
	const group = new THREE.Group()
	MACHINE[type](group, w - 0.4, d - 0.4)
	return group
}

// Replaces every material, for wrecks, ghosts and landmarks
export function tint(group, replacement) {
	group.traverse(o => {
		if (o.isMesh) {
			o.material = replacement
		}
	})
	return group
}
