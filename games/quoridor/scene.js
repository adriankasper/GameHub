// The tabletop: board, pawns, walls and highlights
import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'

export {THREE}

export const PITCH = 1.2
export const COLORS = [0x2f6fe0, 0xd9443f]
export const TOP = 0.3
export const cellPos = (r, c) => new THREE.Vector3((c - 4) * PITCH, TOP, (r - 4) * PITCH)
export const wallPos = w => new THREE.Vector3((w.c - 3.5) * PITCH, TOP + 0.3, (w.r - 3.5) * PITCH)

function canvasTexture(size, draw) {
	const canvas = document.createElement('canvas')
	canvas.width = canvas.height = size
	draw(canvas.getContext('2d'), size)
	const texture = new THREE.CanvasTexture(canvas)
	texture.colorSpace = THREE.SRGBColorSpace
	texture.anisotropy = 8
	return texture
}

function wood(base, grain) {
	return canvasTexture(512, (c, s) => {
		c.fillStyle = base
		c.fillRect(0, 0, s, s)
		c.strokeStyle = grain
		for (let i = 0; i < 90; i++) {
			const y = Math.random() * s
			c.globalAlpha = 0.05 + Math.random() * 0.2
			c.lineWidth = 1 + Math.random() * 4
			c.beginPath()
			c.moveTo(0, y)
			c.bezierCurveTo(s * 0.3, y + Math.random() * 24 - 12, s * 0.7, y + Math.random() * 24 - 12, s, y)
			c.stroke()
		}
	})
}

function mesh(geometry, material, x, y, z, parent) {
	const m = new THREE.Mesh(geometry, material)
	m.position.set(x, y, z)
	m.castShadow = true
	m.receiveShadow = true
	parent.add(m)
	return m
}

const box = (parent, material, w, h, d, x, y, z) => mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z, parent)

// A few glowing panels around the table give the varnish something to reflect
function environment(renderer) {
	const room = new THREE.Scene()
	room.background = new THREE.Color(0x554a42)
	for (const [color, x, y, z] of [[0xffffff, 0, 8, 0], [0xffe2b8, 8, 3, 4], [0xbcd4ff, -8, 4, -3]]) {
		const panel = new THREE.Mesh(new THREE.PlaneGeometry(7, 7), new THREE.MeshBasicMaterial({color}))
		panel.position.set(x, y, z)
		panel.lookAt(0, 0, 0)
		room.add(panel)
	}
	const pmrem = new THREE.PMREMGenerator(renderer)
	const texture = pmrem.fromScene(room, 0.05).texture
	pmrem.dispose()
	return texture
}

