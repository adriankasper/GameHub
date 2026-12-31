// Everything outside the battlefield. Only for looks, no unit ever gets here
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'
import {DEPTH, WIDTH, clamp} from '../sim/grid.js'
import {treeMesh} from './trees.js'

const SIZE = {x: 2000, z: 1800}
// Level ground around the map and the bases next to it
const FLAT = {x: 78, z: 18}

const smooth = t => t * t * (3 - 2 * t)
const hash = (x, z) => ((Math.sin(x * 127.1 + z * 311.7) * 43758.5453) % 1 + 1) % 1

function noise(x, z) {
	const cx = Math.floor(x)
	const cz = Math.floor(z)
	const u = smooth(x - cx)
	const v = smooth(z - cz)
	const near = hash(cx, cz) * (1 - u) + hash(cx + 1, cz) * u
	const far = hash(cx, cz + 1) * (1 - u) + hash(cx + 1, cz + 1) * u
	return near * (1 - v) + far * v
}

// Level at the map, then hills, then mountains
export function heightAt(x, z) {
	const d = Math.hypot(Math.max(0, Math.abs(x) - WIDTH / 2 - FLAT.x), Math.max(0, Math.abs(z) - DEPTH / 2 - FLAT.z))
	const hills = noise(x / 55, z / 55) * 14 * clamp(d / 50, 0, 1)
	const ridge = noise(x / 150 + 7, z / 150 + 3) * 0.7 + noise(x / 60, z / 60 + 9) * 0.3
	return hills + smooth(clamp((d - 40) / 330, 0, 1)) * ridge * 170
}

export function buildScenery(scene) {
	const land = new THREE.PlaneGeometry(SIZE.x, SIZE.z, 125, 112)
	land.rotateX(-Math.PI / 2)
	const {position} = land.attributes
	const colours = []
	const colour = new THREE.Color()
	const [grass, rock, snow] = [0x55633f, 0x77746a, 0xe3e7e6].map(c => new THREE.Color(c))
	for (let i = 0; i < position.count; i++) {
		const x = position.getX(i)
		const z = position.getZ(i)
		const y = heightAt(x, z)
		position.setY(i, y - 0.3)
		const rough = y + noise(x / 20, z / 20) * 22
		colour.copy(grass).lerp(rock, smooth(clamp((rough - 38) / 30, 0, 1))).lerp(snow, smooth(clamp((rough - 98) / 18, 0, 1)))
		colours.push(colour.r, colour.g, colour.b)
	}
	land.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3))
	land.computeVertexNormals()
	const ground = new THREE.Mesh(land, new THREE.MeshLambertMaterial({vertexColors: true, flatShading: true}))
	ground.receiveShadow = true
	scene.add(ground)

	const place = new THREE.Object3D()
	const most = 1800
	const trees = ['conifer', 'leafy'].map(kind => treeMesh(kind, most))
	// Too far away for shadows
	trees.forEach(mesh => mesh.castShadow = false)
	const shade = new THREE.Color(0xc4c8b8)
	let n = 0
	for (let i = 0; n < most && i < 9000; i++) {
		const x = (hash(i, 1) - 0.5) * SIZE.x * 0.75
		const z = (hash(i, 2) - 0.5) * SIZE.z * 0.75
		const y = heightAt(x, z)
		// Groves on the lower slopes
		if (y > 1.5 && y < 42 && noise(x / 45, z / 45) > 0.5) {
			// Leaves grow lower down
			const mesh = trees[y < 16 && hash(i, 4) < 0.45 ? 1 : 0]
			place.position.set(x, y - 0.6, z)
			place.rotation.y = hash(i, 5) * 6
			place.scale.setScalar(1.5 + hash(i, 3) * 1.5)
			place.updateMatrix()
			mesh.setMatrixAt(mesh.count, place.matrix)
			mesh.setColorAt(mesh.count++, shade)
			n++
		}
	}
	scene.add(...trees)
	place.rotation.y = 0

	// A bright line and posts show where the battlefield ends
	const line = new THREE.MeshBasicMaterial({color: 0xf0e2a4})
	const strip = (w, d, x, z) => {
		const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.3, d), line)
		m.position.set(x, 0.1, z)
		scene.add(m)
	}
	const spots = []
	for (const s of [-1, 1]) {
		strip(WIDTH + 3, 1, 0, s * (DEPTH / 2 + 1))
		strip(1, DEPTH + 3, s * (WIDTH / 2 + 1), 0)
		for (let x = -WIDTH / 2; x <= WIDTH / 2; x += 20) {
			spots.push([x, s * (DEPTH / 2 + 1)])
		}
		for (let z = -DEPTH / 2 + 20; z < DEPTH / 2; z += 20) {
			spots.push([s * (WIDTH / 2 + 1), z])
		}
	}
	const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(0.7, 3, 0.7), new THREE.MeshLambertMaterial({color: 0xd9584a}), spots.length)
	place.scale.setScalar(1)
	spots.forEach(([x, z], i) => {
		place.position.set(x, 1.4, z)
		place.updateMatrix()
		posts.setMatrixAt(i, place.matrix)
	})
	posts.castShadow = true
	posts.frustumCulled = false
	scene.add(posts)
}
