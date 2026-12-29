// Static airport scenery
import {THREE, box, cyl, ball, label, mat} from './models.js'
import {GATES, COMPUTER, CHECKIN, SCANNER, SEARCH, COLLECT, TRUCK_HOME, SEATS, WALLS} from './layout.js'

export function buildWorld(scene) {
	const flat = (color, w, d, x, z, y = 0.01) => {
		const m = box(scene, color, w, 0.02, d, x, y, z)
		m.castShadow = false
		return m
	}
	const sign = (text, x, y, z, scale) => {
		const s = label(text, scale)
		s.position.set(x, y, z)
		scene.add(s)
	}

	scene.background = new THREE.Color(0x9fd8ff)
	scene.fog = new THREE.Fog(0x9fd8ff, 90, 220)
	scene.add(new THREE.HemisphereLight(0xffffff, 0x7a8c66, 1.6))
	const sun = new THREE.DirectionalLight(0xfff1d6, 2)
	sun.position.set(25, 45, 15)
	sun.castShadow = true
	sun.shadow.mapSize.set(2048, 2048)
	Object.assign(sun.shadow.camera, {left: -50, right: 50, top: 50, bottom: -50, far: 130})
	scene.add(sun)

	// Ground, apron, taxiway and runway
	flat(0x7fbf5f, 400, 400, 0, 0, -0.05)
	flat(0xaab0b8, 82, 47, 0, -17.5, -0.02)
	flat(0x6d737d, 220, 10, 0, -45)
	flat(0x4a4f59, 240, 14, 0, -66)
	for (let x = -110; x < 110; x += 9) {
		flat(0xffffff, 4, 0.5, x, -66, 0.03)
		flat(0xf2c94c, 6, 0.2, x, -45, 0.03)
	}
	flat(0x5c626c, 76, 4, 0, -5)
	for (let x = -36; x <= 36; x += 4) {
		flat(0xffffff, 2, 0.15, x, -5, 0.03)
	}
	for (const gate of GATES) {
		flat(0xf2c94c, 0.2, 30, gate.x, -30, 0.02)
		flat(0xf2c94c, 3, 0.3, gate.x, -15.5, 0.03)
		for (const side of [-8.4, 8.4]) {
			flat(0xeb5757, 0.15, 17, gate.x + side, -21.5, 0.03)
		}
		for (const [at, color] of [[gate.hold, 0x2d9cdb], [gate.fuel, 0xf2994a], [gate.stairs, 0x27ae60]]) {
			const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.25, 32), mat(color))
			ring.rotation.x = -Math.PI / 2
			ring.position.set(at.x, 0.05, at.z)
			scene.add(ring)
		}
		sign(gate.name.toUpperCase(), gate.x, 3.4, 6, 1.1)
		sign('BOARDING', gate.desk.x, 2.1, 7, 0.45)
		box(scene, 0x34495e, 1.2, 1.1, 0.8, gate.desk.x, 0.55, 7)
		box(scene, mat(0x6fd3ff, {emissive: 0x2a6f99}), 0.5, 0.35, 0.05, gate.desk.x, 1.3, 7.3)
	}
	flat(0xf2994a, 5, 7, TRUCK_HOME.x, TRUCK_HOME.z, 0.02)

	// Terminal: open roof so the camera can see in
	flat(0xe9dfcc, 46, 18, 0, 15, 0.02)
	for (let x = -22; x <= 22; x += 2) {
		flat(0xdccfb6, 0.05, 18, x, 15, 0.035)
	}
	for (const w of WALLS) {
		const width = w.x2 - w.x1
		const depth = w.z2 - w.z1
		box(scene, 0xf5f2ea, width, 0.9, depth, w.x1 + width / 2, 0.45, w.z1 + depth / 2)
		box(scene, mat(0x8fd3f4, {transparent: true, opacity: 0.3}), width, 1.2, depth / 3, w.x1 + width / 2, 1.5, w.z1 + depth / 2).castShadow = false
		box(scene, 0x2f80ed, width, 0.12, depth, w.x1 + width / 2, 2.16, w.z1 + depth / 2)
	}

	// Conveyor
	box(scene, 0x8a929e, 17.6, 0.6, 1, 4.2, 0.3, 15)
	box(scene, 0x2b2f36, 17.6, 0.05, 0.8, 4.2, 0.62, 15)
	const rollers = []
	for (let x = -4.4; x < 13; x += 0.6) {
		rollers.push(box(scene, 0x555c66, 0.08, 0.02, 0.8, x, 0.655, 15))
	}

	// X-ray machine
	for (const z of [-0.75, 0.75]) {
		box(scene, 0xdfe6ee, 2.2, 1.7, 0.25, SCANNER.x, 0.85, SCANNER.z + z)
	}
	box(scene, 0xdfe6ee, 2.2, 0.55, 1.75, SCANNER.x, 1.65, SCANNER.z)
	box(scene, 0xf2c94c, 2.22, 0.12, 1.77, SCANNER.x, 1.45, SCANNER.z)
	box(scene, 0x23272e, 1.1, 0.7, 0.12, SCANNER.x, 2.35, SCANNER.z - 0.7)
	box(scene, mat(0x39ff9c, {emissive: 0x1c8a55}), 0.95, 0.55, 0.02, SCANNER.x, 2.35, SCANNER.z - 0.77)
	sign('X-RAY', SCANNER.x, 3.1, SCANNER.z, 0.7)

	// Check-in
	box(scene, 0x2f80ed, 1.6, 1.1, 1.4, CHECKIN.x, 0.55, CHECKIN.z)
	box(scene, 0xffffff, 1.7, 0.08, 1.5, CHECKIN.x, 1.14, CHECKIN.z)
	sign('CHECK-IN', CHECKIN.x, 2.6, CHECKIN.z, 0.8)

	// Operations computer
	box(scene, 0x8b5a2b, 2, 1, 1, COMPUTER.x, 0.5, COMPUTER.z + 1)
	for (const x of [-0.45, 0.45]) {
		box(scene, 0x23272e, 0.8, 0.55, 0.08, COMPUTER.x + x, 1.4, COMPUTER.z + 1.1)
		box(scene, mat(0x6fd3ff, {emissive: 0x2a6f99}), 0.7, 0.45, 0.02, COMPUTER.x + x, 1.4, COMPUTER.z + 1.05)
	}
	sign('OPERATIONS', COMPUTER.x, 2.5, COMPUTER.z + 1, 0.8)

	// Search table and baggage collection
	box(scene, 0xc0392b, 2, 0.9, 1, SEARCH.x, 0.45, SEARCH.z + 1)
	sign('SEARCH TABLE', SEARCH.x, 2.2, SEARCH.z + 1, 0.75)
	flat(0x27ae60, 4.5, 3.4, COLLECT.x - 1, COLLECT.z, 0.04)
	sign('CLEARED BAGS', COLLECT.x - 1, 2.6, COLLECT.z + 1.6, 0.75)

	// Waiting area and plants
	for (const s of SEATS) {
		box(scene, 0x2d9cdb, 0.8, 0.15, 0.55, s.x, 0.45, s.z)
		box(scene, 0x1b6fa8, 0.8, 0.5, 0.12, s.x, 0.75, s.z + 0.28)
	}
	for (const [x, z] of [[-21.5, 7.5], [21.5, 7.5], [-21.5, 22.5], [21.5, 22.5], [9, 22.5]]) {
		cyl(scene, 0xb5651d, 0.4, 0.3, 0.6, x, 0.3, z)
		ball(scene, 0x2e8b57, 0.6, x, 1.1, z)
	}

	// Fence, apron lamps, runway lights and distant buildings
	for (let x = -40; x <= 40; x += 2) {
		if (Math.abs(x) > 23) {
			box(scene, 0x8d99a6, 0.12, 1.4, 0.12, x, 0.7, 6)
		}
	}
	for (const side of [-1, 1]) {
		box(scene, 0x8d99a6, 16, 0.08, 0.08, side * 32, 1.2, 6)
		for (let z = -40; z <= 6; z += 2) {
			box(scene, 0x8d99a6, 0.12, 1.4, 0.12, side * 40, 0.7, z)
		}
		box(scene, 0x8d99a6, 0.08, 0.08, 46, side * 40, 1.2, -17)
		for (const z of [-12, -36]) {
			cyl(scene, 0x666f7a, 0.12, 0.18, 9, side * 36, 4.5, z)
			box(scene, mat(0xfff6c2, {emissive: 0xaa9955}), 1.4, 0.35, 0.5, side * 36, 9, z)
		}
	}
	for (let x = -100; x <= 100; x += 10) {
		for (const z of [-58.5, -73.5]) {
			ball(scene, mat(0xfff3a0, {emissive: 0xffcc00}), 0.2, x, 0.2, z)
		}
	}
	for (let i = 0; i < 14; i++) {
		const h = 4 + (i * 7) % 9
		box(scene, [0xc9d6e3, 0xe8c39e, 0xb8c9a9][i % 3], 10, h, 8, -105 + i * 16, h / 2, -100 - (i % 3) * 8)
	}
	cyl(scene, 0xdfe6ee, 1.6, 2.2, 20, 50, 10, -30)
	cyl(scene, 0x3b6ea5, 3.4, 2.6, 3, 50, 21.5, -30)
	cyl(scene, 0xeb5757, 0.5, 3.6, 1.2, 50, 23.6, -30)

	return rollers
}
