// Pictures for the buttons, taken from the same models that stand on the map
import {FACTORY, MACHINES, STRUCTURES, VEHICLES} from '../data.js'
import {THREE} from './scene.js'
import {machineModel, model} from './models.js'

const WIDTH = 150
const HEIGHT = 105
let css = null

function draw() {
	const renderer = new THREE.WebGLRenderer({antialias: true, alpha: true, preserveDrawingBuffer: true})
	renderer.setSize(WIDTH, HEIGHT)
	const scene = new THREE.Scene()
	scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a78, 2.4))
	const sun = new THREE.DirectionalLight(0xffffff, 2.6)
	sun.position.set(3, 6, 5)
	scene.add(sun)
	const camera = new THREE.PerspectiveCamera(26, WIDTH / HEIGHT, 0.1, 200)
	const placed = [...Object.keys(VEHICLES), ...Object.keys(STRUCTURES)]
	const things = [
		...[...placed, 'hq'].map(type => [`i-${type}`, model(type, true).group]),
		// The enemy's, for the testing menu
		...placed.map(type => [`foe.i-${type}`, model(type, false).group]),
		...Object.keys(STRUCTURES).map(type => [`neutral.i-${type}`, model(type, false, true).group]),
		...Object.entries(MACHINES).map(([type, {w, h}]) => [`i-${type}`, machineModel(type, w * FACTORY.cell, h * FACTORY.cell)])
	]
	const rules = things.map(([name, group]) => {
		scene.add(group)
		const {center, radius} = new THREE.Box3().setFromObject(group).getBoundingSphere(new THREE.Sphere())
		camera.position.set(0.75, 0.75, 1).normalize().multiplyScalar(radius * 5).add(center)
		camera.lookAt(center)
		camera.zoom = 1
		camera.updateProjectionMatrix()
		camera.updateMatrixWorld()
		// Zoom in until the picture is full
		let reach = 0
		const point = new THREE.Vector3()
		group.traverse(o => {
			for (let i = 0; o.isMesh && i < o.geometry.attributes.position.count; i++) {
				point.fromBufferAttribute(o.geometry.attributes.position, i).applyMatrix4(o.matrixWorld).project(camera)
				reach = Math.max(reach, Math.abs(point.x), Math.abs(point.y))
			}
		})
		camera.zoom = 0.97 / reach
		camera.updateProjectionMatrix()
		renderer.render(scene, camera)
		scene.remove(group)
		return `.wi-icon.${name} { background-image: url(${renderer.domElement.toDataURL()}) }`
	})
	renderer.dispose()
	renderer.forceContextLoss()
	return rules.join('\n')
}

// Drawn once per page. Without them the buttons still have their names
export function iconStyles() {
	try {
		css ??= draw()
	} catch {
		css = ''
	}
	return css
}
