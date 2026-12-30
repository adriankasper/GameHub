// Smoke from machines that are working. One mesh draws every puff, so a big factory costs next to nothing
import {THREE} from './scene.js'

const MOST = 500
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
		puff(x, y, z, size, shade) {
			if (puffs.length < MOST) {
				puffs.push({x, y, z, size, shade, age: 0, turn: Math.random() * 6, drift: 0.7 + Math.random() * 0.6})
			}
		},
		draw(dt) {
			puffs.forEach(p => p.age += dt)
			puffs = puffs.filter(p => p.age < LIFE)
			puffs.forEach((p, i) => {
				const k = p.age / LIFE
				// Single puffs can't fade out, so they shrink away at the end
				place.scale.setScalar(p.size * (0.35 + k) * Math.min(1, (1 - k) * 3))
				place.position.set(p.x + p.drift * p.age, p.y + p.age * 2.2, p.z + p.drift * p.age * 0.3)
				place.rotation.set(p.turn, p.turn + p.age, 0)
				place.updateMatrix()
				mesh.setMatrixAt(i, place.matrix)
				mesh.setColorAt(i, colour.setScalar(p.shade))
			})
			mesh.count = puffs.length
			mesh.instanceMatrix.needsUpdate = true
			if (mesh.instanceColor) {
				mesh.instanceColor.needsUpdate = true
			}
		}
	}
}
