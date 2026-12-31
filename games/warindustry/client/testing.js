// The menu of the testing mode. Each player changes their own rules, but may place and remove things for both sides
import {symbol} from './symbols.js'
import {MODS, NEUTRAL, PACES, SETTINGS, SHIELDS, STRUCTURES, VEHICLES} from '../data.js'
import {countdown, isEndless} from '../sim/sites.js'

// tools from ui.js: button, icon, safe
export function testMenu(game, {button, icon, safe}, {side, folded}) {
	const {view} = game
	const {pace, computer, players} = view.testing
	const names = [0, 1].map(i => i === view.side ? 'You' : safe(game.names[i]))
	const change = action => ({type: 'test', ...action})
	const head = `<section class="wi-testhead"><h3>Testing mode${button(folded ? 'Show' : 'Hide', {ui: 'foldTest'})}</h3>
		<div class="wi-chips"><small>Time</small>${PACES.map(value => button(value ? `${value}×` : symbol('pause'), change({do: 'pace', value}), {on: pace === value, title: value ? '' : 'Pause'})).join('')}</div></section>`
	if (folded) {
		return head
	}
	// One column for each player, own side first. The rules of another person can only be looked at
	const order = [view.side, 1 - view.side]
	const mayChange = i => i === view.side || !view.ids[i]
	const row = (name, about, cell) => `<span title="${about}">${name}</span>${order.map(cell).join('')}`
	const value = (i, text, action, options) => mayChange(i) ? button(text, change({...action, player: i}), options) : `<small>${text}</small>`
	const next = (options, value) => options[(options.indexOf(value) + 1) % options.length]
	const mods = Object.entries(MODS).map(([mod, {name, about, lifts}]) => row(name, about, i => {
		const active = players[i].mods[mod]
		const on = active !== !!lifts
		return value(i, on ? 'On' : 'Off', {do: 'mod', mod, on: !active}, {on, title: `${name}: ${names[i]}`})
	}))
	const rates = ['income', 'speed'].map(rate => row(SETTINGS[rate].name, `${SETTINGS[rate].about}. Click for the next value`, i => {
		const now = players[i][rate]
		return value(i, `${now}×`, {do: 'rate', rate, value: next(SETTINGS[rate].options, now)}, {on: now !== 1})
	}))
	const once = [
		row('Materials <input class="wi-amount" type="text" inputmode="numeric" aria-label="Amount of materials">', 'Gives or takes away this many', i => mayChange(i) ?
			`<div>${button('−', {ui: 'give', player: i, sign: -1}, {title: `Take from: ${names[i]}`})}${button('+', {ui: 'give', player: i, sign: 1}, {title: `Give to: ${names[i]}`})}</div>` : '<small></small>'),
		row('Repair', 'Everything back to full health', i => mayChange(i) ? button('All', change({do: 'heal', player: i})) : '<small></small>'),
		row('Dense fog', 'Clears it from all land not explored yet. The light fog stays', i => players[i].explored ? '<small>Cleared</small>' :
			mayChange(i) ? button('Clear', change({do: 'explore', player: i}), {title: `Clear the dense fog: ${names[i]}`}) : '<small></small>')
	]
	// In the colour of the side it's for
	const picture = type => icon(type, side === NEUTRAL && STRUCTURES[type] ? 'small neutral' : side === 1 - view.side ? 'small foe' : 'small')
	const tool = (tool, label, title, off = false) => {
		const on = game.tool?.type === tool.type && game.tool.vehicle === tool.vehicle && game.tool.kind === tool.kind && game.tool.seconds === tool.seconds
		return button(label, {ui: 'tool', tool: on ? null : {...tool, player: side}}, {on, off, title})
	}
	return `${head}
		<section><div class="wi-mods"><span></span>${order.map(i => `<b>${names[i]}</b>`).join('')}${[...mods, ...rates, ...once].join('')}</div>
			${view.ai ? `<div class="wi-chips">${button(`Computer opponent ${computer ? 'on' : 'off'}`, change({do: 'computer', on: !computer}), {on: computer, title: 'Switched off it stops deciding, and its vehicles only follow the orders they have'})}</div>` : ''}</section>
		<section><h3>Place on the map</h3>
			<div class="wi-chips"><small>For</small>${order.map(i => button(names[i], {ui: 'testSide', side: i}, {on: side === i})).join('')}${button('Neutral', {ui: 'testSide', side: NEUTRAL}, {on: side === NEUTRAL, title: 'Buildings that belong to nobody. Turrets shoot at both sides'})}</div>
			<div class="wi-spawn">${Object.entries(VEHICLES).map(([vehicle, {name}]) => tool({type: 'spawn', vehicle}, picture(vehicle), side === NEUTRAL ? 'There are no neutral vehicles' : name, side === NEUTRAL)).join('')}</div>
			<div class="wi-spawn">${Object.entries(STRUCTURES).map(([kind, {name}]) => tool({type: 'found', kind}, picture(kind), `${name}, on a forward position`)).join('')}${tool({type: 'erase'}, 'Remove', 'Removes vehicles, and buildings on forward positions')}</div>
			<div class="wi-chips"><small>Shield</small>${SHIELDS.map(seconds => tool({type: 'shield', seconds}, countdown(seconds), `Nothing can damage the forward position you click ${isEndless(seconds) ? 'until you take the shield off' : 'for this long'}`)).join('')}${tool({type: 'shield', seconds: 0}, 'Off', 'Takes the shield off the forward position you click')}</div></section>`
}
