// The battlefield itself: ground, trees, fog, light and the camera
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'
import {FACTORY, HQ_X, MAP} from '../data.js'
import {CELLS, DEPTH, FOREST, LAKE, ROAD, WIDTH, cellX, cellZ, clamp} from '../sim/grid.js'
import {buildScenery, heightAt} from './scenery.js'

export {THREE}

const PIXELS = 8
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

// The same speckle everywhere, so redrawing doesn't make the ground flicker
const noise = i => (Math.sin(i * 127.1) * 43758.5453 % 1 + 1) % 1

// Only repaints the cells inside box, the whole map would be too slow while exploring
function paintGround(c, known, box) {
	const c1 = Math.max(0, box.c1 - 2)
	const r1 = Math.max(0, box.r1 - 2)
	const c2 = Math.min(MAP.cols - 1, box.c2 + 2)
	const r2 = Math.min(MAP.rows - 1, box.r2 + 2)
	const each = (visit, spare = 1) => {
		// Neighbours outside the box reach into it
		for (let row = Math.max(0, r1 - spare); row <= Math.min(MAP.rows - 1, r2 + spare); row++) {
			for (let col = Math.max(0, c1 - spare); col <= Math.min(MAP.cols - 1, c2 + spare); col++) {
				visit(row * MAP.cols + col, (col + 0.5) * PIXELS, (row + 0.5) * PIXELS)
			}
		}
	}
	const dots = (type, colour, size) => {
		c.fillStyle = colour
		c.beginPath()
		each((i, x, y) => {
			if (known[i] === type + 1) {
				c.moveTo(x + size, y)
				c.arc(x, y, size, 0, 6.3)
			}
		})
		c.fill()
	}
	c.save()
	c.beginPath()
	c.rect(c1 * PIXELS, r1 * PIXELS, (c2 - c1 + 1) * PIXELS, (r2 - r1 + 1) * PIXELS)
	c.clip()
	c.fillStyle = '#87995a'
	c.fillRect(c1 * PIXELS, r1 * PIXELS, (c2 - c1 + 1) * PIXELS, (r2 - r1 + 1) * PIXELS)
	each((i, x, y) => {
		for (let n = 0; n < 2; n++) {
			c.fillStyle = noise(i * 2 + n) > 0.5 ? '#92a462' : '#7d9053'
			c.fillRect(x + (noise(i + n * 0.3) - 0.5) * PIXELS, y + (noise(i + n * 0.7 + 0.2) - 0.5) * PIXELS, 5, 3)
		}
	})
	dots(FOREST, '#5d7440', PIXELS * 0.85)
	dots(ROAD, '#9c8a66', PIXELS * 0.95)
	dots(ROAD, '#b5a27b', PIXELS * 0.76)
	dots(LAKE, '#c0b083', PIXELS * 1.05)
	dots(LAKE, '#3f7f9f', PIXELS * 0.75)
	c.restore()
}

export function createScene(root, side) {
	const renderer = new THREE.WebGLRenderer({antialias: true})
	renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
	renderer.shadowMap.enabled = true
	renderer.shadowMap.type = THREE.PCFSoftShadowMap
	root.prepend(renderer.domElement)

	const scene = new THREE.Scene()
	scene.background = new THREE.Color(0xa9bcc4)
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
	const canvas = document.createElement('canvas')
	canvas.width = MAP.cols * PIXELS
	canvas.height = MAP.rows * PIXELS
	const paint = canvas.getContext('2d')
	const ground = new THREE.CanvasTexture(canvas)
	ground.colorSpace = THREE.SRGBColorSpace
	ground.anisotropy = 4
	flat(WIDTH, DEPTH, new THREE.MeshLambertMaterial({map: ground}), 0, 0, 0)

	// Both compounds are walled. A player sees the enemy's as a closed block, whatever is inside
	const wall = new THREE.MeshLambertMaterial({color: 0x6d7068})
	const concrete = new THREE.MeshLambertMaterial({color: 0x8d9088})
	const long = FACTORY.cols * FACTORY.cell + 2
	const deep = FACTORY.rows * FACTORY.cell + 2
	const compounds = []
	for (const f of [-1, 1]) {
		const owner = f < 0 ? 0 : 1
		const floor = flat(deep, long, wall, f * FACTORY_X, 0, 0)
		for (const [w, d, x, z] of [[deep + 1, 0.8, 0, long / 2], [deep + 1, 0.8, 0, -long / 2], [0.8, long, deep / 2, 0], [0.8, long, -deep / 2, 0]]) {
			const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, d), wall)
			m.position.set(f * FACTORY_X + x, 1.2, z)
			m.castShadow = true
			scene.add(m)
		}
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

	const PER_CELL = 2
	const MOST_TREES = 24000
	const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 3, 6), new THREE.MeshLambertMaterial({color: 0xffffff}), MOST_TREES)
	trees.castShadow = true
	trees.frustumCulled = false
	trees.count = 0
	scene.add(trees)

	function plantTrees(known) {
		const place = new THREE.Object3D()
		const colour = new THREE.Color()
		let n = 0
		for (let i = 0; i < CELLS; i++) {
			if (known[i] !== FOREST + 1) {
				continue
			}
			for (let t = 0; t < PER_CELL && n < MOST_TREES; t++) {
				const r = noise(i * 3 + t)
				const size = 0.7 + r * 0.45
				place.position.set(cellX(i) + (noise(i + t * 0.37) - 0.5) * 1.9, size * 1.5, cellZ(i) + (noise(i * 2 + t * 0.61) - 0.5) * 1.9)
				place.scale.setScalar(size)
				place.updateMatrix()
				trees.setMatrixAt(n, place.matrix)
				trees.setColorAt(n++, colour.setHSL(0.27 + r * 0.06, 0.38, 0.2 + r * 0.09))
			}
		}
		trees.count = n
		for (const data of [trees.instanceMatrix, trees.instanceColor]) {
			if (data && n) {
				data.addUpdateRange(0, n * data.itemSize)
				data.needsUpdate = true
			}
		}
	}

	const fogCanvas = document.createElement('canvas')
	fogCanvas.width = MAP.cols
	fogCanvas.height = MAP.rows
	const fogTexture = new THREE.CanvasTexture(fogCanvas)
	// Drawn over everything, so trees in the fog get dark too
	const fog = flat(WIDTH, DEPTH, new THREE.MeshBasicMaterial({map: fogTexture, transparent: true, depthTest: false, depthWrite: false, fog: false}), 0, 0.1, 0)
	fog.renderOrder = 5
	fog.receiveShadow = false

	const camera = new THREE.PerspectiveCamera(42, 1, 1, 2600)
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
	}

	function pickGround(x, y) {
		raycaster.setFromCamera(new THREE.Vector2(x / innerWidth * 2 - 1, 1 - y / innerHeight * 2), camera)
		return raycaster.ray.intersectPlane(plane, point) ? {x: point.x, z: point.z} : null
	}

	return {
		scene, camera, renderer, fogCanvas, look, resize, openCompounds,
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
		setTerrain(known, box) {
			paintGround(paint, known, box)
			ground.needsUpdate = true
			plantTrees(known)
		},
		fogChanged: () => fogTexture.needsUpdate = true,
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
			// Seen from the side, the fog may no longer cover what stands in front of it
			fog.material.depthTest = !!fly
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
			renderer.render(scene, camera)
		},
		destroy() {
			scene.traverse(o => {
				o.geometry?.dispose()
				o.material?.map?.dispose()
				o.material?.dispose?.()
			})
			renderer.dispose()
			renderer.forceContextLoss()
		}
	}
}
