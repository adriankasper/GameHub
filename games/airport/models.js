import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'

export {THREE}

const materials = new Map()

export function mat(color, extra) {
	const key = color + JSON.stringify(extra ?? {})
	if (!materials.has(key)) {
		materials.set(key, new THREE.MeshStandardMaterial({color, roughness: 0.75, ...extra}))
	}
	return materials.get(key)
}

function mesh(geometry, color, x, y, z, parent) {
	const m = new THREE.Mesh(geometry, typeof color === 'object' ? color : mat(color))
	m.position.set(x, y, z)
	m.castShadow = true
	m.receiveShadow = true
	parent?.add(m)
	return m
}

export const box = (parent, color, w, h, d, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z, parent)
export const cyl = (parent, color, rTop, rBottom, h, x, y, z) => mesh(new THREE.CylinderGeometry(rTop, rBottom, h, 16), color, x, y, z, parent)
export const ball = (parent, color, r, x, y, z) => mesh(new THREE.SphereGeometry(r, 16, 12), color, x, y, z, parent)

function capsule(parent, color, r, length, x, y, z) {
	return mesh(new THREE.CapsuleGeometry(r, length, 6, 16), color, x, y, z, parent)
}

export function label(text, scale = 1) {
	const canvas = document.createElement('canvas')
	canvas.width = 512
	canvas.height = 96
	const c = canvas.getContext('2d')
	c.fillStyle = '#14233bdd'
	c.roundRect(0, 0, 512, 96, 24)
	c.fill()
	c.fillStyle = '#fff'
	c.font = 'bold 48px system-ui, sans-serif'
	c.textAlign = 'center'
	c.textBaseline = 'middle'
	c.fillText(text, 256, 50, 490)
	const sprite = new THREE.Sprite(new THREE.SpriteMaterial({map: new THREE.CanvasTexture(canvas)}))
	sprite.scale.set(3.2 * scale, 0.6 * scale, 1)
	return sprite
}

export function person(shirt, staff) {
	const group = new THREE.Group()
	const skin = [0xf1c7a3, 0xc98e63, 0x8d5a3b][Math.floor(Math.random() * 3)]
	const limb = (x, y, color, length, radius) => {
		const pivot = new THREE.Group()
		pivot.position.set(x, y, 0)
		capsule(pivot, color, radius, length, 0, -length / 2, 0)
		group.add(pivot)
		return pivot
	}
	const legs = [limb(-0.16, 0.62, 0x2d3a55, 0.42, 0.13), limb(0.16, 0.62, 0x2d3a55, 0.42, 0.13)]
	const arms = [limb(-0.45, 1.18, shirt, 0.4, 0.09), limb(0.45, 1.18, shirt, 0.4, 0.09)]
	capsule(group, shirt, 0.32, 0.3, 0, 0.95, 0)
	ball(group, skin, 0.3, 0, 1.6, 0)
	ball(group, 0x222222, 0.045, -0.1, 1.64, 0.27)
	ball(group, 0x222222, 0.045, 0.1, 1.64, 0.27)
	if (staff) {
		cyl(group, 0xd8ff2e, 0.335, 0.345, 0.42, 0, 0.95, 0)
		cyl(group, mat(0xffffff, {emissive: 0x777777}), 0.35, 0.35, 0.07, 0, 0.9, 0)
		ball(group, shirt, 0.31, 0, 1.73, 0).scale.y = 0.6
		box(group, shirt, 0.34, 0.05, 0.26, 0, 1.76, 0.28)
		for (const side of [-1, 1]) {
			ball(group, 0x333333, 0.1, side * 0.3, 1.6, 0)
		}
	} else {
		ball(group, [0x3b2a1a, 0xd9a441, 0x1d1d1d][Math.floor(Math.random() * 3)], 0.31, 0, 1.69, -0.04).scale.y = 0.75
	}
	group.userData = {legs, arms, phase: 0}
	return group
}

export function animate(figure, speed, dt, carrying) {
	const d = figure.userData
	d.phase += dt * speed * 2.6
	const swing = speed > 0.2 ? Math.sin(d.phase) * Math.min(speed / 6, 0.9) : 0
	d.legs[0].rotation.x = swing
	d.legs[1].rotation.x = -swing
	d.arms[0].rotation.x = carrying ? -1.3 : -swing
	d.arms[1].rotation.x = carrying ? -1.3 : swing
}

export function suitcase(id) {
	const group = new THREE.Group()
	const color = [0x8e44ad, 0x16a085, 0xc0392b, 0x2c3e50, 0xe67e22, 0x2980b9][id % 6]
	box(group, color, 0.7, 0.45, 0.45, 0, 0.23, 0)
	box(group, 0x222222, 0.06, 0.47, 0.47, -0.18, 0.23, 0)
	box(group, 0x222222, 0.06, 0.47, 0.47, 0.18, 0.23, 0)
	box(group, 0x222222, 0.26, 0.06, 0.08, 0, 0.51, 0)
	return group
}

function wheel(parent, r, x, z) {
	const tyre = cyl(parent, 0x1c1c1c, r, r, 0.3, x, r, z)
	tyre.rotation.z = Math.PI / 2
	cyl(tyre, 0xcccccc, r * 0.45, r * 0.45, 0.32, 0, 0, 0)
}

