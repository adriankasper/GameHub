// The menu of the testing mode. It shows both players and lets either of them change everything
import {MODS, PACES, SETTINGS, STRUCTURES, VEHICLES} from '../data.js'

// tools from ui.js: button, icon, safe
export function testMenu(game, {button, icon, safe}, {side, folded}) {
	const {view} = game
	const {pace, computer, players} = view.testing
	const names = [0, 1].map(i => i === view.side ? 'You' : safe(game.names[i]))
	const change = action => ({type: 'test', ...action})
	const head = `<section class="wi-testhead"><h3>Testing mode${button(folded ? 'Show' : 'Hide', {ui: 'foldTest'})}</h3>
		<div class="wi-chips"><small>Time</small>${PACES.map(value => button(value ? `${value}×` : '❚❚', change({do: 'pace', value}), {on: pace === value, title: value ? '' : 'Pause'})).join('')}</div></section>`
	if (folded) {
		return head
	}
	// One column for each player, own side first
	const order = [view.side, 1 - view.side]
	const row = (name, about, cell) => `<span title="${about}">${name}</span>${order.map(cell).join('')}`
	const next = (options, value) => options[(options.indexOf(value) + 1) % options.length]
	const mods = Object.entries(MODS).map(([mod, {name, about}]) => row(name, about, i => {
		const on = players[i].mods[mod]
		return button(on ? 'On' : 'Off', change({do: 'mod', player: i, mod, on: !on}), {on, title: `${name}: ${names[i]}`})
	}))
	const rates = ['income', 'speed'].map(rate => row(SETTINGS[rate].name, `${SETTINGS[rate].about}. Click for the next value`, i => {
		const value = players[i][rate]
		return button(`${value}×`, change({do: 'rate', player: i, rate, value: next(SETTINGS[rate].options, value)}), {on: value !== 1})
	}))
	const once = [
		row('Materials', '1000 more at once', i => button('+1000', change({do: 'give', player: i}))),
		row('Repair', 'Everything back to full health', i => button('All', change({do: 'heal', player: i})))
	]
	const tool = (tool, picture, title) => {
		const on = game.tool?.type === tool.type && game.tool.vehicle === tool.vehicle && game.tool.kind === tool.kind
		return button(picture, {ui: 'tool', tool: on ? null : {...tool, player: side}}, {on, title})
	}
	return `${head}
		<section><div class="wi-mods"><span></span>${order.map(i => `<b>${names[i]}</b>`).join('')}${[...mods, ...rates, ...once].join('')}</div>
			${view.ai ? `<div class="wi-chips">${button(`Computer opponent ${computer ? 'on' : 'off'}`, change({do: 'computer', on: !computer}), {on: computer, title: 'Switched off it stops deciding, and its vehicles only follow the orders they have'})}</div>` : ''}</section>
		<section><h3>Place on the map</h3>
			<div class="wi-chips"><small>For</small>${order.map(i => button(names[i], {ui: 'testSide', side: i}, {on: side === i})).join('')}</div>
			<div class="wi-spawn">${Object.entries(VEHICLES).map(([vehicle, {name}]) => tool({type: 'spawn', vehicle}, icon(vehicle, 'small'), name)).join('')}</div>
			<div class="wi-spawn">${Object.entries(STRUCTURES).map(([kind, {name}]) => tool({type: 'found', kind}, icon(kind, 'small'), `${name}, on a forward position`)).join('')}${tool({type: 'erase'}, 'Remove', 'Removes vehicles, and buildings on forward positions')}</div></section>`
}