export function createScene(renderer) {
	const scene = new THREE.Scene()
	scene.background = new THREE.Color(0x1d1a22)
	scene.environment = environment(renderer)
	scene.environmentIntensity = 0.6

	scene.add(new THREE.HemisphereLight(0xfff4e5, 0x40342c, 0.7))
	const sun = new THREE.DirectionalLight(0xffedd0, 2.2)
	sun.position.set(-7, 14, 5)
	sun.castShadow = true
	sun.shadow.mapSize.set(2048, 2048)
	sun.shadow.radius = 4
	sun.shadow.bias = -0.0004
	Object.assign(sun.shadow.camera, {left: -11, right: 11, top: 11, bottom: -11})
	scene.add(sun)

	const varnished = (map, color = 0xffffff) => new THREE.MeshPhysicalMaterial({map, color, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.3})
	const tableWood = wood('#4a3024', '#1f120b')
	tableWood.wrapS = tableWood.wrapT = THREE.RepeatWrapping
	tableWood.repeat.set(20, 20)
	const table = new THREE.MeshStandardMaterial({map: tableWood, roughness: 0.85, envMapIntensity: 0.4})
	const frame = varnished(wood('#7a4a28', '#3b1f0d'))
	const groove = new THREE.MeshStandardMaterial({color: 0x3a2314, roughness: 0.9})
	const tile = varnished(wood('#d9ab6c', '#8a5a2b'))
	// Much darker than the squares, so they stand out
	const wallWood = varnished(wood('#4a1d0e', '#1c0803'))

	// Big enough that its edges never come into view at any allowed camera angle
	box(scene, table, 400, 0.5, 400, 0, -0.55, 0).castShadow = false
	box(scene, frame, 12.6, 0.4, 12.6, 0, -0.1, 0)
	box(scene, groove, 10.95, 0.12, 10.95, 0, 0.14, 0)
	// Raised lip around the playing field
	for (const side of [-1, 1]) {
		box(scene, frame, 11.35, 0.2, 0.2, 0, 0.2, side * 5.575)
		box(scene, frame, 0.2, 0.2, 10.95, side * 5.575, 0.2, 0)
	}
	// Goal edges, in the colour of the player heading there
	for (const [player, side] of [[0, -1], [1, 1]]) {
		const paint = new THREE.MeshStandardMaterial({color: COLORS[player], emissive: COLORS[player], emissiveIntensity: 0.25, roughness: 0.35})
		box(scene, paint, 10.9, 0.08, 0.35, 0, 0.14, side * 5.98)
	}
	for (let r = 0; r < 9; r++) {
		for (let c = 0; c < 9; c++) {
			const p = cellPos(r, c)
			// Starting squares are tinted
			const own = c === 4 && (r === 8 || r === 0)
			box(scene, own ? varnished(tile.map, r === 8 ? 0x9fbcff : 0xffa29c) : tile, 1, 0.12, 1, p.x, TOP - 0.06, p.z)
		}
	}

	const shade = canvasTexture(128, (c, s) => {
		const g = c.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2)
		g.addColorStop(0, '#000a')
		g.addColorStop(1, '#0000')
		c.fillStyle = g
		c.fillRect(0, 0, s, s)
	})

	const pawns = COLORS.map(color => {
		const group = new THREE.Group()
		const paint = new THREE.MeshPhysicalMaterial({color, roughness: 0.25, clearcoat: 1, metalness: 0.15})
		const profile = [[0, 0], [0.38, 0], [0.4, 0.08], [0.3, 0.16], [0.17, 0.5], [0.13, 0.68], [0.24, 0.74], [0.11, 0.8]]
		mesh(new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(...p)), 40), paint, 0, 0, 0, group)
		mesh(new THREE.SphereGeometry(0.23, 32, 20), paint, 0, 0.98, 0, group)
		// Soft contact shadow, standing in for ambient occlusion
		const contact = mesh(new THREE.PlaneGeometry(1.1, 1.1), new THREE.MeshBasicMaterial({map: shade, transparent: true, depthWrite: false}), 0, 0.01, 0, group)
		contact.rotation.x = -Math.PI / 2
		contact.castShadow = false
		scene.add(group)
		return group
	})

	const wallShape = new THREE.BoxGeometry(2.14, 0.6, 0.17)

	function makeWall(material = wallWood) {
		const m = new THREE.Mesh(wallShape, material)
		m.castShadow = m.receiveShadow = true
		scene.add(m)
		return m
	}

	// Unused walls stand in a rack on each player's side of the table
	const racks = [1, -1].map(side => {
		box(scene, frame, 9.4, 0.2, 1.4, 0, -0.2, side * 7.35)
		return Array.from({length: 10}, (_, i) => {
			const wall = makeWall()
			wall.scale.set(0.5, 1, 1)
			wall.rotation.y = Math.PI / 2
			wall.position.set((i - 4.5) * 0.9, 0.2, side * 7.35)
			return wall
		})
	})

	const markers = Array.from({length: 8}, () => {
		const material = new THREE.MeshBasicMaterial({transparent: true, opacity: 0.55, depthWrite: false})
		const marker = new THREE.Mesh(new THREE.CircleGeometry(0.3, 32), material)
		marker.rotation.x = -Math.PI / 2
		scene.add(marker)
		return marker
	})

	const ghost = makeWall(new THREE.MeshStandardMaterial({transparent: true, opacity: 0.6, depthWrite: false}))
	ghost.castShadow = false
	ghost.visible = false

	return {scene, pawns, racks, markers, ghost, makeWall}
}
