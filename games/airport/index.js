import {createState, tick, onAction} from './sim.js'
import {mount} from './game.js'

export default {
	name: 'Airport Panic',
	cover: new URL('../covers/airport.svg', import.meta.url).href,
	maxPlayers: 2,
	createState,
	tick,
	onAction,
	mount
}
