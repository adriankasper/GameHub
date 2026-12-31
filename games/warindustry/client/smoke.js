// Smoke, dust, fire and flying bits. One mesh draws every puff, so a big battle costs next to nothing
import {THREE} from './scene.js'

const MOST = 900
const LIFE = 2.4

export function createSmoke(scene) {
	const mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({transparent: true, opacity: 0.55, depthWrite: false}), MOST)
	mesh.frustumCulled = false
	mesh.count = 0
	mesh.renderOrder = 4
	scene.add(mesh)
	const place = new THREE.Object3D()
	const colour = new THREE.Color()
	let puffs = []

	return {
		// How full it is. Dust can be left out when a lot is going on
		busy: () => puffs.length / MOST,
		// shade: from black to white. tint: a colour instead. speed: [x, y, z] in metres per second. falls: pulled down, for debris
		puff(x, y, z, size, shade, {tint = null, life = LIFE, speed = null, falls = false} = {}) {
			if (puffs.length < MOST) {
				const drift = 0.7 + Math.random() * 0.6
				puffs.push({x, y, z, size, shade, tint, life, falls, speed: speed ?? [drift, 2.2, drift * 0.3], age: 0, turn: Math.random() * 6})
			}
		},
		draw(dt) {
			puffs.forEach(p => p.age += dt)
			puffs = puffs.filter(p => p.age < p.life)
			puffs.forEach((p, i) => {
				const k = p.age / p.life
				const [vx, vy, vz] = p.speed
				// Single puffs can't fade out, so they shrink away at the end
				place.scale.setScalar(p.size * (p.falls ? 1 : 0.35 + k) * Math.min(1, (1 - k) * 3))
				place.position.set(p.x + vx * p.age, Math.max(0.1, p.y + vy * p.age - (p.falls ? 9 * p.age ** 2 : 0)), p.z + vz * p.age)
				place.rotation.set(p.turn, p.turn + p.age, 0)
				place.updateMatrix()
				mesh.setMatrixAt(i, place.matrix)
				mesh.setColorAt(i, p.tint ? colour.set(p.tint) : colour.setScalar(p.shade))
			})
			mesh.count = puffs.length
			mesh.instanceMatrix.needsUpdate = true
			if (mesh.instanceColor) {
				mesh.instanceColor.needsUpdate = true
			}
		}
	}
}
