// Puts the screen together: takes views from the host, sends actions back
import {CELLS} from '../sim/grid.js'
import {readRow} from '../sim/land.js'
import {AI, MAP, VEHICLES} from '../data.js'
import {FACTORY_VIEW, createScene, facing} from './scene.js'
import {isCrossing} from './roads.js'
import {createActors} from './actors.js'
import {createBases} from './base.js'
import {createFog} from './fog.js'
import {createInput} from './input.js'
import {createMinimap} from './minimap.js'
import {createSound} from './sound.js'
import {unusual} from './settings.js'
import {createUI} from './ui.js'
import {iconStyles} from './icons.js'

export function mount(el, {state, players, spectators, selfId, send, leave, endGame}) {
	const root = document.createElement('div')
	root.className = 'wi-root'
	const css = document.createElement('link')
	css.rel = 'stylesheet'
	css.href = new URL('../ui.css', import.meta.url)
	const icons = document.createElement('style')
	icons.textContent = iconStyles()
	root.append(css, icons)
	document.body.append(root)

	const {side} = state
	const spectator = side < 0
	// Spectators see the first player on the left, in blue
	const home = Math.max(0, side)
	const names = state.ids.map(id => players.find(p => p.id === id)?.name ?? 'Player')
	// A lone player picks the opponent after the game has opened
	const nameOpponent = ({ids, choosing, ai}) => {
		if (!ids[1]) {
			names[1] = ai ? `${AI[ai].name} AI` : choosing ? '' : 'Practice'
		}
	}
	const game = {
		view: state,
		spectator,
		// Once the match is over the players see and may inspect everything too
		get watching() {
			return spectator || game.view.winner !== null
		},
		names,
		selection: new Set(),
		// What the next click does, or null: {type: 'order' | 'place' | 'flight' | 'rally', ...}
		tool: null,
		// Trucks that leave once it's decided what to build: {site, ids}
		waiting: null,
		// Whether self-destruct was pressed once and waits to be confirmed
		arming: false,
		// Both players' numbers over time, once the match is over
		history: null,
		// Where finished vehicles are deployed
		point: 'base',
		act: action => spectator || send({round: game.view.round, ...action}),
		// Every factory this screen may look into
		factories: () => game.view.factories ? game.view.factories.map((me, side) => ({side, me})) : [{side, me: game.view.me}]
	}
	const ui = createUI(root, game, {leave, endGame})
	const showWatchers = list => ui.watchers(list.map(p => p.id === selfId ? `${p.name} (you)` : p.name))
	showWatchers(spectators)

	const world = createScene(root, side)
	const bases = createBases(world.scene, side)
	const actors = createActors(world, side)
	const sound = createSound(world)
	ui.useSound(sound)
	const fog = createFog()
	const known = new Array(CELLS).fill(0)
	// The same and a little beyond, so the ground doesn't change once it is uncovered
	const land = new Array(CELLS).fill(0)
	const roads = new Map()
	const minimap = createMinimap(ui.map, side, fog.canvas, (x, z) => world.goTo(x, z))
	let seenEvents = 0
	let alert = null
	// Whether the ground still has to be redrawn
	let dirty = true
	let sinceTerrain = 1
	// Which side a spectator jumps to next
	let turn = 1
	let sinceMap = 1
	let armed = {at: 0, timer: 0}
	let last = performance.now()
	let frame = 0

	Object.assign(game, {
		toast: ui.toast,
		select(ids, add) {
			if (!add) {
				game.selection.clear()
			}
			ids.forEach(id => game.selection.add(id))
			game.setTool(null)
			actors.sync(game.view, game.selection)
		},
		setTool(tool) {
			game.tool = tool
			game.arming = false
			ui.update()
		},
		setPoint(id) {
			game.point = id
			ui.update()
		},
		// A command from a button or a key. Most need a place to be clicked next. queue: after their other orders
		command(name, queue = false) {
			const units = game.view.units.filter(u => u.owner === side && game.selection.has(u.id))
			if (!units.length || game.view.winner !== null) {
				return
			}
			const ids = units.map(u => u.id)
			if (name === 'stop') {
				game.act({type: 'order', ids, order: 'stop'})
			} else if (name === 'destruct') {
				// It can't be undone, so it takes a second press. A quick double click could be an accident
				if (!game.arming) {
					game.setTool(null)
					game.arming = true
					clearTimeout(armed.timer)
					armed = {at: performance.now(), timer: setTimeout(() => game.setTool(game.tool), 4000)}
					ui.update()
				} else if (performance.now() - armed.at > 400) {
					game.act({type: 'destruct', ids})
					game.setTool(null)
				}
			} else if (name === 'collect' || name === 'unload') {
				// They find the nearest wreck or workshop themselves
				game.act({type: 'order', ids, order: name, queue})
			} else if (name === 'mode') {
				game.act({type: 'mode', ids, silent: !units.every(u => u.silent)})
			} else if (name !== 'bombard' || units.some(u => VEHICLES[u.type].weapon?.shell)) {
				game.setTool({type: 'order', order: name})
			}
		},
		inFactory: () => -facing(side) * world.look.x > MAP.cols * MAP.cell / 2 - 4,
		goHome() {
			const at = game.watching ? turn = 1 - turn : side
			world.goTo(game.view.hqs[at].x + facing(at) * 14, 0, 80)
		},
		// A little lower, so the build panel doesn't cover the grid
		goFactory() {
			const at = game.watching ? turn = 1 - turn : side
			world.goTo(-facing(at) * FACTORY_VIEW.x, facing(side) * 9, 72)
		},
		toggleFly() {
			if (game.watching) {
				world.toggleFly()
				ui.update()
			}
		},
		goAlert: () => alert && world.goTo(alert.x, alert.z)
	})
	const input = createInput(root, world, actors, game)

	// Where to look when a match begins
	function opening() {
		if (spectator) {
			world.overview()
		} else if (game.view.me.free.length) {
			game.goFactory()
		} else {
			game.goHome()
		}
	}

	function receive(next) {
		const rematch = next.round !== game.view.round
		if (rematch) {
			// A rematch is a new map
			known.fill(0)
			land.fill(0)
			roads.clear()
			fog.reset()
			actors.reset()
			game.selection.clear()
			game.point = 'base'
			game.tool = null
			game.waiting = null
			game.arming = false
			if (world.flying && !spectator) {
				world.toggleFly()
			}
			seenEvents = 0
			alert = null
			dirty = true
		}
		if (game.view.choosing && !next.choosing) {
			// Everyone should know when a match is not a normal one
			unusual(next.settings).forEach(text => ui.toast(text, 'good'))
		}
		game.view = next
		if (next.winner === null) {
			game.history = null
		} else if (next.history) {
			game.history = next.history
		}
		world.openCompounds(game.watching)
		nameOpponent(next)
		ui.names(names[home], names[1 - home])
		if (rematch) {
			opening()
		}
		for (const [r, row] of Object.entries(next.terrain)) {
			readRow(row, (c, type, below) => {
				const i = r * MAP.cols + c
				if (known[i] !== type || land[i] !== below) {
					known[i] = type
					land[i] = below
					dirty = true
				}
			})
		}
		for (const point of next.roads) {
			const key = isCrossing(point) ? `crossing ${point.slice(-2)}` : `${point[0]},${point[1]}`
			dirty ||= !roads.has(key)
			roads.set(key, point)
		}
		const alive = new Set([...next.units, ...next.sites, ...next.hqs, ...game.factories().flatMap(f => f.me.machines)].map(o => o.id))
		game.selection.forEach(id => alive.has(id) || game.selection.delete(id))
		if (game.point !== 'base' && !next.sites.some(s => s.id === game.point && s.side === 'mine' && s.status === 'active')) {
			game.point = 'base'
		}
		if (!game.selection.size || game.watching) {
			game.arming = false
		}
		if (game.tool && game.watching || game.tool?.player !== undefined && !next.testing || game.tool?.type === 'flight' && !next.me?.ready.some(r => r.type === game.tool.vehicle) || game.tool?.type === 'order' && !game.selection.size) {
			game.tool = null
		}
		for (const event of next.events) {
			if (event.n <= seenEvents) {
				continue
			}
			seenEvents = event.n
			if (event.type === 'text') {
				ui.toast(spectator ? `${names[event.who]}: ${event.text}` : event.text, event.tone)
				if (event.x !== undefined) {
					alert = {x: event.x, z: event.z, until: performance.now() + 6000}
				}
			} else {
				actors.play(event)
				sound.play(event)
			}
		}
		fog.look(next)
		actors.sync(next, game.selection)
		sound.update(next, game.factories())
		ui.update()
	}

	function loop(now) {
		frame = requestAnimationFrame(loop)
		const dt = Math.min(0.1, (now - last) / 1000)
		last = now
		sinceTerrain += dt
		sinceMap += dt
		// Exploring changes the ground all the time, a few redraws a second are enough
		if (dirty && sinceTerrain > 0.3) {
			world.setTerrain(known, land, roads)
			dirty = false
			sinceTerrain = 0
			minimap.setTerrain(known)
		}
		input.draw(dt)
		actors.draw(dt)
		world.showThroughTrees(actors.vehicles(), dt)
		bases.draw(dt)
		if (sinceMap > 0.05) {
			if (fog.draw(known, sinceMap, game.view.winner !== null || !!game.view.me?.mods.sight)) {
				world.setFog(fog.cover)
			}
			minimap.draw(game.view, world.look, alert?.until > now ? alert : null)
			sinceMap = 0
		}
		world.draw(dt)
	}

	addEventListener('resize', world.resize)
	world.resize()
	receive(state)
	opening()
	frame = requestAnimationFrame(loop)

	return {
		update(next, seated, watchers) {
			receive(next)
			showWatchers(watchers)
		},
		destroy() {
			cancelAnimationFrame(frame)
			clearTimeout(armed.timer)
			removeEventListener('resize', world.resize)
			input.destroy()
			actors.reset()
			sound.destroy()
			world.destroy()
			root.remove()
		},
		// Handy in the console. Holds nothing the player can't already see
		debug: Object.assign(game, {world, known, sound})
	}
}
