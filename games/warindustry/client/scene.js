// The battlefield itself: ground, trees, fog, light and the camera
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'
import {FACTORY, MAP} from '../data.js'
import {CELLS, DEPTH, FOREST, LAKE, ROAD, WIDTH, cellX, cellZ, clamp} from '../sim/grid.js'

export {THREE}

const PIXELS = 8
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

function paintGround(c, known) {
	c.fillStyle = '#87995a'
	c.fillRect(0, 0, MAP.cols * PIXELS, MAP.rows * PIXELS)
	const each = (type, colour, size) => {
		c.fillStyle = colour
		c.beginPath()
		for (let i = 0; i < CELLS; i++) {
			if (known[i] === type + 1) {
				const x = (i % MAP.cols + 0.5) * PIXELS
				const y = (Math.floor(i / MAP.cols) + 0.5) * PIXELS
				c.moveTo(x + size, y)
				c.arc(x, y, size, 0, 6.3)
			}
		}
		c.fill()
	}
	for (let i = 0; i < CELLS * 2; i++) {
		c.fillStyle = noise(i) > 0.5 ? '#92a462' : '#7d9053'
		c.fillRect(noise(i + 0.3) * MAP.cols * PIXELS, noise(i + 0.7) * MAP.rows * PIXELS, 5, 3)
	}
	each(FOREST, '#5d7440', PIXELS * 0.85)
	each(ROAD, '#9c8a66', PIXELS * 0.95)
	each(ROAD, '#b5a27b', PIXELS * 0.76)
	each(LAKE, '#c0b083', PIXELS * 1.05)
	each(LAKE, '#3f7f9f', PIXELS * 0.75)
}

export function createScene(root, side) {
	const renderer = new THREE.WebGLRenderer({antialias: true})
	renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
	renderer.shadowMap.enabled = true
	renderer.shadowMap.type = THREE.PCFSoftShadowMap
	root.prepend(renderer.domElement)

	const scene = new THREE.Scene()
	scene.background = new THREE.Color(0x20251d)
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
	flat(900, 900, new THREE.MeshLambertMaterial({color: 0x39402f}), 0, -0.3, 0)

	const canvas = document.createElement('canvas')
	canvas.width = MAP.cols * PIXELS
	canvas.height = MAP.rows * PIXELS
	const paint = canvas.getContext('2d')
	const ground = new THREE.CanvasTexture(canvas)
	ground.colorSpace = THREE.SRGBColorSpace
	ground.anisotropy = 4
	flat(WIDTH, DEPTH, new THREE.MeshLambertMaterial({map: ground}), 0, 0, 0)

	// Both compounds are walled. The enemy's looks the same whatever is inside
	const wall = new THREE.MeshLambertMaterial({color: 0x6d7068})
	const concrete = new THREE.MeshLambertMaterial({color: 0x8d9088})
	const long = FACTORY.cols * FACTORY.cell + 2
	const deep = FACTORY.rows * FACTORY.cell + 2
	for (const f of [-1, 1]) {
		const mine = f === -facing(side)
		flat(deep, long, mine ? concrete : wall, f * FACTORY_X, 0, 0)
		for (const [w, d, x, z] of [[deep + 1, 0.8, 0, long / 2], [deep + 1, 0.8, 0, -long / 2], [0.8, long, deep / 2, 0], [0.8, long, -deep / 2, 0]]) {
			const m = new THREE.Mesh(new THREE.BoxGeometry(w, 2.4, d), wall)
			m.position.set(f * FACTORY_X + x, 1.2, z)
			m.castShadow = true
			scene.add(m)
		}
		if (mine) {
			const grid = []
			for (let x = 0; x <= FACTORY.cols; x++) {
				const a = factoryToWorld(side, x, 0)
				const b = factoryToWorld(side, x, FACTORY.rows)
				grid.push(a.x, 0.05, a.z, b.x, 0.05, b.z)
			}
			for (let y = 0; y <= FACTORY.rows; y++) {
				const a = factoryToWorld(side, 0, y)
				const b = factoryToWorld(side, FACTORY.cols, y)
				grid.push(a.x, 0.05, a.z, b.x, 0.05, b.z)
			}
			const lines = new THREE.BufferGeometry()
			lines.setAttribute('position', new THREE.Float32BufferAttribute(grid, 3))
			scene.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({color: 0x6f736b})))
		}
	}

	const PER_CELL = 2
	const trees = new THREE.InstancedMesh(new THREE.ConeGeometry(1, 3, 6), new THREE.MeshLambertMaterial({color: 0xffffff}), CELLS * PER_CELL)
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
			for (let t = 0; t < PER_CELL; t++) {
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
		trees.instanceMatrix.needsUpdate = true
		if (trees.instanceColor) {
			trees.instanceColor.needsUpdate = true
		}
	}

	const fogCanvas = document.createElement('canvas')
	fogCanvas.width = MAP.cols
	fogCanvas.height = MAP.rows
	const fogTexture = new THREE.CanvasTexture(fogCanvas)
	// Drawn over everything, so trees in the fog get dark too
	const fog = flat(WIDTH, DEPTH, new THREE.MeshBasicMaterial({map: fogTexture, transparent: true, depthTest: false, depthWrite: false}), 0, 0.1, 0)
	fog.renderOrder = 5
	fog.receiveShadow = false

	const camera = new THREE.PerspectiveCamera(42, 1, 1, 700)
	const f = facing(side)
	const look = {x: -f * 85, z: 0, distance: 85}
	const goal = {...look}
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
		scene, camera, renderer, fogCanvas, look, resize,
		// Screen position to battlefield position
		pick: pickGround,
		// Battlefield position to screen position
		project(x, z, y = 0) {
			point.set(x, y, z).project(camera)
			return {x: (point.x + 1) / 2 * innerWidth, y: (1 - point.y) / 2 * innerHeight}
		},
		setTerrain(known) {
			paintGround(paint, known)
			ground.needsUpdate = true
			plantTrees(known)
		},
		fogChanged: () => fogTexture.needsUpdate = true,
		// Directions are as seen on the screen
		pan(right, down) {
			goal.x = clamp(goal.x + right * f, -FACTORY_X, FACTORY_X)
			goal.z = clamp(goal.z + down * f, -DEPTH / 2, DEPTH / 2)
		},
		zoom: factor => goal.distance = clamp(goal.distance * factor, 28, 170),
		goTo(x, z, distance) {
			Object.assign(goal, {x: clamp(x, -FACTORY_X, FACTORY_X), z: clamp(z, -DEPTH / 2, DEPTH / 2)})
			goal.distance = distance ?? goal.distance
		},
		draw(dt) {
			const k = 1 - Math.exp(-dt * 14)
			for (const key of ['x', 'z', 'distance']) {
				look[key] += (goal[key] - look[key]) * k
			}
			camera.position.set(look.x, look.distance * Math.sin(PITCH), look.z + f * look.distance * Math.cos(PITCH))
			camera.lookAt(look.x, 0, look.z)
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
