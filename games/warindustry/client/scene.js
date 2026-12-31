// The battlefield itself: ground, trees, fog, light and the camera
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'
import {FACTORY, HQ_X, MAP} from '../data.js'
import {CELLS, DEPTH, FOREST, WIDTH, cellX, cellZ, clamp} from '../sim/grid.js'
import {createGround} from './ground.js'
import {createMist} from './mist.js'
import {createRoads} from './roads.js'
import {buildScenery, heightAt} from './scenery.js'
import {createClearings, treeMesh} from './trees.js'

export {THREE}

const FARTHEST = 420
const PITCH = 1.05
// Factories lie just outside the battlefield, where no vehicle can go
const FACTORY_X = WIDTH / 2 + 5 + FACTORY.rows * FACTORY.cell / 2
export const FACTORY_VIEW = {x: FACTORY_X, z: 0}

// Own base is always on the left: the second player looks from the other side
export const facing = side => side === 1 ? -1 : 1

export function factoryToWorld(side, x, y) {
	const f = facing(side)
	return {
		x: -f * (WIDTH / 2 + 5 + y * FACTORY.cell),
		z: f * (x - FACTORY.cols / 2) * FACTORY.cell
	}
}

export function worldToFactory(side, x, z) {
	const f = facing(side)
	return {x: z * f / FACTORY.cell + FACTORY.cols / 2, y: (-x * f - WIDTH / 2 - 5) / FACTORY.cell}
}

// Always the same for a cell, so trees stay where they are when they are planted again
const noise = i => (Math.sin(i * 127.1) * 43758.5453 % 1 + 1) % 1

