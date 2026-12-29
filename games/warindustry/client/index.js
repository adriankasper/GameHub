// Puts the screen together: takes views from the host, sends actions back
import {CELLS} from '../sim/grid.js'
import {MAP, VEHICLES} from '../data.js'
import {FACTORY_VIEW, createScene, facing} from './scene.js'
import {createActors} from './actors.js'
import {createFog} from './fog.js'
import {createInput} from './input.js'
import {createMinimap} from './minimap.js'
import {createUI} from './ui.js'

export function mount(el, {state, players, send, leave, endGame}) {
	const root = document.createElement('div')
	root.className = 'wi-root'
	const css = document.createElement('link')
	css.rel = 'stylesheet'
	css.href = new URL('../ui.css', import.meta.url)
	root.append(css)
	document.body.append(root)

	const {side} = state
	const nameOf = (list, index) => list.find(p => p.id === state.ids[index])?.name ?? 'Nobody'
	const game = {
		view: state,
		selection: new Set(),
		// What the next click does, or null: {type: 'order' | 'place' | 'recon', ...}
		tool: null,
		// Where finished vehicles are deployed
		point: 'base',
		act: action => send({round: game.view.round, ...action})
	}
	const ui = createUI(root, game, {leave, endGame})
	ui.names(nameOf(players, Math.max(0, side)), state.practice ? 'Practice' : nameOf(players, 1 - Math.max(0, side)))

	// Spectators only get the score, there is no battlefield to draw
	if (side < 0) {
		ui.spectate()
		ui.update()
		return {
			update(next) {
				game.view = next
				ui.update()
			},
			destroy: () => root.remove(),
			debug: game
		}
	}

	const world = createScene(root, side)
	const actors = createActors(world, side)
	const fog = createFog(world.fogCanvas)
	const known = new Array(CELLS).fill(0)
	const minimap = createMinimap(ui.map, side, world.fogCanvas, (x, z) => world.goTo(x, z))
	let seenEvents = 0
	let alert = null
	let redraw = true
	let sinceTerrain = 1
	let sinceMap = 1
	let last = performance.now()
	let frame = 0

	Object.assign(game, {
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
			ui.update()
		},
		setPoint(id) {
			game.point = id
			ui.update()
		},
		// A command from a button or a key. Most need a place to be clicked next
		command(name) {
			const units = game.view.units.filter(u => u.owner === side && game.selection.has(u.id))
			if (!units.length || game.view.winner !== null) {
				return
			}
			const ids = units.map(u => u.id)
			if (name === 'stop') {
				game.act({type: 'order', ids, order: 'stop'})
			} else if (name === 'mode') {
				game.act({type: 'mode', ids, silent: !units.every(u => u.silent)})
			} else if (name !== 'bombard' || units.some(u => VEHICLES[u.type].weapon?.shell)) {
				game.setTool({type: 'order', order: name})
			}
		},
		inFactory: () => -facing(side) * world.look.x > MAP.cols * MAP.cell / 2 - 4,
		goHome: () => world.goTo(game.view.hqs[side].x + facing(side) * 14, 0, 80),
		// A little lower, so the build panel doesn't cover the grid
		goFactory: () => world.goTo(-facing(side) * FACTORY_VIEW.x, facing(side) * 9, 72),
		goAlert: () => alert && world.goTo(alert.x, alert.z)
	})
	const input = createInput(root, world, actors, game)

	function receive(next) {
		const rematch = next.round !== game.view.round
		if (rematch) {
			// A rematch is a new map
			known.fill(0)
			fog.reset()
			actors.reset()
			game.selection.clear()
			game.point = 'base'
			game.tool = null
			seenEvents = 0
			alert = null
			redraw = true
		}
		game.view = next
		if (rematch) {
			game.goHome()
		}
		for (const [r, row] of Object.entries(next.terrain)) {
			for (let c = 0; c < MAP.cols; c++) {
				const i = r * MAP.cols + c
				if (known[i] !== +row[c]) {
					known[i] = +row[c]
					redraw = true
				}
			}
		}
		const alive = new Set([...next.units, ...next.sites, ...next.hqs, ...next.me.machines].map(o => o.id))
		game.selection.forEach(id => alive.has(id) || game.selection.delete(id))
		if (game.point !== 'base' && !next.sites.some(s => s.id === game.point && s.side === 'mine' && s.status === 'active')) {
			game.point = 'base'
		}
		if (game.tool?.type === 'recon' && !next.me.ready.some(r => r.type === 'recon') || game.tool?.type === 'order' && !game.selection.size) {
			game.tool = null
		}
		for (const event of next.events) {
			if (event.n <= seenEvents) {
				continue
			}
			seenEvents = event.n
			if (event.type === 'text') {
				ui.toast(event.text, event.tone)
				if (event.x !== undefined) {
					alert = {x: event.x, z: event.z, until: performance.now() + 6000}
				}
			} else {
				actors.play(event)
			}
		}
		fog.look(next)
		actors.sync(next, game.selection)
		ui.update()
	}

	function loop(now) {
		frame = requestAnimationFrame(loop)
		const dt = Math.min(0.1, (now - last) / 1000)
		last = now
		sinceTerrain += dt
		sinceMap += dt
		// Exploring changes the ground all the time, a few redraws a second are enough
		if (redraw && sinceTerrain > 0.3) {
			redraw = false
			sinceTerrain = 0
			world.setTerrain(known)
			minimap.setTerrain(known)
		}
		input.draw(dt)
		actors.draw(dt)
		if (sinceMap > 0.05) {
			fog.draw(known, sinceMap, game.view.winner !== null)
			world.fogChanged()
			minimap.draw(game.view, world.look, alert?.until > now ? alert : null)
			sinceMap = 0
		}
		world.draw(dt)
	}

	addEventListener('resize', world.resize)
	world.resize()
	receive(state)
	frame = requestAnimationFrame(loop)

	return {
		update: receive,
		destroy() {
			cancelAnimationFrame(frame)
			removeEventListener('resize', world.resize)
			input.destroy()
			actors.reset()
			world.destroy()
			root.remove()
		},
		// Handy in the console. Holds nothing the player can't already see
		debug: Object.assign(game, {world, known})
	}
}