// Vehicles face +z
export function fuelTruck() {
	const group = new THREE.Group()
	box(group, 0x333a45, 1.9, 0.3, 4.6, 0, 0.7, 0)
	box(group, 0xf2c200, 2, 1.3, 1.3, 0, 1.5, 1.6)
	box(group, 0x9fd8ff, 1.8, 0.55, 0.1, 0, 1.78, 2.27)
	box(group, 0x9fd8ff, 2.04, 0.5, 0.7, 0, 1.78, 1.6)
	const tank = capsule(group, 0xe8edf2, 0.85, 1.9, 0, 1.65, -0.8)
	tank.rotation.x = Math.PI / 2
	const band = cyl(group, 0xd63031, 0.87, 0.87, 0.4, 0, 1.65, -0.8)
	band.rotation.x = Math.PI / 2
	ball(group, mat(0xff9f1a, {emissive: 0xaa5500}), 0.15, 0, 2.3, 1.6)
	for (const x of [-1, 1]) {
		for (const z of [1.6, -0.6, -1.7]) {
			wheel(group, 0.45, x, z)
		}
	}
	const sign = label('FUEL', 0.6)
	sign.position.set(0, 3, -0.8)
	group.add(sign)
	return group
}

export function trolley() {
	const group = new THREE.Group()
	box(group, 0x2d9cdb, 1.6, 0.18, 2.4, 0, 0.55, 0)
	for (const x of [-0.75, 0.75]) {
		for (const z of [-1.15, 1.15]) {
			box(group, 0x1b6fa8, 0.08, 0.9, 0.08, x, 1.05, z)
		}
		box(group, 0x1b6fa8, 0.08, 0.08, 2.4, x, 1.45, 0)
		wheel(group, 0.28, x, -0.8)
		wheel(group, 0.28, x, 0.8)
	}
	box(group, 0x444444, 0.1, 0.1, 1, 0, 0.5, 1.7)
	box(group, 0x444444, 0.6, 0.1, 0.1, 0, 0.5, 2.2)
	return group
}

// Nose points to +z
export function airplane(color) {
	const group = new THREE.Group()
	const white = mat(0xf7f9fc, {roughness: 0.4})
	const body = cyl(group, white, 1.35, 1.35, 9.5, 0, 2.4, 0)
	body.rotation.x = Math.PI / 2
	ball(group, white, 1.35, 0, 2.4, 4.75).scale.z = 1.5
	const tail = cyl(group, white, 0.35, 1.35, 3.2, 0, 2.4, -6.3)
	tail.rotation.x = Math.PI / 2
	const stripe = cyl(group, color, 1.37, 1.37, 9.5, 0, 2.4, 0)
	stripe.geometry = new THREE.CylinderGeometry(1.37, 1.37, 9.5, 24, 1, true, Math.PI * 0.36, Math.PI * 0.12)
	stripe.rotation.x = Math.PI / 2
	const stripe2 = stripe.clone()
	stripe2.rotation.z = Math.PI * 1.16
	group.add(stripe2)
	box(group, 0x223a5e, 1.5, 0.4, 0.5, 0, 3.1, 5.6)
	for (let z = -3.5; z <= 3.5; z += 0.9) {
		for (const x of [-1.32, 1.32]) {
			box(group, 0x3b6ea5, 0.08, 0.35, 0.35, x, 2.8, z)
		}
	}
	for (const side of [-1, 1]) {
		const wing = box(group, white, 6, 0.2, 2.1, side * 3.8, 2, -0.3)
		wing.rotation.y = side * 0.25
		box(group, color, 0.2, 0.9, 0.9, side * 6.7, 2.4, -1.1)
		const engine = cyl(group, color, 0.55, 0.45, 1.8, side * 3.2, 1.35, 0.4)
		engine.rotation.x = Math.PI / 2
		cyl(engine, 0x222831, 0.42, 0.42, 1.82, 0, 0, 0)
		box(group, white, 2.4, 0.15, 1.1, side * 1.4, 2.7, -6.8)
		box(group, 0x555555, 0.15, 1.2, 0.15, side * 1, 0.8, -0.6)
		wheel(group, 0.38, side * 1, -0.6)
	}
	const fin = box(group, color, 0.25, 2.8, 1.6, 0, 4.4, -6.8)
	fin.rotation.x = -0.35
	box(group, 0x555555, 0.15, 1.2, 0.15, 0, 0.8, 4.2)
	wheel(group, 0.3, 0, 4.2)
	box(group, 0x555f6d, 0.08, 1.4, 0.8, -1.33, 2.4, 4)
	return group
}

export function stairs() {
	const group = new THREE.Group()
	for (let i = 0; i < 8; i++) {
		box(group, 0xdfe4ea, 0.28, 0.12, 1.1, i * 0.27 - 1, 0.35 + i * 0.22, 0)
	}
	for (const z of [-0.6, 0.6]) {
		const rail = box(group, 0xf2994a, 2.7, 0.1, 0.1, -0.05, 2.1, z)
		rail.rotation.z = 0.68
		box(group, 0x555555, 2.4, 0.15, 0.1, 0, 0.3, z)
		wheel(group, 0.2, -0.9, z)
		wheel(group, 0.2, 0.9, z)
	}
	return group
}