export function createScene(root, side) {
	const renderer = new THREE.WebGLRenderer({antialias: true})
	renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
	renderer.shadowMap.enabled = true
	renderer.shadowMap.type = THREE.PCFSoftShadowMap
	root.prepend(renderer.domElement)

	const scene = new THREE.Scene()
	// Not a background of the scene, or drawing the marks above the fog would wipe everything else
	renderer.setClearColor(0xa9bcc4)
	scene.fog = new THREE.Fog(0xa9bcc4, 450, 1100)
	buildScenery(scene)
	scene.add(new THREE.HemisphereLight(0xeaf2ff, 0x5a5a40, 1.5))
	const sun = new THREE.DirectionalLight(0xfff0d8, 2.4)
	sun.castShadow = true
	sun.shadow.mapSize.set(2048, 2048)
	sun.shadow.bias = -0.0006
	sun.shadow.normalBias = 0.1
	scene.add(sun, sun.target)

	const flat = (width, depth, material, x, y, z) => {
		const m = new THREE.Mesh(new THREE.PlaneGeometry(width, depth), material)
		m.rotation.x = -Math.PI / 2
		m.position.set(x, y, z)
		m.receiveShadow = true
		scene.add(m)
		return m
	}
	const ground = createGround(scene)
	const roads = createRoads(scene)

	// The factory floors, base.js builds the walls around them. A player never sees what is inside the enemy's
	const wall = new THREE.MeshLambertMaterial({color: 0x6d7068})
	const concrete = new THREE.MeshLambertMaterial({color: 0x8d9088})
	const long = FACTORY.cols * FACTORY.cell + 3
	const deep = FACTORY.rows * FACTORY.cell + 3
	const compounds = []
	for (const f of [-1, 1]) {
		const owner = f < 0 ? 0 : 1
		const floor = flat(deep, long, wall, f * FACTORY_X, 0, 0)
		const points = []
		for (let x = 0; x <= FACTORY.cols; x++) {
			const a = factoryToWorld(owner, x, 0)
			const b = factoryToWorld(owner, x, FACTORY.rows)
			points.push(a.x, 0.05, a.z, b.x, 0.05, b.z)
		}
		for (let y = 0; y <= FACTORY.rows; y++) {
			const a = factoryToWorld(owner, 0, y)
			const b = factoryToWorld(owner, FACTORY.cols, y)
			points.push(a.x, 0.05, a.z, b.x, 0.05, b.z)
		}
		const lines = new THREE.BufferGeometry()
		lines.setAttribute('position', new THREE.Float32BufferAttribute(points, 3))
		const grid = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({color: 0x6f736b}))
		scene.add(grid)
		compounds.push({owner, floor, grid})
	}
	// The enemy's compound opens when the match is over
	function openCompounds(all) {
		for (const {owner, floor, grid} of compounds) {
			grid.visible = all || side === owner
			floor.material = grid.visible ? concrete : wall
		}
	}
	openCompounds(side < 0)

	const MOST_TREES = 24000
	const clearings = createClearings()
	const trees = Object.fromEntries(['conifer', 'leafy', 'bush'].map(kind => [kind, treeMesh(kind, MOST_TREES, clearings.material)]))
	for (const mesh of Object.values(trees)) {
		// After everything solid, which has to show through them
		mesh.renderOrder = 0.5
		scene.add(mesh)
	}

	// Cloudy, so trees of a kind stand together
	const groves = (x, z) => Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) + Math.sin(z * 0.13 + Math.sin(x * 0.05) * 2.4)

	function plantTrees(known) {
		const place = new THREE.Object3D()
		const colour = new THREE.Color()
		for (const mesh of Object.values(trees)) {
			mesh.count = 0
		}
		for (let n = 0; n < CELLS; n++) {
			// From the camera backwards. So only the nearest of several see-through trees is drawn, and they never add up
			const i = f > 0 ? CELLS - 1 - n : n
			if (known[i] !== FOREST + 1) {
				continue
			}
			// One tree in each cell, and something small in some
			for (let t = 0; t < (noise(i * 11) < 0.35 ? 2 : 1); t++) {
				const r = noise(i * 3 + t)
				const [x, z] = [cellX(i) + (noise(i + t * 0.37) - 0.5) * 1.9, cellZ(i) + (noise(i * 2 + t * 0.61) - 0.5) * 1.9]
				const lot = noise(i * 7 + t * 5)
				const mesh = trees[t || lot < 0.12 ? 'bush' : groves(x, z) + (lot - 0.5) * 1.6 > 0.35 ? 'leafy' : 'conifer']
				if (mesh.count === MOST_TREES) {
					continue
				}
				const size = 0.72 + r * 0.45
				place.position.set(x, 0, z)
				place.rotation.set((noise(i + t) - 0.5) * 0.12, noise(i * 5 + t) * 6.3, (noise(i * 4 + t) - 0.5) * 0.12)
				place.scale.set(size, size * (0.9 + noise(i * 6 + t) * 0.25), size)
				place.updateMatrix()
				mesh.setMatrixAt(mesh.count, place.matrix)
				// Some more yellow, some darker
				mesh.setColorAt(mesh.count++, colour.setRGB((mesh === trees.conifer ? 0.72 : 0.82) + r * 0.3, 0.86 + noise(i * 8 + t) * 0.22, 0.78 + r * 0.2))
			}
		}
		for (const {instanceMatrix, instanceColor, count} of Object.values(trees)) {
			for (const data of count ? [instanceMatrix, instanceColor] : []) {
				data.addUpdateRange(0, count * data.itemSize)
				data.needsUpdate = true
			}
		}
	}

	const camera = new THREE.PerspectiveCamera(42, 1, 1, 2600)
	const mist = createMist(renderer, scene, camera)
	const f = facing(side)
	const look = {x: -f * (HQ_X - 14), z: 0, distance: 85}
	const goal = {...look}
	// The spectators' flying camera, or null while looking from above
	let fly = null
	const ahead = new THREE.Vector3()
	const flyAhead = () => ahead.set(Math.sin(fly.yaw) * Math.cos(fly.pitch), Math.sin(fly.pitch), Math.cos(fly.yaw) * Math.cos(fly.pitch))
	const raycaster = new THREE.Raycaster()
	const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0)
	const point = new THREE.Vector3()

	function resize() {
		renderer.setSize(innerWidth, innerHeight)
		camera.aspect = innerWidth / innerHeight
		camera.updateProjectionMatrix()
		mist.resize()
	}

	function pickGround(x, y) {
		raycaster.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), camera)
		return raycaster.ray.intersectPlane(plane, point) ? {x: point.x, z: point.z} : null
	}

	return {
		scene, camera, renderer, look, resize, openCompounds,
		setFog: mist.setCover,
		// Screen position to battlefield position
		pick: pickGround,
		// Battlefield position to screen position
		project(x, z, y = 0) {
			point.set(x, y, z).project(camera)
			if (point.z > 1) {
				// Behind the flying camera
				return {x: -1e5, y: -1e5}
			}
			return {x: (point.x + 1) / 2 * innerWidth, y: (1 - point.y) / 2 * innerHeight}
		},
		// land: like known, but reaching a little further. points: see roadPoints in sim/roadlines.js
		setTerrain(known, land, points) {
			ground.setTerrain(land)
			roads.setPoints(points)
			plantTrees(known)
		},
		// Directions are as seen on the screen
		pan(right, down) {
			goal.x = clamp(goal.x + right * f, -FACTORY_X, FACTORY_X)
			goal.z = clamp(goal.z + down * f, -DEPTH / 2, DEPTH / 2)
		},
		zoom: factor => goal.distance = clamp(goal.distance * factor, 28, FARTHEST),
		// High enough to see both bases, as far as that is possible
		overview: () => Object.assign(goal, {x: 0, z: 0, distance: Math.min(FARTHEST, WIDTH * 1.5 / camera.aspect)}),
		goTo(x, z, distance) {
			if (fly) {
				Object.assign(fly, {x, y: 45, z: z + 60, yaw: Math.PI, pitch: -0.6})
				return
			}
			Object.assign(goal, {x: clamp(x, -FACTORY_X, FACTORY_X), z: clamp(z, -DEPTH / 2, DEPTH / 2)})
			goal.distance = distance ?? Math.min(goal.distance, 130)
		},
		get flying() {
			return !!fly
		},
		toggleFly() {
			if (fly) {
				// Land where the camera was looking
				Object.assign(goal, {x: clamp(look.x, -FACTORY_X, FACTORY_X), z: clamp(look.z, -DEPTH / 2, DEPTH / 2), distance: 110})
				fly = null
			} else {
				// Starts from the current picture, so nothing jumps
				const {x, y, z} = camera.position
				fly = {x, y, z, yaw: f > 0 ? Math.PI : 0, pitch: -PITCH}
			}
		},
		turn(dx, dy) {
			fly.yaw -= dx * 0.004
			fly.pitch = clamp(fly.pitch - dy * 0.004, -1.5, 1.2)
		},
		flyBy(right, up, forward) {
			const {x, y, z} = flyAhead()
			fly.x = clamp(fly.x + x * forward - Math.cos(fly.yaw) * right, -700, 700)
			fly.z = clamp(fly.z + z * forward + Math.sin(fly.yaw) * right, -600, 600)
			fly.y = clamp(fly.y + y * forward + up, heightAt(fly.x, fly.z) + 2, 450)
		},
		// Makes the trees see-through that hide these vehicles: {x, z, r}
		showThroughTrees(vehicles, dt) {
			clearings.open(vehicles.map(({x, z, r}) => {
				// Those towards the camera hide the most
				const [dx, dz] = [camera.position.x - x, camera.position.z - z]
				const shift = 1.3 / Math.max(1, Math.hypot(dx, dz))
				return {x: x + dx * shift, z: z + dz * shift, r}
			}), dt)
		},
		draw(dt) {
			if (fly) {
				flyAhead()
				camera.position.set(fly.x, fly.y, fly.z)
				camera.lookAt(fly.x + ahead.x, fly.y + ahead.y, fly.z + ahead.z)
				// The spot on the ground being watched, for shadows and the minimap
				const reach = ahead.y < -0.1 ? Math.min(180, fly.y / -ahead.y) : 180
				Object.assign(look, {x: fly.x + ahead.x * reach, z: fly.z + ahead.z * reach, distance: 110})
			} else {
				const k = 1 - Math.exp(-dt * 14)
				for (const key of ['x', 'z', 'distance']) {
					look[key] += (goal[key] - look[key]) * k
				}
				camera.position.set(look.x, look.distance * Math.sin(PITCH), look.z + f * look.distance * Math.cos(PITCH))
				camera.lookAt(look.x, 0, look.z)
			}
			// The shadow map only covers what is on the screen
			const size = Math.min(110, look.distance * 0.9)
			Object.assign(sun.shadow.camera, {left: -size, right: size, top: size, bottom: -size, near: 1, far: 260})
			sun.shadow.camera.updateProjectionMatrix()
			sun.position.set(look.x - 45, 100, look.z - 35)
			sun.target.position.set(look.x, 0, look.z)
			ground.draw(dt)
			mist.render(dt)
		},
		destroy() {
			scene.traverse(o => {
				o.geometry?.dispose()
				o.material?.map?.dispose()
				o.material?.dispose?.()
			})
			clearings.destroy()
			mist.destroy()
			ground.destroy()
			renderer.dispose()
			renderer.forceContextLoss()
		}
	}
}
